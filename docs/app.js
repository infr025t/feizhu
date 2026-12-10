import { UNIVERSITY, drawRestaurant, getRestaurants, celebrate } from './draw.js';
import { regionName } from './geography.js';

const MAX_RATING = 10;
const main = document.querySelector('main');
const params = new URLSearchParams(window.location.search);
const view = params.get('view');
const reviewId = params.get('review');
const page = view ? `./?view=${view}` : './';
const navigation = document.querySelectorAll('.nav a');
const titles = {
  university: '大学城评价',
  regions: '其他地区',
  packaged: '预包装食品',
  group: '群聊入口',
  today: '今天吃什么',
};

for (const link of navigation) {
  if (reviewId === null && link.getAttribute('href') === page) link.setAttribute('aria-current', 'page');
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('请求失败');
  return response.json();
}

async function getReviews() {
  const reviews = await getJson('./reviews.json');
  return reviews
    .map((review) => review.ratingScale === MAX_RATING ? review : { ...review, rating: review.rating * 2, ratingScale: MAX_RATING })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

async function getRegionCatalog() {
  const [reviews, saved] = await Promise.all([getReviews(), getJson('./regions.json').catch(() => [])]);
  const regions = new Set([...saved.map(regionName), ...reviews.map((review) => review.region)]);
  regions.delete(UNIVERSITY);
  return { reviews, regions: [...regions].sort((a, b) => a.localeCompare(b, 'zh-CN')) };
}

function reviewLink(review, label, className) {
  const link = element('a', className, label);
  link.href = `./?review=${encodeURIComponent(review.id)}`;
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

function reviewCard(review, { preview = false, detail = false, fullText = detail } = {}) {
  const article = element('article', detail ? 'review detail' : 'review');
  const headline = element('div', 'review-head');
  const meta = element('div', 'review-location');
  const pin = element('span', 'pin');
  pin.setAttribute('aria-hidden', 'true');
  meta.append(pin, element('span', '', review.location));
  if (review.example) meta.append(element('span', 'sample', '示例评价'));
  headline.append(meta, element(detail ? 'h1' : 'h2', 'restaurant', review.restaurant));
  const copy = element('div', 'review-copy');
  copy.append(element('p', fullText ? 'full-text' : 'preview-text', review.body));
  if (!detail) copy.append(reviewLink(review, '查看完整评价', 'text-link'));
  if (!preview) {
    const image = element('img', 'post-image');
    const fallback = './assets/review-placeholder.png';
    const hasImage = /^\.\/assets\/reviews\/[a-f0-9]{64}\.webp$/.test(review.image ?? '');
    image.src = hasImage ? review.image : fallback;
    image.alt = hasImage ? `${review.restaurant}的评价配图` : '';
    image.loading = 'lazy';
    image.width = 960;
    image.height = 640;
    if (hasImage) image.addEventListener('error', () => { image.src = fallback; image.alt = ''; }, { once: true });
    article.append(image);
  }
  article.append(headline, ratingBox(review.rating), copy);
  return article;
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
        <p>记录黎安大学城周边的餐厅，分享平时吃到的好味道。</p>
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
    const [review] = await getReviews();
    if (review) latest.replaceChildren(reviewCard(review, { preview: true }));
    else notice(latest, '还没有发布评价。');
  } catch {
    notice(latest, '暂时无法读取评价，请刷新页面重试。');
  }
}

async function universityListings() {
  const section = subpage(titles[view], '黎安国际教育创新实验区附近的餐厅评价。');
  const results = element('div', 'review-list');
  section.append(results);
  notice(results, '正在加载评价…');
  try {
    const reviews = (await getReviews()).filter(({ region }) => region === UNIVERSITY);
    if (reviews.length) results.replaceChildren(...reviews.map((review) => reviewCard(review)));
    else notice(results, '这里还没有发布评价。');
  } catch {
    notice(results, '暂时无法读取评价，请刷新页面重试。');
  }
}

async function regionsPage() {
  const section = subpage(titles[view]);
  section.classList.add('regions-page');
  const loading = element('div');
  notice(loading, '正在加载地区…');
  section.append(loading);
  try {
    const browserModule = new URL('./region-browser.js', import.meta.url);
    browserModule.search = new URL(import.meta.url).search;
    const [{ mountRegionBrowser }, reviews, registered] = await Promise.all([
      import(browserModule.href), getReviews(), getJson('./regions.json').catch(() => []),
    ]);
    loading.remove();
    await mountRegionBrowser(section, {
      reviews, registered,
      renderPosts(container, title, entries) {
        const heading = element('h2', '', title);
        heading.tabIndex = -1;
        const posts = element('div', 'review-feed');
        if (entries.length) posts.append(...entries.map((review) => reviewCard(review, { fullText: true })));
        else notice(posts, '该地区还没有发布评价。');
        container.replaceChildren(heading, posts);
      },
    });
  } catch {
    if (!loading.isConnected) section.append(loading);
    notice(loading, '暂时无法读取地区，请刷新页面重试。');
  }
}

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
    const link = element('a', 'text-link back-link', review.region === UNIVERSITY ? '返回大学城评价' : '返回其他地区');
    link.href = review.region === UNIVERSITY ? './?view=university' : './?view=regions';
    section.prepend(link);
    content.replaceChildren(reviewCard(review, { detail: true }));
  } catch {
    notice(content, '暂时无法读取评价，请刷新页面重试。');
  }
}

async function group() {
  const section = subpage(titles[view], '肥猪俱乐部 QQ 群');
  const card = element('div', 'group-card');
  section.append(card);
  notice(card, '正在加载 QQ 群二维码…');
  try {
    const { qr } = await getJson('./group.json');
    if (!qr) return notice(card, 'QQ 群二维码待添加。');
    const image = element('img', 'qr-image');
    image.src = qr;
    image.alt = '肥猪俱乐部 QQ 群二维码';
    card.replaceChildren(image, element('p', '', '打开 QQ 扫码入群。'));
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
      <div class="draw-fields">
        <label>地区<select name="region" disabled><option value="大学城">大学城</option></select></label>
        <label>随机方式<select name="mode">
          <option value="uniform">完全不加权</option>
          <option value="weak">按评分弱加权（50%）</option>
          <option value="strong">按评分强加权（100%）</option>
        </select></label>
      </div>
      <button class="primary-button" type="submit" disabled><span class="dice" aria-hidden="true"></span><span>抽取</span></button>
    </form>
    <div class="draw-result" aria-live="polite" aria-atomic="true"></div>`;
  const form = panel.querySelector('form');
  const { region, mode } = form.elements;
  const button = form.querySelector('button');
  const buttonLabel = button.lastElementChild;
  const result = panel.querySelector('.draw-result');
  try {
    const { reviews, regions } = await getRegionCatalog();
    for (const area of regions) region.add(new Option(area, area));
    region.disabled = false;
    const refresh = () => {
      const available = getRestaurants(reviews, region.value).length;
      result.replaceChildren();
      button.disabled = !available;
      buttonLabel.textContent = '抽取';
      if (!available) result.append(element('p', 'draw-empty', '该地区还没有可抽取的餐厅。'));
    };
    form.addEventListener('change', refresh);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const picked = drawRestaurant(getRestaurants(reviews, region.value), mode.value);
      if (!picked) return;
      const card = element('div', 'result-card');
      const meta = element('p', 'result-meta', picked.review.location);
      if (picked.review.example) meta.append(element('span', 'sample', '示例评价'));
      card.append(meta, element('h2', '', picked.review.restaurant), ratingBox(picked.rating), reviewLink(picked.review, '查看评价', 'text-link'));
      result.replaceChildren(card);
      buttonLabel.textContent = '再抽一次';
      celebrate();
    });
    refresh();
  } catch {
    result.append(element('p', 'draw-empty', '暂时无法读取餐厅，请刷新页面重试。'));
  }
}

if (reviewId !== null) detail();
else if (view === 'university') universityListings();
else if (view === 'regions') regionsPage();
else if (view === 'packaged') notice(subpage(titles[view]).appendChild(element('div')), '食品分类与评价待添加。');
else if (view === 'group') group();
else if (view === 'today') today();
else home();
