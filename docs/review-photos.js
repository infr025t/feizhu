export function reviewImagePaths(review) {
  const images = Array.isArray(review?.images) ? review.images : [];
  return [...new Set([review?.image, ...images].filter((path) => (
    typeof path === 'string' && /^\.\/assets\/reviews\/[a-f0-9]{64}\.(?:webp|jpg)$/.test(path)
  )))];
}
