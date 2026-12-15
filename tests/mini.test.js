import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { reviewImagePaths } from '../docs/review-photos.js';

const home = new URL('../miniprogram/dist/pages/home/index.js', import.meta.url);
const skip = existsSync(home) ? false : '请先构建微信小程序';

test('小程序首页搜索、详情移除和只抽想吃共享本机清单', { skip }, async (t) => {
  const storage = new Map();
  let definition;
  globalThis.Page = (page) => { definition = page; };
  globalThis.wx = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    pageScrollTo() {}, showToast() {}, setNavigationBarTitle() {},
  };
  t.after(() => { delete globalThis.Page; delete globalThis.wx; });
  const { reviews } = await import('../miniprogram/dist/shared/model.js');
  const item = reviews.find((review) => review.region === '大学城' && review.service && !review.example);
  assert.ok(item);
  const makePage = () => ({
    ...definition, data: structuredClone(definition.data),
    setData(patch, callback) { Object.assign(this.data, patch); callback?.(); },
  });
  await import(home.href + '?wishlist');
  const list = makePage();
  t.after(() => list.onUnload());
  list.onLoad();
  list.onShow();
  list.homeInput({ detail: { value: item.restaurant } });
  list.searchAll();
  assert.equal(list.data.view, 'search');
  assert.ok(list.data.items.some((review) => review.id === item.id));
  list.toggleWish({ currentTarget: { dataset: { id: item.id } } });
  list.show('saved');
  assert.equal(list.data.items.length, 1);
  assert.ok(list.data.items[0].saved);
  list.show('today');
  list.changeDraw({ currentTarget: { dataset: { key: 'savedOnly' } }, detail: { value: ['saved'] } });
  list.draw();
  assert.equal(list.data.result.id, item.id);
  list.onShow();
  assert.equal(list.data.result.id, item.id);
  await import(new URL('../miniprogram/dist' + item.detailRoute + '.js', import.meta.url));
  const detail = makePage();
  detail.onLoad({ review: item.id });
  detail.onShow();
  assert.ok(detail.data.review.saved);
  detail.toggleWish();
  list.onShow();
  assert.equal(list.data.savedCount, 0);
  assert.equal(list.data.result, null);
  assert.ok(list.data.drawEmpty);
});

test('登录配置与网页一致，游客浏览无需初始化云开发', { skip }, async (t) => {
  const web = await import('../docs/wechat-config.js');
  const mini = await import('../miniprogram/dist/shared/wechat-config.js');
  assert.equal(mini.wechatEnv, web.wechatEnv);
  assert.equal(mini.loginEnabled, web.loginEnabled);
  let calls = 0;
  globalThis.wx = { get cloud() { calls++; return undefined; } };
  t.after(() => { delete globalThis.wx; });
  const account = await import('../miniprogram/dist/shared/account.js');
  assert.equal(account.accountLabel(), web.loginEnabled ? '登录' : '');
  if (!web.loginEnabled) {
    await import('../docs/wechat-login.js');
    await assert.rejects(account.accountAction('identify'), /暂不可用/);
  }
  assert.equal(calls, 0);
});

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
