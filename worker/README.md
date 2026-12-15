# 启用免登录直接投稿

未配置时，网页只显示 [QQ 群投稿](https://infr025t.github.io/feizhu/?view=submit&via=qq) 和 GitHub 投稿。启用后，读者在原表单里填好文字、确认公开并完成人机验证，就能直接提交。用站点账号代投的 Issue 会进入管理端原有的「审核 GitHub 投稿」列表。通过审核后才会进入网页的评价列表。

**原稿在提交时就会公开。** [评价仓库的 Issues](https://github.com/infr025t/feizhu_reviews/issues) 会显示令牌所属账号，正文标明网页访客代投。若希望审核前保密，请勿启用这条通道。访客文字有可能违规，站点账号仍需处理举报和垃圾稿件。「不采用」只记录审核结果，无法撤回公开稿件。需要图片时可用 QQ 群投稿，管理员在审核时添加图片。

## 1. 准备单独的 GitHub 令牌

打开 [GitHub 的专用令牌创建页](https://github.com/settings/personal-access-tokens/new?name=feizhu-submit&target_name=infr025t&issues=write&expires_in=90)，名称预填为 `feizhu-submit`，有效期预填为 90 天。按下表核对，点「生成令牌」后保存在自己的密码管理器中。

| 设置项 | 选择 |
| --- | --- |
| 资源所有者（Resource owner） | `infr025t` |
| 仓库访问权限（Repository access） | 仅选择指定仓库（Only select repositories），只选 `feizhu_reviews` |
| 仓库权限 → 议题（Issues） | 读取和写入（Read and write） |
| 元数据（Metadata） | 保留自动授予的只读权限 |
| 其他权限 | 全部保持无访问权限，包括仓库内容、自动化和管理权限 |

这个权限也能改动目标仓库的其他 Issue。仅将专用令牌放进下一步的 Worker Secret，不复用管理端令牌，不在聊天里发送，也不要放在网页、仓库、命令参数、截图或构建产物中。参阅 [GitHub 创建 Issue 所需权限](https://docs.github.com/en/rest/issues/issues#create-an-issue) 和 [凭据保管说明](https://docs.github.com/en/rest/authentication/keeping-your-api-credentials-secure)。

## 2. 配置人机验证与投稿接口

主站的 `feizhu-submit` 已部署，网页已填好站点公钥。打开 [Cloudflare 项目列表](https://dash.cloudflare.com/?to=/:account/workers-and-pages)，点 `feizhu-submit` →「设置」→「变量和机密」（Variables and Secrets）→「添加」。两项的类型都选「机密」（Secret），名称请原样复制。

| 名称 | 值 |
| --- | --- |
| `TURNSTILE_SECRET` | [人机验证小组件](https://dash.cloudflare.com/?to=/:account/turnstile)中与站点公钥配套的机密密钥（Secret Key） |
| `ISSUE_TOKEN` | 第 1 步生成的 GitHub 投稿专用令牌 |

点「部署」保存，刷新[在线投稿](https://infr025t.github.io/feizhu/?view=submit)即可。主站无需再执行下面的命令。打开投稿页时，网页会查询服务是否配置齐全。若缺少密钥或无法连接，仍可使用 QQ 群及 GitHub 投稿。配置齐全只说明两项值已填写，密钥本身是否有效需要在真实投稿时验证。

### 仅在迁移账号或更换小组件时使用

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

## 3. 更换投稿地址或站点公钥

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
