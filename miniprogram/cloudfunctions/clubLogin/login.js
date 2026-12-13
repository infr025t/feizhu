const { createHash, randomBytes } = require('node:crypto');

const APP_ID = 'wxafd1cc69a999b5b9';
const CODE_MS = 3 * 60 * 1000;
const SESSION_MS = 2 * 60 * 60 * 1000;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const invalid = { error: 'invalid' };

function digest(purpose, value) {
  return createHash('sha256').update(APP_ID + ':' + purpose + ':' + value).digest('hex');
}

function member(id) {
  return id.slice(0, 10).toUpperCase();
}

// One record per account, containing either an unused login code or a browser session.
// Only the cloud function may read or write this collection.
async function handle(event, context, db) {
  const rows = db.collection('club_login');
  const now = Date.now();
  if (event?.Type === 'Timer' && event.TriggerName === 'expireClubLogins') {
    await rows.where({ expiresAt: db.command.lte(now) }).remove();
    return { ok: true };
  }
  const action = event?.action;
  if (['identify', 'issue', 'revoke'].includes(action)) {
    if (context.APPID !== APP_ID || typeof context.OPENID !== 'string' || !context.OPENID) return invalid;
    const id = digest('member', context.OPENID).slice(0, 32);
    if (action === 'identify') return { member: member(id) };
    if (action === 'revoke') {
      await rows.where({ _id: id }).remove();
      return { ok: true };
    }
    const code = Array.from(randomBytes(12), (byte) => alphabet[byte & 31]).join('');
    const expiresAt = now + CODE_MS;
    await rows.doc(id).set({ data: { proof: digest('code', code), expiresAt } });
    return { code, expiresAt, member: member(id) };
  }

  if (!['exchange', 'session', 'logout'].includes(action)) return invalid;
  const exchange = action === 'exchange';
  const secret = exchange ? event.code : event.token;
  const format = exchange ? /^[A-HJ-NP-Z2-9]{12}$/ : /^[0-9a-f]{64}$/;
  if (typeof secret !== 'string' || !format.test(secret)) return invalid;
  const proof = digest(exchange ? 'code' : 'session', secret);
  if (action === 'logout') {
    await rows.where({ proof }).remove();
    return { ok: true };
  }
  const active = { proof, expiresAt: db.command.gt(now) };
  const { data } = await rows.where(active).limit(1).get();
  const row = data[0];
  if (!row) return invalid;
  if (!exchange) return { member: member(row._id), expiresAt: row.expiresAt };

  const token = randomBytes(32).toString('hex');
  const expiresAt = now + SESSION_MS;
  // The conditional write, not the initial read, consumes the one-use code.
  const result = await rows.where({ _id: row._id, proof, expiresAt: db.command.gt(Date.now()) }).update({
    data: { proof: digest('session', token), expiresAt },
  });
  if (result.stats.updated !== 1) return invalid;
  return { token, expiresAt, member: member(row._id) };
}

module.exports = { handle };
