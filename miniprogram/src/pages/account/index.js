import { accountAction, currentAccount, signOut } from '../../shared/account.js';
import { loginEnabled } from '../../shared/wechat-config.js';
import { themeKey } from '../../shared/model.js';

Page({
  data: { enabled: loginEnabled, dark: false, member: '', busy: false, message: '', code: '', seconds: 0 },
  onShow() {
    this.visible = true;
    this.setData({ dark: wx.getStorageSync(themeKey) === 'dark' });
    this.refresh();
  },
  onHide() { this.visible = false; clearTimeout(this.timer); },
  onUnload() { this.disposed = true; clearTimeout(this.timer); },

  back() {
    if (getCurrentPages().length > 1) wx.navigateBack();
    else wx.reLaunch({ url: '/pages/home/index' });
  },

  refresh() {
    clearTimeout(this.timer);
    if (!this.visible) return;
    const account = currentAccount();
    const seconds = Math.max(0, Math.ceil(((this.deadline || 0) - Date.now()) / 1000));
    const code = account && seconds ? this.data.code : '';
    const expired = this.data.code && !code;
    this.setData({ member: account?.member || '', code, seconds,
      message: expired ? '登录码已过期，请重新生成。' : this.data.message });
    if (account) this.timer = setTimeout(() => this.refresh(), code ? 1000 : Math.max(0, account.until - Date.now()));
  },

  async run(event) {
    const action = event.currentTarget.dataset.action;
    if (!this.data.enabled || this.data.busy) return;
    this.setData({ busy: true, message: '', code: '' });
    this.deadline = 0;
    try {
      const reply = await accountAction(action);
      if (this.disposed) return;
      if (action === 'issue') {
        this.deadline = reply.expiresAt;
        this.setData({ code: reply.code.match(/.{4}/g).join(' ') });
      } else if (action === 'revoke') {
        this.setData({ message: '已退出登录，网页登录和未使用的登录码均已失效。' });
      }
    } catch {
      if (!this.disposed) this.setData({ message: action === 'revoke'
        ? '已退出本机，未能确认网页退出。请到网页退出或稍后重试。'
        : '暂时无法验证微信身份，请检查网络后重试。仍可返回浏览评价。' });
    } finally {
      if (action === 'revoke') signOut();
      if (!this.disposed) {
        this.setData({ busy: false });
        this.refresh();
      }
    }
  },

  copyCode() {
    this.refresh();
    if (this.data.code) wx.setClipboardData({ data: this.data.code.replace(/ /g, '') });
  },
});
