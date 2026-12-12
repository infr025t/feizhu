import { cameraFor, drawMarkers, longitudeNear, markerAt, unwrappedPolygons, zoomDuration, zoomFrame } from '../shared/atlas-core.js';

function includes(point, ring) {
  let inside = false;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const [ax, ay] = ring[a], [bx, by] = ring[b];
    if ((ay > point.y) !== (by > point.y) && point.x < (bx - ax) * (point.y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function bindCanvas(canvas, width, height, pixelRatio) {
  const context = canvas.getContext('2d');
  const ratio = Math.min(pixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.scale(ratio, ratio);
  let camera, scene, frame, frameVersion = 0, dots = [], areas = [];
  const light = { marker: '#a64d36', dot: '#586f55', text: '#263a2a', halo: '#f5f4e9' };
  const night = { marker: '#ffad92', dot: '#c3d5b2', text: '#f1e5d5', halo: '#202c28' };

  function paint(dark, previous, progress) {
    dots = []; areas = [];
    const { longitude, latitude, horizontal, vertical } = camera;
    const scale = Math.min((width - 24) / horizontal, (height - 24) / vertical);
    const x = lon => width / 2 + (lon - longitude) * scale;
    const y = lat => height / 2 - (lat - latitude) * scale;
    const halfWidth = Math.min(180, width / (2 * scale));
    const halfHeight = height / (2 * scale);
    context.fillStyle = dark ? '#263931' : '#e8eee7';
    context.fillRect(0, 0, width, height);
    context.lineWidth = .65;
    for (const country of scene.shapes) {
      context.fillStyle = dark ? country.disabled ? '#4a524e' : country.target || country.highlighted ? '#637e61' : '#3d5141' : country.color || '#cad4c5';
      context.strokeStyle = dark ? '#506755' : '#edf1e9';
      if (!country.shape) continue;
      // Cull by bounds before projecting, and keep hit polygons only for the settled frame.
      for (const polygon of unwrappedPolygons(country.shape)) {
        if (polygon.top < latitude - halfHeight || polygon.bottom > latitude + halfHeight) continue;
        const first = Math.ceil((longitude - halfWidth - polygon.right) / 360);
        const last = Math.floor((longitude + halfWidth - polygon.left) / 360);
        for (let copy = first; copy <= last; copy += 1) {
          const offset = copy * 360;
          context.beginPath();
          for (const ring of polygon.rings) {
            context.moveTo(x(ring[0][0] + offset), y(ring[0][1]));
            for (let i = 1; i < ring.length; i++) context.lineTo(x(ring[i][0] + offset), y(ring[i][1]));
            context.closePath();
          }
          try { context.fill('evenodd'); } catch { context.fill(); }
          context.stroke();
          if (progress === 1 && country.target) areas.push({ polygon, target: country.target, offset, scale });
        }
      }
    }
    const colors = dark ? night : light;
    const project = ([lon, lat]) => ({ x: x(longitudeNear(lon, longitude)), y: y(lat) });
    if (previous) drawMarkers(context, previous.markers, width, height, project, colors, 1 - progress * 3);
    dots = drawMarkers(context, scene.markers, width, height, project, colors, Math.max(0, (progress - .45) / .55));
  }

  function cancel() {
    frameVersion += 1;
    if (frame != null) canvas.cancelAnimationFrame?.(frame);
    frame = null;
  }

  return {
    show(next, dark) {
      cancel();
      const version = frameVersion;
      const start = camera, end = cameraFor(next.bounds, start);
      const previous = scene;
      scene = next;
      if (!start || !canvas.requestAnimationFrame || Object.keys(end).every((key) => Math.abs(start[key] - end[key]) < 1e-6)) {
        camera = end;
        paint(dark, null, 1);
        return;
      }
      const since = Date.now(), duration = zoomDuration(start, end);
      const render = () => {
        if (version !== frameVersion) return;
        const progress = Math.min(1, Math.max(0, (Date.now() - since) / duration));
        camera = progress < 1 ? zoomFrame(start, end, progress) : end;
        paint(dark, previous, progress);
        frame = progress < 1 ? canvas.requestAnimationFrame(render) : null;
      };
      frame = canvas.requestAnimationFrame(render);
    },
    hit(point) {
      if (frame != null || !camera) return;
      const marker = markerAt(dots, point.x, point.y);
      if (marker) return marker;
      for (let i = areas.length - 1; i >= 0; i--) {
        const { polygon, target, offset, scale } = areas[i];
        const coords = { x: camera.longitude + (point.x - width / 2) / scale - offset, y: camera.latitude - (point.y - height / 2) / scale };
        if (coords.x < polygon.left || coords.x > polygon.right || coords.y < polygon.bottom || coords.y > polygon.top) continue;
        if (polygon.rings.reduce((inside, ring) => includes(coords, ring) ? !inside : inside, false)) return target;
      }
    },
    destroy: cancel,
  };
}
