# 肥猪俱乐部网页（feizhu）

静态网页位于 `docs/`。GitHub Pages 从 `main` 分支的 `/docs` 发布，无需安装依赖或构建。

修改前端脚本或样式后，在 `docs/index.html` 中更新样式和入口脚本的 `v` 参数。地区浏览模块会使用同一个版本参数。

- `docs/reviews.json` 保存公开评价，评分采用 0–10 分制。示例评价均带有「示例评价」标记。
- `docs/regions.json` 保存地区和城市定位。大学城排在抽签地区列表首位。陵水按大学城附近、大学城外浏览。
- `docs/packaged.json` 保存预包装食品栏目。食品评价在 `docs/reviews.json` 中以 `category` 指向栏目，群管理编写的评价使用 `groupManaged` 标签。
- `docs/group.json` 保存 QQ 群名称、群号和原始二维码图片路径。使用完整截图时，`crop` 可指定在网页内展示的正方形区域。
- 本地预览或编辑评价可通过配套的 `feizhu_ctrl` 仓库启动。管理端保存后，将改动的评价、地区数据和 `docs/assets/reviews/` 中的新图片一起提交并推送，GitHub Pages 会重新发布。
- `docs/manage/` 是可安装到手机主屏幕的管理应用。通过 GitHub 写入权限验证后，可以直接提交评价和地区。[手机端操作指南](https://infr025t.github.io/feizhu/manage/guide.html)

「其他地区」的悬浮按钮会展开为左侧导航，可从中选择世界地图或列表。点击导航外会把导航缩回原位。地图从洲逐级进入国家、省级行政区和城市，可用地图左上角的按钮返回上一级。日本和新加坡从国家直接到城市。国内列表按大区、省级行政区和城市展开，暂未收录地区的省级行政区会标灰。地图城市使用内置资料，缺少的城市可在管理端填写位置后加入。底图和行政区来自 [Natural Earth 5.1.2](https://www.naturalearthdata.com/about/)，无需调用在线地图服务。`tools/build-map-data.py` 将 Natural Earth 的 `ne_50m_admin_0_countries.geojson`、`ne_10m_admin_1_states_provinces.geojson` 和 `ne_10m_populated_places.geojson` 文件转换为发布数据。

列表中的地区帖子和所有帖子可以分别搜索。所有帖子的排序控件可在评分和发布时间之间切换，点击排序文字可切换正序和倒序。导航栏的日夜模式会保存在当前浏览器中。

未上传照片的帖子使用 `docs/assets/review-placeholder.png`。

抽签按地区和餐厅分组。同一家餐厅有多篇评价时取评分平均值。完全不加权时每家概率相同。弱加权把 50% 的概率均分给每家餐厅，另外 50% 按评分占比分配。强加权全部按评分占比分配。区域内评分全为 0 时均匀抽取。

