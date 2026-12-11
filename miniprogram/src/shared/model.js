import snapshot from './data.js';
import { diningService, diningServiceLabels, isRegionalReview } from './dining-service.js';
import { UNIVERSITY, restaurantKey } from './draw.js';
import { regionName } from './geography.js';

export const { categories, group, regions } = snapshot;
export const reviews = snapshot.reviews.map((review) => {
  const service = diningService(review);
  const rating = review.ratingScale === 10 ? review.rating : review.rating * 2;
  const time = Date.parse(review.createdAt);
  return {
    ...review, service, rating, time, score: rating.toFixed(1),
    serviceLabel: service ? diningServiceLabels[service] : '',
    displayLocation: review.location || (service === 'delivery' ? '黎安大学城配送' : '预包装食品'),
    date: Number.isFinite(time) ? new Date(time + 28_800_000).toISOString().slice(0, 10) : '',
    search: [review.restaurant, review.region, review.location, review.body].join(' ').normalize('NFKC').toLowerCase(),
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

export function matching(reviews, query, groupOnly) {
  const terms = query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return reviews.filter((review) => (!groupOnly || review.groupManaged === true) && terms.every((term) => review.search.includes(term)));
}

export function distinctStores(reviews) {
  return new Set(reviews.map(({ restaurant }) => restaurantKey(restaurant))).size;
}

export function openReview(id) {
  const review = reviews.find((item) => item.id === id);
  if (review) wx.navigateTo({ url: `${review.detailRoute}?review=${encodeURIComponent(id)}` });
}
