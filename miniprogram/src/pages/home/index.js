import { categories, delivery, dining, distinctStores, filterKey, group, markSaved, navigation, openReview, regionNames, reviews, syncWishes, themeKey, toggleWish, wishlist } from '../../shared/model.js';
import { matching, sortOptions } from '../../shared/review-list.js';
import { accountLabel } from '../../shared/account.js';
import { drawHint, drawRestaurant, getRestaurants, UNIVERSITY } from '../../shared/draw.js';
import { categoryOptions } from '../../shared/packaged-catalog.js';
import { draftKey, prepareSubmission, submissionDraft, submissionKinds } from '../../shared/submissions.js';

const roots = categories.filter((item) => !item.parent);
const kinds = Object.keys(submissionKinds);
const foodSections = categoryOptions(categories);
const draftNotice = '草稿自动保存在本机，提交后可手动清空。';
const blankFields = { rating: '', restaurant: '', location: '', body: '' };
const modes = ['uniform', 'weak', 'strong'];
const modeNames = ['完全不加权', '按评分弱加权（50%）', '按评分强加权（100%）'];
const views = new Set(['home', 'university', 'packaged', 'delivery', 'group', 'today', 'submit', 'search', 'saved']);
const particles = Array.from({ length: 20 }, (_, i) => ({ id: i, x: (i * 41) % 100, delay: (i * 39) % 490, color: ['#ef9872','#eab95c','#83a97d','#a88ebc'][i % 4] }));

Page({
  data: {
    view: 'home', navigation, latest: reviews[0] || null, dark: false, query: '', groupOnly: false,
    homeQuery: '', savedCount: 0, savedOnly: false,
    items: [], roots, children: [], category: '', categoryRoot: '', categoryName: '', group,
    deliveryStores: distinctStores(delivery), regionNames, drawRegion: 0, modeNames, drawMode: 0, result: null,
    sortOptions, sortBy: 0, ascending: false,
    drawDelivery: false, includeExamples: false, drawEmpty: true, drawStatus: '',
    confetti: [], kinds: kinds.map((kind) => submissionKinds[kind]), kindIndex: 0, kind: kinds[0],
    submissionRegion: 0, foodSections, submissionCategory: 0, submissionError: '', handoff: null,
    draftText: { ...blankFields }, hasDraft: false, draftNotice,
  },

  onLoad(options = {}) {
    this.setData({ dark: wx.getStorageSync(themeKey) === 'dark', groupOnly: !!wx.getStorageSync(filterKey) });
    this.restoreDraft();
    this.show(options.view === 'regions' ? 'home' : options.view, options.category);
    this.initialRoute = options;
  },

  onReady() {
    const { review, view } = this.initialRoute;
    if (review) openReview(review);
    else if (view === 'regions') wx.navigateTo({ url: '/atlas/index' });
  },

  onShow() {
    const groupOnly = !!wx.getStorageSync(filterKey);
    const changed = groupOnly !== this.data.groupOnly;
    this.setData({ dark: wx.getStorageSync(themeKey) === 'dark', groupOnly, account: accountLabel() });
    if (changed && this.data.view === 'today') this.refreshDraw();
    syncWishes();
    this.refreshWishes();
  },
  onHide() { this.flushDraft(); },
  onUnload() { this.flushDraft(); clearTimeout(this.ribbonTimer); },

  show(view, category, query = '') {
    this.flushDraft();
    const next = views.has(view) ? view : 'home';
    this.setData({ view: next, query, handoff: null, submissionError: '' });
    if (next === 'packaged') this.chooseCategory(category || roots[0]?.id);
    else if (next === 'today') this.refreshDraw();
    else this.filterPosts();
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  switchView(event) {
    const view = event.currentTarget.dataset.view;
    if (view === 'regions') wx.navigateTo({ url: '/atlas/index' });
    else this.show(view);
  },

  toggleTheme() {
    const dark = !this.data.dark;
    wx.setStorageSync(themeKey, dark ? 'dark' : 'light');
    this.setData({ dark });
  },

  chooseCategory(id) {
    const category = categories.find((item) => item.id === id) || roots[0];
    if (!category) return;
    const root = roots.find((item) => item.id === (category.parent || category.id));
    const children = categories.filter((item) => item.parent === root.id);
    this.setData({ category: category.id, categoryRoot: root.id, categoryName: category.name,
      children: children.length ? [{ id: root.id, name: `全部${root.name}` }, ...children] : [], query: '' });
    this.filterPosts();
  },

  categoryTap(event) { this.chooseCategory(event.currentTarget.dataset.id); },
  homeInput(event) { this.setData({ homeQuery: event.detail.value }); },
  searchAll() { this.show('search', null, this.data.homeQuery); },
  queryInput(event) { this.setData({ query: event.detail.value }); this.filterPosts(); },
  clearFilters() {
    wx.setStorageSync(filterKey, false);
    this.setData({ query: '', groupOnly: false });
    this.filterPosts();
  },

  toggleWish(event) {
    toggleWish(event.currentTarget.dataset.id);
    this.refreshWishes();
  },

  refreshWishes() {
    const { view, savedOnly, result } = this.data;
    this.setData({ latest: markSaved(reviews[0]), savedCount: reviews.filter((item) => wishlist.ids.has(item.id)).length });
    if (view === 'today') {
      if (savedOnly && this.drawWishes !== wishlist.ids) this.refreshDraw();
      else this.setData({ result: markSaved(result) });
    } else this.filterPosts();
  },

  changeFilter(event) {
    const groupOnly = event.detail.value.length > 0;
    wx.setStorageSync(filterKey, groupOnly);
    this.setData({ groupOnly });
    if (this.data.view === 'today') this.refreshDraw();
    else this.filterPosts();
  },

  sort(event) { this.setData({ sortBy: Number(event.detail.value) }); this.filterPosts(); },
  direction() { this.setData({ ascending: !this.data.ascending }); this.filterPosts(); },

  filterPosts() {
    const { view, category, query, groupOnly, sortBy, ascending } = this.data;
    let list = [];
    if (view === 'search') list = reviews;
    if (view === 'saved') list = reviews.filter((review) => wishlist.ids.has(review.id));
    if (view === 'university') list = dining.filter(({ region }) => region === UNIVERSITY);
    if (view === 'delivery') list = delivery;
    if (view === 'packaged') {
      const keys = new Set([category, ...categories.filter(({ parent }) => parent === category).map(({ id }) => id)]);
      list = reviews.filter((review) => keys.has(review.category));
    }
    this.setData({ items: matching(list, query, groupOnly, sortOptions[sortBy].key, ascending).map(markSaved) });
  },

  viewReview(event) { openReview(event.currentTarget.dataset.id); },
  showGroup() { wx.previewImage({ urls: ['/assets/group-full.jpg'] }); },
  copyGroup() { wx.setClipboardData({ data: group.number }); },

  changeDraw(event) {
    const name = event.currentTarget.dataset.key;
    this.setData({ [name]: ['includeExamples', 'savedOnly'].includes(name) ? event.detail.value.length > 0 : Number(event.detail.value) });
    this.refreshDraw();
  },

  chooseScope(event) {
    const drawDelivery = event.currentTarget.dataset.scope === 'delivery';
    if (drawDelivery === this.data.drawDelivery) return;
    this.setData({ drawDelivery });
    this.refreshDraw();
  },

  refreshDraw() {
    const { drawRegion, drawDelivery, groupOnly, includeExamples, savedOnly } = this.data;
    const options = { delivery: drawDelivery, groupOnly, includeExamples, savedIds: savedOnly ? wishlist.ids : undefined };
    this.drawWishes = wishlist.ids;
    this.pool = getRestaurants(reviews, regionNames[drawRegion], options);
    clearTimeout(this.ribbonTimer);
    this.setData({ result: null, drawEmpty: !this.pool.length, drawStatus: drawHint(this.pool.length, options), confetti: [] });
  },

  draw() {
    const result = drawRestaurant(this.pool, modes[this.data.drawMode]);
    clearTimeout(this.ribbonTimer);
    this.setData({ result: result ? { ...markSaved(result.review), count: result.count, score: result.rating.toFixed(1) } : null,
      drawEmpty: !result, confetti: [] }, () => {
      if (!result) return;
      this.setData({ confetti: particles });
      this.ribbonTimer = setTimeout(() => this.setData({ confetti: [] }), 1600);
    });
  },

  changeKind(event) {
    const kindIndex = Number(event.detail.value);
    this.setData({ kindIndex, kind: kinds[kindIndex] });
    this.draftChanged();
  },

  changeSubmission(event) {
    this.setData({ [event.currentTarget.dataset.key]: Number(event.detail.value) });
    this.draftChanged();
  },

  editText(event) {
    this.setData({ [`draftText.${event.currentTarget.dataset.key}`]: event.detail.value });
    this.draftChanged();
  },

  restoreDraft() {
    try {
      const draft = submissionDraft(wx.getStorageSync(draftKey));
      if (!draft) return;
      // Explicit fields avoid a missing SWC object-rest helper when WeChat loads pages on demand.
      const { kind, region, category, rating, restaurant, location, body } = draft;
      const draftText = { rating, restaurant, location, body };
      const submissionRegion = regionNames.indexOf(region);
      const submissionCategory = foodSections.findIndex((item) => item.id === category);
      const missing = kind === 'packaged' ? submissionCategory < 0 : kind !== 'delivery' && submissionRegion < 0;
      this.setData({ kind, kindIndex: kinds.indexOf(kind), submissionRegion, submissionCategory,
        draftText, hasDraft: true, draftNotice: missing ? '已恢复草稿，请重新选择地区或栏目。' : '已恢复本机草稿，提交后可手动清空。' });
    } catch { this.setData({ draftNotice: '无法读取本机草稿，请保留原稿。' }); }
  },

  draftChanged() {
    this.setData({ handoff: null, submissionError: '' });
    clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.flushDraft(), 250);
  },

  flushDraft() {
    if (this.draftTimer == null) return;
    clearTimeout(this.draftTimer);
    this.draftTimer = null;
    const { kind, submissionRegion, submissionCategory, draftText } = this.data;
    const draft = submissionDraft({ ...draftText, kind, region: regionNames[submissionRegion], category: foodSections[submissionCategory]?.id });
    this.setData({ hasDraft: !!draft });
    try {
      if (draft) wx.setStorageSync(draftKey, draft);
      else wx.removeStorageSync(draftKey);
      this.setData({ draftNotice: draft ? '草稿已保存到本机，提交后可手动清空。' : draftNotice });
    } catch { this.setData({ draftNotice: '本机存储不可用，草稿未能同步，请保留原稿。' }); }
  },

  clearDraft() {
    wx.showModal({ title: '清空本机投稿草稿？', content: '已提交到 GitHub 的内容不受影响。', confirmText: '清空',
      success: ({ confirm }) => {
        if (!confirm) return;
        this.setData({ draftText: { ...blankFields }, kind: kinds[0], kindIndex: 0, submissionRegion: 0, submissionCategory: 0 });
        this.draftChanged();
        this.flushDraft();
      } });
  },

  submitReview(event) {
    this.flushDraft();
    const { kind, submissionRegion, submissionCategory } = this.data;
    try {
      const prepared = prepareSubmission({ ...event.detail.value, kind, region: regionNames[submissionRegion],
        category: foodSections[submissionCategory]?.id || '' });
      this.setData({ submissionError: '', handoff: { url: prepared.url || prepared.blankUrl,
        body: prepared.url ? '' : prepared.body } });
    } catch (error) { this.setData({ handoff: null, submissionError: error.message }); }
  },

  copySubmission(event) {
    const text = this.data.handoff?.[event.currentTarget.dataset.key];
    if (text) wx.setClipboardData({ data: text });
  },

  onShareAppMessage() {
    const { view, category } = this.data;
    if (view === 'saved') return { title: '肥猪俱乐部', path: '/pages/home/index' };
    const query = view === 'packaged' ? `&category=${encodeURIComponent(category)}` : '';
    return { title: '肥猪俱乐部', path: `/pages/home/index?view=${view}${query}` };
  },
});
