import { categories, delivery, dining, distinctStores, filterKey, group, matching, navigation, openReview, regionNames, reviews, themeKey } from '../../shared/model.js';
import { drawRestaurant, getRestaurants, UNIVERSITY } from '../../shared/draw.js';
import { categoryOptions } from '../../shared/packaged-catalog.js';
import { prepareSubmission, submissionKinds } from '../../shared/submissions.js';

const roots = categories.filter((item) => !item.parent);
const kinds = Object.keys(submissionKinds);
const foodSections = categoryOptions(categories);
const modes = ['uniform', 'weak', 'strong'];
const modeNames = ['完全不加权', '按评分弱加权（50%）', '按评分强加权（100%）'];
const views = new Set(['home', 'university', 'packaged', 'delivery', 'group', 'today', 'submit']);
const particles = Array.from({ length: 20 }, (_, i) => ({ id: i, x: (i * 41) % 100, delay: (i * 39) % 490, color: ['#ef9872','#eab95c','#83a97d','#a88ebc'][i % 4] }));

Page({
  data: {
    view: 'home', navigation, latest: reviews[0] || null, dark: false, query: '', groupOnly: false,
    items: [], roots, children: [], category: '', categoryRoot: '', categoryName: '', group,
    deliveryStores: distinctStores(delivery), regionNames, drawRegion: 0, modeNames, drawMode: 0, result: null,
    drawEmpty: !getRestaurants(dining, regionNames[0]).length,
    confetti: [], kinds: kinds.map((kind) => submissionKinds[kind]), kindIndex: 0, kind: kinds[0],
    submissionRegion: 0, foodSections, submissionCategory: 0, submissionError: '', handoff: null,
  },

  onLoad(options = {}) {
    this.setData({ dark: wx.getStorageSync(themeKey) === 'dark', groupOnly: !!wx.getStorageSync(filterKey) });
    this.show(options.view === 'regions' ? 'home' : options.view, options.category);
    this.initialRoute = options;
  },

  onReady() {
    const { review, view } = this.initialRoute;
    if (review) openReview(review);
    else if (view === 'regions') wx.navigateTo({ url: '/atlas/index' });
  },

  onShow() {
    this.setData({ dark: wx.getStorageSync(themeKey) === 'dark', groupOnly: !!wx.getStorageSync(filterKey) });
    this.filterPosts();
  },
  onUnload() { clearTimeout(this.ribbonTimer); },

  show(view, category) {
    const next = views.has(view) ? view : 'home';
    this.setData({ view: next, query: '', handoff: null, submissionError: '' });
    if (next === 'packaged') this.chooseCategory(category || roots[0]?.id);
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
  queryInput(event) { this.setData({ query: event.detail.value }); this.filterPosts(); },

  changeFilter(event) {
    const groupOnly = event.detail.value.length > 0;
    wx.setStorageSync(filterKey, groupOnly);
    this.setData({ groupOnly });
    this.filterPosts();
  },

  filterPosts() {
    const { view, category, query, groupOnly } = this.data;
    let list = [];
    if (view === 'university') list = dining.filter(({ region }) => region === UNIVERSITY);
    if (view === 'delivery') list = delivery;
    if (view === 'packaged') {
      const keys = new Set([category, ...categories.filter(({ parent }) => parent === category).map(({ id }) => id)]);
      list = reviews.filter((review) => keys.has(review.category));
    }
    this.setData({ items: matching(list, query, groupOnly) });
  },

  viewReview(event) { openReview(event.currentTarget.dataset.id); },
  showGroup() { wx.previewImage({ urls: ['/assets/group-full.jpg'] }); },
  copyGroup() { wx.setClipboardData({ data: group.number }); },

  changeDraw(event) {
    const name = event.currentTarget.dataset.key;
    const value = Number(event.detail.value);
    const region = regionNames[name === 'drawRegion' ? value : this.data.drawRegion];
    clearTimeout(this.ribbonTimer);
    this.setData({ [name]: value, result: null, drawEmpty: !getRestaurants(dining, region).length, confetti: [] });
  },

  draw() {
    const result = drawRestaurant(getRestaurants(dining, regionNames[this.data.drawRegion]), modes[this.data.drawMode]);
    clearTimeout(this.ribbonTimer);
    this.setData({ result: result ? { ...result.review, score: result.rating.toFixed(1) } : null,
      drawEmpty: !result, confetti: [] }, () => {
      if (!result) return;
      this.setData({ confetti: particles });
      this.ribbonTimer = setTimeout(() => this.setData({ confetti: [] }), 1600);
    });
  },

  changeKind(event) {
    const kindIndex = Number(event.detail.value);
    this.setData({ kindIndex, kind: kinds[kindIndex], handoff: null, submissionError: '' });
  },

  changeSubmission(event) {
    this.setData({ [event.currentTarget.dataset.key]: Number(event.detail.value), handoff: null });
  },

  submitReview(event) {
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
    const query = view === 'packaged' ? `&category=${encodeURIComponent(category)}` : '';
    return { title: '肥猪俱乐部', path: `/pages/home/index?view=${view}${query}` };
  },
});
