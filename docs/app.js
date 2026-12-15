import { UNIVERSITY, drawRestaurant, drawHint, getRestaurants, celebrate, restaurantKey } from './draw.js?v=20261215-1';
import { createWishlist, matching, sortOptions as postSortOptions, wishlistKey, withCategories } from './review-list.js?v=20261215-1';
import { regionName } from './geography.js?v=20261210-7';
import { diningService, diningServiceLabels, isRegionalReview } from './dining-service.js?v=20261211-1';
import { reviewImagePaths } from './review-photos.js?v=20261211-3';
import { draftKey, prepareSubmission, submissionDraft, submissionKinds } from './submissions.js?v=20261215-3';
import { formatGroupSubmission } from './group-submission.js?v=20261215-3';
import { guestAvailable, setupGuestSubmission } from './guest-submission.js?v=3';
import { categoriesPath, regionsPath, reviewsPath, reviewStoreURL } from './review-store.js?v=1';
import { categoryOptions } from './packaged-catalog.js?v=2';

const MAX_RATING = 10;
const main = document.querySelector('main');
const params = new URLSearchParams(window.location.search);
const view = params.get('view');
const reviewId = params.get('review');
let embeddedInWeChat = params.get('client') === 'wechat-mini';
try {
  if (embeddedInWeChat) sessionStorage.setItem('feizhu-wechat-mini', '1');
  embeddedInWeChat ||= sessionStorage.getItem('feizhu-wechat-mini') === '1';
} catch {}
const manageFilterKey = 'feizhu-group-managed-only';
let groupManagedOnly = false;
try { groupManagedOnly = localStorage.getItem(manageFilterKey) === 'yes'; } catch {}
const page = view ? `./?view=${view}` : './';
const navigation = document.querySelectorAll('.nav a');
const postDate = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeZone: 'Asia/Shanghai' });
const titles = {
  search: '全部评价',
  saved: '想吃清单',
  university: '大学城评价',
  regions: '其他地区',
  packaged: '预包装食品',
  submit: '在线投稿',
  delivery: '大学城外卖',
  group: '群聊入口',
  today: '今天吃什么',
};

for (const link of navigation) {
  if (reviewId === null && link.getAttribute('href') === page) link.setAttribute('aria-current', 'page');
}

const themeButton = document.querySelector('.theme-toggle');
const themeMeta = document.querySelector('meta[name="theme-color"]');

function updateThemeButton() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const action = dark ? '切换到日间模式' : '切换到夜间模式';
  themeButton.firstElementChild.textContent = dark ? '☀' : '☾';
  themeButton.setAttribute('aria-label', action);
  themeButton.title = action;
  themeMeta.content = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
}

if (themeButton) {
  const root = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let themeTimer;

  function applyTheme() {
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = theme;
    try { localStorage.setItem('feizhu-theme', theme); } catch {}
    updateThemeButton();
    document.dispatchEvent(new Event('feizhu-theme-change'));
  }

  themeButton.addEventListener('click', () => {
    if (reducedMotion.matches) {
      applyTheme();
      return;
    }
    if (typeof document.startViewTransition === 'function') {
      document.startViewTransition(applyTheme);
      return;
    }
    root.classList.add('theme-blend');
    void getComputedStyle(root).backgroundColor;
    applyTheme();
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => root.classList.remove('theme-blend'), 280);
  });
  updateThemeButton();
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

const wishlist = createWishlist(
  () => JSON.parse(localStorage.getItem(wishlistKey) || '[]'),
  (ids) => localStorage.setItem(wishlistKey, JSON.stringify(ids)),
);
const toast = element('div', 'wish-toast');
toast.setAttribute('role', 'status');
document.body.append(toast);
let toastTimer;
function notify(message) {
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 2200);
}

function copyControl(value, label) {
  const control = element('div', 'copy-control');
  const button = element('button', 'copy-button', '复制' + label);
  button.type = 'button';
  button.setAttribute('aria-live', 'polite');
  let timer;
  const fallback = element('input');
  fallback.hidden = fallback.readOnly = true;
  fallback.value = value;
  fallback.setAttribute('aria-label', label);
  button.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(value);
      fallback.hidden = true;
      button.textContent = label + '已复制';
    } catch {
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      button.textContent = '请手动复制';
    }
    timer = setTimeout(() => { button.textContent = '复制' + label; }, 2400);
  });
  control.append(button, fallback);
  return control;
}

function paintWish(button) {
  const saved = wishlist.ids.has(button.dataset.wish);
  button.setAttribute('aria-pressed', String(saved));
  button.title = saved ? '从想吃清单移除' : '加入想吃清单';
  button.lastElementChild.textContent = saved ? '已加入' : '想吃';
}

function updateWishes() {
  document.querySelectorAll('[data-wish]').forEach(paintWish);
  document.dispatchEvent(new Event('feizhu-wishes'));
}

function syncWishes() {
  const previous = wishlist.ids;
  try { wishlist.sync(); } catch { return; }
  if (previous !== wishlist.ids) updateWishes();
}
syncWishes();
window.addEventListener('storage', ({ key }) => { if (!key || key === wishlistKey) syncWishes(); });
window.addEventListener('pageshow', syncWishes);

function wishButton(review) {
  const button = element('button', 'wish-button');
  button.type = 'button';
  button.dataset.wish = review.id;
  button.setAttribute('aria-label', `想吃，${review.restaurant}`);
  button.append(element('span', 'wish-icon'), element('span'));
  paintWish(button);
  button.addEventListener('click', () => {
    let saved;
    try { saved = wishlist.toggle(review.id); }
    catch { notify('无法保存想吃清单，请检查浏览器存储权限。'); return; }
    updateWishes();
    notify(saved ? '已加入本机想吃清单' : '已移出想吃清单');
  });
  return button;
}

function versionedAsset(relativePath) {
  const asset = new URL(relativePath, import.meta.url);
  asset.search = new URL(import.meta.url).search;
  return asset.href;
}

async function getJson(url) {
  const response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout?.(15000) });
  if (!response.ok) throw new Error('请求失败');
  return response.json();
}

async function getReviews() {
  const reviews = await getJson(reviewStoreURL(reviewsPath));
  return reviews
    .map((review) => review.ratingScale === MAX_RATING ? review : { ...review, rating: review.rating * 2, ratingScale: MAX_RATING })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

async function getDiningReviews() {
  return (await getReviews()).filter(isRegionalReview);
}

function isDeliveryReview(review) {
  const service = diningService(review);
  return service === 'delivery' || service === 'both';
}

async function getRegionCatalog() {
  const [reviews, saved] = await Promise.all([getReviews(), getJson(reviewStoreURL(regionsPath)).catch(() => [])]);
  const regions = new Set([...saved.map(regionName), ...reviews.filter(isRegionalReview).map((review) => review.region)]);
  regions.delete(UNIVERSITY);
  return { reviews, regions: [...regions].sort((a, b) => a.localeCompare(b, 'zh-CN')) };
}

function reviewLink(review, label, className, delivery = view === 'delivery') {
  const link = element('a', className, label);
  const source = delivery ? 'view=delivery&' : '';
  link.href = `./?${source}review=${encodeURIComponent(review.id)}`;
  link.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openDetail(link, review);
  });
  return link;
}

function ratingBox(rating) {
  const row = element('div', 'rating');
  row.setAttribute('aria-label', `评分 ${rating.toFixed(1)} 分，满分 ${MAX_RATING} 分`);
  const stars = element('span', 'stars', '★★★★★');
  stars.style.setProperty('--fill', `${(rating / MAX_RATING) * 100}%`);
  stars.setAttribute('aria-hidden', 'true');
  const number = element('span', 'rating-value');
  number.setAttribute('aria-hidden', 'true');
  number.append(element('strong', '', rating.toFixed(1)), element('span', '', ` / ${MAX_RATING}`));
  row.append(stars, number);
  return row;
}

const reviewPlaceholder = './assets/review-placeholder.png';

function reviewPhoto(path, description, detail = false) {
  const image = element('img', detail ? 'review-photo' : 'post-image');
  image.alt = path ? description : '';
  image.loading = detail ? 'eager' : 'lazy';
  image.decoding = 'async';
  if (!detail) {
    image.width = 960;
    image.height = 640;
  }
  if (path) image.addEventListener('error', () => { image.src = reviewPlaceholder; image.alt = ''; }, { once: true });
  image.src = path ? reviewStoreURL(path) : reviewPlaceholder;
  return image;
}

function reviewCard(review, { textOnly = false, detail = false, showDate = false } = {}) {
  const card = element('article', detail ? 'review detail' : 'review review-card-link');
  const headline = element('div', 'review-head');
  const meta = element('div', 'review-location');
  const pin = element('span', 'pin');
  pin.setAttribute('aria-hidden', 'true');
  if (review.groupManaged === true) meta.append(element('span', 'group-author', '群管理编写'));
  const service = diningService(review);
  if (service) meta.append(element('span', 'delivery-tag', diningServiceLabels[service]));
  if (review.categoryLabel) meta.append(element('span', 'delivery-tag', review.categoryLabel));
  const location = review.location || (service === 'delivery' ? '黎安大学城配送' : '预包装食品');
  const place = element('span', 'review-place');
  place.append(pin, element('span', '', location));
  meta.append(place);
  if (review.example) meta.append(element('span', 'sample', '示例评价'));
  if (showDate) {
    const date = element('time', 'review-date', postDate.format(new Date(review.createdAt)));
    date.dateTime = review.createdAt;
    meta.append(date);
  }
  headline.append(meta, element(detail ? 'h1' : 'h2', 'restaurant', review.restaurant));
  const copy = element('div', 'review-copy');
  copy.append(element('p', detail ? 'full-text' : 'preview-text', review.body));

  const photos = textOnly ? [] : reviewImagePaths(review);
  if (!detail && !textOnly) card.append(reviewPhoto(photos[0], `${review.restaurant}的评价配图`));
  const score = ratingBox(review.rating);
  if (detail) score.append(wishButton(review));
  card.append(headline, score, copy);
  if (!detail) {
    const actions = element('div', 'review-actions');
    const link = reviewLink(review, '查看完整评价', 'text-link');
    link.setAttribute('aria-label', `查看完整评价，${review.restaurant}`);
    actions.append(link, wishButton(review));
    card.append(actions);
  }
  if (detail) {
    const gallery = element('div', 'review-gallery');
    const paths = photos.length ? photos : [null];
    gallery.append(...paths.map((path, index) => reviewPhoto(path, `${review.restaurant}的评价配图 ${index + 1}`, true)));
    card.append(gallery);
  }
  return card;
}

function notice(container, message) {
  container.replaceChildren(element('p', 'notice', message));
}

function subpage(title, description) {
  document.title = `${title} · 肥猪俱乐部`;
  const section = element('section', 'frame subpage');
  const header = element('header', 'page-heading');
  header.append(element('h1', '', title));
  if (description) header.append(element('p', '', description));
  section.append(header);
  main.append(section);
  return section;
}

async function home() {
  main.innerHTML = `
    <section class="hero">
      <div class="frame hero-content">
        <span class="spark spark-left" aria-hidden="true"></span><span class="spark spark-right" aria-hidden="true"></span>
        <h1>肥猪俱乐部<span lang="en">webpage</span></h1>
        <p>查黎安大学城周边的餐厅、外卖和食品评价，<span>拿不定主意就抽一家。</span></p>
        <div class="home-discover">
          <form role="search" action="./" method="get">
            <input type="hidden" name="view" value="search">
            <input type="search" name="q" aria-label="搜索全部评价" maxlength="100" placeholder="搜店名、地点或食品">
            <button type="submit">搜索</button>
          </form>
          <a href="./?view=saved"><span class="wish-icon"></span>想吃清单<span class="wish-total"></span></a>
        </div>
      </div>
    </section>
    <div class="frame home-grid">
      <section class="latest" aria-labelledby="latest-title">
        <header class="section-label"><span aria-hidden="true"></span><h2 id="latest-title">最新帖子</h2></header>
        <div id="latest-review"><p class="notice">正在加载评价…</p></div>
      </section>
      <a class="campus-card" href="./?view=university">
        <img src="./assets/hainan-chicken.png" alt="" width="1536" height="1024" fetchpriority="high">
        <div class="campus-copy">
          <p><span class="pin" aria-hidden="true"></span>黎安国际教育创新实验区周边</p>
          <h2>大学城评价</h2>
          <span class="campus-action">浏览餐厅</span>
        </div>
      </a>
    </div>`;
  const latest = document.querySelector('#latest-review');
  try {
    const reviews = await getReviews();
    const [review] = reviews;
    const count = document.querySelector('.wish-total');
    function showCount() { count.textContent = reviews.filter((item) => wishlist.ids.has(item.id)).length; }
    document.addEventListener('feizhu-wishes', showCount);
    showCount();
    if (review) latest.replaceChildren(reviewCard(review, { textOnly: true }));
    else notice(latest, '还没有发布评价。');
  } catch {
    notice(latest, '暂时无法读取评价，请刷新页面重试。');
  }
}

async function universityListings() {
  const section = subpage(titles[view], '黎安国际教育创新实验区附近的餐厅评价。');
  const results = element('div');
  section.append(results);
  notice(results, '正在加载评价…');
  try {
    const reviews = (await getDiningReviews()).filter(({ region }) => region === UNIVERSITY);
    renderPostFeed(results, '餐厅帖子', reviews);
  } catch {
    notice(results, '暂时无法读取评价，请刷新页面重试。');
  }
}

async function deliveryListings() {
  const section = subpage(titles.delivery);
  section.classList.add('delivery-page');
  const results = element('div');
  section.append(results);
  notice(results, '正在加载外卖评价…');
  try {
    const reviews = (await getReviews()).filter(isDeliveryReview);
    const stores = new Set(reviews.map(({ restaurant }) => restaurantKey(restaurant)));
    section.querySelector('.page-heading').append(element('p', '', `已收录 ${stores.size} 家店铺`));
    renderPostFeed(results, '外卖帖子', reviews, { searchLabel: '搜索外卖帖子', emptyMessage: '还没有标记为大学城外卖的评价。' });
  } catch {
    notice(results, '暂时无法读取外卖评价，请刷新页面重试。');
  }
}

function managedFilter(update) {
  const label = element('label', 'post-managed');
  const checkbox = element('input');
  checkbox.type = 'checkbox';
  checkbox.checked = groupManagedOnly;
  label.append(checkbox, document.createTextNode('仅推送群管理编写'));
  checkbox.addEventListener('feizhu-group-filter', update);
  checkbox.addEventListener('change', () => {
    groupManagedOnly = checkbox.checked;
    try { localStorage.setItem(manageFilterKey, groupManagedOnly ? 'yes' : 'no'); } catch {}
    for (const option of document.querySelectorAll('.post-managed input')) {
      option.checked = groupManagedOnly;
      option.dispatchEvent(new Event('feizhu-group-filter'));
    }
  });
  return label;
}

function postSortControl(ordering, updatePosts, all) {
  const control = element('div', 'post-sort');
  const direction = element('button', 'sort-direction');
  const caret = element('button', 'sort-toggle');
  direction.type = caret.type = 'button';
  const glyph = element('span', 'sort-caret', '^');
  glyph.setAttribute('aria-hidden', 'true');
  caret.append(glyph);
  caret.setAttribute('aria-label', '选择排序方式');
  const menu = element('div', 'sort-options');
  menu.id = all ? 'all-post-sort-options' : 'post-sort-options';
  caret.setAttribute('aria-controls', menu.id);
  const options = postSortOptions.map((option) => {
    const choice = element('button', 'sort-option', option.label);
    choice.type = 'button';
    choice.addEventListener('click', () => {
      ordering.key = option.key;
      setOpen(false);
      updateLabel();
      updatePosts();
      caret.focus();
    });
    return choice;
  });

  function setOpen(open) {
    menu.hidden = !open;
    caret.setAttribute('aria-expanded', String(open));
  }

  function updateLabel() {
    const option = postSortOptions.find(({ key }) => key === ordering.key);
    const order = ordering.ascending ? option.ascending : option.descending;
    direction.replaceChildren(element('span', '', option.label), element('small', '', order));
    direction.title = '切换正序和倒序';
    options.forEach((choice, index) => choice.setAttribute('aria-pressed', String(postSortOptions[index].key === ordering.key)));
  }

  direction.addEventListener('click', () => {
    ordering.ascending = !ordering.ascending;
    setOpen(false);
    updateLabel();
    updatePosts();
  });
  caret.addEventListener('click', () => setOpen(menu.hidden));
  control.addEventListener('focusout', ({ relatedTarget }) => {
    if (!control.contains(relatedTarget)) setOpen(false);
  });
  control.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      setOpen(false);
      caret.focus();
    }
  });
  menu.append(...options);
  control.append(direction, caret, menu);
  setOpen(false);
  updateLabel();
  return control;
}

function renderPostFeed(container, title, entries, { all = false, close, packaged = false, searchLabel, emptyMessage, saved = false, query = '' } = {}) {
  const header = element('div', 'post-feed-header');
  const heading = element('h2', '', title);
  heading.tabIndex = -1;
  header.append(heading);

  const tools = element('div', 'post-tools');
  const defaultLabel = all ? '搜索所有帖子' : packaged ? '搜索当前栏目帖子' : '搜索当前地区帖子';
  const label = element('label', 'post-search', searchLabel ?? defaultLabel);
  const input = element('input');
  input.type = 'search';
  input.value = query;
  input.placeholder = packaged ? '食品名称或评价内容' : view === 'search' || saved ? '店名、地点、食品栏目或评价内容' : '餐厅、地点或评价内容';
  label.append(input);
  tools.append(label, managedFilter(updatePosts));
  const status = element('span', 'post-count');
  status.setAttribute('role', 'status');
  header.append(status);
  const posts = element('div', 'review-feed');
  const ordering = { key: 'published', ascending: false };
  const noPosts = emptyMessage ?? (packaged ? '该栏目还没有发布评价。' : all ? '还没有发布评价。' : '该地区还没有发布评价。');

  function updatePosts() {
    const available = saved ? entries.filter((item) => wishlist.ids.has(item.id)) : entries;
    const matches = matching(available, input.value, groupManagedOnly, ordering.key, ordering.ascending);
    status.textContent = `${matches.length} 篇`;
    if (matches.length) posts.replaceChildren(...matches.map((review) => reviewCard(review, { showDate: true })));
    else if (saved && !available.length) {
      const browse = element('a', 'text-link', '去浏览全部评价');
      browse.href = './?view=search';
      notice(posts, '还没加入想吃的。看到喜欢的评价，点一下「想吃」就能存到这里。');
      posts.firstChild.append(' ', browse);
    } else if (input.value.trim() || groupManagedOnly) {
      const reset = element('button', 'reset-filters', '清除搜索和筛选');
      reset.type = 'button';
      reset.addEventListener('click', () => {
        input.value = '';
        if (groupManagedOnly) tools.querySelector('.post-managed input').click();
        else updatePosts();
        input.focus();
      });
      notice(posts, '没有符合条件的评价。');
      posts.firstChild.append(reset);
    } else notice(posts, noPosts);
  }

  if (close) {
    const dismiss = element('button', 'post-feed-close', '返回所有帖子');
    dismiss.type = 'button';
    dismiss.addEventListener('click', close);
    header.append(dismiss);
  }
  header.append(postSortControl(ordering, updatePosts, all));
  if (saved) document.addEventListener('feizhu-wishes', updatePosts);
  input.addEventListener('input', updatePosts);
  container.replaceChildren(header, tools, posts);
  updatePosts();
}

async function discover() {
  const saved = view === 'saved';
  const section = subpage(titles[view], saved ? '仅保存在本机浏览器，点「已加入」可移除。' : '查找餐厅、大学城外卖和预包装食品。');
  const feed = element('div');
  const tabs = element('nav', 'food-tabs discovery-tabs');
  tabs.setAttribute('aria-label', '评价范围');
  for (const key of ['search', 'saved']) {
    const link = element('a', '', titles[key]);
    link.href = './?view=' + key;
    if (view === key) link.setAttribute('aria-current', 'page');
    tabs.append(link);
  }
  section.append(tabs, feed);
  notice(feed, '正在加载评价…');
  try {
    const [reviews, categories] = await Promise.all([getReviews(), getJson(reviewStoreURL(categoriesPath)).catch(() => [])]);
    renderPostFeed(feed, saved ? '已加入' : '搜索结果', withCategories(reviews, categories), {
      saved, all: !saved, query: (params.get('q') || '').slice(0, 100),
      searchLabel: saved ? '搜索想吃清单' : '搜索全部评价',
    });
  } catch { notice(feed, '暂时无法读取评价，请刷新页面重试。'); }
}

async function regionsPage() {
  const section = subpage(titles[view]);
  section.classList.add('regions-page');
  const loading = element('div');
  notice(loading, '正在加载地区…');
  section.append(loading);
  try {
    const [{ mountRegionBrowser }, reviews, registered] = await Promise.all([
      import(versionedAsset('./region-browser.js')), getDiningReviews(), getJson(reviewStoreURL(regionsPath)),
    ]);
    loading.remove();
    await mountRegionBrowser(section, { reviews, registered, renderPosts: renderPostFeed });
  } catch {
    if (!loading.isConnected) section.append(loading);
    notice(loading, '暂时无法读取地区，请刷新页面重试。');
  }
}

function packagedURL(id) {
  return `./?view=packaged${id ? `&category=${encodeURIComponent(id)}` : ''}`;
}

async function packagedPage() {
  const section = subpage(titles[view]);
  const content = element('div');
  section.append(content);
  notice(content, '正在读取食品栏目…');
  try {
    const [categories, reviews] = await Promise.all([getJson(reviewStoreURL(categoriesPath)), getReviews()]);
    const roots = categories.filter((category) => !category.parent);
    if (!roots.length) return notice(content, '暂未添加食品栏目。');
    const current = categories.find(({ id }) => id === params.get('category')) ?? roots[0];
    const root = roots.find(({ id }) => id === (current.parent ?? current.id)) ?? roots[0];
    const children = categories.filter(({ parent }) => parent === root.id);
    function navigationFor(label, choices, selected, className) {
      const nav = element('nav', className);
      nav.setAttribute('aria-label', label);
      for (const { id, name } of choices) {
        const link = element('a', '', name);
        link.href = packagedURL(id);
        if (id === selected) link.setAttribute('aria-current', 'page');
        nav.append(link);
      }
      return nav;
    }
    content.replaceChildren(navigationFor('预包装食品栏目', roots, root.id, 'food-tabs'));
    if (children.length) {
      content.append(navigationFor(`${root.name}子栏目`, [{ id: root.id, name: `全部${root.name}` }, ...children], current.id, 'food-tabs food-subtabs'));
    }
    const ids = new Set([current.id, ...categories.filter(({ parent }) => parent === current.id).map(({ id }) => id)]);
    const feed = element('div', 'posts-region');
    content.append(feed);
    renderPostFeed(feed, current.name, withCategories(reviews.filter(({ category }) => ids.has(category)), categories), { packaged: true });
  } catch {
    notice(content, '暂时无法读取食品栏目，请刷新页面重试。');
  }
}

async function submissionPage() {
  const section = subpage(titles.submit, '分享餐厅和食品评价，审核通过后收录到网站。');
  section.classList.add('submission-page');
  const panel = element('div', 'submission-panel');
  panel.innerHTML = `
    <div class="submission-methods" role="group" aria-label="投稿方式">
      <button type="button" data-method="guest" hidden>直接投稿</button>
      <button type="button" data-method="qq">QQ 群投稿</button>
      <button type="button" data-method="github">GitHub 投稿</button>
    </div>
    <p class="method-note" aria-live="polite"></p>
    <form class="submission-form">
      <div class="wide draft-tools">
        <span id="draft-status" role="status">草稿自动保存在本机，提交后可手动清空。</span>
        <button id="clear-draft" type="button" hidden>清空草稿</button>
      </div>
      <label>评价类型<select name="kind"></select></label>
      <label>评分（0–10）<input name="rating" type="number" inputmode="decimal" min="0" max="10" step="0.1" required></label>
      <label class="wide">店铺或食品名称<input name="restaurant" maxlength="100" required></label>
      <label class="wide" id="submission-region">地区<select name="region" required></select></label>
      <label class="wide" id="submission-category" hidden>食品栏目<select name="category" disabled></select></label>
      <label class="wide"><span id="submission-location">显示地点</span><input name="location" maxlength="80" required></label>
      <label class="wide">评价正文<textarea name="body" rows="7" maxlength="6000" required placeholder="可以写口味、价格、分量和体验。请避免填写手机号等个人信息。"></textarea></label>
      <div class="wide guest-check" hidden>
        <label><input type="checkbox" disabled>我同意原稿在 GitHub 公开，已检查并去除个人信息。</label>
        <div class="guest-widget"></div>
        <p role="status"></p>
      </div>
      <p class="wide submission-message" role="status" id="submission-status">正在读取地区和栏目…</p>
      <div class="wide"><button class="primary-button" type="submit" disabled>生成群投稿</button></div>
    </form>
    <div class="submission-copy" hidden>
      <p class="submission-handoff"></p>
      <div class="submission-copy-fields" id="submission-link" hidden>
        <label>GitHub 投稿链接<input type="url" readonly></label>
        <button type="button" class="primary-button" data-copy="link">复制投稿链接</button>
      </div>
      <div class="submission-copy-fields" id="submission-draft" hidden>
        <label>投稿原稿<textarea rows="11" readonly></textarea></label>
        <button type="button" class="primary-button" data-copy="draft">复制原稿</button>
      </div>
      <p class="copy-status" role="status"></p>
      <a class="text-link" target="_blank" rel="noopener noreferrer" id="github-page">打开 GitHub 投稿页</a>
      <a class="text-link" target="_blank" rel="noopener noreferrer" id="group-page" href="./?view=group" hidden>查看 QQ 群号和二维码</a>
    </div>`;
  section.append(panel);
  const form = panel.querySelector('form');
  const inputs = form.elements;
  const send = form.querySelector('[type="submit"]');
  const status = panel.querySelector('#submission-status');
  const copy = panel.querySelector('.submission-copy');
  const copyStatus = copy.querySelector('.copy-status');
  const linkCopy = copy.querySelector('#submission-link');
  const draftCopy = copy.querySelector('#submission-draft');
  const githubLink = copy.querySelector('#github-page');
  const groupLink = copy.querySelector('#group-page');
  const draftButton = draftCopy.querySelector('button');
  const methodButtons = panel.querySelectorAll('[data-method]');
  const guestButton = panel.querySelector('[data-method=guest]');
  let guest;
  let methodChosen = false;
  let groupMode, guestMode;
  let catalog = [];
  const inMiniProgram = () => embeddedInWeChat || window.__wxjs_environment === 'miniprogram' || /\bminiProgram\b/i.test(navigator.userAgent);
  function chooseMethod(method) {
    groupMode = method === 'qq';
    guestMode = method === 'guest';
    guest?.activate(guestMode);
    for (const button of methodButtons) button.setAttribute('aria-pressed', String(button.dataset.method === method));
    panel.querySelector('.method-note').textContent = {
      guest: '无需登录。站点账号会代你在 GitHub 上提交文字，审核前原稿就会公开。如需配图，可选 QQ 群投稿。',
      qq: '无需 GitHub 账号。将生成的文字复制到 QQ 群，配图可以和文字一起发送。',
      github: '原稿和附件会在 GitHub 公开。请在 GitHub 登录后确认提交。',
    }[method];
    send.textContent = { guest: '提交评价', qq: '生成群投稿', github: inMiniProgram() ? '生成投稿链接' : '前往 GitHub 提交' }[method];
    copy.hidden = true;
    groupLink.hidden = !groupMode;
    draftButton.textContent = groupMode ? '复制群投稿' : '复制原稿';
    if (!send.disabled) status.textContent = '';
  }
  for (const button of methodButtons) button.addEventListener('click', () => {
    methodChosen = true;
    chooseMethod(button.dataset.method);
    const url = new URL(location.href);
    url.searchParams.set('via', button.dataset.method);
    history.replaceState(history.state, '', url);
  });
  const requestedMethod = params.get('via');
  const explicitMethod = requestedMethod === 'qq' || requestedMethod === 'github';
  chooseMethod(explicitMethod ? requestedMethod : inMiniProgram() ? 'github' : 'qq');
  // A slow or unavailable gateway must not hold up the other submission methods.
  guestAvailable().then(ready => {
    if (!ready || !panel.isConnected) return;
    guest = setupGuestSubmission(panel);
    guestButton.hidden = false;
    if (!methodChosen && !explicitMethod && !inMiniProgram()) chooseMethod('guest');
  });
  inputs.kind.replaceChildren(...Object.entries(submissionKinds).map(([id, name]) => new Option(name, id)));

  function selectKind() {
    const packaged = inputs.kind.value === 'packaged';
    const dining = !packaged && inputs.kind.value !== 'delivery';
    panel.querySelector('#submission-region').hidden = inputs.region.disabled = !dining;
    panel.querySelector('#submission-category').hidden = inputs.category.disabled = !packaged;
    inputs.category.required = packaged;
    inputs.location.required = dining;
    panel.querySelector('#submission-location').textContent = dining ? '显示地点' : packaged ? '购买地点或渠道（选填）' : '配送范围或下单方式（选填）';
  }

  const draftStatus = panel.querySelector('#draft-status');
  const clearDraft = panel.querySelector('#clear-draft');
  const initialMessage = draftStatus.textContent;
  let draft;
  try {
    draft = submissionDraft(JSON.parse(localStorage.getItem(draftKey)));
    if (draft) {
      for (const name of ['kind', 'rating', 'restaurant', 'location', 'body']) inputs[name].value = draft[name];
      draftStatus.textContent = '已恢复本机草稿，提交后可手动清空。';
      clearDraft.hidden = false;
    }
  } catch { draftStatus.textContent = '无法读取本机草稿，请保留原稿。'; }

  function saveDraft() {
    methodChosen = true;
    copy.hidden = true;
    if (!send.disabled) status.textContent = '';
    const values = Object.fromEntries(new FormData(form));
    for (const name of ['region', 'category']) {
      values[name] = inputs[name].options.length ? inputs[name].value : draft?.[name];
    }
    draft = submissionDraft(values);
    clearDraft.hidden = !draft;
    try {
      if (draft) localStorage.setItem(draftKey, JSON.stringify(draft));
      else localStorage.removeItem(draftKey);
      draftStatus.textContent = draft ? '草稿已保存到本机，提交后可手动清空。' : initialMessage;
    } catch { draftStatus.textContent = '本机存储不可用，草稿未能同步，请保留原稿。'; }
  }
  selectKind();
  inputs.kind.addEventListener('change', selectKind);
  form.addEventListener('input', saveDraft);
  form.addEventListener('change', saveDraft);
  clearDraft.addEventListener('click', () => {
    if (!window.confirm('清空本机投稿草稿？已发送的内容不受影响。')) return;
    form.reset();
    guest?.reset();
    selectKind();
    saveDraft();
    inputs.restaurant.focus();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (send.disabled) return;
    methodChosen = true;
    copyStatus.textContent = '';
    try {
      const values = Object.fromEntries(new FormData(form));
      if (guestMode) {
        await guest.submit(values);
        return;
      }
      if (groupMode) {
        draftCopy.querySelector('textarea').value = formatGroupSubmission(values, catalog);
        copy.querySelector('.submission-handoff').textContent = '请核对原稿。网页只生成文字，需要你在 QQ 群里手动发送。';
        status.textContent = '';
        githubLink.hidden = linkCopy.hidden = true;
        draftCopy.hidden = copy.hidden = false;
        draftButton.focus({ preventScroll: true });
        copy.scrollIntoView({ block: 'nearest' });
        return;
      }
      const prepared = prepareSubmission(values);
      const handoff = inMiniProgram();
      if (prepared.url && !handoff) {
        location.assign(prepared.url);
      } else {
        const link = prepared.url ?? prepared.blankUrl;
        linkCopy.hidden = !handoff;
        linkCopy.querySelector('input').value = link;
        draftCopy.hidden = !!prepared.url;
        draftCopy.querySelector('textarea').value = prepared.body;
        githubLink.hidden = handoff;
        githubLink.href = link;
        copy.querySelector('.submission-handoff').textContent = handoff
          ? `请复制链接，在浏览器中打开并登录 GitHub。${prepared.url ? '核对稿件后即可提交。' : '再复制原稿，粘贴到 GitHub 的正文框后提交。'}`
          : '稿件较长。请先复制原稿，再到 GitHub 粘贴到正文并提交。';
        copy.hidden = false;
        (handoff ? linkCopy : draftCopy).querySelector('button').focus();
      }
    } catch (error) { status.textContent = error.message; }
  });
  for (const [button, text, label] of [
    [linkCopy.querySelector('button'), linkCopy.querySelector('input'), '投稿链接'],
    [draftCopy.querySelector('button'), draftCopy.querySelector('textarea'), '原稿'],
  ]) {
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(text.value);
        copyStatus.textContent = groupMode ? '已复制，请到 QQ 群粘贴并发送。' : `${label}已复制。`;
      } catch {
        text.focus();
        text.select();
        copyStatus.textContent = `请手动复制选中的${label}。`;
      }
    });
  }
  try {
    const [{ regions }, categories] = await Promise.all([getRegionCatalog(), getJson(reviewStoreURL(categoriesPath))]);
    catalog = categories;
    inputs.region.replaceChildren(new Option('请选择地区', ''), ...[UNIVERSITY, ...regions].map((name) => new Option(name, name)));
    inputs.category.replaceChildren(new Option('请选择食品栏目', ''), ...categoryOptions(categories).map(({ id, name }) => new Option(name, id)));
    if (draft) {
      for (const name of ['region', 'category']) inputs[name].value = draft[name];
      const active = inputs.kind.value === 'packaged' ? 'category' : 'region';
      if (!inputs[active].disabled && draft[active] && !inputs[active].value) {
        draftStatus.textContent = '已恢复草稿，请重新选择已变更的地区或栏目。';
      }
    }
    send.disabled = false;
    status.textContent = '';
  } catch { status.textContent = '读取地区或栏目失败，请刷新后重试。'; }
}

function detailTools(back, review) {
  const toolbar = element('div', 'detail-tools');
  const url = new URL('./', location.href);
  url.searchParams.set('review', review.id);
  toolbar.append(back, copyControl(url.href, '评价链接'));
  return toolbar;
}

// Keep the original list and map mounted, so Back also restores filters, zoom and scroll.
let activeDetail;
function openDetail(link, review) {
  activeDetail = { link, review, scroll: window.scrollY, source: location.href, title: document.title };
  history.pushState({ review: review.id }, '', link.href);
  showDetail();
}

function showDetail() {
  const { review, source } = activeDetail;
  const section = element('section', 'frame subpage review-page');
  const back = element('a', 'text-link back-link', '← 返回' + (titles[view] || '首页'));
  back.href = source;
  back.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.back();
  });
  section.append(detailTools(back, review), reviewCard(review, { detail: true, showDate: true }));
  document.title = `${review.restaurant} · 肥猪俱乐部`;
  main.classList.add('reading');
  main.append(section);
  window.scrollTo(0, 0);
  back.focus({ preventScroll: true });
}

window.addEventListener('popstate', ({ state }) => {
  if (!activeDetail) return;
  if (state?.review === activeDetail.review.id) {
    if (!main.classList.contains('reading')) showDetail();
  } else if (main.classList.contains('reading')) {
    main.querySelector('.review-page').remove();
    main.classList.remove('reading');
    document.title = activeDetail.title;
    window.scrollTo(0, activeDetail.scroll);
    if (activeDetail.link.isConnected) activeDetail.link.focus({ preventScroll: true });
  }
});

async function detail() {
  const section = element('section', 'frame subpage review-page');
  const content = element('div');
  section.append(content);
  main.append(section);
  notice(content, '正在加载评价…');
  try {
    const review = (await getReviews()).find(({ id }) => id === reviewId);
    if (!review) return notice(content, '找不到这篇评价。');
    document.title = `${review.restaurant} · 肥猪俱乐部`;
    const service = diningService(review);
    const fromDelivery = service === 'delivery' || (service === 'both' && view === 'delivery');
    const link = element('a', 'text-link back-link', fromDelivery ? '返回大学城外卖' : review.category ? '返回预包装食品' : review.region === UNIVERSITY ? '返回大学城评价' : '返回其他地区');
    link.href = fromDelivery ? './?view=delivery' : review.category ? packagedURL(review.category) : review.region === UNIVERSITY ? './?view=university' : './?view=regions';
    section.prepend(detailTools(link, review));
    content.replaceChildren(reviewCard(review, { detail: true, showDate: true }));
  } catch {
    notice(content, '暂时无法读取评价，请刷新页面重试。');
  }
}

async function group() {
  const section = subpage(titles[view], '和群友聊美食，把好店推荐给更多人。');
  section.classList.add('group-page');
  const card = element('div', 'group-card');
  section.append(card);
  notice(card, '正在加载 QQ 群二维码…');
  try {
    const { qr, name, number, crop } = await getJson(versionedAsset('./group.json'));
    if (!qr) return notice(card, 'QQ 群二维码待添加。');
    const image = element('img', 'qr-image');
    image.src = qr;
    image.alt = `${name || '肥猪俱乐部'} QQ 群二维码`;
    const frame = element('a', 'group-qr-frame');
    frame.href = qr;
    frame.target = '_blank';
    frame.rel = 'noopener';
    if (crop?.size > 0 && crop.left >= 0 && crop.top >= 0 && crop.left + crop.size <= crop.width && crop.top + crop.size <= crop.height) {
      frame.classList.add('is-cropped');
      frame.style.setProperty('--qr-width', `${100 * crop.width / crop.size}%`);
      frame.style.setProperty('--qr-left', `${-100 * crop.left / crop.size}%`);
      frame.style.setProperty('--qr-top', `${-100 * crop.top / crop.size}%`);
      image.width = crop.width;
      image.height = crop.height;
    }
    frame.append(image);
    const header = element('div', 'group-card-header');
    header.append(element('h2', '', name || '肥猪俱乐部 QQ 群'));
    if (number) {
      const row = element('div', 'group-number');
      row.append(element('span', '', `QQ 群号 ${number}`), copyControl(String(number), '群号'));
      header.append(row);
    }
    const submit = element('a', 'text-link', '写一篇群投稿');
    submit.href = './?view=submit&via=qq';
    card.replaceChildren(header, frame, element('p', 'group-hint', '用 QQ 扫码或搜群号加入。点二维码看原图。'), submit);
  } catch {
    notice(card, '暂时无法加载二维码，请刷新页面重试。');
  }
}

async function today() {
  const section = subpage(titles[view]);
  section.classList.add('draw-page');
  const panel = element('div', 'draw-panel');
  section.append(panel);
  panel.innerHTML = `
    <form class="draw-form">
      <div class="draw-scope" role="group" aria-label="用餐方式">
        <button type="button" data-scope="dining" aria-pressed="true" disabled>按地区堂食</button>
        <button type="button" data-scope="delivery" aria-pressed="false" disabled>大学城外卖</button>
      </div>
      <div class="draw-fields">
        <label>地区<select name="region" disabled><option value="大学城">大学城</option></select></label>
        <label>随机方式<select name="mode">
          <option value="uniform">完全不加权</option>
          <option value="weak">按评分弱加权（50%）</option>
          <option value="strong">按评分强加权（100%）</option>
        </select></label>
      </div>
      <div class="draw-options">
        <label><input type="checkbox" name="saved">只抽想吃</label>
        <label><input type="checkbox" name="examples">包含示例店</label>
      </div>
      <p class="draw-count" role="status">正在读取餐厅…</p>
      <button class="primary-button" type="submit" disabled><span class="dice" aria-hidden="true"></span><span>抽取</span></button>
    </form>
    <div class="draw-result" aria-live="polite" aria-atomic="true"></div>`;
  const form = panel.querySelector('form');
  const { region, mode, examples, saved } = form.elements;
  const scopes = form.querySelectorAll('[data-scope]');
  const count = form.querySelector('.draw-count');
  const button = form.querySelector('[type="submit"]');
  const buttonLabel = button.lastElementChild;
  const result = panel.querySelector('.draw-result');
  let delivery = false;
  let diningRegion = UNIVERSITY;
  let pool = [];
  try {
    const { reviews, regions } = await getRegionCatalog();
    for (const area of regions) region.add(new Option(area, area));
    region.disabled = false;
    for (const scope of scopes) scope.disabled = false;
    function refresh() {
      const options = { delivery, groupOnly: groupManagedOnly, includeExamples: examples.checked, savedIds: saved.checked ? wishlist.ids : undefined };
      pool = getRestaurants(reviews, region.value, options);
      result.replaceChildren();
      button.disabled = !pool.length;
      buttonLabel.textContent = '抽取';
      count.textContent = drawHint(pool.length, options);
      if (!pool.length && saved.checked) {
        const browse = element('a', 'text-link', '去看想吃清单');
        browse.href = './?view=saved';
        count.append(' ', browse);
      }
    }
    for (const scope of scopes) scope.addEventListener('click', () => {
      const next = scope.dataset.scope === 'delivery';
      if (next === delivery) return;
      if (next) diningRegion = region.value;
      delivery = next;
      region.value = delivery ? UNIVERSITY : diningRegion;
      region.disabled = delivery;
      for (const option of scopes) option.setAttribute('aria-pressed', String(option === scope));
      refresh();
    });
    form.querySelector('.draw-options').prepend(managedFilter(refresh));
    for (const input of [region, mode, examples, saved]) input.addEventListener('change', refresh);
    document.addEventListener('feizhu-wishes', () => { if (saved.checked) refresh(); });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const picked = drawRestaurant(pool, mode.value);
      if (!picked) return;
      const card = element('div', 'result-card');
      const meta = element('p', 'result-meta', picked.review.location || '黎安大学城配送');
      if (picked.review.example) meta.append(element('span', 'sample', '示例评价'));
      if (picked.review.groupManaged === true) meta.append(element('span', 'group-author', '群管理编写'));
      meta.append(element('span', 'delivery-tag', diningServiceLabels[diningService(picked.review)]));
      card.append(meta, element('h2', '', picked.review.restaurant));
      if (picked.count > 1) card.append(element('small', '', `${picked.count} 篇评价的平均分`));
      const actions = element('div', 'review-actions');
      actions.append(reviewLink(picked.review, '查看评价', 'text-link', delivery), wishButton(picked.review));
      card.append(ratingBox(picked.rating), actions);
      result.replaceChildren(card);
      buttonLabel.textContent = '再抽一次';
      celebrate();
    });
    refresh();
  } catch {
    count.textContent = '暂时无法读取餐厅，请刷新页面重试。';
  }
}

if (reviewId !== null) detail();
else if (view === 'search' || view === 'saved') discover();
else if (view === 'university') universityListings();
else if (view === 'regions') regionsPage();
else if (view === 'packaged') packagedPage();
else if (view === 'delivery') deliveryListings();
else if (view === 'submit') submissionPage();
else if (view === 'group') group();
else if (view === 'today') today();
else home();
