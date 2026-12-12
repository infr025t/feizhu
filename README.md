# 肥猪俱乐部网页（feizhu）

静态网页位于 `docs/`。GitHub Pages 从 `main` 分支的 `/docs` 发布，无需安装依赖或构建。

微信小程序工程位于 [`miniprogram/`](miniprogram/README.md)。构建时从评价仓库打包评价、地区、栏目和配图，地图和群二维码沿用代码仓库的素材。

修改前端脚本或样式后，在 `docs/index.html` 中更新样式和入口脚本的 `v` 参数。地区浏览模块会使用同一个版本参数。

- [评价仓库 `feizhu_reviews`](https://github.com/infr025t/feizhu_reviews) 保存 `reviews.json`、`assets/reviews/`、`regions.json` 和 `packaged.json`。网页从评价仓库的 GitHub Pages 读取数据，管理端直接向该仓库提交改动。
- 评价采用 0–10 分制，示例评价均带有「示例评价」标记，群管理编写的评价使用 `groupManaged` 标签。食品评价通过 `category` 指向栏目。
- 地区记录包含城市定位。大学城排在抽签地区列表首位。陵水按大学城附近、大学城外浏览。
- 餐厅评价按「仅堂食」「仅外卖」「堂食＋外卖」展示。使用 `campusDelivery` 的堂食＋外卖评价也会出现在大学城外卖。同一区域的店铺统计按店名去重，外卖板块直接读取原评价。
- 使用 `deliveryOnly` 的评价只归入大学城外卖，地区字段为空，从地区列表、地图店铺数和地区抽签中排除。
- `docs/group.json` 保存 QQ 群名称、群号和原始二维码图片路径。使用完整截图时，`crop` 可指定在网页内展示的正方形区域。
- `docs/manage/` 是电脑和手机共用的管理应用，可安装到手机主屏幕。通过 GitHub 写入权限验证后，可以直接提交评价、地区和食品栏目。[管理端操作指南](https://infr025t.github.io/feizhu/manage/guide.html)
- 通过 [在线投稿](https://infr025t.github.io/feizhu/?view=submit) 填写评价，再用 GitHub 账号提交到评价仓库的公开 Issues。管理端把通过的稿件发布到 `reviews.json`，并在评价仓库的 `submission-decisions.json` 记录审核结果。迁移前的投稿也可继续审核。

「其他地区」的悬浮按钮会展开为左侧导航，可从中选择世界地图或列表。点击导航外会把导航缩回原位。地图从洲逐级进入国家、省级行政区和城市，可用地图左上角的按钮返回上一级。日本和新加坡从国家直接到城市。国内列表按大区、省级行政区和城市展开，暂未收录地区的省级行政区会标灰。地图城市使用内置资料，缺少的城市可在管理端填写位置后加入。底图和行政区来自 [Natural Earth 5.1.2](https://www.naturalearthdata.com/about/)，无需调用在线地图服务。`tools/build-map-data.py` 将 Natural Earth 的 `ne_50m_admin_0_countries.geojson`、`ne_10m_admin_1_states_provinces.geojson` 和 `ne_10m_populated_places.geojson` 文件转换为发布数据。

大学城评价、大学城外卖、预包装食品和地区帖子均可独立搜索，显示匹配篇数。点排序控件右侧箭头选择按评分或发布时间排序，点击排序文字切换顺序。导航栏的日夜模式和群管理筛选会保存在当前浏览器中。

在线投稿自动保存一份本机草稿，重新打开可继续写。生成链接后如果改稿，请重新生成并复制链接。只有在 GitHub 上确认提交才会进入审核，提交后请手动清空草稿。管理端编辑评价时可选封面，第一张图片用作列表缩略图。

未上传照片的帖子使用 `docs/assets/review-placeholder.png`。

抽签可选「按地区堂食」或「大学城外卖」。外卖包含仅外卖与可送大学城的堂食店，不受堂食地区选择影响。默认跳过示例，支持仅使用群管理编写的评价。同店多篇取符合条件的评分平均值。完全不加权时每家概率相同。弱加权把 50% 的概率均分给每家餐厅，另外 50% 按评分占比分配。强加权全部按评分占比分配。区域内评分全为 0 时均匀抽取。

运行 `node --test` 检查抽签、筛选、排序、投稿和配图逻辑。小程序页面测试使用本地构建产物，请先运行 `python miniprogram/build.py`。

