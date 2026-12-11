const origin = 'https://api.github.com';
const repository = 'infr025t/feizhu';
const project = `/repos/${repository}`;
const branch = 'heads/main';
const emptyBlob = 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391';
export const reviewsPath = 'docs/reviews.json';
export const regionsPath = 'docs/regions.json';
export const categoriesPath = 'docs/packaged.json';
export const decisionsPath = 'docs/submission-decisions.json';
const paths = { [reviewsPath]: 'reviews', [regionsPath]: 'regions', [categoriesPath]: 'categories', [decisionsPath]: 'decisions' };

class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function githubSession(token) {
  let login;
  const headers = new Headers({
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2026-03-10',
  });

  async function request(path, method = 'GET', data) {
    const requestHeaders = new Headers(headers);
    if (data !== undefined) requestHeaders.set('Content-Type', 'application/json');
    let response;
    try {
      response = await fetch(`${origin}${path}`, {
        method, headers: requestHeaders, body: JSON.stringify(data), cache: 'no-store',
        credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new GitHubError(0, '暂时无法连接 GitHub，请检查网络后重试。');
    }
    if (response.ok) return response.json();
    const { status } = response;
    if (status === 401) throw new GitHubError(status, 'GitHub 令牌无效或已过期，请重新验证。');
    if (status === 429 || (status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
      throw new GitHubError(status, 'GitHub 请求过于频繁，请稍后再试。');
    }
    if (status === 403 || status === 404) {
      throw new GitHubError(status, 'GitHub 拒绝访问。请检查令牌权限和 feizhu 仓库的写入权限。');
    }
    throw new GitHubError(status, `GitHub 暂时未能完成操作（${status}），请稍后重试。`);
  }

  async function checkPermission() {
    const repo = await request(project);
    if (repo.full_name?.toLowerCase() !== repository || repo.permissions?.push !== true) {
      throw new GitHubError(403, '这个 GitHub 账号没有 infr025t/feizhu 的写入权限。');
    }
  }

  async function verify() {
    const user = await request('/user');
    if (!user.login) throw new Error('GitHub 未能确认账号身份。');
    await checkPermission();
    // GitHub already stores this exact blob for docs/.nojekyll. The request checks Contents write without changing a branch.
    const probe = await request(`${project}/git/blobs`, 'POST', { content: '', encoding: 'utf-8' });
    if (probe.sha !== emptyBlob) throw new Error('未能确认令牌的内容写入权限。');
    login = user.login;
    return login;
  }

  async function tip() {
    return (await request(`${project}/git/ref/${branch}`)).object.sha;
  }

  async function readJson(path, ref) {
    const file = await request(`${project}/contents/${path}?ref=${ref}`);
    if (file.encoding !== 'base64' || typeof file.content !== 'string') {
      throw new Error('GitHub 返回的数据格式无法读取。');
    }
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0))));
  }

  async function refresh() {
    const head = await tip();
    const [reviews, regions, categories, decisions] = await Promise.all([readJson(reviewsPath, head), readJson(regionsPath, head), readJson(categoriesPath, head), readJson(decisionsPath, head)]);
    if (![reviews, regions, categories].every(Array.isArray)) throw new Error('仓库的评价、地区或栏目文件格式有误。');
    if (!decisions || typeof decisions !== 'object' || Array.isArray(decisions)) throw new Error('投稿审核记录格式有误。');
    return { head, reviews, regions, categories, decisions };
  }

  async function publish(message, change) {
    if (!login) throw new Error('请先验证 GitHub 权限。');
    await checkPermission();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const state = await refresh();
      const edit = change(state);
      if (!edit) return state;
      const parent = await request(`${project}/git/commits/${state.head}`);
      const updates = { [edit.path]: edit.data };
      if (edit.decisions) updates[decisionsPath] = edit.decisions;
      const entries = Object.entries(updates).map(([path, data]) => ({ path, mode: '100644', type: 'blob', content: `${JSON.stringify(data, null, 2)}\n` }));
      for (const image of edit.images ?? []) {
        const { sha } = await request(`${project}/git/blobs`, 'POST', { content: image.base64, encoding: 'base64' });
        entries.push({ path: image.path, mode: '100644', type: 'blob', sha });
      }
      const tree = await request(`${project}/git/trees`, 'POST', { base_tree: parent.tree.sha, tree: entries });
      const commit = await request(`${project}/git/commits`, 'POST', { message, tree: tree.sha, parents: [state.head] });
      try {
        await request(`${project}/git/refs/${branch}`, 'PATCH', { sha: commit.sha, force: false });
      } catch (error) {
        if (![0, 409, 422].includes(error.status)) throw error;
        const latest = await tip().catch(() => null);
        if (latest !== commit.sha) {
          if (latest && latest !== state.head && attempt === 0) continue;
          if (latest && latest !== state.head) throw new Error('仓库正在更新，请刷新后再试。');
          if (error.status === 422) throw new Error('GitHub 拒绝更新主分支，请检查分支保护规则。');
          throw new Error('暂时无法确认是否已发布，请刷新列表后核对，再重试。');
        }
      }
      const changed = Object.fromEntries(Object.entries(updates).map(([path, value]) => [paths[path], value]));
      return { ...state, ...changed, head: commit.sha, published: commit.sha };
    }
  }

  return { verify, refresh, publish };
}
