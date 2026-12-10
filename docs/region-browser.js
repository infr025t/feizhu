import { CONTINENTS, DOMESTIC_GROUPS, LINGSHUI, ZONES, customCity, domesticGroup, mapJson, placeKey, regionName, selectPosts } from './geography.js?v=20261210-7';
import { restaurantKey } from './draw.js?v=20261210-7';

const levels = { continent: '选择洲', country: '选择国家或地区', division: '选择省级行政区或直达城市', city: '选择城市', zone: '选择陵水分区' };
const nightContinents = { AS: '#506a48', AF: '#796047', EU: '#655772', SA: '#75623e', NA: '#476448', OC: '#805d52' };

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className, handle) {
  const control = element('button', className, label);
  control.type = 'button';
  control.addEventListener('click', handle);
  return control;
}

function sorted(items) {
  return [...items].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
}

function groupPlaces(places, key) {
  const groups = new Map();
  for (const place of places) {
    const id = place[key];
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(place);
  }
  return [...groups.values()];
}

function embeddedCities(data, regions, country) {
  const cities = new Map(data.cities.map((city) => [city.id, city]));
  for (const { place } of regions) {
    if (place?.country === country && place.cityName && !cities.has(place.city)) cities.set(place.city, customCity(place));
  }
  return [...cities.values()];
}

function longitudeNear(longitude, middle) {
  return longitude - 360 * Math.round((longitude - middle) / 360);
}

function mapBounds(shape, center) {
  const [longitude, latitude] = center;
  let left = longitude - .18;
  let right = longitude + .18;
  let bottom = latitude - .14;
  let top = latitude + .14;
  for (const polygon of shape) {
    for (const [rawLongitude, y] of polygon[0]) {
      const x = longitudeNear(rawLongitude, longitude);
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
    }
  }
  return [left, bottom, right, top];
}

function createMapRenderer(canvas, choose) {
  const context = canvas.getContext('2d');
  const continents = new Map(CONTINENTS.map((continent) => [continent.id, continent]));
  const shapeCache = new WeakMap();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let hitAreas = [];
  let camera;
  let scene;
  let animationFrame;
  let strip;

  function unwrappedPolygons(shape) {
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

  function paint() {
    if (!context || !camera || !scene) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const { world, shapes, markers, selected, active } = scene;
    const scale = Math.min(devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * scale);
    const pixelHeight = Math.round(height * scale);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const { longitude, latitude, horizontal, vertical, stretch } = camera;
    const dark = document.documentElement.dataset.theme === 'dark';
    const colors = dark
      ? { water: '#202c28', border: '#99a996', active: '#64805b', inactive: '#354839', division: '#627759', unavailable: '#474c45', land: '#394238', marker: '#ffad92', dot: '#c3d5b2', text: '#f5eedc', halo: '#202c28' }
      : { water: '#e8eee7', border: '#faf8ef', active: '#a3b78c', inactive: '#ccd6c5', division: '#a8ba93', unavailable: '#bec2bb', land: '#dce2d7', marker: '#af5039', dot: '#586f55', text: '#283929', halo: '#f5f4e9' };
    const pixels = Math.min(Math.max(1, pixelWidth - 36 * scale) / horizontal, Math.max(1, pixelHeight - 28 * scale) / vertical);
    const horizontalPixels = pixels + stretch * (pixelWidth / horizontal - pixels);
    const xFor = (x) => pixelWidth / 2 + (x - longitude) * horizontalPixels;
    const yFor = (y) => pixelHeight / 2 - (y - latitude) * pixels;
    const halfWidth = Math.min(180, pixelWidth / (2 * horizontalPixels));
    const halfHeight = pixelHeight / (2 * pixels);
    const left = longitude - halfWidth;
    const right = longitude + halfWidth;
    strip = [xFor(left), xFor(right)];
    hitAreas = [];
    context.fillStyle = colors.water;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.lineJoin = 'round';
    context.save();
    context.beginPath();
    context.rect(strip[0], 0, strip[1] - strip[0], pixelHeight);
    context.clip();

    function pathFor(shape) {
      let path;
      for (const polygon of unwrappedPolygons(shape)) {
        if (polygon.top < latitude - halfHeight || polygon.bottom > latitude + halfHeight) continue;
        const first = Math.ceil((left - polygon.right) / 360);
        const last = Math.floor((right - polygon.left) / 360);
        for (let copy = first; copy <= last; copy += 1) {
          const offset = 360 * copy;
          path ??= new Path2D();
          for (const ring of polygon.rings) {
            const [firstX, firstY] = ring[0];
            path.moveTo(xFor(firstX + offset), yFor(firstY));
            for (let index = 1; index < ring.length; index += 1) {
              const [x, y] = ring[index];
              path.lineTo(xFor(x + offset), yFor(y));
            }
            path.closePath();
          }
        }
      }
      return path;
    }

    function paintShape(shape, color, target) {
      const path = pathFor(shape);
      if (!path) return;
      context.fillStyle = color;
      context.strokeStyle = colors.border;
      context.lineWidth = .75 * scale;
      context.fill(path, 'evenodd');
      context.stroke(path);
      if (target) hitAreas.push({ path, target });
    }

    for (const country of world) {
      const continent = continents.get(country.continent);
      const isWorld = !selected;
      const isActive = active.get(country.id) === 'country' || country.id === selected?.id;
      const target = isWorld && continent ? { ...continent, type: 'continent' } : active.has(country.id) ? { ...country, type: 'country' } : null;
      const continentColor = dark ? nightContinents[country.continent] : continent?.color;
      const color = isWorld ? continentColor ?? colors.land : isActive ? colors.active : colors.inactive;
      paintShape(country.shape, color, target);
    }
    for (const shape of shapes.filter((item) => item.type === 'division')) {
      if (shape.disabled) paintShape(shape.shape, colors.unavailable, null);
      else paintShape(shape.shape, colors.division, shape);
    }

    for (const mark of markers) {
      const x = xFor(longitudeNear(mark.center[0], longitude));
      const y = yFor(mark.center[1]);
      if (x < 6 || x > canvas.width - 6 || y < 6 || y > canvas.height - 6) continue;
      const path = new Path2D();
      path.arc(x, y, (mark.label ? 10 : 6) * scale, 0, Math.PI * 2);
      if (mark.clickable !== false) hitAreas.push({ path, target: mark });
      context.beginPath();
      context.arc(x, y, (mark.label ? 4.6 : 2.6) * scale, 0, Math.PI * 2);
      context.fillStyle = mark.label ? colors.marker : colors.dot;
      context.fill();
      if (!mark.label) continue;
      context.font = `600 ${Math.round(13 * scale)}px system-ui, sans-serif`;
      context.textAlign = x > canvas.width * .8 ? 'right' : 'left';
      const offset = (context.textAlign === 'right' ? -9 : 9) * scale;
      context.lineWidth = 3 * scale;
      context.strokeStyle = colors.halo;
      context.strokeText(mark.name, x + offset, y + 4 * scale);
      context.fillStyle = colors.text;
      context.fillText(mark.name, x + offset, y + 4 * scale);
      if (mark.stores !== undefined) {
        context.font = `750 ${Math.round(12 * scale)}px system-ui, sans-serif`;
        const total = `${mark.stores} 家店铺`;
        context.strokeText(total, x + offset, y - 13 * scale);
        context.fillText(total, x + offset, y - 13 * scale);
      }
    }
    context.restore();
  }

  function clickMap(event) {
    if (animationFrame != null || !strip) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * canvas.width / rect.width;
    const y = (event.clientY - rect.top) * canvas.height / rect.height;
    if (x < strip[0] || x > strip[1]) return;
    const match = hitAreas.findLast(({ path }) => context.isPointInPath(path, x, y, 'evenodd'));
    if (match) choose(match.target);
  }

  function show(world, shapes, markers, bounds, selected, complete) {
    if (!context) return;
    scene = { world, shapes, markers, selected, active: new Map(shapes.map(({ id, type }) => [id, type])) };
    canvas.onclick = clickMap;
    cancelAnimationFrame(animationFrame);
    animationFrame = undefined;
    const [left, bottom, right, top] = bounds;
    const longitude = (left + right) / 2;
    const end = {
      longitude: camera ? longitudeNear(longitude, camera.longitude) : longitude,
      latitude: (bottom + top) / 2,
      horizontal: right - left,
      vertical: top - bottom,
      stretch: selected ? 0 : 1,
    };
    if (!camera || reducedMotion.matches || Object.keys(end).every((key) => Math.abs(end[key] - camera[key]) < 1e-6)) {
      camera = end;
      canvas.classList.remove('is-zooming');
      paint();
      complete?.();
      return;
    }

    const start = camera;
    const started = performance.now();
    const duration = 480;
    canvas.classList.add('is-zooming');

    function zoom(now) {
      const progress = Math.min(1, (now - started) / duration);
      const fraction = progress * progress * (3 - 2 * progress);
      if (progress < 1 && !reducedMotion.matches) {
        camera = {
          longitude: start.longitude + fraction * (end.longitude - start.longitude),
          latitude: start.latitude + fraction * (end.latitude - start.latitude),
          horizontal: start.horizontal * (end.horizontal / start.horizontal) ** fraction,
          vertical: start.vertical * (end.vertical / start.vertical) ** fraction,
          stretch: start.stretch + fraction * (end.stretch - start.stretch),
        };
        paint();
        animationFrame = requestAnimationFrame(zoom);
      } else {
        camera = end;
        animationFrame = undefined;
        canvas.classList.remove('is-zooming');
        paint();
        complete?.();
      }
    }

    paint();
    animationFrame = requestAnimationFrame(zoom);
  }

  new ResizeObserver(paint).observe(canvas);
  return { show, paint };
}

export async function mountRegionBrowser(section, { reviews, registered, renderPosts }) {
  const regions = registered.map((region) => typeof region === 'string' ? { name: region } : region);
  const known = new Set(regions.map(regionName));
  for (const { region } of reviews) {
    if (!known.has(region)) {
      regions.push({ name: region });
      known.add(region);
    }
  }
  const unplaced = sorted(regions.filter(({ place }) => !place));
  const mapped = new Map(regions.filter(({ place }) => place).map(({ name, place }) => [name, placeKey(place)]));
  const storesByPlace = new Map();
  for (const { region, restaurant } of reviews) {
    const key = mapped.get(region);
    if (!key) continue;
    if (!storesByPlace.has(key)) storesByPlace.set(key, new Set());
    storesByPlace.get(key).add(restaurantKey(restaurant));
  }
  function storeCount(item) {
    if (item?.type === 'zone' || (item?.type === 'city' && item.city !== LINGSHUI)) {
      return storesByPlace.get(placeKey(item))?.size ?? 0;
    }
  }
  const provincesWithRegions = new Set(regions.filter(({ place }) => place?.country === 'CHN').map(({ place }) => place.division));
  const dock = element('div', 'mode-dock');
  const drawer = element('dialog', 'mode-drawer');
  drawer.id = 'region-mode-drawer';
  drawer.setAttribute('aria-labelledby', 'region-mode-title');
  const drawerContent = element('div', 'mode-drawer-content');
  const drawerHeader = element('header', 'mode-drawer-header');
  const drawerTitle = element('h2', '', '浏览方式');
  drawerTitle.id = 'region-mode-title';
  drawerHeader.append(drawerTitle, button('关闭', 'mode-drawer-close', closeDrawer));
  const modeNav = element('nav', 'mode-drawer-nav');
  modeNav.setAttribute('aria-label', '其他地区浏览方式');
  const mapMode = button('世界地图', 'mode-choice', () => selectMode('map'));
  const listMode = button('列表', 'mode-choice', () => selectMode('list'));
  modeNav.append(mapMode, listMode);
  drawerContent.append(drawerHeader, modeNav);
  drawer.append(drawerContent);
  const toggle = button('', 'mode-toggle', openDrawer);
  const menuIcon = element('span', 'mode-icon', '☰');
  menuIcon.setAttribute('aria-hidden', 'true');
  toggle.append(menuIcon, element('span', '', '导航'));
  toggle.setAttribute('aria-label', '打开浏览导航');
  toggle.setAttribute('aria-haspopup', 'dialog');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', drawer.id);
  drawer.addEventListener('close', () => {
    if (drawer.open) return;
    closing = false;
    drawer.classList.remove('is-expanded', 'is-closing');
    toggle.classList.remove('is-morphed');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus({ preventScroll: true });
  });
  drawer.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeDrawer();
  });
  drawer.addEventListener('click', (event) => {
    if (event.target !== drawer) return;
    const bounds = drawer.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeDrawer();
  });
  dock.append(toggle);
  section.prepend(dock);
  const browser = element('div', 'region-browser');
  const mapView = element('section', 'map-view');
  const mapCount = element('p', 'map-store-count');
  mapCount.hidden = true;
  mapCount.setAttribute('role', 'status');
  const crumbs = element('nav', 'map-crumbs');
  crumbs.setAttribute('aria-label', '地图层级');
  const controls = element('div', 'map-controls');
  const canvas = element('canvas', 'atlas-canvas');
  canvas.setAttribute('aria-label', '可通过地图或下方的选单选择地区');
  const mapStage = element('div', 'map-stage');
  const atlas = createMapRenderer(canvas, choose);
  const backButton = button('返回上一级', 'map-back', () => {
    trail.pop();
    renderMap();
    if (!trail.length) crumbs.querySelector('button')?.focus();
  });
  backButton.disabled = true;
  mapStage.append(canvas, backButton);
  const feed = element('div', 'posts-region');
  const allPosts = element('div', 'posts-region all-posts');
  allPosts.hidden = true;
  renderPosts(allPosts, '所有帖子', reviews, { all: true });
  mapView.append(mapCount, crumbs, mapStage, controls);
  const listView = element('section', 'geographic-list');
  browser.append(mapView, listView, feed, allPosts);
  section.append(browser, drawer);
  const countryCache = new Map();
  let trail = [];
  let mode = 'map';
  let renderId = 0;
  let world;
  let drawerAnimation;
  let closing = false;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const siteHeader = document.querySelector('.site-header');
  const updateDock = () => dock.style.setProperty('--header-height', `${siteHeader.offsetHeight}px`);
  new ResizeObserver(updateDock).observe(siteHeader);
  updateDock();
  document.addEventListener('feizhu-theme-change', atlas.paint);

  function ballFrame() {
    const { left, top, width, height } = toggle.getBoundingClientRect();
    return {
      transform: `translate(${left}px, ${top}px) scale(${width / drawer.offsetWidth}, ${height / drawer.offsetHeight})`,
      borderRadius: '50%',
      backgroundColor: getComputedStyle(toggle).backgroundColor,
    };
  }

  function animateDrawer(frames, finish) {
    drawerAnimation?.cancel();
    drawerAnimation = undefined;
    if (reducedMotion.matches || typeof drawer.animate !== 'function') {
      finish();
      return;
    }
    const animation = drawer.animate(frames, { duration: 250, easing: 'cubic-bezier(.2, .75, .3, 1)', fill: 'both' });
    drawerAnimation = animation;
    animation.onfinish = () => {
      drawerAnimation = undefined;
      finish();
      animation.cancel();
    };
  }

  function openDrawer() {
    if (drawer.open) return;
    closing = false;
    drawer.classList.remove('is-closing');
    const ballColor = getComputedStyle(toggle).backgroundColor;
    drawer.showModal();
    toggle.classList.add('is-morphed');
    toggle.setAttribute('aria-expanded', 'true');
    const end = { transform: 'none', borderRadius: '0px', backgroundColor: getComputedStyle(drawer).backgroundColor };
    animateDrawer([{ ...ballFrame(), backgroundColor: ballColor }, end], () => {
      drawer.classList.add('is-expanded');
      (mode === 'map' ? mapMode : listMode).focus();
    });
  }

  function closeDrawer() {
    if (!drawer.open || closing) return;
    closing = true;
    const { transform, borderRadius, backgroundColor } = getComputedStyle(drawer);
    drawer.classList.remove('is-expanded');
    drawer.classList.add('is-closing');
    animateDrawer([{ transform, borderRadius, backgroundColor }, ballFrame()], () => {
      toggle.classList.remove('is-morphed');
      drawer.close();
    });
  }

  function selectMode(next) {
    closeDrawer();
    if (next === mode) return;
    mode = next;
    showMode();
  }

  function showMode() {
    const listActive = mode === 'list';
    mapMode.setAttribute('aria-pressed', String(!listActive));
    listMode.setAttribute('aria-pressed', String(listActive));
    browser.classList.toggle('list-mode', listActive);
    mapView.hidden = listActive;
    listView.hidden = !listActive;
    allPosts.hidden = !listActive;
    feed.replaceChildren();
    if (listActive) renderList();
    else if (world) renderMap();
  }

  function loadCountry(id) {
    if (!countryCache.has(id)) {
      countryCache.set(id, mapJson(id).catch((error) => {
        countryCache.delete(id);
        throw error;
      }));
    }
    return countryCache.get(id);
  }

  function showPosts(leaf, scroll = false) {
    const close = mode === 'list' ? () => {
      feed.replaceChildren();
      allPosts.querySelector('h2')?.focus({ preventScroll: false });
    } : undefined;
    renderPosts(feed, leaf.name, selectPosts(reviews, regions, leaf), { close });
    if (scroll) feed.querySelector('h2')?.focus({ preventScroll: false });
  }

  function showUnplaced(host) {
    if (unplaced.length) {
      const more = element('details', 'region-group unplaced');
      const summary = element('summary', '', '未定位地区');
      const group = element('div', 'region-places');
      for (const region of unplaced) group.append(button(region.name, 'place-button', () => showPosts({ id: region.name, name: region.name, legacy: true }, true)));
      more.append(summary, group);
      host.append(more);
    }
  }

  function renderCrumbs() {
    crumbs.replaceChildren(button('世界地图', '', () => { trail = []; renderMap(); }));
    trail.forEach((item, index) => {
      const divider = element('span', 'crumb-divider', '/');
      divider.setAttribute('aria-hidden', 'true');
      crumbs.append(divider);
      if (index === trail.length - 1) {
        const current = element('span', '', item.name);
        current.setAttribute('aria-current', 'location');
        crumbs.append(current);
      } else {
        crumbs.append(button(item.name, '', () => { trail = trail.slice(0, index + 1); renderMap(); }));
      }
    });
  }

  function choose(item) {
    trail = [...trail, item];
    renderMap(true);
  }

  async function renderMap(focusPosts = false) {
    const update = ++renderId;
    backButton.disabled = !trail.length;
    canvas.onclick = null;
    renderCrumbs();
    controls.replaceChildren();
    feed.replaceChildren();
    const [continent, country] = trail;
    const current = trail.at(-1);
    const currentCount = storeCount(current);
    mapCount.hidden = currentCount === undefined;
    mapCount.textContent = currentCount === undefined ? '' : `已收录 ${currentCount} 家店铺`;
    let choices = [];
    let shapes = [];
    let markers = [];
    let bounds;
    let focusFeed = false;

    if (!current) {
      const [longitude, latitude] = world.find((country) => country.id === 'CHN').center;
      const latitudeRadius = Math.max(84 - latitude, latitude + 60);
      bounds = [longitude - 180, latitude - latitudeRadius, longitude + 180, latitude + latitudeRadius];
      choices = CONTINENTS.map((item) => ({ ...item, type: 'continent' }));
      markers = choices.map((item) => ({ ...item, label: true }));
      markers.push({ center: [longitude, latitude], name: '中国', label: true, clickable: false });
      showUnplaced(controls);
    } else if (!country) {
      bounds = continent.bounds;
      choices = sorted(world.filter((item) => item.continent === continent.id)).map((item) => ({ ...item, type: 'country' }));
      shapes = choices;
      const active = new Set(regions.map(({ place }) => place?.country));
      markers = choices.filter(({ id }) => active.has(id) || id === 'JPN' || id === 'SGP').map((item) => ({ ...item, label: true }));
    } else {
      let data;
      try {
        data = await loadCountry(country.id);
      } catch {
        if (update === renderId) controls.replaceChildren(element('p', 'notice', '暂时无法读取该地区地图。'));
        return;
      }
      if (update !== renderId || mode !== 'map') return;
      const cities = embeddedCities(data, regions, country.id);
      bounds = mapBounds(current.shape ?? [], current.center);
      const mapCity = (city) => ({ ...city, type: 'city', country: country.id, city: city.id });
      if (current.type === 'country') {
        const isChina = country.id === 'CHN';
        const divisions = isChina ? data.divisions.filter(({ name }) => domesticGroup(name)) : data.divisions;
        shapes = sorted(divisions).map((item) => ({ ...item, type: 'division', disabled: isChina && !provincesWithRegions.has(item.id) }));
        const directCities = isChina ? [] : sorted(cities.filter(({ division }) => !division)).map(mapCity);
        choices = [...shapes, ...directCities];
        markers = choices.filter((item) => item.type === 'city');
      } else if (current.type === 'division') {
        choices = sorted(cities.filter(({ division }) => division === current.id)).map(mapCity);
        markers = choices;
      } else if (current.type === 'city' && current.id === LINGSHUI) {
        choices = ZONES.map((area) => ({ ...area, type: 'zone', country: country.id, city: LINGSHUI, zone: area.id, label: true }));
        markers = choices;
      } else {
        markers = [{ ...current, label: true, clickable: false }];
        showPosts(current);
        focusFeed = focusPosts;
      }
      const active = new Set(regions.filter(({ place }) => place?.country === country.id).map(({ place }) => place.city));
      markers = markers.map((item) => ({ ...item, stores: storeCount(item), label: item.label || active.has(item.city) || markers.length <= 3 }));
    }

    atlas.show(world, shapes, markers, bounds, current, focusFeed ? () => {
      if (update === renderId && mode === 'map') feed.querySelector('h2')?.focus();
    } : undefined);
    if (!choices.length) {
      if (current?.type === 'country' || current?.type === 'division') controls.append(element('p', 'notice atlas-empty', '暂无城市地图数据。'));
      return;
    }
    const types = new Set(choices.map(({ type }) => type));
    const labelText = types.size > 1 ? levels.division : choices[0].type === 'division' ? '选择省级行政区' : levels[choices[0].type];
    const label = element('label', 'atlas-select', labelText);
    const select = element('select');
    select.add(new Option('请选择', ''));
    for (const [index, item] of choices.entries()) {
      const total = storeCount(item);
      const option = new Option(total === undefined ? item.name : `${item.name} · ${total} 家店铺`, String(index));
      option.disabled = item.disabled === true;
      select.add(option);
    }
    select.addEventListener('change', () => {
      const choice = choices[select.value];
      if (choice && !choice.disabled) choose(choice);
    });
    label.append(select);
    controls.prepend(label);
  }

  async function renderList() {
    listView.replaceChildren(element('p', 'notice', '正在读取地区…'));
    if (!world) return;
    const locations = new Map();
    const countries = new Map(world.map((country) => [country.id, country]));
    const countryIds = new Set(['CHN', ...regions.flatMap(({ place }) => place ? [place.country] : [])]);
    let domesticDivisions = [];
    try {
      for (const [country, data] of await Promise.all(Array.from(countryIds, async (id) => [id, await loadCountry(id)]))) {
        if (country === 'CHN') domesticDivisions = sorted(data.divisions);
        const cities = new Map(embeddedCities(data, regions, country).map((city) => [city.id, city]));
        const divisions = new Map(data.divisions.map((division) => [division.id, division.name]));
        for (const { place } of regions.filter((entry) => entry.place?.country === country)) {
          const city = cities.get(place.city);
          if (!city) continue;
          const zone = ZONES.find(({ id }) => id === place.zone);
          const division = divisions.get(city.division) ?? '';
          const nation = countries.get(country);
          const name = zone ? `${city.name} · ${zone.name}` : city.name;
          locations.set(`${country}/${city.id}/${place.zone ?? ''}`, {
            ...place, name, division: city.division, cityName: city.name, zoneName: zone?.name,
            group: country === 'CHN' ? domesticGroup(division) : nation?.continent, countryName: nation?.name,
          });
        }
      }
    } catch {
      listView.replaceChildren(element('p', 'notice', '暂时无法读取部分地区，请刷新页面重试。'));
      showUnplaced(listView);
      return;
    }
    if (mode !== 'list') return;

    function placeEntry(place, label = place.name) {
      return button(label, 'place-button', () => showPosts(place, true));
    }

    function provinceEntries(divisions, places) {
      const entries = element('div', 'province-entries');
      for (const division of divisions) {
        const province = places.filter((place) => place.division === division.id);
        if (!province.length) {
          const unavailable = element('button', 'province-disabled', division.name);
          unavailable.type = 'button';
          unavailable.disabled = true;
          entries.append(unavailable);
          continue;
        }
        const panel = element('details', 'province-panel');
        panel.append(element('summary', '', division.name));
        const cities = element('div', 'region-places city-entries');
        for (const city of groupPlaces(province, 'city')) {
          const [place] = city;
          if (!city.some(({ zone }) => zone)) {
            cities.append(placeEntry(place, place.cityName));
            continue;
          }
          const cityPanel = element('details', 'city-panel');
          cityPanel.append(element('summary', '', place.cityName));
          const zones = element('div', 'region-places');
          zones.append(...city.map((entry) => placeEntry(entry, entry.zoneName ?? entry.name)));
          cityPanel.append(zones);
          cities.append(cityPanel);
        }
        panel.append(cities);
        entries.append(panel);
      }
      return entries;
    }

    function makeGroups(heading, groups, domestic = false) {
      const column = element('div', 'region-column');
      column.append(element('h2', '', heading));
      for (const [code, name] of groups) {
        const places = [...locations.values()].filter((place) => place.group === code);
        const items = domestic
          ? places.sort((a, b) => a.cityName.localeCompare(b.cityName, 'zh-CN'))
          : sorted(places);
        const box = element('details', 'region-group');
        box.open = items.length > 0;
        box.append(element('summary', '', name));
        if (domestic) {
          const divisions = domesticDivisions.filter((division) => domesticGroup(division.name) === code);
          box.append(provinceEntries(divisions, items));
        } else {
          const entries = element('div', 'region-places');
          for (const place of items) {
            const entry = placeEntry(place);
            if (place.countryName) entry.append(element('small', '', place.countryName));
            entries.append(entry);
          }
          if (!items.length) entries.append(element('p', 'region-empty', '暂无收录地区'));
          box.append(entries);
        }
        column.append(box);
      }
      return column;
    }

    const overseas = CONTINENTS.filter(({ id }) => id !== 'OC' || [...locations.values()].some((place) => place.group === id));
    listView.replaceChildren(makeGroups('国内', DOMESTIC_GROUPS.map((name) => [name, name]), true), makeGroups('国外', overseas.map(({ id, name }) => [id, name])));
    showUnplaced(listView);
  }

  showMode();
  try {
    world = await mapJson('world');
    showMode();
  } catch {
    mapView.replaceChildren(element('p', 'notice', '暂时无法读取世界地图，请刷新页面重试。'));
    listView.replaceChildren(element('p', 'notice', '暂时无法读取地区，请刷新页面重试。'));
  }
}
