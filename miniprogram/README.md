# 肥猪俱乐部微信小程序

原生小程序直接运行在微信里。首页、大学城评价、其他地区地图和列表、预包装食品、大学城外卖、群聊、抽签和投稿表单沿用手机版网页的分区和数据。评价、二维码、图片和地图随包发布，浏览时无需配置业务域名。

## 构建和预览

1. 在代码仓库根目录运行 `python miniprogram/build.py`。脚本从 [评价仓库](https://github.com/infr025t/feizhu_reviews) 的 `main` 分支下载评价和配图。也可以用 `--content-dir` 指定已检出的评价仓库目录。如果缺少 Pillow，先运行 `python -m pip install Pillow`。构建产物位于 `miniprogram/dist/`。
2. 用 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html) 导入包含 `project.config.json` 的 `miniprogram/`，并使用有开发权限的微信账号登录。AppID 已填在工程配置里。
3. 在开发者工具点「编译」，再点「预览」并用微信扫码。从首页试走地区与地图、帖子详情和图片、投稿表单等流程。确认后点「上传」，随后在微信公众平台提交审核。

首页路由是 `pages/home/index`。自定义编译条件可用 `view=delivery` 打开大学城外卖，或用 `view=submit` 打开投稿页。

## 更新内容与审核投稿

- 管理端发布新评价或修改栏目后，重新运行构建并上传新版小程序。更新二维码时还需更新本地代码仓库。已发布的小程序读取随当前版本打包的内容。
- 投稿者在小程序填写表单，复制投稿链接并在系统浏览器登录 GitHub 确认提交。长稿可另行复制正文。审核和发布继续使用现有网页管理端。
