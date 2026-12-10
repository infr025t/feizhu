export const UNIVERSITY = '大学城';
export const restaurantKey = (name) => name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

export function getRestaurants(reviews, region) {
  const groups = new Map();
  for (const review of reviews) {
    if (review.region !== region) continue;
    const name = restaurantKey(review.restaurant);
    const group = groups.get(name) ?? { review, total: 0, count: 0 };
    group.total += review.rating;
    group.count += 1;
    groups.set(name, group);
  }
  return [...groups.values()].map(({ review, total, count }) => ({ review, rating: total / count }));
}

export function drawRestaurant(restaurants, mode, random = Math.random) {
  const count = restaurants.length;
  if (!count) return null;
  const influence = { uniform: 0, weak: 0.5, strong: 1 }[mode] ?? 0;
  const total = restaurants.reduce((sum, restaurant) => sum + restaurant.rating, 0);
  const equal = 1 / count;
  let ticket = random();
  for (const restaurant of restaurants) {
    const rated = total ? restaurant.rating / total : equal;
    ticket -= (1 - influence) * equal + influence * rated;
    if (ticket < 0) return restaurant;
  }
  return restaurants.at(-1);
}

let stopPrevious;

export function celebrate() {
  stopPrevious?.();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  if (!context) return;
  document.body.append(canvas);

  const colors = ['#e46e52', '#f3b324', '#599568', '#e5a4be', '#5a9bc0', '#fff0ad'];
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const resize = () => {
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const pieces = Array.from({ length: 144 }, (_, index) => ({
    x: Math.random() * innerWidth,
    y: Math.random() * innerHeight * 0.9 - innerHeight * 0.38,
    vx: (Math.random() - 0.5) * 240,
    vy: 80 + Math.random() * 330,
    width: 5 + Math.random() * 7,
    height: 8 + Math.random() * 10,
    turn: (Math.random() - 0.5) * 16,
    angle: Math.random() * Math.PI,
    color: colors[index % colors.length],
  }));
  const start = performance.now();
  let frame;
  stopPrevious = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    canvas.remove();
    stopPrevious = undefined;
  };

  function paint(now) {
    const seconds = (now - start) / 1000;
    if (seconds > 2) return stopPrevious();
    context.clearRect(0, 0, innerWidth, innerHeight);
    context.globalAlpha = Math.min(1, (2 - seconds) * 2);
    for (const piece of pieces) {
      context.save();
      context.translate(piece.x + seconds * piece.vx, piece.y + seconds * piece.vy + 85 * seconds ** 2);
      context.rotate(piece.angle + seconds * piece.turn);
      context.fillStyle = piece.color;
      context.fillRect(0, 0, piece.width * Math.cos(seconds * 5 + piece.angle), piece.height);
      context.restore();
    }
    frame = requestAnimationFrame(paint);
  }
  frame = requestAnimationFrame(paint);
}
