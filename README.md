# 肥猪俱乐部网页（feizhu）

静态网页位于 `docs/`。GitHub Pages 从 `main` 分支的 `/docs` 发布，无需安装依赖或构建。

- `docs/reviews.json` 保存公开评价，评分采用 0–10 分制。示例评价均带有「示例评价」标记。
- `docs/regions.json` 保存地区列表。大学城排在首位，新地区可在管理端添加。
- `docs/group.json` 保存群聊二维码的路径。添加图片后，将 `qr` 改为相对路径，例如 `./assets/qq-qr.png`。
- 本地预览或编辑评价可通过配套的 `feizhu_ctrl` 仓库启动。管理端保存后，提交并推送 `docs/reviews.json` 或 `docs/regions.json` 的改动，GitHub Pages 会重新发布。

抽签按地区和餐厅分组。同一家餐厅有多篇评价时取评分平均值。完全不加权时每家概率相同。弱加权把 50% 的概率均分给每家餐厅，另外 50% 按评分占比分配。强加权全部按评分占比分配。区域内评分全为 0 时均匀抽取。

