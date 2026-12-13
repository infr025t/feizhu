import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handle } from '../miniprogram/cloudfunctions/clubLogin/login.js';

const { appid } = JSON.parse(readFileSync(new URL('../miniprogram/project.config.json', import.meta.url)));
const alice = { APPID: appid, OPENID: 'test-account-one' };
const bob = { APPID: appid, OPENID: 'test-account-two' };

// Model CloudBase's atomic conditional update. Return snapshots for concurrent readers.
function fixture() {
  const records = new Map();
  const db = {
    command: { gt: (n) => (v) => v > n, lte: (n) => (v) => v <= n },
    collection(name) {
      assert.equal(name, 'club_login');
      return {
        doc(id) { return { set({ data }) { records.set(id, { _id: id, ...data }); } }; },
        where(condition) {
          const matches = () => [...records.values()].filter((row) => Object.entries(condition)
            .every(([key, value]) => typeof value === 'function' ? value(row[key]) : row[key] === value));
          return {
            limit(n) { return { get: () => ({ data: structuredClone(matches().slice(0, n)) }) }; },
            update({ data }) {
              const rows = matches();
              for (const row of rows) Object.assign(row, data);
              return { stats: { updated: rows.length } };
            },
            remove() { for (const row of matches()) records.delete(row._id); },
          };
        },
      };
    },
  };
  return { records, call: (data, context = {}) => handle(data, context, db) };
}

test('只信任指定小程序的微信上下文，客户端传入的身份无效', async () => {
  const { call, records } = fixture();
  for (const action of ['identify', 'issue', 'revoke']) {
    assert.equal((await call({ action, ...alice })).error, 'invalid');
    assert.equal((await call({ action }, { ...alice, APPID: 'another-app' })).error, 'invalid');
  }
  const first = await call({ action: 'identify' }, alice);
  assert.match(first.member, /^[0-9A-F]{10}$/);
  assert.deepEqual(first, await call({ action: 'identify', ...bob }, alice));
  assert.notEqual(first.member, (await call({ action: 'identify' }, bob)).member);
  assert.equal(records.size, 0);
});

test('同一个登录码并发兑换仅一次成功，服务端不保留原始身份、登录码或令牌', async () => {
  const { call, records } = fixture();
  const { member, code } = await call({ action: 'issue' }, alice);
  assert.match(code, /^[A-HJ-NP-Z2-9]{12}$/);
  assert.ok(!JSON.stringify([...records]).includes(code));
  const exchange = () => call({ action: 'exchange', code });
  const replies = await Promise.all([exchange(), exchange(), exchange()]);
  assert.equal(replies.filter((r) => r.error === 'invalid').length, 2);
  const web = replies.find((r) => r.token);
  assert.equal(web.member, member);
  assert.equal((await exchange()).error, 'invalid');
  assert.equal((await call({ action: 'session', token: web.token })).member, member);
  const saved = JSON.stringify([...records]);
  for (const secret of [code, web.token, alice.OPENID]) assert.ok(!saved.includes(secret));
  assert.equal((await call({ action: 'session', token: { value: web.token } })).error, 'invalid');
  await call({ action: 'logout', token: web.token });
  assert.equal((await call({ action: 'session', token: web.token })).error, 'invalid');
});

test('换码、跨端退出和过期清理仅影响对应会话', async (t) => {
  const { call, records } = fixture();
  let now = 1700000000000;
  t.mock.method(Date, 'now', () => now);
  const issue = async (user) => (await call({ action: 'issue' }, user)).code;
  const exchange = (code) => call({ action: 'exchange', code });
  const session = (token) => call({ action: 'session', token });
  const before = await issue(alice);
  const next = await issue(alice);
  assert.equal((await exchange(before)).error, 'invalid');
  const a = await exchange(next);
  const b = await exchange(await issue(bob));
  await call({ action: 'revoke' }, alice);
  assert.equal((await session(a.token)).error, 'invalid');
  assert.equal((await session(b.token)).member, b.member);
  const stale = await issue(alice);
  now += 180000;
  assert.equal((await exchange(stale)).error, 'invalid');
  const cleanup = () => call({ Type: 'Timer', TriggerName: 'expireClubLogins' });
  await cleanup();
  assert.equal(records.size, 1);
  now = b.expiresAt;
  assert.equal((await session(b.token)).error, 'invalid');
  await cleanup();
  assert.equal(records.size, 0);
});
