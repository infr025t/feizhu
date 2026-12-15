import assert from 'node:assert/strict';
import test from 'node:test';
import gateway from '../worker/index.js';
import { guestAvailable } from '../docs/guest-submission.js';
import { parseSubmission, prepareGuestIssue } from '../docs/submissions.js';

const review = {
  kind: 'both', restaurant: '柠檬茶', rating: '9.2', region: '大学城', location: '黎安',
  body: '好喝\n```\n@someone <img src="test">\n#12\n\n---\n\n好吃',
};
const payload = { review, challenge: 'sample', publicConsent: true };
const origin = 'https://infr025t.github.io';
const endpoint = 'https://example.test/submit';
const env = {
  SUBMISSION_LIMIT: { async limit() { return { success: true }; } },
  ISSUE_TOKEN: 'issue-secret', TURNSTILE_SECRET: 'verification-secret',
};
const checked = { success: true, hostname: 'infr025t.github.io', action: 'submit_review' };
function request(data = payload, { method = 'POST', url = endpoint, headers } = {}) {
  return new Request(url, {
    method, headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/json', ...headers },
    body: method === 'POST' ? typeof data === 'string' ? data : JSON.stringify(data) : undefined,
  });
}

test('投稿状态只返回是否配置齐全，不请求上游或消耗投稿次数', async t => {
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected network request'); });
  const limit = t.mock.fn();
  const readStatus = (headers = {}) => request(null, { url: 'https://example.test/status', method: 'GET', headers });
  for (const missing of [{}, { ISSUE_TOKEN: '' }, { TURNSTILE_SECRET: '  ' }, { SUBMISSION_LIMIT: null }]) {
    const response = await gateway.fetch(readStatus(), { ...env, SUBMISSION_LIMIT: { limit }, ...missing });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { ready: !Object.keys(missing).length });
  }
  assert.equal((await gateway.fetch(readStatus({ Origin: 'https://example.org' }), env)).status, 403);
  assert.equal(network.mock.callCount(), 0);
  assert.equal(limit.mock.callCount(), 0);
});

test('网页仅在服务明确就绪时显示直接投稿，遇到断网或异常响应时回退', async t => {
  const network = t.mock.method(globalThis, 'fetch', async () => Response.json({ ready: true }));
  assert.equal(await guestAvailable(), true);
  const [url, options] = network.mock.calls[0].arguments;
  assert.equal(url.pathname, '/status');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.cache, 'no-store');
  for (const reply of [
    () => Response.json({ ready: false }),
    () => Response.json({ ready: 'true' }),
    () => Response.json({ ready: true }, { status: 503 }),
    () => new Response('bad json'),
    () => { throw new Error('offline'); },
  ]) {
    network.mock.mockImplementation(reply);
    assert.equal(await guestAvailable(), false);
  }
});

test('网页访客投稿可还原每种评价，保留原文，不授予管理员标签和配图权限', () => {
  for (const kind of ['delivery', 'dining', 'both', 'packaged']) {
    const issue = prepareGuestIssue({ ...review, kind, category: 'tea', groupManaged: true, images: ['bad'] });
    assert.equal(issue.title, '[食评投稿] 网页访客投稿');
    assert.equal(issue.body.match(/```/g).length, 2);
    assert.doesNotMatch(issue.body, /@someone|<img|groupManaged|images/);
    const parsed = parseSubmission({ number: 23, ...issue, user: { login: 'owner' } });
    assert.equal(parsed.guest, true);
    assert.equal(parsed.key, 'reviews:23');
    assert.equal(parsed.review.body, review.body);
    assert.equal(parsed.review.kind, kind);
    assert.equal(parsed.review.category, kind === 'packaged' ? 'tea' : '');
    assert.equal(parsed.review.rating, 9.2);
    assert.equal(parseSubmission({ number: 23, ...issue, body: issue.body + 'edited' }).review, null);
  }
});

test('接口只允许指定来源、路径和提交方法，拒绝配置缺失、无公开确认和无效数据', async t => {
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected'); });
  const preflight = await gateway.fetch(request(null, { method: 'OPTIONS' }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
  for (const [req, status, overrides] of [
    [request(payload, { url: endpoint + '/other' }), 404],
    [request(payload, { headers: { Origin: 'https://example.org' } }), 403],
    [request(payload, { method: 'GET' }), 405],
    [request(payload, { headers: { 'Content-Type': 'text/plain' } }), 415],
    [request(payload, { headers: { 'Content-Length': '90000' } }), 413],
    [request({ ...payload, extra: 'x'.repeat(33000) }), 400],
    [request('{oops'), 400],
    [request({ ...payload, publicConsent: false }), 400],
    [request({ ...payload, challenge: '' }), 403],
    [request({ ...payload, review: { ...review, rating: '11' } }), 400],
    [request(), 503, { ISSUE_TOKEN: '' }],
    [request(), 503, { TURNSTILE_SECRET: '' }],
    [request(), 503, { SUBMISSION_LIMIT: undefined }],
    [request(), 429, { SUBMISSION_LIMIT: { limit: async () => ({ success: false }) } }],
  ]) assert.equal((await gateway.fetch(req, { ...env, ...overrides })).status, status);
  assert.equal(network.mock.callCount(), 0);
});

test('人机验证失败、主机名或用途不符时不创建 Issue', async t => {
  for (const check of [{ ...checked, success: false }, { ...checked, hostname: 'other.example' }, { ...checked, action: 'other' }]) {
    const network = t.mock.method(globalThis, 'fetch', async () => Response.json(check));
    assert.equal((await gateway.fetch(request(), env)).status, 403);
    assert.equal(network.mock.callCount(), 1);
    assert.equal(network.mock.calls[0].arguments[0], 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    network.mock.restore();
  }
});

test('验证后只创建一条指定仓库的固定格式 Issue，只返回编号', async t => {
  const network = t.mock.method(globalThis, 'fetch', async (url) => url.includes('siteverify')
    ? Response.json(checked) : Response.json({ number: 17, other: 'private' }, { status: 201 }));
  const response = await gateway.fetch(request({ ...payload, repository: 'x/y', labels: ['admin'], title: 'x' }), env);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { number: 17 });
  assert.equal(network.mock.callCount(), 2);
  const [, proof] = network.mock.calls[0].arguments;
  assert.equal(proof.body.get('secret'), env.TURNSTILE_SECRET);
  assert.equal(proof.body.get('response'), 'sample');
  assert.equal(proof.body.get('remoteip'), '192.0.2.1');
  const [url, post] = network.mock.calls[1].arguments;
  assert.equal(url, 'https://api.github.com/repos/infr025t/feizhu_reviews/issues');
  assert.equal(post.headers.Authorization, 'Bearer ' + env.ISSUE_TOKEN);
  assert.equal(post.method, 'POST');
  assert.equal(post.redirect, 'error');
  assert.deepEqual(JSON.parse(post.body), prepareGuestIssue(review));
});

test('上游异常时不转发原始错误，也不自动重试', async t => {
  for (const code of [401, 500, 0]) {
    const network = t.mock.method(globalThis, 'fetch', async url => {
      if (url.includes('siteverify')) return Response.json(checked);
      if (!code) throw new Error('private');
      return new Response('private', { status: code });
    });
    const result = await gateway.fetch(request(), env);
    assert.equal(result.status, code === 401 ? 503 : 502);
    assert.equal(await result.text(), '{}');
    assert.equal(network.mock.callCount(), 2);
    network.mock.restore();
  }
});
