export const reviewRepository = 'infr025t/feizhu_reviews';
export const reviewsPath = 'reviews.json';
export const regionsPath = 'regions.json';
export const categoriesPath = 'packaged.json';
export const decisionsPath = 'submission-decisions.json';

const publicStore = 'https://infr025t.github.io/feizhu_reviews/';

export function reviewStoreURL(path) {
  return `${publicStore}${path.replace(/^\.\//, '')}`;
}
