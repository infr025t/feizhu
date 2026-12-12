import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cameraFor, createStoreCounter, drawMarkers, markerAt, zoomDuration, zoomFrame } from '../docs/atlas-core.js';

const world = ['CHN', 'SGP', 'JPN'].map((id) => ({ id, continent: 'AS' }));
const campus = { country: 'CHN', division: 'HN', city: 'lingshui', zone: 'campus' };
const regions = [
  { name: '大学城', place: campus },
  { name: '大学城别名', place: campus },
  { name: '城外', place: { ...campus, zone: 'outside' } },
  { name: '新加坡', place: { country: 'SGP', city: 'sg' } },
  { name: '东京', place: { country: 'JPN', city: 'tokyo' } },
  '未定位',
];
const reviews = regions.map((r) => ({ region: r.name ?? r, restaurant: 'Ａ  店' }));
reviews.push({ region: '大学城', restaurant: 'a 店', campusDelivery: true },
  { region: '大学城', restaurant: '外卖', deliveryOnly: true },
  { region: '大学城', restaurant: '茶', category: 'tea' });

test('地图各级统计区分分区与同名异地店，同店去重，排除纯外卖和食品', () => {
  const count = createStoreCounter(reviews, regions, world);
  assert.equal(count(), 5);
  assert.equal(count({ type: 'continent', id: 'AS' }), 4);
  assert.equal(count({ type: 'continent', id: 'AF' }), 0);
  assert.equal(count({ type: 'country', id: 'CHN' }), 2);
  assert.equal(count({ type: 'division', country: 'CHN', id: 'HN' }), 2);
  assert.equal(count({ type: 'city', country: 'CHN', id: 'lingshui' }), 2);
  assert.equal(count({ type: 'zone', ...campus }), 1);
  assert.equal(count({ type: 'city', country: 'SGP', id: 'sg' }), 1);
  assert.equal(count({ type: 'city', country: 'JPN', id: 'tokyo' }), 1);
  assert.equal(count({ legacy: true, id: '未定位' }), 1);
});

test('越过日界线走近路，缩放过程连续，回退轨迹对称', () => {
  const a = cameraFor([-74, -72, 286, 86]);
  const b = cameraFor([-85, -57, -32, 15], a);
  assert.ok(Math.abs(b.longitude - a.longitude) < 180);
  const tiny = cameraFor([110, 18, 110.1, 18.1], a);
  assert.ok(zoomDuration(a, tiny) > zoomDuration(a, b));
  let previous = Infinity;
  for (let i = 0; i <= 20; i++) {
    const forward = zoomFrame(a, tiny, i / 20);
    const reverse = zoomFrame(tiny, a, 1 - i / 20);
    assert.ok(forward.horizontal < previous);
    assert.ok(Math.abs(forward.longitude - tiny.longitude) <= forward.horizontal / 2);
    for (const key of Object.keys(forward)) assert.ok(Math.abs(forward[key] - reverse[key]) < 1e-7);
    previous = forward.horizontal;
  }
});

test('标注避让且点击数字与名称都能进入正确的地区', () => {
  const ctx = { save() {}, restore() {}, measureText: (text) => ({ width: text.length * 10 }),
    fillText() {}, strokeText() {}, arc() {}, beginPath() {}, fill() {} };
  const points = drawMarkers(ctx, [
    { name: '亚洲', stores: 28, center: [135, 80] }, { name: '欧洲', stores: 0, center: [105, 82] },
  ], 300, 200, ([x, y]) => ({ x, y }), {}, 1);
  for (const { mark, box } of points) {
    assert.ok(box);
    for (const dy of [7, 22]) assert.equal(markerAt(points, box.left + 8, box.top + dy), mark);
  }
});

const path = new URL('../miniprogram/dist/atlas/atlas-data.js', import.meta.url);
test('微信地图逐级合计与所有分区实际帖子相符', { skip: !existsSync(path) }, async () => {
  const { locate, postsAt } = await import(path);
  const { distinctStores } = await import('../miniprogram/dist/shared/model.js');
  const trail = [];
  for (const id of ['AS', 'CHN', 'CHN-1775', 'lingshui']) {
    const scene = locate(trail);
    assert.ok(scene.options.every((option) => Number.isInteger(option.stores)));
    const chosen = scene.options.find((item) => item.id === id);
    trail.push(chosen);
    assert.equal(locate(trail).stores, chosen.stores);
  }
  const city = locate(trail);
  assert.equal(city.stores, city.options.reduce((sum, option) => sum + distinctStores(postsAt(option)), 0));
  for (const option of city.options) {
    const scene = locate([...trail, option]);
    assert.equal(scene.stores, distinctStores(postsAt(scene.leaf)));
  }
});
