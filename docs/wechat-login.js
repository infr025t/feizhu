import { loginEnabled, wechatEnv } from './wechat-config.js?v=20261213-1';

// Anonymous CloudBase access only permits invoking clubLogin. A successful
// exchange with the mini program is required for a club identity.
function cloudClient(env, storage) {
  const base = 'https://' + env + '.api.tcloudbasegateway.com';
  const deviceKey = 'feizhu-device-' + env;
  const authKey = 'feizhu-gateway-' + env;

  async function post(path, headers, payload) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(base + path, {
        method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
        referrerPolicy: 'no-referrer', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        if (response.status === 401) storage.removeItem(authKey);
        throw new Error('gateway');
      }
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  async function access() {
    const saved = JSON.parse(storage.getItem(authKey) || 'null');
    if (saved?.token && saved.until > Date.now() + 30000) return saved.token;
    const id = storage.getItem(deviceKey) || Array.from(crypto.getRandomValues(new Uint8Array(16)),
      (byte) => byte.toString(16).padStart(2, '0')).join('');
    storage.setItem(deviceKey, id);
    const auth = await post('/auth/v1/signin/anonymously', { 'x-device-id': id }, {});
    if (!auth.access_token) throw new Error('gateway');
    storage.setItem(authKey, JSON.stringify({ token: auth.access_token, until: Date.now() + auth.expires_in * 1000 }));
    return auth.access_token;
  }

  return async (data) => {
    let reply;
    try {
      reply = await post('/v1/functions/clubLogin', { Authorization: 'Bearer ' + await access() }, data);
    } finally {
      if (data.action === 'logout') storage.removeItem(authKey);
    }
    if (reply.error === 'invalid') return null;
    if (reply.error) throw new Error('service');
    if (data.action === 'logout' && reply.ok === true) return reply;
    if (!/^[0-9A-F]{10}$/.test(reply.member) || !Number.isFinite(reply.expiresAt) ||
        reply.expiresAt <= Date.now() || (data.action === 'exchange' && !/^[a-f0-9]{64}$/.test(reply.token))) {
      throw new Error('service');
    }
    return reply;
  };
}

function installLogin() {
  const key = 'feizhu-login-' + wechatEnv;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav-account';
  button.setAttribute('aria-haspopup', 'dialog');
  document.querySelector('.nav-actions').append(button);
  const panel = document.createElement('dialog');
  panel.className = 'login-panel';
  panel.setAttribute('aria-labelledby', 'login-title');
  panel.innerHTML = `
    <div class="login-top">
      <span>肥猪俱乐部</span>
      <button type="button" aria-label="关闭">×</button>
    </div>
    <h2 id="login-title"></h2>
    <form autocomplete="off">
      <p>打开俱乐部微信小程序，点右上角「登录」或「我的」，选择「生成网页登录码」。</p>
      <label for="login-code">一次性登录码</label>
      <input id="login-code" type="text" spellcheck="false" autocapitalize="characters" maxlength="18" placeholder="XXXX XXXX XXXX" required>
      <p class="login-note">3 分钟内有效。仅输入自己生成的登录码，请勿转发。</p>
      <button type="submit" class="login-action">登录</button>
    </form>
    <section hidden>
      <div class="member-number"></div>
      <p>已通过微信小程序验证。登录仅在当前标签页保留，最长 2 小时。草稿保存在本机，投稿仍需 GitHub 确认。</p>
      <button type="button" class="login-action">退出登录</button>
    </section>
    <p class="login-message" role="status"></p>`;
  document.body.append(panel);
  const title = panel.querySelector('h2');
  const form = panel.querySelector('form');
  const code = form.querySelector('input');
  const profile = panel.querySelector('section');
  const member = panel.querySelector('.member-number');
  const status = panel.querySelector('.login-message');
  let call;
  let timer;
  let busy = false;
  let signedIn = false;

  function render(user, message = '') {
    clearTimeout(timer);
    signedIn = !!user;
    title.textContent = user ? '我的账号' : '微信登录';
    button.setAttribute('aria-label', title.textContent);
    button.innerHTML = user ? '我的<span>账号</span>' : '<span>微信</span>登录';
    form.hidden = signedIn;
    profile.hidden = !signedIn;
    member.textContent = user ? '会员编号　' + user.member : '';
    status.textContent = message;
    if (user) {
      timer = setTimeout(() => {
        sessionStorage.removeItem(key);
        render(null, '登录已过期，请重新获取登录码。');
      }, user.expiresAt - Date.now());
    }
  }

  async function request(action, secret) {
    if (busy) return;
    busy = true;
    const logout = action === 'logout';
    const exchange = action === 'exchange';
    const controls = panel.querySelectorAll('.login-action, input');
    controls.forEach((el) => { el.disabled = true; });
    status.textContent = logout ? '正在退出…' : '正在验证…';
    try {
      call ??= cloudClient(wechatEnv, sessionStorage);
      const user = await call(exchange ? { action, code: secret } : { action, token: secret });
      if (logout || !user) {
        sessionStorage.removeItem(key);
        render(null, logout ? '已退出登录。' : exchange ? '登录码无效、已过期或已使用，请在小程序重新生成。' : '登录已失效，请重新登录。');
      } else {
        if (exchange) sessionStorage.setItem(key, user.token);
        render(user);
      }
    } catch {
      if (logout) {
        try { sessionStorage.removeItem(key); } catch {}
        render(null, '已退出本页。网络异常，请到小程序退出登录以撤销网页会话。');
      } else {
        render(null, '验证未完成，请检查网络和浏览器存储权限后重试。可先关闭窗口继续浏览。');
      }
    } finally {
      busy = false;
      controls.forEach((el) => { el.disabled = false; });
      if (exchange) code.value = '';
      if (panel.open) (signedIn ? profile.querySelector('button') : code).focus();
    }
  }

  function restore() {
    try {
      const token = sessionStorage.getItem(key);
      if (token) return request('session', token);
      if (signedIn) render(null);
    } catch { render(null, '请允许当前标签页使用浏览器存储后登录。'); }
  }

  button.addEventListener('click', () => {
    panel.showModal();
    restore();
    if (!signedIn && !busy) code.focus();
  });
  panel.querySelector('.login-top button').addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => { code.value = ''; status.textContent = ''; });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const normalized = code.value.toUpperCase().replace(/[\s-]/g, '');
    if (!/^[A-HJ-NP-Z2-9]{12}$/.test(normalized)) {
      status.textContent = '请填写小程序生成的 12 位登录码。';
      code.focus();
      return;
    }
    request('exchange', normalized);
  });
  profile.querySelector('button').addEventListener('click', () => request('logout', sessionStorage.getItem(key)));
  window.addEventListener('pageshow', (event) => { if (event.persisted) restore(); });
  render(null);
  restore();
}

if (loginEnabled) installLogin();
