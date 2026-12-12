import world from './world.js';
import packedCountries from './countries.js';
import { CONTINENTS, DOMESTIC_GROUPS, LINGSHUI, ZONES, customCity, domesticGroup, placeKey, regionName } from '../shared/geography.js';
import { dining, regions } from '../shared/model.js';
import { createStoreCounter } from '../shared/atlas-core.js';

export { world };
const storeCount = createStoreCounter(dining, regions, world);
const counted = (item) => ({ ...item, stores: storeCount(item) });
const countries = Object.fromEntries(Object.entries(packedCountries).map(([code, { cities, divisions }]) => [code, {
  cities: cities.map(([id, name, division, center]) => ({ id, name, division, center })),
  divisions: divisions.map(([id, name, center, shape]) => ({ id, name, center, shape })),
}]));
const sorted = (items) => [...items].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
const locations = regions.filter(({ place }) => place).map(({ name, place }) => ({ ...place, region: name }));
const registered = new Map(locations.map((place) => [place.region, placeKey(place)]));
const byPlace = new Map();
for (const review of dining) {
  const key = registered.get(review.region);
  if (!key) continue;
  if (!byPlace.has(key)) byPlace.set(key, []);
  byPlace.get(key).push(review);
}

export function postsAt(leaf) {
  if (!leaf) return dining;
  return leaf.legacy ? dining.filter((review) => review.region === leaf.id) : byPlace.get(placeKey(leaf)) ?? [];
}

function city(country, item) {
  return counted({ ...item, type: 'city', country, city: item.id });
}

function cities(country) {
  const defaults = countries[country]?.cities ?? [];
  const known = new Map(defaults.map((item) => [item.id, item]));
  for (const place of locations) if (place.country === country && place.cityName && !known.has(place.city)) known.set(place.city, customCity(place));
  return [...known.values()];
}

function viewport(shape, center) {
  const [longitude, latitude] = center;
  let west = longitude - .18, east = longitude + .18, south = latitude - .14, north = latitude + .14;
  for (const polygon of shape ?? []) for (const [raw, y] of polygon[0] ?? []) {
    const x = longitude + (((raw - longitude + 540) % 360) - 180);
    west = Math.min(west, x); east = Math.max(east, x);
    south = Math.min(south, y); north = Math.max(north, y);
  }
  return [west, south, east, north];
}

const continents = new Map(CONTINENTS.map((item) => [item.id, counted({ ...item, type: 'continent' })]));
const nations = new Map(world.map((item) => [item.id, counted({ ...item, type: 'country' })]));
const china = nations.get('CHN');
const worldBounds = [china.center[0] - 180, -72, china.center[0] + 180, 86];
const base = world.map((item) => ({ ...item, color: '#c9d4c4' }));

export function locate(trail) {
  return { ...sceneFor(trail), stores: storeCount(trail[trail.length - 1]) };
}

function sceneFor(trail) {
  const current = trail[trail.length - 1];
  if (!current) return {
    options: [...continents.values()], bounds: worldBounds, markers: [...continents.values()],
    shapes: world.map((item) => ({ ...item, color: continents.get(item.continent)?.color, target: continents.get(item.continent) })),
  };
  if (current.type === 'continent') {
    const options = sorted([...nations.values()].filter((item) => item.continent === current.id));
    const ids = new Map(options.map((item) => [item.id, item]));
    return { options, bounds: current.bounds, markers: options.filter((item) => locations.some((place) => place.country === item.id) || ['JPN', 'SGP'].includes(item.id)),
      shapes: base.map((item) => ({ ...item, target: ids.get(item.id), color: ids.has(item.id) ? '#a9bd95' : item.color })) };
  }
  const country = trail[1]?.id;
  const province = trail.find((item) => item.type === 'division');
  const divisions = countries[country]?.divisions ?? [];
  const backdrop = divisions.some((item) => item.shape.length) ? base.filter((item) => item.id !== country) : base;
  const local = province ? [...backdrop, ...divisions.map((item) => ({ ...item, highlighted: item.id === province.id,
    color: item.id === province.id ? '#a9bd95' : '#c9d4c4' }))] : base;
  if (current.type === 'country') {
    const options = divisions
      .filter((item) => country !== 'CHN' || domesticGroup(item.name))
      .map((item) => counted({ ...item, type: 'division', country, disabled: country === 'CHN' && !locations.some((place) => place.country === country && place.division === item.id) }));
    const direct = country === 'CHN' ? [] : sorted(cities(country).filter(({ division }) => !division)).map((item) => city(country, item));
    return { options: [...sorted(options), ...direct], bounds: viewport(current.shape, current.center), markers: [...options.filter((item) => item.stores), ...direct],
      shapes: [...backdrop, ...options.map((item) => ({ ...item, color: item.disabled ? '#c9c9c0' : '#a9bd95', target: item.disabled ? null : item }))] };
  }
  if (current.type === 'division') {
    const options = sorted(cities(country).filter(({ division }) => division === current.id)).map((item) => city(country, item));
    return { options, bounds: viewport(current.shape, current.center), markers: options, shapes: local };
  }
  if (current.type === 'city' && current.id === LINGSHUI) {
    const options = ZONES.map((item) => {
      const leaf = { ...item, type: 'zone', country, city: LINGSHUI, zone: item.id };
      return counted(leaf);
    });
    return { options, bounds: viewport(null, current.center), markers: options, shapes: local };
  }
  const leaf = counted(current);
  const [x, y] = current.center;
  const bounds = current.type === 'zone' ? [x - .07, y - .055, x + .07, y + .055] : viewport(null, current.center);
  return { options: [], bounds, markers: [leaf], shapes: local, leaf };
}

function makeLocations() {
  const available = new Map();
  for (const place of locations) {
    const item = cities(place.country).find(({ id }) => id === place.city);
    if (!item) continue;
    const division = countries[place.country]?.divisions.find(({ id }) => id === place.division);
    const nation = nations.get(place.country);
    const zone = ZONES.find(({ id }) => id === place.zone);
    const label = zone ? `${item.name} · ${zone.name}` : item.name;
    available.set(placeKey(place), { ...place, id: placeKey(place), name: label, province: division?.name ?? '',
      heading: place.country === 'CHN' ? domesticGroup(division?.name ?? '') : `${continents.get(nation?.continent)?.name ?? ''} · ${nation?.name ?? ''}` });
  }
  return sorted([...available.values()]);
}

export function geographicGroups() {
  const places = makeLocations();
  const provinces = countries.CHN?.divisions ?? [];
  const domestic = DOMESTIC_GROUPS.map((name) => ({ id: name, name, provinces: sorted(provinces.filter(({ name: province }) => domesticGroup(province) === name))
    .map((province) => ({ ...province, locations: places.filter((place) => place.country === 'CHN' && place.division === province.id) })) }));
  const outside = new Map();
  for (const place of places.filter(({ country }) => country !== 'CHN')) {
    if (!outside.has(place.heading)) outside.set(place.heading, []);
    outside.get(place.heading).push(place);
  }
  const known = new Set(regions.map(regionName));
  const unplaced = [...new Set([...regions.filter(({ place }) => !place).map(regionName), ...dining.map(({ region }) => region).filter((name) => !known.has(name))])].filter(Boolean)
    .map((name) => counted({ id: name, name, legacy: true }));
  return { domestic, foreign: [...outside].map(([name, places]) => ({ id: name, name, places })), unplaced, places };
}
