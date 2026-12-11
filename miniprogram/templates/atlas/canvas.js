const near = (value, center) => center + (((value - center + 540) % 360) - 180);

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
  let current, frame, frameVersion = 0, dots = [], areas = [];

  function paint(scene, bounds, dark) {
    current = bounds;
    dots = []; areas = [];
    const [west, south, east, north] = bounds;
    const longitude = (west + east) / 2, latitude = (south + north) / 2;
    const scale = Math.min((width - 24) / Math.max(1, east - west), (height - 24) / Math.max(.7, north - south));
    const x = lon => width / 2 + (lon - longitude) * scale;
    const y = lat => height / 2 - (lat - latitude) * scale;
    context.fillStyle = dark ? '#263931' : '#e8eee7';
    context.fillRect(0, 0, width, height);
    context.lineWidth = .65;
    for (const country of scene.shapes) {
      context.fillStyle = dark ? country.disabled ? '#4a524e' : country.target ? '#637e61' : '#3d5141' : country.color || '#cad4c5';
      context.strokeStyle = dark ? '#506755' : '#edf1e9';
      for (const polygon of country.shape || []) {
        const anchor = polygon[0]?.[0]?.[0];
        if (anchor === undefined) continue;
        const shift = near(anchor, longitude) - anchor;
        for (const offset of [shift - 360, shift, shift + 360]) {
          const rings = polygon.map((ring) => ring.map(([lon, lat]) => [x(near(lon, anchor) + offset), y(lat)]));
          const exterior = rings[0];
          if (!exterior.some(([px, py]) => px > -width && px < width * 2 && py > -height && py < height * 2)) continue;
          context.beginPath();
          for (const ring of rings) {
            context.moveTo(...ring[0]);
            for (const point of ring.slice(1)) context.lineTo(...point);
            context.closePath();
          }
          try { context.fill('evenodd'); } catch { context.fill(); }
          context.stroke();
          if (country.target) areas.push({ rings, target: country.target });
        }
      }
    }
    for (const mark of scene.markers) {
      const px = x(near(mark.center[0], longitude)), py = y(mark.center[1]);
      if (px < 5 || px > width - 5 || py < 5 || py > height - 5) continue;
      const labelled = scene.markers.length <= 10 || mark.stores > 0;
      context.fillStyle = dark ? '#e59c87' : '#a64d36';
      context.beginPath();
      context.arc(px, py, labelled ? 4 : 2.3, 0, Math.PI * 2);
      context.fill();
      if (labelled) {
        context.font = '12px sans-serif';
        context.textAlign = px > width * .78 ? 'right' : 'left';
        context.fillStyle = dark ? '#f1e5d5' : '#263a2a';
        const lx = px + (context.textAlign === 'right' ? -7 : 7);
        context.fillText(mark.name, lx, py + 4);
        if (mark.stores !== undefined) context.fillText(`${mark.stores} 家店铺`, lx, py - 10);
      }
      dots.push({ x: px, y: py, target: mark });
    }
  }

  return {
    show(scene, dark) {
      const version = ++frameVersion;
      const start = current, end = scene.bounds;
      if (!start || !canvas.requestAnimationFrame) { paint(scene, end, dark); return; }
      const since = Date.now();
      const render = () => {
        if (version !== frameVersion) return;
        const progress = Math.min(1, (Date.now() - since) / 260);
        const ease = 1 - (1 - progress) ** 3;
        paint(scene, end.map((value, i) => start[i] + (value - start[i]) * ease), dark);
        if (progress < 1) frame = canvas.requestAnimationFrame(render);
      };
      frame = canvas.requestAnimationFrame(render);
    },
    hit(point) {
      let closest, distance = 15;
      for (const dot of dots) {
        const delta = Math.hypot(dot.x - point.x, dot.y - point.y);
        if (delta < distance) { distance = delta; closest = dot.target; }
      }
      if (closest) return closest;
      for (let i = areas.length - 1; i >= 0; i--) {
        const { rings, target } = areas[i];
        if (rings.reduce((inside, ring) => includes(point, ring) ? !inside : inside, false)) return target;
      }
    },
    destroy() { frameVersion += 1; if (frame !== undefined) canvas.cancelAnimationFrame?.(frame); },
  };
}
