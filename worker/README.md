# 启用免登录直接投稿

未配置时，网页只显示 [QQ 群投稿](https://infr025t.github.io/feizhu/?view=submit&via=qq) 和 GitHub 投稿。启用后，读者在原表单里填好文字、确认公开并完成人机验证，就能直接提交。用站点账号代投的 Issue 会进入管理端原有的「审核 GitHub 投稿」列表。通过审核后才会进入网页的评价列表。

**原稿在提交时就会公开。** [评价仓库的 Issues](https://github.com/infr025t/feizhu_reviews/issues) 会显示令牌所属账号，正文标明网页访客代投。若希望审核前保密，请勿启用这条通道。访客文字有可能违规，站点账号仍需处理举报和垃圾稿件。「不采用」只记录审核结果，无法撤回公开稿件。需要图片时可用 QQ 群投稿，管理员在审核时添加图片。

## 1. 准备单独的 GitHub 令牌

打开 [Fine-grained personal access tokens](https://github.com/settings/personal-access-tokens/new?name=feizhu-submit&target_name=infr025t&issues=write&expires_in=90)，核对名称和到期时间。按下表选择，生成后保存在自己的密码管理器中。

| 设置项 | 选择 |
| --- | --- |
| Resource owner | `infr025t` |
| Repository access | Only select repositories → `feizhu_reviews` |
| Repository permissions → Issues | Read and write |
| Metadata | 保留自动授予的只读权限 |
| 其他权限 | 全部保持 No access，包括 Contents、Actions 和 Administration |

这个权限也能改动目标仓库的其他 Issue。仅将专用令牌放进下一步的 Worker Secret，不复用管理端令牌，不在聊天里发送，也不要放在网页、仓库、命令参数、截图或构建产物中。参阅 [GitHub 创建 Issue 所需权限](https://docs.github.com/en/rest/issues/issues#create-an-issue) 和 [凭据保管说明](https://docs.github.com/en/rest/authentication/keeping-your-api-credentials-secure)。

## 2. 配置人机验证与投稿接口

主站的 `feizhu-submit` 服务已部署。首次配置时只需创建 Turnstile 小组件，并在 [Workers 控制台](https://dash.cloudflare.com/?to=/:account/workers-and-pages) 打开 `feizhu-submit` → Settings → Variables and Secrets → Add。类型都选 Secret，添加 `TURNSTILE_SECRET` 和 `ISSUE_TOKEN` 后点 Deploy 保存。继续第 3 节填写站点公钥即可，无需再次运行部署命令。

1. 登录 [Cloudflare](https://dash.cloudflare.com/)，选择 Workers Free。个人项目可用 [workers.dev 默认地址](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)，无需购买域名。先确认账户已设置 workers.dev 子域名。
2. 在 [Turnstile 控制台](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/) 新建 Managed 小组件。主机名填 `infr025t.github.io`，不要加路径。当前代码使用标准全球端点，对应 Rest of World。记下公开的 **Site Key** 和私密的 **Secret Key**。中国境内专用端点使用[另一套企业配置](https://developers.cloudflare.com/turnstile/get-started/turnstile-in-china/)，不能混用。建议先在校园网和手机流量下检查默认地址与验证组件的可用性，保留 QQ 渠道。
3. 若要在新账号部署，在项目的 `web/worker` 文件夹打开 PowerShell。以下命令会登录并部署到你选择的 Cloudflare 账号。请先核对账号和服务名 `feizhu-submit`，防止覆盖同名服务。

```powershell
npx --yes wrangler@4 login --device --scopes account:read user:read workers_scripts:write
npx --yes wrangler@4 deploy
npx --yes wrangler@4 secret put TURNSTILE_SECRET
npx --yes wrangler@4 secret put ISSUE_TOKEN
```

等命令提示输入后，再分别粘贴 Turnstile 的 **Secret Key** 和第 1 步的 **GitHub 令牌**。也可在 Worker 的 Settings → Variables and Secrets 中添加同名的 [Secret](https://developers.cloudflare.com/workers/configuration/secrets/)。缺任一密钥，接口都不会代发。部署输出中的 `https://feizhu-submit.你的子域名.workers.dev` 是服务地址。

## 3. 启用网页入口

只需在 [guest-submission.js](../docs/guest-submission.js) 中设置两项公开信息。

- `endpoint` 填完整的服务地址，末尾加 `/submit`。
- `sitekey` 填 Turnstile 的公开 **Site Key**。

同时递增 [app.js](../docs/app.js) 里 `guest-submission.js` 的版本号，以及 [index.html](../docs/index.html) 里 `app.js` 的版本号，然后将网页改动推送至 `feizhu` 的 `main` 分支。两个公开值中缺少任何一项时，「直接投稿」按钮保持隐藏。

打开 [在线投稿](https://infr025t.github.io/feizhu/?view=submit)，确认「直接投稿」为默认选项。首次真实提交会创建公开 Issue，请用获准公开的稿件。收到编号后，到[管理端](https://infr025t.github.io/feizhu/manage/)点「审核 GitHub 投稿」，核对「网页访客代投」、内容和评分。该标记只表示稿件格式，不证明作者身份。不要自动勾选「群管理编写」。

## 停用和排查

- **立即停用**可撤销专用 GitHub 令牌，或删除 Worker 中的 `ISSUE_TOKEN`。再清空网页的 `endpoint` 并更新版本号发布，恢复原有两种入口。令牌可能泄漏时请立即撤销，检查公开 Issues 后再更换。
- **验证无法加载**时可切换到 QQ 群投稿，保留当前草稿。请核实组件主机名及密钥配对。服务端还会检查验证结果的主机名和 `submit_review` 操作名。
- **频率限制**按每个 Cloudflare 节点、同一来源 IP 每分钟约 6 次请求配置，校园网可能共用出口。这是[近似限流](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)，无法保证杜绝垃圾稿。配置中的 `57311` 应避免与同账号的其他限流规则共用。
- **提交结果不明**时先查看 Issues，避免重复提交。更换到期令牌只需更新 Worker Secret。若希望在 GitHub 上将所有者与投稿账号彻底分开，后续可以改用 [GitHub App](https://docs.github.com/en/apps/overview)。
- **本地检查**可在 `web` 下运行 `node --test`，在 `web/worker` 下运行 `npx --yes wrangler@4 deploy --dry-run`。这两项检查不需要令牌，也不会创建 Issue。
