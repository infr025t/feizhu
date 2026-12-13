import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { reviewImagePaths } from '../docs/review-photos.js';

const home = new URL('../miniprogram/dist/pages/home/index.js', import.meta.url);
const skip = existsSync(home) ? false : '请先构建微信小程序';

test('小程序每篇评价的全部详情图均为所属分包内的真实 JPEG', { skip }, async () => {
  const dist = new URL('../../', home);
  const { default: snapshot } = await import(new URL('shared/data.js', dist));
  const { subpackages } = JSON.parse(readFileSync(new URL('app.json', dist), 'utf8'));
  for (const review of snapshot.reviews) {
    const originals = reviewImagePaths(review);
    assert.equal(review.photos.length, originals.length);
    const root = review.detailRoute.split('/')[1];
    assert.ok(subpackages.some((pkg) => pkg.root === root && pkg.pages.includes('index')));
    for (const [index, path] of review.photos.entries()) {
      const hash = originals[index].split('/').pop().split('.')[0];
      assert.ok(path.startsWith(`/${root}/assets/${hash}`) && path.endsWith('.jpg'));
      const file = readFileSync(new URL(path.slice(1), dist));
      assert.equal(file.readUInt16BE(0), 0xffd8);
      assert.equal(file.readUInt16BE(file.length - 2), 0xffd9);
    }
  }
});

test('小程序切页、退出、重进和清空草稿，改稿后不再复制旧链接', { skip }, async (t) => {
  const storage = new Map();
  let config;
  globalThis.Page = (page) => { config = page; };
  globalThis.wx = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    removeStorageSync: (key) => storage.delete(key),
    pageScrollTo() {},
    showModal({ success }) { success({ confirm: true }); },
  };
  t.after(() => { delete globalThis.Page; delete globalThis.wx; });
  await import(home);
  function open() {
    const page = {
      ...config,
      data: structuredClone(config.data),
      setData(patch, callback) {
        for (const [path, value] of Object.entries(patch)) {
          const parts = path.split('.');
          const field = parts.pop();
          parts.reduce((obj, part) => obj[part], this.data)[field] = value;
        }
        callback?.();
      },
    };
    page.onLoad({ view: 'submit' });
    page.onShow();
    return page;
  }
  const edit = (page, key, value) => page.editText({ currentTarget: { dataset: { key } }, detail: { value } });
  const first = open();
  for (const [name, value] of Object.entries({ rating: '8.7', restaurant: '试吃', location: '大学城', body: '原文' })) {
    edit(first, name, value);
  }
  first.show('home');
  first.show('submit');
  assert.equal(first.data.draftText.body, '原文');
  first.submitReview({ detail: { value: first.data.draftText } });
  assert.ok(decodeURIComponent(first.data.handoff.url).endsWith('原文'));
  edit(first, 'body', '改稿');
  assert.equal(first.data.handoff, null);
  first.onHide();
  first.onUnload();
  const next = open();
  assert.equal(next.data.draftText.body, '改稿');
  assert.equal(next.data.hasDraft, true);
  next.clearDraft();
  assert.equal(next.data.draftText.body, '');
  assert.equal(open().data.hasDraft, false);
  next.show('today');
  next.chooseScope({ currentTarget: { dataset: { scope: 'delivery' } } });
  assert.ok(next.pool.every(({ review }) => !review.example && (review.deliveryOnly || review.campusDelivery)));
  next.draw();
  next.changeFilter({ detail: { value: ['managed'] } });
  assert.ok(next.pool.every(({ review }) => review.groupManaged));
  assert.equal(next.data.result, null);
  next.onUnload();
});
