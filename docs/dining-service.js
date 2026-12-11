export const diningServiceLabels = {
  dining: '仅堂食',
  delivery: '仅外卖',
  both: '堂食＋外卖',
};

export function diningService(review) {
  if (review.category) return null;
  if (review.deliveryOnly === true) return 'delivery';
  return review.campusDelivery === true ? 'both' : 'dining';
}

export function isRegionalReview(review) {
  const service = diningService(review);
  return service === 'dining' || service === 'both';
}
