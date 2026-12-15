import test from 'node:test';
import assert from 'node:assert/strict';
import { formatGroupSubmission, parseGroupSubmission } from '../docs/group-submission.js';
import { checkGroupDuplicate } from '../docs/manage/data.js';

const categories = [{ id: 'beverage', name: '饮品' }, { id: 'soft', name: '饮料', parent: 'beverage' }];
const meal = {
  restaurant: '茶｜食堂：A', kind: 'both', rating: '8.5', region: '大学城', location: '一区',
  body: '现炒 🥬\n\n评分｜9.9 / 10\n【评价正文】\n辣度可选。',
};

test('群投稿四种类型往返保留正文、零分、地区和食品子栏目，不夹带管理字段', () => {
  for (const kind of ['dining', 'both', 'delivery', 'packaged']) {
    const dining = kind === 'dining' || kind === 'both';
    const input = { ...meal, kind, category: 'soft', location: dining ? meal.location : '', rating: dining ? '8.5' : '0',
      groupManaged: true, example: true, images: ['unexpected'], id: 'private' };
    const text = formatGroupSubmission(input, categories);
    if (kind === 'packaged') assert.match(text, /栏目｜饮品 \/ 饮料/);
    const parsed = parseGroupSubmission(text.replaceAll('\n', '\r\n'), categories);
    assert.deepEqual(parsed, {
      kind, restaurant: meal.restaurant, body: meal.body, rating: dining ? 8.5 : 0, category: kind === 'packaged' ? 'soft' : '',
      location: input.location, region: dining ? '大学城' : '',
    });
    assert.doesNotMatch(text, /unexpected|private|groupManaged|example/);
  }
});

test('群投稿拒绝缺失片段、非法打分、伪造标签、重复字段与无效栏目', () => {
  const text = formatGroupSubmission(meal, categories);
  for (const damaged of [text.slice(5), text.split('【评价正文】')[0], text.replace('8.5', '11'),
    text.replace('8.5', '3.21'), text.replace('评分｜', '群管理编写｜是\n评分｜'),
    text.replace('地点｜', '类型｜仅外卖\n地点｜'), text.replace('地区｜', '栏目｜酒水\n地区｜')]) {
    assert.throws(() => parseGroupSubmission(damaged, categories));
  }
  const packaged = formatGroupSubmission({ ...meal, kind: 'packaged', category: 'soft' }, categories);
  assert.throws(() => parseGroupSubmission(packaged, []), /栏目/);
  assert.throws(() => formatGroupSubmission({ ...meal, body: '字'.repeat(6001) }, categories));
  const long = { ...meal, body: '字'.repeat(6000) };
  assert.equal(parseGroupSubmission(formatGroupSubmission(long, categories), categories).body.length, 6000);
});

test('群稿在导入时和发布时均能识别已发布的相同评价，允许同店新评价', () => {
  const post = { id: 'a', ratingScale: 10, restaurant: meal.restaurant, region: meal.region,
    location: meal.location, body: meal.body, rating: 8.5, campusDelivery: true };
  const incoming = parseGroupSubmission(formatGroupSubmission(meal, categories), categories);
  assert.throws(() => checkGroupDuplicate([post], incoming), /相同/);
  assert.throws(() => checkGroupDuplicate([post], { ...post, id: 'b', body: post.body.replaceAll('\n', '\r\n') }), /相同/);
  assert.doesNotThrow(() => checkGroupDuplicate([post], { ...incoming, body: '这是另一份评价' }));
  assert.doesNotThrow(() => checkGroupDuplicate([post], { ...incoming, kind: 'dining' }));
  assert.doesNotThrow(() => checkGroupDuplicate([post], { ...incoming, region: '三亚' }));
});
