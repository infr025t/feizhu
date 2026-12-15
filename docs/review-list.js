import { diningService, diningServiceLabels } from './dining-service.js?v=20261211-1';
import { categoryOptions } from './packaged-catalog.js?v=2';

export const wishlistKey = 'feizhu-wishlist-v1';

// Only keep review IDs on the device. Always display the current review from the catalog.
export function createWishlist(read, write) {
  let ids = new Set();
  function sync() {
    const stored = read();
    if (stored && !Array.isArray(stored)) throw new Error('无法读取想吃清单');
    const next = new Set((stored || []).filter((id) => typeof id === 'string' && id.length));
    if (next.size !== ids.size || [...next].some((id) => !ids.has(id))) ids = next;
    return ids;
  }
  return {
    get ids() { return ids; },
    sync,
    toggle(id) {
      const next = new Set(sync());
      if (next.has(id)) next.delete(id);
      else next.add(id);
      write([...next]);
      ids = next;
      return ids.has(id);
    },
  };
}

export function withCategories(reviews, categories) {
  const labels = new Map(categoryOptions(categories).map(({ id, name }) => [id, name]));
  return reviews.map((review) => review.category
    ? { ...review, categoryLabel: labels.get(review.category) || '预包装食品' }
    : review);
}

export const sortOptions = [
  { key: 'published', label: '按发布时间排序', ascending: '最早优先', descending: '最新优先' },
  { key: 'rating', label: '按评分排序', ascending: '低分优先', descending: '高分优先' },
];

export function matching(entries, query, groupOnly, sortKey = 'published', ascending = false) {
  const terms = query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = entries.filter((review) => {
    if (groupOnly && review.groupManaged !== true) return false;
    if (!terms.length) return true;
    const service = diningService(review);
    const text = [review.restaurant, review.region, review.location, review.body, review.categoryLabel,
      service ? diningServiceLabels[service] : '预包装食品',
      service === 'delivery' || service === 'both' ? '大学城外卖' : '',
      review.groupManaged === true ? '群管理编写' : ''].join(' ').normalize('NFKC').toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  const sign = ascending ? 1 : -1;
  return results.sort((a, b) => {
    const time = (a.time ?? Date.parse(a.createdAt)) - (b.time ?? Date.parse(b.createdAt)) || 0;
    return sign * (sortKey === 'rating' ? a.rating - b.rating : time) || -time;
  });
}
