import { githubSession } from './github.js?v=6';
import { checkGroupDuplicate, compressPicture, decideSubmission, deleteReview, placeFor, ratingOutOfTen, regionNames, reviewBody, reviewFields, updateRegion, updateReview } from './data.js?v=8';
import { categoriesPath, decisionsPath, reviewRepository, reviewStoreURL } from '../review-store.js?v=1';
import { addCategory, categoryOptions } from '../packaged-catalog.js?v=2';
import { diningService, diningServiceLabels } from '../dining-service.js?v=20261211-1';
import { reviewImagePaths } from '../review-photos.js?v=20261211-3';
import { listSubmissions, submissionKinds } from '../submissions.js?v=20261215-3';
import { parseGroupSubmission } from '../group-submission.js?v=20261215-3';
import { matching, withCategories } from '../review-list.js?v=20261215-1';

const $ = (id) => document.getElementById(id);
const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeZone: 'Asia/Shanghai' });
const verifyForm = $('verify-form');
const reviewForm = $('review-form');
const regionForm = $('region-form');
const categoryForm = $('category-form');
const places = regionForm.elements;
const search = $('search');
const inbox = $('inbox');
let session;
let state;
let draft;
let categoryDraftId;
let deleting;
let countries;
let cities = [];
let atlasRequest = 0;
let stateVersion = 0;
let draftPhotos = [];
let checkingPhotos;
let submissions = [];
let inboxWarning = '';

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
  const query = search.value.trim();
  const results = matching(withCategories(state.reviews, state.categories), query, false);
  // Only original records can be passed to the editor and its conflict check.
  const originals = new Map(state.reviews.map((review) => [review.id, review]));
  $('records').replaceChildren(...(results.length ? results.map((review) => card(originals.get(review.id), review.categoryLabel)) : [node('li', query ? '没有符合搜索条件的评价。' : '还没有评价。', 'empty')]));
  $('list-status').textContent = message ?? `显示 ${results.length} 条，共 ${state.reviews.length} 条评价`;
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

function photoStatus() {
  const pending = draftPhotos.filter((photo) => photo.file).length;
  $('photo-count').textContent = pending ? `已选 ${draftPhotos.length} 张，正处理 ${pending} 张`
    : draftPhotos.length ? `已选 ${draftPhotos.length} 张，可继续添加` : '图片选填，可多选';
}

function renderPhotoPreviews() {
  const list = $('photo-previews');
  photoStatus();
  list.hidden = draftPhotos.length === 0;
  list.replaceChildren(...draftPhotos.map((photo, index) => {
    const item = node('li', '');
    const image = node('img', '');
    image.src = photo.url ?? reviewStoreURL(photo.path);
    image.alt = `配图 ${index + 1}`;
    item.append(image);
    if (index === 0) {
      const cover = node('span', '当前封面', 'cover-label');
      cover.tabIndex = -1;
      item.append(cover);
    } else {
      const cover = node('button', '设为封面', 'flat');
      cover.type = 'button';
      cover.setAttribute('aria-label', `将第 ${index + 1} 张设为封面`);
      cover.addEventListener('click', () => {
        draftPhotos.splice(index, 1);
        draftPhotos.unshift(photo);
        renderPhotoPreviews();
        list.querySelector('.cover-label').focus();
      });
      item.append(cover);
    }
    if (draftPhotos.length > 1) {
      const order = node('div', '', 'photo-order');
      for (const [delta, label] of [[-1, '前移'], [1, '后移']]) {
        const target = index + delta;
        if (!draftPhotos[target]) continue;
        const move = node('button', label, 'flat');
        move.type = 'button';
        move.setAttribute('aria-label', `将第 ${index + 1} 张${label}`);
        move.addEventListener('click', () => {
          draftPhotos.splice(index, 1);
          draftPhotos.splice(target, 0, photo);
          renderPhotoPreviews();
          const moved = list.children[target];
          (moved.querySelector(`[aria-label$="${label}"]`) ?? moved.querySelector('.photo-order button')).focus();
          moved.scrollIntoView({ block: 'nearest' });
        });
        order.append(move);
      }
      item.append(order);
    }
    const remove = node('button', `移除第 ${index + 1} 张`, 'quiet-danger remove-photo');
    remove.type = 'button';
    remove.addEventListener('click', () => {
      if (photo.url) URL.revokeObjectURL(photo.url);
      draftPhotos.splice(draftPhotos.indexOf(photo), 1);
      renderPhotoPreviews();
      (list.querySelectorAll('.remove-photo')[index] ?? $('add-photos')).focus();
    });
    item.append(remove);
    return item;
  }));
}

function resetPhotos(review) {
  for (const photo of draftPhotos) if (photo.url) URL.revokeObjectURL(photo.url);
  $('photo-warning').textContent = '';
  reviewForm.querySelector('[type="submit"]').disabled = false;
  draftPhotos = reviewImagePaths(review).map((path) => ({ path }));
  renderPhotoPreviews();
}

function choosePhotos() {
  reviewForm.elements.image.click();
}
$('add-photos').addEventListener('click', choosePhotos);

// The editor replaces the array when it closes. Never attach a late result to a new draft.
async function preparePhotos(batch) {
  if (checkingPhotos === batch) return;
  checkingPhotos = batch;
  const save = reviewForm.querySelector('[type="submit"]');
  save.disabled = true;
  $('photo-warning').textContent = '';
  try {
    while (draftPhotos === batch) {
      const photo = batch.find((entry) => entry.file);
      if (!photo) break;
      const file = photo.file;
      try {
        if (file.type && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('请选择 JPG、PNG 或 WebP。');
        const upload = await compressPicture(file);
        if (batch !== draftPhotos || !batch.includes(photo)) continue;
        const path = './' + upload.path;
        if (batch.some((entry) => entry.path === path)) throw new Error('和已选图片重复。');
        photo.upload = upload;
        photo.path = path;
        delete photo.file;
        photoStatus();
      } catch (error) {
        if (batch !== draftPhotos || !batch.includes(photo)) continue;
        URL.revokeObjectURL(photo.url);
        batch.splice(batch.indexOf(photo), 1);
        $('photo-warning').textContent += `已跳过「${file.name}」。${error.message}\n`;
        renderPhotoPreviews();
      }
    }
  } finally {
    if (checkingPhotos === batch) checkingPhotos = undefined;
    if (draftPhotos === batch) save.disabled = false;
  }
}

reviewForm.elements.image.addEventListener('change', (event) => {
  const input = event.currentTarget;
  if (!input.files.length) return;
  const firstAdded = draftPhotos.length;
  for (const file of input.files) draftPhotos.push({ file, url: URL.createObjectURL(file) });
  input.value = '';
  renderPhotoPreviews();
  $('photo-previews').children[firstAdded].scrollIntoView({ block: 'nearest' });
  preparePhotos(draftPhotos);
});

function reviewSnapshot() {
  const fields = Array.from(reviewForm.elements)
    .filter(({ name }) => name && name !== 'image')
    .map((field) => field.type === 'checkbox' ? field.checked : field.value);
  return JSON.stringify([fields, draftPhotos.map((photo) => photo.url ?? photo.path)]);
}

function unsaved() {
  return $('review-editor').open && draft?.initial !== reviewSnapshot();
}

function warnBeforeLeaving(event) {
  if (unsaved()) {
    event.preventDefault();
    event.returnValue = true;
  }
}

$('review-editor').addEventListener('close', () => {
  window.removeEventListener('beforeunload', warnBeforeLeaving);
  resetPhotos();
});

function openReview(review, { submission, fromGroup = false } = {}) {
  const incoming = submission || fromGroup;
  draft = review && !incoming ? { previous: review, id: review.id, createdAt: review.createdAt }
    : { id: crypto.randomUUID(), createdAt: new Date().toISOString(), submission, fromGroup };
  reviewForm.reset();
  $('review-error').textContent = '';
  $('group-review-note').hidden = !fromGroup;
  $('review-title').textContent = fromGroup ? '审核群投稿' : submission ? '审核投稿' : review ? '编辑评价' : '新增评价';
  reviewForm.querySelector('[type="submit"]').textContent = incoming ? '通过审核并发布' : '保存并发布';
  resetPhotos(review);
  const { elements } = reviewForm;
  options(elements.region, regionNames(state).map((name) => ({ id: name, name })), '请选择地区');
  options(elements.category, categoryOptions(state.categories), '请选择食品栏目');
  if (review) {
    for (const key of ['restaurant', 'location', 'region']) elements[key].value = review[key];
    elements.body.value = reviewBody(review);
    elements.rating.value = ratingOutOfTen(review);
    elements.example.checked = review.example === true;
    elements.kind.value = review.kind ?? diningService(review) ?? 'packaged';
    elements.category.value = review.category ?? '';
    elements.groupManaged.checked = review.groupManaged === true;
  }
  updateReviewKind();
  draft.initial = reviewSnapshot();
  window.addEventListener('beforeunload', warnBeforeLeaving);
  $('review-editor').showModal();
  $('review-editor').scrollTop = 0;
}
$('new-review').addEventListener('click', () => openReview());

$('open-group-import').addEventListener('click', () => {
  $('group-error').textContent = '';
  $('group-import').showModal();
});
$('group-import').addEventListener('close', () => $('group-import-form').reset());
$('group-import-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!session || !state) return;
  try {
    const review = parseGroupSubmission($('group-text').value, state.categories);
    if (review.region && !regionNames(state).includes(review.region)) {
      throw new Error('该地区尚未收录，请核对地区名称或先新增地区。');
    }
    checkGroupDuplicate(state.reviews, review);
    $('group-import').close();
    openReview({ ...review, ratingScale: 10 }, { fromGroup: true });
  } catch (error) {
    $('group-error').textContent = error.message;
  }
});

function renderInbox(message) {
  const pending = submissions.filter(({ key }) => !state.decisions[key]);
  const status = message ?? (pending.length ? `${pending.length} 篇待审核` : inboxWarning ? '已读取的投稿中没有待审核稿件。' : '暂无待审核投稿。');
  $('inbox-status').textContent = [status, inboxWarning].filter(Boolean).join(' ');
  $('inbox-list').replaceChildren(...pending.map((submission) => {
    const { number, url, author, title, review } = submission;
    const item = node('li', '', 'record');
    const source = node('a', '查看原稿与附件');
    source.href = url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    const sender = submission.guest ? '网页访客代投' : author && `@${author}`;
    const meta = node('p', [sender, `#${number}`, review && submissionKinds[review.kind]].filter(Boolean).join(' · ') + ' · ', 'meta');
    meta.append(source);
    item.append(node('h3', review?.restaurant ?? title), meta);
    if (review) {
      const copy = node('details', '');
      copy.append(node('summary', `${review.rating.toFixed(1)} 分 · 阅读评价`), node('p', review.body, 'inbox-copy'));
      item.append(copy);
    }
    const actions = node('div', '', 'card-actions');
    const reject = node('button', '不采用', 'quiet-danger');
    const addPhotos = node('button', '添加图片', 'flat');
    const edit = node('button', review ? '编辑并审核' : '手动录入', 'primary');
    reject.type = addPhotos.type = edit.type = 'button';
    reject.addEventListener('click', () => rejectSubmission(submission));
    function editSubmission() {
      inbox.close();
      openReview(review ? { ...review, ratingScale: 10 } : undefined, { submission });
    }
    edit.addEventListener('click', editSubmission);
    addPhotos.addEventListener('click', () => {
      editSubmission();
      choosePhotos();
    });
    actions.append(reject, addPhotos, edit);
    item.append(actions);
    return item;
  }));
}

function lockInbox(locked) {
  inbox.querySelectorAll('button').forEach((button) => { button.disabled = locked; });
}

async function loadInbox() {
  const account = session;
  $('inbox-list').replaceChildren();
  $('inbox-status').textContent = '正在读取投稿…';
  lockInbox(true);
  try {
    const [latest, incoming] = await Promise.all([account.refresh(), listSubmissions()]);
    if (session !== account) return;
    state = latest;
    stateVersion += 1;
    submissions = incoming.entries;
    inboxWarning = incoming.warning;
    render();
    renderInbox();
  } catch (error) {
    $('inbox-status').textContent = error.message || '暂时无法读取投稿。';
  } finally { lockInbox(false); }
}

async function rejectSubmission(submission) {
  if (!window.confirm(`确定不采用「${submission.review?.restaurant ?? submission.title}」？这篇投稿将从待审核列表移除。`)) return;
  lockInbox(true);
  $('inbox-status').textContent = '正在保存审核结果…';
  stateVersion += 1;
  try {
    state = await session.publish('Decline review submission', (current) => ({
      path: decisionsPath,
      data: decideSubmission(current, submission, 'declined'),
    }));
    renderInbox(`投稿 #${submission.number} 已标为不采用。`);
  } catch (error) {
    $('inbox-status').textContent = error.message;
  } finally { lockInbox(false); }
}

$('open-inbox').addEventListener('click', () => { inbox.showModal(); loadInbox(); });
$('reload-inbox').addEventListener('click', loadInbox);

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
  function canClose() {
    if (dialog.querySelector('[data-close]').disabled) return false;
    return dialog !== $('review-editor') || !unsaved() || window.confirm('评价有未保存的修改，确定放弃文字和配图的改动？');
  }
  dialog.querySelector('[data-close]').addEventListener('click', () => { if (canClose()) dialog.close(); });
  dialog.addEventListener('cancel', (event) => {
    if (!canClose()) event.preventDefault();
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
    if (state.published) commit.href = `https://github.com/${reviewRepository}/commit/${state.published}`;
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
  const selected = draftPhotos.filter((photo) => photo.upload).map((photo) => photo.upload);
  const paths = draftPhotos.map((photo) => photo.path);
  const review = reviewFields(reviewForm, paths, draft);
  const message = draft.submission ? `Publish review submission ${draft.submission.repository}#${draft.submission.number}` : draft.previous ? 'Update restaurant review' : 'Add restaurant review';
  return session.publish(message, (current) => {
    if (draft.fromGroup) checkGroupDuplicate(current.reviews, review);
    const update = updateReview(current, review, draft.previous, selected);
    return draft.submission ? { ...update, decisions: decideSubmission(current, draft.submission, 'approved') } : update;
  });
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
