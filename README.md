# dsh-model-quota

在 [DeepSeek Harness](https://github.com/deepseek-ai) 左侧栏底部显示已连接模型的剩余额度，并标出 DeepSeek 当前处于**峰时**还是**谷时**（含切换倒计时）；同时在每条回答下方显示这次回答的**费用**与**缓存命中率**。

![侧栏额度胶囊与展开面板](docs/screenshots/sidebar-panel.png)

侧栏收起时只留一枚小胶囊，悬停展开面板：

![侧栏收起状态](docs/screenshots/sidebar-rail.png)

## 功能

- **额度**：显示所有已连接模型的余额——DeepSeek 账户、DeepSeek API、ModelGo、Kimi（Moonshot）、硅基流动、OpenRouter、小米 MiMo、DeepInfra、MiniMax、智谱 GLM、OpenAI、Claude（Anthropic）、火山方舟（豆包）、阿里云百炼（千问）等；按币种分别汇总，低于阈值高亮提醒。**只显示已配置凭据的提供商**，没连接的自动隐藏；平台确实没有余额接口时（如 Gemini、xAI），该行会说明原因而不是消失。
- **峰谷计价**：胶囊上直接显示 `峰` 或 `谷 · 5折`，展开面板给出当前时段、距下次切换的倒计时与规则说明，内置 2026 年落在工作日的法定节假日。
- **价格自更新**：Host 每 24 小时从官方文档的 Markdown 镜像同步一次价格表，成功就落盘并在面板标「官方价格表已自动同步」；页面改版导致解析失败时保留上一份好表并标出原因，不会把半张表算进费用。面板的 ↻ 刷新按钮同时触发一次立即重查。
- **每条回答的费用**：底部动作行上方多一行小字 `费用 ¥0.0182 · 命中 87.5%`，悬停看明细。Host 直接读该会话的持久化日志：每个 `assistant/message` 按它自己的时间与模型计价，并把子代理回合归属回父回合一起计入，所以费用与命中都包含子代理；跨峰谷、跨模型不再是估算。价格表里每个模型可以写自己的币种。
- **凭据不出 Host**：API Key 只在 Host 进程内读取，浏览器只拿到余额数字与价格表。

## 安装

本包是 DSH 的 **bundle 插件**（含 Host 端 `index.js` 与浏览器端 `client.js`），通过 `cordis.patch.yml` 的 `insert` 段挂载，不是 npm 上的可执行 CLI。

1. 把整个目录放到本地任意位置（示例：`F:/plugins/dsh-model-quota`）。
2. 在 DSH profile 的 `package.json` 里加依赖并登记 bundle：

   ```json
   {
     "dependencies": {
       "@local/dsh-model-quota": "link:F:/plugins/dsh-model-quota"
     },
     "dsh": {
       "profile": {
         "bundles": ["@deepseek-ai/dsh-base", "@local/dsh-model-quota"]
       }
     }
   }
   ```

3. 重新加载 DSH。包内的 `cordis.patch.yml` 会自行 `insert` `model-quota` 条目并带上默认配置。

> 包名沿用 `@local/dsh-model-quota`；改包名时同步改 `package.json` 的 `name`、`cordis.patch.yml` 的 `name` 以及 `client.js` 顶部的 `__ModuleLoader__.load({ id })`。

### 从 GitHub 安装

仓库：`https://github.com/TC-ai-max/dsh-model-quota`。仓库推送后，换机器或重装 DSH 都不必再拷目录，直接在插件页安装：

1. 侧栏 → **插件** → **添加插件** → **安装第三方插件**。
2. 填 Git 地址，建议钉到完整 40 位 commit：

   ```
   git+https://github.com/TC-ai-max/dsh-model-quota.git#<commit>
   ```

   也可用简写 `github:TC-ai-max/dsh-model-quota#<commit>`。
3. 安装完成后选**立即启用**，重启 DSH 生效。升级时推新 commit，再按新 commit 重装。

说明：

- 从 Git 安装时 pnpm 克隆仓库并按 `files` 打包；本包没有构建步骤，装上即是可用的 bundle。
- 同一 profile 内同名的包只能有一份。已经用 `link:` 装过本包的机器，要先在**插件**页卸载旧的，再用上面的地址安装。
- 所在网络访问不了 `github.com` 时，安装对话框会提示「无法访问 GitHub」。此时可直接下载源码压缩包 `https://codeload.github.com/TC-ai-max/dsh-model-quota/zip/refs/heads/main`，解压后按上面第 1～3 步改成安装本地目录。

## 数据来源

插件只读当前 DSH 已经能访问的凭据，不额外索要输入。

| 提供商 | 读取方式 | 显示内容 |
| --- | --- | --- |
| DeepSeek 账户 | 已登录的 DSH `deepseekAccount` 服务 | 充值余额 + 赠送余额，按币种汇总 |
| DeepSeek API | 环境变量 `DEEPSEEK_API_KEY`，请求 `https://api.deepseek.com/user/balance` | 充值、赠送、总余额 |
| ModelGo | `MODELGO_ACCESS_TOKEN`（`mgpat_` 个人访问令牌），请求 `.../api/openapi/v1/user/balance` | 可用余额与赠送余额 |
| Kimi（Moonshot） | `MOONSHOT_API_KEY` / `KIMI_API_KEY`，请求 `api.moonshot.cn/v1/users/me/balance` | 可用、现金、代金券 |
| 硅基流动 SiliconFlow | `SILICONFLOW_API_KEY`，请求 `api.siliconflow.cn/v1/user/info` | 充值余额 + 赠送余额 |
| OpenRouter | `OPENROUTER_API_KEY`，请求 `openrouter.ai/api/v1/credits` | 总额度 − 已用 |
| 小米 MiMo | `MIMO_API_KEY` / `XIAOMI_API_KEY`，请求 `api.xiaomimimo.com/v1/platform/balance` | 现金余额 + 赠送余额 |
| DeepInfra | `DEEPINFRA_API_KEY`，请求 `api.deepinfra.com/v1/me?checklist=true` | Stripe 余额 |
| MiniMax | `MINIMAX_ADMIN_API_KEY`（Admin Key），请求 `api.minimax.io/v1/admin/balance` | 可用余额 |
| 智谱 GLM | `ZHIPU_API_KEY`，请求 `open.bigmodel.cn/api/biz/account/query-customer-account-report` | 可用余额 |
| OpenAI（GPT） | `OPENAI_ADMIN_KEY`（Admin Key），请求 `api.openai.com/v1/organization/costs` | 近 30 天消费（无余额接口） |
| Claude（Anthropic） | `ANTHROPIC_ADMIN_KEY`（Admin Key），请求 `api.anthropic.com/v1/organizations/cost_report` | 近 30 天消费（接口单位为美分，已折算成美元） |
| 火山方舟（豆包） | `VOLCENGINE_ACCESS_KEY` + `VOLCENGINE_SECRET_KEY`，按火山签名请求 `QueryBalanceAcct` | 可用余额、现金余额 |
| 阿里云百炼（千问） | `ALIYUN_ACCESS_KEY_ID` + `ALIYUN_ACCESS_KEY_SECRET`，按阿里云签名请求 `QueryAccountBalance` | 可用余额、现金余额 |
| Gemini / xAI / Groq / Mistral / Together / 千帆 / 混元 / 星火 | 仅检测连接（对应 `*_API_KEY`） | 标注「该平台未提供余额查询 API」 |
| 豆包 / 通义 DashScope（只有推理 Key） | 仅检测连接（`ARK_API_KEY` / `DASHSCOPE_API_KEY`） | 标注「需 AccessKey / SecretKey 才能查询余额」 |

没检测到凭据的提供商会自动隐藏；账户未登录显示“未登录”，接口不可用显示“读取失败”，都不影响 DSH 本身。

> ModelGo 的余额 OpenAPI 只接受 `mgpat_` 开头的个人访问令牌；模型调用密钥（`mgk_`）读不到余额。把 `mgpat_` 令牌存成 `MODELGO_API_KEY` 也能被识别。

> OpenAI 与 Anthropic 都没有“预付余额”查询接口：普通推理 Key 在官方就没有可读余额的端点。插件改用组织级 Admin Key 读取用量/消费；没有 Admin Key 时该行会提示补齐，而不是假装成功。

## 配置

在 `cordis.patch.yml` 的 `model-quota` 条目里调整：

```yaml
config:
  lowThreshold: 10    # 低于该金额（按钱包币种）高亮提醒
  pollMs: 30000       # 自动刷新间隔，最小 5000
  cacheMs: 10000      # Host 端缓存，0 表示每次都实时读取
  cacheWarnBelow: 0.6 # 缓存命中率低于该比例时，回答行给出诊断与可省金额
  pricingStaleDays: 30 # 价格表超过这么多天就在面板上标「未更新」
  # pricingUpdate:     # 价格表自动更新（默认开启）
  #   enabled: true
  #   intervalMs: 86400000   # 重新拉取间隔，最小 60000
  #   url: https://api-docs.deepseek.com/zh-cn/quick_start/pricing.md
  #   timeoutMs: 8000
  spendDays: 30       # 本地消费汇总保留的天数（7–90）
  # dataDir: ~/.dsh/dsh-model-quota   # 消费记录目录，改这里可换位置
  # providers:        # 可选：改某个提供商的凭据名 / 接口地址，或整个关掉
  #   moonshot:
  #     apiKeyEnv: MY_KIMI_KEY        # 单个名字或名字列表
  #     baseURL: https://api.moonshot.ai   # 海外站
  #   volcengine:
  #     accessKeyEnv: MY_VOLC_AK
  #     secretKeyEnv: MY_VOLC_SK
  #   zhipu: { enabled: false }
  # pricing:          # 可选：覆盖回答费用的单价（默认 CNY / 百万 tokens，峰时价）
  #   currency: CNY
  #   offPeakDiscount: 0.5
  #   checkedAt: '2026-12-08'   # 价格表核对日期
  #   models:
  #     deepseek-flash:  { cacheHit: 0.04, cacheMiss: 2, output: 8 }
  #     deepseek-v4-pro: { cacheHit: 0.3,  cacheMiss: 9, output: 27 }
  #     my-usd-model:    { cacheHit: 0.1,  cacheMiss: 4, output: 12, currency: USD }  # 单个模型可带自己的币种
  #     my-model:        { cacheHit: 0.1,  cacheMiss: 4, output: 12 }   # 未配置的模型会显示「未定价」
```

## 峰谷计价规则

| 时段 | 北京时间 | 价格 |
| --- | --- | --- |
| 峰时 | 周一至周五 09:00–12:00、14:00–18:00（不含中国法定节假日） | 标准价 |
| 谷时 | 其余全部时间，含周末与法定节假日全天 | 峰时价格的 50% |

价格以 [DeepSeek 官方价格页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing) 为准，内置表核对于 2026-12-08。回答费用按其自身 token 用量计算：`缓存命中 × 命中价 + (未缓存输入 + 缓存写入) × 未命中价 + 输出 × 输出价`。Host 从会话日志逐步读取，每个模型调用按自己的发生时间取峰谷价、按自己的模型取单价再合计。命中率 = `缓存命中 ÷ (缓存命中 + 未缓存输入 + 缓存写入)`，分子分母都含归属到该回合的子代理 token。

价格表不是永远准的：面板顶部会在超过 `pricingStaleDays` 天后标出「⚠ Nd」，并在规则区写明核对日期；没有配置单价的模型（例如第三方通道上的模型）在回答行显示「未定价」而不是悄悄算成 0。

价格表默认自己更新：Host 拉取 `https://api-docs.deepseek.com/zh-cn/quick_start/pricing.md`（官方文档的 Markdown 镜像，无需 Key），按模型表头列解析高峰价与空闲价，并校验两档价格比例；成功后把快照写到 `dataDir/pricing.json`，`checkedAt` 记为同步当天。解析规则不匹配（页面改版）时整次更新作废，继续用上一份好表，面板规则行显示「价格自更新失败」，悬停看原因；把 `pricingUpdate.enabled` 设为 `false` 即可关闭。

一轮对话里换过模型时，会话日志仍保留每一步的 `source.model` 与 `usage`，Host 逐步计价后合计，不再给上界（所以没有 `≈`）；币种以模型自己的 `currency` 为准，没有就跟随 `pricing.currency`。只有 Host 没有 `sessionPersistence` 服务、退回浏览器快照时才走旧的「按最贵模型估算上限」路径。

## 消费记录与诊断

- Host 优先通过 `sessionPersistence` 读全部会话日志来汇总本地消费：所有 `assistant/message` 逐条计价，子代理会话（`header.origin === 'subagent'`）也计入；fork 会话里继承的前缀（`seq < inheritedEventCount`）不计费，避免重复。汇总时主会话回合数显示为「N 次回答」，并额外标「含 M 轮子代理」。
- 没有 `sessionPersistence` 的环境才退回旧账本：浏览器把每条回答 POST 到 `/dsh-model-quota/spend`，Host 校验后按月追加到 `~/.dsh/dsh-model-quota/spend-YYYY-MM.jsonl`（按 id 去重）。1.3 及更早版本留下的单个 `spend.jsonl` 仍会被只读汇总，不会被改写或删除。Host 已经用会话日志给出数据时，浏览器不再 POST，避免重复记账。
- 面板「本地消费」区按币种分别显示今日 / 本月合计、近 14 天柱状图（按每条消息在北京时间的那一天归档）、消耗最高的三个模型，以及按近 3 日均耗估算的「还能用几天」；USD 与 CNY 不混算。
- 缓存命中率低于 `cacheWarnBelow` 时，该条回答的命中数字后出现 ⚠，悬停给出可能原因（前缀不稳定、上下文被裁剪、系统提示变动）和「若命中提到 90% 可省多少」。
- 峰谷建议：距切换 15 分钟内会提示「峰时即将开始，长任务现在跑」或「谷时即将开始，5 折」，其余时间提示当前计费时段下长任务值得等到几点。
- 记录只在本机，不上传；删掉 `~/.dsh/dsh-model-quota` 目录即清空历史。

## 隐私与安全

- API Key 只在 Host 进程内使用，不进响应、不进日志、不下发浏览器。
- 余额路由是同源 `/dsh-model-quota/status`，要求请求头 `x-dsh-model-quota: 1`，响应带 `Cache-Control: no-store`。
- 单会话费用路由是同源 `/dsh-model-quota/session?session=<id>`，同样要求 `x-dsh-model-quota: 1`、只读 GET、`no-store`；只返回该会话各回合的 token 计数与金额，不返回凭据。
- 状态路由只读 GET；唯一的写入口是 `/dsh-model-quota/spend`，只接受带同一请求头的 POST，单条上限 8 KB，只写本地消费账本，不改任何账户状态。
- 价格自更新只发一个匿名 GET 到官方文档页（可换成自己的 `pricingUpdate.url`），不带任何 Key；拉取失败只影响价格表新鲜度。

## 目录结构

```
index.js            Host 端：同源余额路由 + 本地消费账本（按月 spend-YYYY-MM.jsonl）+ 价格表自动同步（落盘 pricing.json）+ 短时缓存
session-costs.js    Host 端：从 sessionPersistence 读取会话日志，逐步计价并把子代理回合归回父回合
client.js           浏览器端：sidebar.footer.action 胶囊与面板、conversation.chat.turnTail 费用行
cordis.patch.yml    bundle patch：insert model-quota 条目
locale/zh.json      插件详情页文案（中文）
locale/en.json      插件详情页文案（英文）
docs/DETAIL.md      完整设计与行为说明
icon.svg            插件图标
```

## 开发

改动直接生效于 DSH 的 profile 链接目录，重新加载页面即可；Host 端改动需重启 DSH 进程。没有构建步骤，源码即产物（ESM，浏览器端走 DSH 的 `__ModuleLoader__`）。

自测（不联网、不需要真 Key，fetch 与凭据都由桩替代）：

```bash
node tests/host.test.mjs ./index.js      # 各提供商解析、签名头、价格元数据、价格自更新解析与回退、消费账本去重与汇总
node tests/client.test.mjs ./client.js   # 面板渲染：余额、消费、无接口提示、过期价标、同步状态、错误行
node tests/session-costs.test.mjs        # 会话日志计价：继承前缀剔除、逐消息峰谷、子代理归属、catalog 回退、增量读取
node tests/live-pricing.mjs              # 可选：真的去拉官方价格页，验证解析仍匹配（需要联网）
```

## License

[MIT](LICENSE)

---

## English

A DeepSeek Harness bundle plugin that shows connected-model balances and the current DeepSeek peak/off-peak pricing window (with countdown) in the sidebar footer, and appends each answer's cost plus cache-hit rate. Credentials stay in the Host process; the browser only receives numbers. Install from GitHub by pasting `git+https://github.com/TC-ai-max/dsh-model-quota.git#<commit>` into **Plugins → Add plugin → Install third-party plugin**; see the Chinese install section above for the pinned-commit, linked-install, and blocked-network notes. See [docs/DETAIL.md](docs/DETAIL.md) (Chinese).
