import { markSaved, navigation, reviews, syncWishes, themeKey, toggleWish } from '../shared/model.js';
import { accountLabel } from '../shared/account.js';

Page({
  data: { review: null, view: 'detail', navigation, dark: false, photos: [] },
  onLoad(options) {
    const review = reviews.find(({ id }) => id === options.review);
    if (!review) return;
    const photos = review.photos.length ? review.photos : ['/assets/placeholder.jpg'];
    this.setData({ review, photos });
    wx.setNavigationBarTitle({ title: review.restaurant });
  },
  onShow() {
    syncWishes();
    this.setData({ dark: wx.getStorageSync(themeKey) === 'dark', account: accountLabel(), review: markSaved(this.data.review) });
  },
  toggleWish() {
    toggleWish(this.data.review.id);
    this.setData({ review: markSaved(this.data.review) });
  },
  toggleTheme() {
    const dark = !this.data.dark;
    wx.setStorageSync(themeKey, dark ? 'dark' : 'light');
    this.setData({ dark });
  },
  switchView(event) {
    const view = event.currentTarget.dataset.view;
    if (view === 'regions') wx.redirectTo({ url: '/atlas/index' });
    else wx.reLaunch({ url: `/pages/home/index?view=${view}` });
  },
  preview(event) { wx.previewImage({ current: event.currentTarget.dataset.url, urls: this.data.photos }); },
  onShareAppMessage() {
    const review = this.data.review;
    // Package assignments change as galleries grow. Resolve the current route from the review ID.
    return { title: review?.restaurant || '肥猪俱乐部', path: review ? `/pages/home/index?review=${encodeURIComponent(review.id)}` : '/pages/home/index' };
  },
});
