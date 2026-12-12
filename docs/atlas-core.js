import { restaurantKey } from './draw.js?v=20261212-2';
import { isRegionalReview } from './dining-service.js?v=20261211-1';
import { placeKey, regionName } from './geography.js?v=20261210-7';

// Count a restaurant once per mapped location, even if multiple region names
// refer to it. Different towns can have unrelated stores with the same name.
export function createStoreCounter(reviews, regions, world) {
  const nations = new Map(world.map(({ id, continent }) => [id, continent]));
  const locations = new Map(regions.map((region) => [regionName(region), region.place]));
  const seen = new Set();
  const totals = new Map();
  function add(key) { totals.set(key, (totals.get(key) || 0) + 1); }
  for (const review of reviews) {
    if (!isRegionalReview(review)) continue;
    const place = locations.get(review.region);
    const key = place ? placeKey(place) : `unplaced/${review.region}`;
    const store = JSON.stringify([key, restaurantKey(review.restaurant)]);
    if (seen.has(store)) continue;
    seen.add(store);
    add('world');
    if (!place) { add(key); continue; }
    const { country, division, city, zone } = place;
    add(`continent/${nations.get(country)}`);
    add(`country/${country}`);
    if (division) add(`division/${country}/${division}`);
    add(`city/${country}/${city}`);
    if (zone) add(`zone/${key}`);
  }
  return (item) => {
    if (!item) return totals.get('world') || 0;
    const { type, id, country } = item;
    if (item.legacy) return totals.get(`unplaced/${id}`) || 0;
    if (type === 'zone') return totals.get(`zone/${placeKey(item)}`) || 0;
    if (type === 'division' || type === 'city') return totals.get(`${type}/${country}/${id}`) || 0;
    return totals.get(`${type}/${id}`) || 0;
  };
}

export function longitudeNear(longitude, middle) {
  return longitude - 360 * Math.round((longitude - middle) / 360);
}

const shapeCache = new WeakMap();

export function unwrappedPolygons(shape) {
  if (shapeCache.has(shape)) return shapeCache.get(shape);
  const polygons = shape.map((polygon) => {
    const origin = polygon[0][0][0];
    const rings = polygon.map((ring) => {
      let previous = origin;
      return ring.map(([longitude, latitude]) => {
        previous = longitudeNear(longitude, previous);
        return [previous, latitude];
      });
    });
    let left = Infinity;
    let right = -Infinity;
    let bottom = Infinity;
    let top = -Infinity;
    for (const [x, y] of rings[0]) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
    }
    return { rings, left, right, bottom, top };
  });
  shapeCache.set(shape, polygons);
  return polygons;
}

export function cameraFor([west, south, east, north], previous, stretch = 0) {
  const middle = (west + east) / 2;
  return {
    longitude: previous ? longitudeNear(middle, previous.longitude) : middle,
    latitude: (south + north) / 2, horizontal: Math.max(.01, east - west),
    vertical: Math.max(.01, north - south), stretch,
  };
}

export function zoomDuration(from, to) {
  const steps = Math.max(Math.abs(Math.log2(to.horizontal / from.horizontal)), Math.abs(Math.log2(to.vertical / from.vertical)));
  return Math.min(680, 360 + steps * 54);
}

// Interpolate the centre in proportion to the visible span. An off-centre
// destination stays in frame even during a large zoom or a direct return.
export function zoomFrame(from, to, progress) {
  const t = progress * progress * (3 - 2 * progress);
  const horizontal = from.horizontal * (to.horizontal / from.horizontal) ** t;
  const vertical = from.vertical * (to.vertical / from.vertical) ** t;
  function move(start, end, span, a, b) {
    return start + (end - start) * (Math.abs(b - a) < 1e-6 ? t : (span - a) / (b - a));
  }
  return {
    longitude: move(from.longitude, to.longitude, horizontal, from.horizontal, to.horizontal),
    latitude: move(from.latitude, to.latitude, vertical, from.vertical, to.vertical),
    horizontal, vertical, stretch: from.stretch + (to.stretch - from.stretch) * t,
  };
}

export function drawMarkers(context, markers, width, height, project, colors, opacity) {
  if (opacity <= 0) return [];
  const points = markers.map((mark) => ({ mark, ...project(mark.center) }))
    .filter(({ x, y }) => x >= 3 && x <= width - 3 && y >= 3 && y <= height - 3)
    .sort((a, b) => (b.mark.stores || 0) - (a.mark.stores || 0));
  const labels = [];
  const overlaps = (a, b) => a.left < b.right + 3 && a.right + 3 > b.left && a.top < b.bottom + 3 && a.bottom + 3 > b.top;
  context.save();
  context.globalAlpha = opacity;
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.font = 'bold 12px sans-serif';
  context.lineJoin = 'round';
  context.lineWidth = 3;
  context.strokeStyle = colors.halo;
  for (const point of points) {
    const { mark, x, y } = point;
    if (!mark.stores && points.length > 10 && !mark.label) {
      context.fillStyle = colors.dot;
      context.beginPath();
      context.arc(x, y, 2.4, 0, Math.PI * 2);
      context.fill();
      continue;
    }
    const total = `${mark.stores} 家`;
    const w = Math.ceil(Math.max(context.measureText(mark.name).width, context.measureText(total).width));
    const left = x - 9 - w, right = x + 9;
    const candidates = [
      [right, y - 21], [left, y - 21], [right, y - 6], [left, y - 6],
      [x - w / 2, y - 39], [x - w / 2, y + 10],
    ];
    const box = candidates.map(([px, py]) => {
      const top = Math.min(height - 34, Math.max(4, py));
      return { left: px, top, right: px + w, bottom: top + 30 };
    }).find((b) => b.left >= 4 && b.right <= width - 4 && !labels.some((other) => overlaps(b, other)) &&
      !points.some((p) => p !== point && p.x > b.left - 6 && p.x < b.right + 6 && p.y > b.top - 6 && p.y < b.bottom + 6 && p.mark.stores > 0));
    if (box) {
      point.box = box;
      labels.push(box);
      for (const [text, baseline] of [[total, box.top + 7], [mark.name, box.top + 22]]) {
        context.strokeText(text, box.left, baseline);
        context.fillStyle = text === total && mark.stores ? colors.marker : colors.text;
        context.fillText(text, box.left, baseline);
      }
    }
    context.beginPath();
    context.arc(x, y, mark.stores > 0 ? 4.6 : 2.6, 0, Math.PI * 2);
    context.fillStyle = mark.stores > 0 ? colors.marker : colors.dot;
    context.fill();
  }
  context.restore();
  return points;
}

export function markerAt(points, x, y) {
  let closest, distance = 13;
  for (const point of points) {
    if (point.mark.clickable === false || point.mark.disabled) continue;
    const d = Math.hypot(x - point.x, y - point.y);
    if (d < distance) { distance = d; closest = point.mark; }
  }
  if (closest) return closest;
  return points.find(({ box, mark }) => box && mark.clickable !== false && !mark.disabled &&
    x >= box.left - 3 && x <= box.right + 3 && y >= box.top - 3 && y <= box.bottom + 3)?.mark;
}
