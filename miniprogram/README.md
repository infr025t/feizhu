# 肥猪俱乐部微信小程序

用微信开发者工具导入包含 `project.config.json` 的 `miniprogram/` 目录。工程用 `web-view` 打开仓库的手机版网页，首页、评价列表、地图、食品栏目、群二维码和抽签沿用同一套页面。网页内容更新后，小程序在下一次加载时读到新版本。

## 开发者工具预览

1. 以具有该小程序开发权限的微信账号登录开发者工具，在项目详情填写 AppID。仓库配置中的 `touristappid` 是导入占位值。
2. 工程默认指向当前 GitHub Pages 网站。开发阶段可用开发者工具的「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」选项试跑。
3. 首页路由是 `pages/site/index`。在自定义编译条件中加入 `view=delivery` 可直接打开大学城外卖，加入 `view=submit` 可直接打开投稿页。`screen=manage` 可打开统一管理端做测试。公开页面分享可保留当前页面、帖子和食品栏目。

## 正式提交审核前

1. 确认小程序主体支持 `web-view`，并准备可由主体验证的 HTTPS 业务域名。将同一份 `docs/` 页面部署到该域名，并把微信提供的域名校验文件放在规定位置。注册及备案以小程序后台的审核结果为准。[腾讯云业务域名配置指南](https://cloud.tencent.com/document/product/1301/100434) · [WebView 域名与主体要求](https://help.aliyun.com/zh/ims/user-guide/how-to-access-h5-sdk-in-wechat-applet)
2. 将 `src/site.js` 的 `siteBase` 改为该域名下的网页入口，保留末尾的 `/`。可将合规的自定义域名与 GitHub Pages 的同一发布源连接，避免同步两份网页。[GitHub Pages 自定义域名](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages)
3. 在开发者工具启用业务域名校验，预览并在 iOS、Android 真机核对各页面后，再上传提审。

小程序里的投稿表单沿用网页布局。由于 GitHub 投稿确认页属于外部域名，小程序内会生成可复制的投稿链接，供用户在浏览器打开并确认。长稿还可以单独复制原稿。投稿仍进入原来的审核列表。[微信 WebView 外链行为](https://developer.cloud.tencent.com/article/1547952)
