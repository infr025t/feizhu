import { categoriesPath, githubSession } from './github.js?v=3';
import { compressPicture, deleteReview, placeFor, ratingOutOfTen, regionNames, reviewBody, reviewFields, updateRegion, updateReview } from './data.js?v=5';
import { addCategory, categoryOptions } from '../packaged-catalog.js?v=2';
import { diningService, diningServiceLabels } from '../dining-service.js?v=20261211-1';

const $ = (id) => document.getElementById(id);
const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeZone: 'Asia/Shanghai' });
const verifyForm = $('verify-form');
const reviewForm = $('review-form');
const regionForm = $('region-form');
const categoryForm = $('category-form');
const places = regionForm.elements;
const search = $('search');
let session;
let state;
let draft;
let categoryDraftId;
let deleting;
let countries;
let cities = [];
let atlasRequest = 0;
let stateVersion = 0;

function node(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function options(select, items, placeholder) {
  select.replaceChildren(new Option(placeholder, ''), ...items.map(({ id, name }) => new Option(name, id)));
}

function sortPlaces(items) {
  return [...items].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
}

function key(value) {
  return (value ?? '').trim().normalize('NFKC').toLowerCase();
}

function card(review, categoryLabel) {
  const item = node('li', '', 'record');
  const top = node('div', '', 'card-top');
  top.append(node('h3', review.restaurant), node('span', `${ratingOutOfTen(review).toFixed(1)} / 10`, 'rating'));
  const published = new Date(review.createdAt);
  const service = diningService(review);
  const scope = service === 'delivery' ? '大学城外卖' : categoryLabel ?? review.region;
  const detail = [scope, review.location, Number.isNaN(published.valueOf()) ? '' : date.format(published), review.example ? '示例' : ''];
  const actions = node('div', '', 'card-actions');
  const edit = node('button', '编辑', 'flat');
  const remove = node('button', '删除', 'quiet-danger');
  edit.type = remove.type = 'button';
  edit.setAttribute('aria-label', `编辑 ${review.restaurant}`);
  remove.setAttribute('aria-label', `删除 ${review.restaurant}`);
  edit.addEventListener('click', () => openReview(review));
  remove.addEventListener('click', () => {
    deleting = review;
    $('delete-message').textContent = `确定删除「${review.restaurant}」的这篇评价？`;
    $('delete-error').textContent = '';
    $('delete-editor').showModal();
  });
  actions.append(edit, remove);
  if (review.groupManaged === true) item.append(node('span', '群管理编写', 'managed-badge'));
  if (service) item.append(node('span', diningServiceLabels[service], 'delivery-badge'));
  item.append(top, node('p', detail.filter(Boolean).join(' · '), 'meta'), actions);
  return item;
}

function render(message) {
  const query = key(search.value);
  const labels = new Map(categoryOptions(state.categories).map(({ id, name }) => [id, name]));
  const matching = state.reviews.filter((review) => [review.restaurant, review.location, review.region, labels.get(review.category), diningServiceLabels[diningService(review)]]
    .some((value) => key(value).includes(query)));
  matching.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  $('records').replaceChildren(...(matching.length ? matching.map((review) => card(review, labels.get(review.category))) : [node('li', query ? '没有符合搜索条件的评价。' : '还没有评价。', 'empty')]));
  $('list-status').textContent = message ?? `显示 ${matching.length} 条，共 ${state.reviews.length} 条评价`;
}

verifyForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = verifyForm.querySelector('button');
  const input = $('credential');
  const message = $('verify-status');
  if (!/^(?:github_pat_|ghp_)[A-Za-z0-9_]+$/.test(input.value.trim())) {
    message.textContent = '请输入在 GitHub 创建的个人访问令牌。';
    return;
  }
  const candidate = githubSession(input.value.trim());
  input.value = '';
  input.disabled = button.disabled = true;
  button.textContent = '正在验证并读取评价…';
  message.textContent = '';
  try {
    const login = await candidate.verify();
    state = await candidate.refresh();
    session = candidate;
    $('account').textContent = `GitHub @${login}`;
    $('gate').hidden = true;
    $('manager').hidden = false;
    render();
    $('new-review').focus();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    input.disabled = button.disabled = false;
    button.textContent = '验证并进入';
  }
});

$('logout').addEventListener('click', () => {
  session = state = draft = deleting = undefined;
  $('account').textContent = '';
  $('records').replaceChildren();
  $('commit-link').hidden = true;
  search.value = '';
  reviewForm.reset();
  regionForm.reset();
  categoryForm.reset();
  $('manager').hidden = true;
  $('gate').hidden = false;
  $('credential').focus();
});

$('reload').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const client = session;
  const version = stateVersion;
  button.disabled = true;
  $('list-status').textContent = '正在读取 GitHub 上的最新评价…';
  try {
    const latest = await client.refresh();
    if (session !== client || version !== stateVersion) return;
    state = latest;
    render();
  } catch (error) {
    if (session === client && version === stateVersion) $('list-status').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
search.addEventListener('input', () => render());

function openReview(review) {
  draft = review ? { previous: review, id: review.id, createdAt: review.createdAt } : { id: crypto.randomUUID(), createdAt: new Date().toISOString() };
  reviewForm.reset();
  $('review-error').textContent = '';
  $('review-title').textContent = review ? '编辑评价' : '新增评价';
  $('remove-image').hidden = !review?.image && !review?.images?.length;
  const { elements } = reviewForm;
  options(elements.region, regionNames(state).map((name) => ({ id: name, name })), '请选择地区');
  options(elements.category, categoryOptions(state.categories), '请选择食品栏目');
  if (review) {
    for (const key of ['restaurant', 'location', 'region']) elements[key].value = review[key];
    elements.body.value = reviewBody(review);
    elements.rating.value = ratingOutOfTen(review);
    elements.example.checked = review.example === true;
    elements.kind.value = diningService(review) ?? 'packaged';
    elements.category.value = review.category ?? '';
    elements.groupManaged.checked = review.groupManaged === true;
  }
  updateReviewKind();
  $('review-editor').showModal();
}
$('new-review').addEventListener('click', () => openReview());

function showField(row, visible) {
  row.hidden = !visible;
  const control = row.querySelector('input, select');
  control.disabled = !visible;
  control.required = visible;
}

function updateReviewKind() {
  const kind = reviewForm.elements.kind.value;
  const packaged = kind === 'packaged';
  const dining = kind === 'dining' || kind === 'both';
  showField($('review-region'), dining);
  showField($('review-category'), packaged);
  $('review-name-label').textContent = packaged ? '食品名称' : dining ? '餐厅名称' : '店铺名称';
  $('review-location-label').textContent = packaged ? '购买地点或渠道（选填）' : dining ? '显示地点' : '配送范围或下单方式（选填）';
  reviewForm.elements.location.placeholder = packaged ? '例如 某超市' : '例如 陵水 · 黎安大学城';
  reviewForm.elements.location.required = dining;
}

reviewForm.elements.kind.addEventListener('change', updateReviewKind);
$('new-category').addEventListener('click', () => {
  categoryDraftId = crypto.randomUUID();
  categoryForm.reset();
  options(categoryForm.elements.parent, state.categories.filter(({ parent }) => !parent), '作为一级栏目');
  $('category-error').textContent = '';
  $('category-editor').showModal();
});

function showCityFields() {
  places.zone.value = '';
  showField($('zone'), places.city.value === 'lingshui');
  for (const row of regionForm.querySelectorAll('.custom')) showField(row, places.city.value === 'custom');
}

function listCities() {
  const matching = cities.filter(({ division }) => division === places.division.value);
  options(places.city, [...sortPlaces(matching), { id: 'custom', name: '手动填写城市' }], '请选择城市');
  showCityFields();
}

async function mapData(file) {
  const response = await fetch(`../map/${file}.json`);
  if (!response.ok) throw new Error('暂时无法读取地图数据。');
  return response.json();
}

async function loadCities() {
  const request = ++atlasRequest;
  const country = places.country.value;
  cities = [];
  options(places.division, [], '请选择省级行政区');
  showField($('province'), false);
  options(places.city, [], country ? '正在读取城市…' : '请先选择国家或地区');
  places.city.disabled = true;
  showCityFields();
  $('region-error').textContent = '';
  if (!country) return;
  try {
    const atlas = await mapData(country);
    if (request !== atlasRequest) return;
    cities = atlas.cities;
    if (atlas.divisions.length) {
      options(places.division, sortPlaces(atlas.divisions), '未选省级行政区');
      showField($('province'), true);
      places.division.required = country === 'CHN';
    }
    listCities();
    places.city.disabled = false;
  } catch {
    if (request === atlasRequest) $('region-error').textContent = '暂时无法读取城市，请重新选择国家或地区。';
  }
}

$('new-region').addEventListener('click', async () => {
  regionForm.reset();
  places.country.value = '';
  loadCities();
  $('region-editor').showModal();
  if (countries) return;
  try {
    countries = sortPlaces((await mapData('world')).filter(({ continent }) => continent !== 'AN'));
    options(places.country, countries, '请选择国家或地区');
  } catch {
    $('region-error').textContent = '暂时无法读取地图，请关闭后重试。';
  }
});
places.country.addEventListener('change', loadCities);
places.division.addEventListener('change', listCities);
places.city.addEventListener('change', showCityFields);

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => {
    if (dialog.querySelector('[type="submit"]').disabled) event.preventDefault();
  });
}

async function submit(event, errorMessage, successMessage, operation) {
  event.preventDefault();
  const form = event.currentTarget;
  const fields = form.querySelector('.fields');
  const buttons = form.querySelectorAll('button');
  const save = form.querySelector('[type="submit"]');
  if (save.disabled) return;
  const label = save.textContent;
  save.textContent = '正在提交到 GitHub…';
  buttons.forEach((button) => { button.disabled = true; });
  if (fields) fields.inert = true;
  errorMessage.textContent = '';
  stateVersion += 1;
  try {
    state = await operation();
    const commit = $('commit-link');
    commit.hidden = !state.published;
    if (state.published) commit.href = `https://github.com/infr025t/feizhu/commit/${state.published}`;
    form.closest('dialog').close();
    render(state.published ? successMessage : '仓库已是最新内容，无需重复提交。');
    $('reload').focus();
  } catch (error) {
    render();
    errorMessage.textContent = error.message || '暂时无法提交，请稍后重试。';
  } finally {
    if (fields) fields.inert = false;
    buttons.forEach((button) => { button.disabled = false; });
    save.textContent = label;
  }
}

reviewForm.addEventListener('submit', (event) => submit(event, $('review-error'), '评价已提交，等待公开网页更新。', async () => {
  const selected = new Map();
  for (const file of reviewForm.elements.image.files) {
    const photo = await compressPicture(file);
    selected.set(photo.path, photo);
  }
  const photos = [...selected.values()];
  const review = reviewFields(reviewForm, photos, draft);
  return session.publish(draft.previous ? 'Update restaurant review' : 'Add restaurant review', (current) => updateReview(current, review, draft.previous, photos));
}));

regionForm.addEventListener('submit', (event) => submit(event, $('region-error'), '地区已提交，等待公开网页更新。', async () => {
  const region = await placeFor(regionForm, cities);
  return session.publish('Add review region', (current) => updateRegion(current, region));
}));

categoryForm.addEventListener('submit', (event) => submit(event, $('category-error'), '食品栏目已提交，等待公开网页更新。', () => {
  const input = Object.fromEntries(new FormData(categoryForm));
  return session.publish('Add packaged food category', (current) => {
    const data = addCategory(current.categories, input, categoryDraftId);
    return data && { path: categoriesPath, data };
  });
}));

$('delete-form').addEventListener('submit', (event) => submit(event, $('delete-error'), '评价已删除，等待公开网页更新。', () => (
  session.publish('Delete restaurant review', (current) => deleteReview(current, deleting))
)));

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
