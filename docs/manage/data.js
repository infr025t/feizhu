import { regionsPath, reviewsPath } from '../review-store.js?v=1';
import { diningService, isRegionalReview } from '../dining-service.js?v=20261211-1';
import { reviewImagePaths } from '../review-photos.js?v=20261211-3';

const university = '大学城';
const exampleSuffix = /(?:（示例）)+$/;

export function regionNames({ reviews, regions }) {
  const diningRegions = reviews.filter(isRegionalReview).map(({ region }) => region);
  const names = new Set([university, ...regions.map((region) => region.name ?? region), ...diningRegions]);
  names.delete(university);
  return [university, ...[...names].sort((a, b) => a.localeCompare(b, 'zh-CN'))];
}

export function ratingOutOfTen(review) {
  return review.ratingScale === 10 ? review.rating : review.rating * 2;
}

export function reviewBody(review) {
  return review.example ? review.body.replace(exampleSuffix, '').trimEnd() : review.body;
}

// Check the same text against the live repository again before publishing.
export function checkGroupDuplicate(reviews, incoming) {
  const clean = (value) => (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
  const kind = incoming.kind ?? diningService(incoming);
  const found = reviews.some((record) => record.id !== incoming.id &&
    (diningService(record) ?? 'packaged') === (kind ?? 'packaged') &&
    ratingOutOfTen(record) === incoming.rating &&
    ['restaurant', 'region', 'location', 'category', 'body'].every((key) => clean(record[key]) === clean(incoming[key])));
  if (found) throw new Error('已有相同的评价。请先在评价列表中核对，需要补图时可直接编辑原帖。');
}

export function reviewFields(form, photoPaths, { id, createdAt, previous, submission }) {
  const values = new FormData(form);
  const example = values.has('example');
  let body = values.get('body').trim();
  if (example) body = `${body.replace(exampleSuffix, '').trimEnd()}（示例）`;
  const restaurant = values.get('restaurant').trim();
  const location = values.get('location').trim();
  const rating = form.elements.rating.valueAsNumber;
  const kind = values.get('kind');
  const deliveryOnly = kind === 'delivery';
  const category = values.get('category');
  const dining = kind === 'dining' || kind === 'both';
  const region = dining ? values.get('region') : '';
  const placeValid = kind === 'packaged' ? category : deliveryOnly || (region && location);
  if (!restaurant || !placeValid || !values.get('body').trim() || body.length > 6000 || !Number.isFinite(rating) || rating < 0 || rating > 10) {
    throw new Error('请检查必填项、正文长度及 0–10 分的评分。');
  }
  const groupManaged = values.has('groupManaged');
  const review = { ...previous, id, createdAt, restaurant, location, body, rating, ratingScale: 10, region, example, groupManaged };
  if (submission) {
    review.submissionIssue = submission.number;
    review.submissionRepository = submission.repository;
  }
  if (category) review.category = category;
  else delete review.category;
  if (deliveryOnly) review.deliveryOnly = true;
  else delete review.deliveryOnly;
  if (dining) review.campusDelivery = kind === 'both';
  else delete review.campusDelivery;
  const images = [...new Set(photoPaths)];
  if (!sameRecord(images, reviewImagePaths(previous))) {
    delete review.image;
    delete review.images;
    if (images.length) review.images = images;
  }
  return review;
}

export function decideSubmission(state, submission, outcome) {
  if (state.decisions[submission.key]) throw new Error('这篇投稿已处理，请刷新审核列表。');
  return { ...state.decisions, [submission.key]: outcome };
}

function sameRecord(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function updateReview(state, review, previous, images) {
  const current = state.reviews.find(({ id }) => id === review.id);
  if (sameRecord(current, review)) return null;
  if (!sameRecord(current, previous)) throw new Error('这篇评价已在别处更新，请取消编辑、刷新列表后再打开。');
  if (review.category) {
    if (!state.categories.some(({ id }) => id === review.category)) throw new Error('该食品栏目已不可用，请刷新列表后重新选择。');
  } else if (review.deliveryOnly !== true && !regionNames(state).includes(review.region)) {
    throw new Error('该地区已不可用，请刷新列表后重新选择。');
  }
  const data = current ? state.reviews.map((record) => record.id === review.id ? review : record) : [...state.reviews, review];
  return { path: reviewsPath, data, images };
}

export function deleteReview(state, previous) {
  const current = state.reviews.find(({ id }) => id === previous.id);
  if (!current) return null;
  if (!sameRecord(current, previous)) throw new Error('这篇评价已在别处更新，请刷新列表核对后再删除。');
  return { path: reviewsPath, data: state.reviews.filter(({ id }) => id !== previous.id) };
}

export function updateRegion(state, region) {
  const current = state.regions.find((entry) => (entry.name ?? entry) === region.name);
  if (sameRecord(current, region)) return null;
  if (current?.place) throw new Error('同名地区已有地图位置，请使用原地区或换一个名称。');
  const data = [...state.regions.filter((entry) => (entry.name ?? entry) !== region.name), region];
  data.sort((a, b) => {
    const left = a.name ?? a;
    const right = b.name ?? b;
    if (left === university) return -1;
    if (right === university) return 1;
    return left.localeCompare(right, 'zh-CN');
  });
  return { path: regionsPath, data };
}

async function sha256(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((value) => value.toString(16).padStart(2, '0')).join('');
}

export async function placeFor(form, cities) {
  const data = new FormData(form);
  const name = data.get('name').trim();
  const country = data.get('country');
  const division = data.get('division') ?? '';
  const city = data.get('city');
  if (!name || !country || !city) throw new Error('请填写地区名称并选择城市。');
  const known = cities.find(({ id }) => id === city);
  if (known && city !== 'lingshui') return { name, place: { country, division: known.division, city } };
  if (known) {
    const zone = data.get('zone');
    if (!['campus', 'outside'].includes(zone)) throw new Error('请选择陵水分区。');
    return { name, place: { country, division: known.division, city, zone } };
  }
  const cityName = data.get('cityName')?.trim();
  const coordinates = [form.elements.longitude.valueAsNumber, form.elements.latitude.valueAsNumber];
  if (city !== 'custom' || !cityName || !coordinates.every(Number.isFinite) || Math.abs(coordinates[0]) > 180 || Math.abs(coordinates[1]) > 90) {
    throw new Error('请填写城市名称和有效经纬度。');
  }
  const id = await sha256(new TextEncoder().encode(`${country}/${division}/${cityName.normalize('NFKC')}`));
  return { name, place: { country, division, city: `custom-${id.slice(0, 16)}`, cityName, coordinates } };
}

export async function compressPicture(file) {
  if (file.size > 15 * 1024 * 1024) throw new Error('请选择 15 MB 以内的图片。');
  const url = URL.createObjectURL(file);
  const picture = new Image();
  const canvas = document.createElement('canvas');
  try {
    picture.src = url;
    await picture.decode();
    const ratio = Math.min(1, 960 / Math.max(picture.naturalWidth, picture.naturalHeight));
    canvas.width = Math.max(1, Math.round(picture.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(picture.naturalHeight * ratio));
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  } catch {
    throw new Error('无法读取图片，请选择 JPG、PNG 或 WebP。');
  } finally {
    URL.revokeObjectURL(url);
  }
  let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', .8));
  const type = blob?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  if (type === 'image/jpeg') {
    const context = canvas.getContext('2d');
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (blob?.type !== type || blob.size > 320 * 1024) {
    blob = await new Promise((resolve) => canvas.toBlob(resolve, type, .55));
  }
  if (blob?.type !== type || blob.size > 320 * 1024) {
    throw new Error('这张照片压缩后仍过大，请选择较小的图片。');
  }
  const hash = await sha256(await blob.arrayBuffer());
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('暂时无法读取压缩后的图片。'));
    reader.readAsDataURL(blob);
  });
  const extension = type === 'image/webp' ? 'webp' : 'jpg';
  return { path: `assets/reviews/${hash}.${extension}`, base64 };
}
