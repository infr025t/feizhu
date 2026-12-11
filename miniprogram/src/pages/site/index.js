const { siteBase, websiteUrl, sharePath } = require('../../site.js');

Page({
  data: { pageUrl: '', failed: false },

  onLoad(options) {
    this.initial = options;
    this.retry();
  },

  retry() {
    this.setData({ pageUrl: websiteUrl(this.initial), failed: false });
  },

  onWebError() {
    this.setData({ pageUrl: '', failed: true });
  },

  copyWebsite() {
    wx.setClipboardData({ data: siteBase });
  },

  onShareAppMessage(options) {
    return { title: '肥猪俱乐部', path: sharePath(options && options.webViewUrl, this.initial) };
  },
});
