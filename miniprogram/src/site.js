const siteBase = 'https://infr025t.github.io/feizhu/';
const page = '/pages/site/index';
const views = new Set(['university', 'regions', 'packaged', 'delivery', 'group', 'today', 'submit']);
const identifier = /^[a-zA-Z0-9_-]{1,120}$/;

function routeParams(options = {}) {
  if (options.screen === 'manage') return { screen: 'manage' };
  const params = {};
  if (views.has(options.view)) params.view = options.view;
  if (typeof options.review === 'string' && identifier.test(options.review)) params.review = options.review;
  if (params.view === 'packaged' && typeof options.category === 'string' && identifier.test(options.category)) {
    params.category = options.category;
  }
  return params;
}

function query(params) {
  return Object.keys(params).map((key) => `${key}=${encodeURIComponent(params[key])}`).join('&');
}

function websiteUrl(options) {
  const params = routeParams(options);
  if (params.screen === 'manage') return `${siteBase}manage/?client=wechat-mini`;
  return `${siteBase}?${query({ client: 'wechat-mini', ...params })}`;
}

function currentRoute(url) {
  if (typeof url !== 'string' || !url.startsWith(siteBase)) return {};
  const relative = url.slice(siteBase.length).split('#')[0];
  const [path, search = ''] = relative.split('?');
  if (path === 'manage/' || path === 'manage/index.html') return { screen: 'manage' };
  if (path && path !== 'index.html') return {};
  const params = {};
  for (const entry of search.split('&')) {
    const [key, value] = entry.split('=');
    if (key !== 'view' && key !== 'review' && key !== 'category') continue;
    try { params[key] = decodeURIComponent(value ?? ''); } catch { /* Ignore malformed route parameters. */ }
  }
  return routeParams(params);
}

function sharePath(webViewUrl, initial) {
  const route = webViewUrl ? currentRoute(webViewUrl) : routeParams(initial);
  const search = query(route);
  return search && !route.screen ? `${page}?${search}` : page;
}

module.exports = { siteBase, websiteUrl, sharePath };
