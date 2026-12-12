export const sortOptions = [
  { key: 'published', label: '按发布时间排序', ascending: '最早优先', descending: '最新优先' },
  { key: 'rating', label: '按评分排序', ascending: '低分优先', descending: '高分优先' },
];

export function matching(entries, query, groupOnly, sortKey = 'published', ascending = false) {
  const terms = query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = entries.filter((review) => {
    if (groupOnly && review.groupManaged !== true) return false;
    if (!terms.length) return true;
    const text = [review.restaurant, review.region, review.location, review.body].join(' ').normalize('NFKC').toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  const sign = ascending ? 1 : -1;
  return results.sort((a, b) => {
    const time = (a.time ?? Date.parse(a.createdAt)) - (b.time ?? Date.parse(b.createdAt)) || 0;
    return sign * (sortKey === 'rating' ? a.rating - b.rating : time) || -time;
  });
}
