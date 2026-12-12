import test from 'node:test';
import assert from 'node:assert/strict';
import { getRestaurants, drawRestaurant } from '../docs/draw.js';
import { matching } from '../docs/review-list.js';
import { submissionDraft, prepareSubmission, parseSubmission } from '../docs/submissions.js';
import { reviewImagePaths } from '../docs/review-photos.js';

const local = { restaurant: 'A 饭馆', region: '大学城', location: '一区', body: '好吃', rating: 8, createdAt: '2026-01-02' };
const data = [
  local,
  { ...local, restaurant: 'Ａ  饭馆', groupManaged: true, campusDelivery: true, rating: 6, createdAt: '2026-01-01' },
  { ...local, restaurant: '演示', example: true, rating: 10, createdAt: '2026-01-03' },
  { ...local, restaurant: '夜宵', region: '', deliveryOnly: true, rating: 9 },
  { ...local, restaurant: '茶', category: 'drink' },
  { ...local, restaurant: '面馆', region: '三亚', campusDelivery: true, groupManaged: true },
];

test('按地区抽签排除示例、纯外卖和食品，先筛选再按店名去重、平均', () => {
  assert.deepEqual(getRestaurants(data, '大学城'), [{ review: local, rating: 7, count: 2 }]);
  assert.equal(getRestaurants(data, '大学城', { groupOnly: true })[0].rating, 6);
  assert.equal(getRestaurants(data, '大学城', { includeExamples: true }).length, 2);
  assert.deepEqual(getRestaurants(data, ''), []);
});

test('大学城外卖看配送标签，不受上次堂食地区影响', () => {
  const options = { delivery: true };
  assert.deepEqual(getRestaurants(data, '三亚', options).map((item) => item.rating), [6, 9, 8]);
  assert.equal(getRestaurants(data, '大学城', { ...options, groupOnly: true }).length, 2);
});

test('三种权重、空列表和全零评分', () => {
  const choices = [{ rating: 10 }, { rating: 0 }];
  assert.equal(drawRestaurant(choices, 'uniform', () => .6), choices[1]);
  assert.equal(drawRestaurant(choices, 'weak', () => .6), choices[0]);
  assert.equal(drawRestaurant(choices, 'weak', () => .8), choices[1]);
  assert.equal(drawRestaurant(choices, 'strong', () => .99), choices[0]);
  assert.equal(drawRestaurant([], 'strong'), null);
  choices[0].rating = 0;
  assert.equal(drawRestaurant(choices, 'strong', () => .6), choices[1]);
});

test('搜索兼容全角字符和多个关键词，排序保留筛选且不改变原数组', () => {
  const posts = data.slice(0, 3);
  assert.deepEqual(matching(posts, 'ａ 好吃', true), [posts[1]]);
  assert.deepEqual(matching(posts, '', false, 'rating', true), [posts[1], local, posts[2]]);
  assert.deepEqual(matching(posts, '', false, 'published'), [posts[2], local, posts[1]]);
  assert.equal(posts[0], local);
});

test('草稿保留不完整文本和稳定栏目 ID，不保留无关字段', () => {
  assert.equal(submissionDraft({ kind: 'delivery', body: ' ' }), null);
  const draft = submissionDraft({ kind: 'packaged', category: 'tea', rating: '0', body: '正文\n', restaurant: '茶', groupManaged: true });
  assert.equal(draft.body, '正文\n');
  assert.equal('groupManaged' in draft, false);
  const prepared = prepareSubmission(draft);
  const parsed = parseSubmission({ number: 14, title: '[食评投稿] 茶', body: prepared.body });
  assert.equal(parsed.review.category, 'tea');
  assert.equal(parsed.review.rating, 0);
  assert.equal(prepareSubmission({ ...draft, body: '茶'.repeat(2000) }).url, null);
});

test('旧版单图和新版多图的封面按保存顺序去重', () => {
  const [a, b] = ['a', 'b'].map((id) => `./assets/reviews/${id.repeat(64)}.jpg`);
  assert.deepEqual(reviewImagePaths({ image: a, images: [a, b] }), [a, b]);
  assert.deepEqual(reviewImagePaths({ images: [b, a, b] }), [b, a]);
});
