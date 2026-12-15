import { bindCanvas } from './canvas.js';
import { accountLabel } from '../shared/account.js';
import { geographicGroups, locate, postsAt } from './atlas-data.js';
import { distinctStores, filterKey, markSaved, navigation, openReview, syncWishes, themeKey, toggleWish } from '../shared/model.js';
import { matching, sortOptions } from '../shared/review-list.js';

const groups = geographicGroups();
const locations = new Map([...groups.places, ...groups.unplaced].map((place) => [place.id, place]));

Page({
  data: {
    view: 'regions', navigation, dark: false, mode: 'map', menu: false,
    domestic: groups.domestic.map(({ id, name, provinces }) => ({ id, name, provinces: provinces.map(({ id, name, locations }) => ({ id, name, locations })) })),
    foreign: groups.foreign, unplaced: groups.unplaced,
    trail: [], choices: [], leaf: null, mapCount: '', query: '', groupOnly: false, sortBy: 0, ascending: false, items: [],
    sortOptions,
  },

  onLoad() {
    this.trail = [];
    this.setData({ dark: wx.getStorageSync(themeKey) === 'dark', groupOnly: !!wx.getStorageSync(filterKey) });
    this.showMap();
  },
  onReady() { this.startCanvas(); },
  onShow() {
    syncWishes();
    const dark = wx.getStorageSync(themeKey) === 'dark';
    this.setData({ dark, groupOnly: !!wx.getStorageSync(filterKey), account: accountLabel() });
    if (this.data.mode === 'map') this.map?.show(this.scene, dark);
    this.filter();
  },
  onResize() { if (this.data.mode === 'map') this.startCanvas(); },
  onUnload() { this.map?.destroy(); },

  switchView(event) {
    const view = event.currentTarget.dataset.view;
    if (view !== 'regions') wx.reLaunch({ url: `/pages/home/index?view=${view}` });
  },

  toggleTheme() {
    const dark = !this.data.dark;
    wx.setStorageSync(themeKey, dark ? 'dark' : 'light');
    this.setData({ dark });
    if (this.data.mode === 'map') this.map?.show(this.scene, dark);
  },

  startCanvas() {
    this.createSelectorQuery().select('#atlas-canvas').fields({ node: true, size: true }).exec((results) => {
      const canvas = results?.[0];
      if (!canvas?.node || this.data.mode !== 'map') return;
      this.map?.destroy();
      const pixelRatio = (wx.getWindowInfo?.() || wx.getSystemInfoSync()).pixelRatio;
      this.map = bindCanvas(canvas.node, canvas.width, canvas.height, pixelRatio);
      this.map.show(this.scene, this.data.dark);
    });
  },

  showMap() {
    this.scene = locate(this.trail);
    const { leaf, options } = this.scene;
    this.setData({ trail: ['世界地图', ...this.trail.map(({ name }) => name)], leaf: leaf ? { name: leaf.name, stores: leaf.stores } : null,
      mapCount: `${this.trail[this.trail.length - 1]?.name ?? '全球'} · 已评价 ${this.scene.stores} 家餐厅`,
      choices: options.map(({ name, stores, disabled }) => `${name} · ${stores} 家餐厅${disabled ? '（暂无收录）' : ''}`),
      query: '' });
    this.selected = leaf;
    this.map?.show(this.scene, this.data.dark);
    this.filter();
  },

  choose(item) {
    if (!item || item.disabled || this.scene.leaf) return;
    this.trail.push(item);
    this.showMap();
  },
  pick(event) { this.choose(this.scene.options[Number(event.detail.value)]); },
  tapMap(event) {
    const { map, scene } = this;
    if (!map) return;
    const touch = event.changedTouches?.[0];
    const query = this.createSelectorQuery();
    query.select('#atlas-hit-area').boundingClientRect();
    query.selectViewport().scrollOffset();
    query.exec(([area, scroll]) => {
      if (!area || this.map !== map || this.scene !== scene) return;
      const x = touch?.clientX ?? event.detail.x - (scroll?.scrollLeft ?? 0);
      const y = touch?.clientY ?? event.detail.y - (scroll?.scrollTop ?? 0);
      this.choose(map.hit({ x: x - area.left, y: y - area.top }));
    });
  },
  back() { if (this.trail.length) { this.trail.pop(); this.showMap(); } },
  resetMap() { this.trail = []; this.showMap(); },

  changeMode(event) {
    const mode = event.currentTarget.dataset.mode;
    this.setData({ menu: false, mode, query: '' }, () => { if (mode === 'map') this.startCanvas(); });
    if (mode === 'map') this.showMap();
    else { this.map?.destroy(); this.map = null; this.clearPlace(); }
  },

  toggleMenu() { this.setData({ menu: !this.data.menu }); },
  closeMenu() { this.setData({ menu: false }); },
  openPlace(event) {
    const location = locations.get(event.currentTarget.dataset.id);
    if (!location) return;
    this.selected = location;
    this.setData({ leaf: { name: location.name, stores: distinctStores(postsAt(location)) }, query: '' });
    this.filter();
  },
  clearPlace() {
    this.selected = null;
    this.setData({ leaf: null, query: '' });
    this.filter();
  },
  queryInput(event) { this.setData({ query: event.detail.value }); this.filter(); },
  clearFilters() {
    wx.setStorageSync(filterKey, false);
    this.setData({ query: '', groupOnly: false });
    this.filter();
  },
  toggleWish(event) { toggleWish(event.currentTarget.dataset.id); this.filter(); },
  changeFilter(event) {
    const groupOnly = event.detail.value.length > 0;
    wx.setStorageSync(filterKey, groupOnly);
    this.setData({ groupOnly });
    this.filter();
  },
  sort(event) { this.setData({ sortBy: Number(event.detail.value) }); this.filter(); },
  direction() { this.setData({ ascending: !this.data.ascending }); this.filter(); },
  filter() {
    const { mode, sortBy, query, groupOnly, ascending } = this.data;
    const items = mode === 'map' && !this.selected ? [] : matching(postsAt(this.selected), query, groupOnly, sortOptions[sortBy].key, ascending);
    this.setData({ items: items.map(markSaved) });
  },
  viewReview(event) { openReview(event.currentTarget.dataset.id); },
  onShareAppMessage() { return { title: '其他地区 · 肥猪俱乐部', path: '/atlas/index' }; },
});
