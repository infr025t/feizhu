import { loginEnabled, wechatEnv } from './wechat-config.js';

let initialized = false;
let account = null;

// Keep only a display number in memory. Every privileged action rechecks
// WeChat's actual identity in the cloud function.
export function currentAccount() {
  if (account && Date.now() >= account.until) account = null;
  return account;
}

export function accountLabel() {
  return loginEnabled ? (currentAccount() ? '我的' : '登录') : '';
}

export async function accountAction(action) {
  if (!loginEnabled || !wx.cloud) throw new Error('微信登录暂不可用，请继续以游客身份浏览。');
  if (!initialized) {
    wx.cloud.init({ env: wechatEnv, traceUser: false });
    initialized = true;
  }
  const { result } = await wx.cloud.callFunction({ name: 'clubLogin', data: { action } });
  if (action === 'revoke') {
    if (result?.ok !== true) throw new Error('未能撤销网页登录');
    return result;
  }
  if (!result || !/^[0-9A-F]{10}$/.test(result.member || '')) throw new Error('身份验证失败');
  if (action === 'identify') account = { member: result.member, until: Date.now() + 7200000 };
  if (action === 'issue' && (currentAccount()?.member !== result.member ||
      !/^[A-HJ-NP-Z2-9]{12}$/.test(result.code) || !Number.isFinite(result.expiresAt) || result.expiresAt <= Date.now())) {
    account = null;
    throw new Error('请重新登录');
  }
  return result;
}

export function signOut() {
  account = null;
}
