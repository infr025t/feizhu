import snapshot from './data.js';
import { diningService, diningServiceLabels, isRegionalReview } from './dining-service.js';
import { UNIVERSITY, restaurantKey } from './draw.js';
import { regionName } from './geography.js';
import { createWishlist, wishlistKey, withCategories } from './review-list.js';

export const { categories, group, regions } = snapshot;
export const reviews = withCategories(snapshot.reviews, categories).map((review) => {
  const service = diningService(review);
  const rating = review.ratingScale === 10 ? review.rating : review.rating * 2;
  const time = Date.parse(review.createdAt);
  return {
    ...review, service, rating, time, score: rating.toFixed(1),
    serviceLabel: service ? diningServiceLabels[service] : '',
    displayLocation: review.location || (service === 'delivery' ? '黎安大学城配送' : '预包装食品'),
    date: Number.isFinite(time) ? new Date(time + 28_800_000).toISOString().slice(0, 10) : '',
  };
}).sort((a, b) => b.time - a.time);

export const dining = reviews.filter(isRegionalReview);
export const delivery = reviews.filter(({ service }) => service === 'delivery' || service === 'both');
export const regionNames = [UNIVERSITY, ...[...new Set([...regions.map(regionName), ...dining.map(({ region }) => region)])]
  .filter((region) => region && region !== UNIVERSITY).sort((a, b) => a.localeCompare(b, 'zh-CN'))];
export const navigation = [
  { id: 'university', name: '大学城评价' }, { id: 'regions', name: '其他地区' },
  { id: 'packaged', name: '预包装食品' }, { id: 'delivery', name: '大学城外卖' }, { id: 'group', name: '群聊入口' },
];
export const themeKey = 'feizhu-theme';
export const filterKey = 'feizhu-group-managed-only';

export const wishlist = createWishlist(
  () => wx.getStorageSync(wishlistKey),
  (ids) => wx.setStorageSync(wishlistKey, ids),
);

export function syncWishes() {
  try { wishlist.sync(); } catch { /* Browsing stays available if device storage is disabled. */ }
}

export function markSaved(review) {
  return review ? { ...review, saved: wishlist.ids.has(review.id) } : null;
}

export function toggleWish(id) {
  try {
    const saved = wishlist.toggle(id);
    wx.showToast({ title: saved ? '已加入本机想吃清单' : '已移出想吃清单', icon: 'none' });
  } catch { wx.showToast({ title: '无法保存，请检查本机存储空间', icon: 'none' }); }
}

export function distinctStores(reviews) {
  return new Set(reviews.map(({ restaurant }) => restaurantKey(restaurant))).size;
}

export function openReview(id) {
  const review = reviews.find((item) => item.id === id);
  if (review) wx.navigateTo({ url: `${review.detailRoute}?review=${encodeURIComponent(id)}` });
  else wx.showToast({ title: '当前版本暂无这篇评价', icon: 'none' });
}
