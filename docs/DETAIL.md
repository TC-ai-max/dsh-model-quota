# 模型额度

在 DSH 左侧栏底部显示已连接模型的剩余额度，并标出 DeepSeek 当前处于峰时还是谷时；另外在每条回答下方显示这次回答的费用与缓存命中率。点击额度胶囊可展开明细，数据每 30 秒自动刷新，也可手动刷新。

## 峰谷计价

| 时段 | 北京时间 | 价格 |
| --- | --- | --- |
| 峰时 | 周一至周五 09:00–12:00、14:00–18:00（不含中国法定节假日） | 标准价 |
| 谷时 | 其余全部时间，含周末与法定节假日全天 | 峰时价格的 50% |

- 胶囊上直接显示 `峰` 或 `谷 · 5折`；收起侧栏时在额度下方显示 `峰` / `谷`。
- 展开面板显示当前时段、距下次切换的倒计时、高峰与谷时规则，以及按北京时间计算的当前时刻。
- 内置 2026 年落在工作日的法定节假日；未覆盖年份会标注“按工作日估算”。
- 规则以 [DeepSeek 官方价格页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing) 为准；价格表默认每天自动同步，见下一节。

## 价格表自更新

- Host 每 24 小时拉取官方文档的 Markdown 镜像 `.../quick_start/pricing.md`（无需 Key），从模型表头行取模型列，从「高峰时段 / 空闲时段」行取两档价格，并用两档比值校验折扣。
- 解析成功即把快照写入 `dataDir/pricing.json`，`checkedAt` 记为同步当天；重启后先加载最近快照，再按间隔刷新。
- 页面改版导致任一价格单元格缺失时，整次更新作废，保留上一份好表，面板规则行显示「价格自更新失败」，悬停给出原因。
- 面板右上角的 ↻ 刷新会同时强制重查一次价格表；`pricingUpdate.enabled: false` 可关闭自动更新（只保留 `pricing` 的静态覆盖）。

## 数据来源

插件只读取当前 DSH 已经能访问的凭据，不会要求额外输入，也不把 API Key 发到浏览器。

| 提供商 | 读取方式 | 显示内容 |
| --- | --- | --- |
| DeepSeek 账户 | 已登录的 DSH DeepSeek 账户服务 | 充值余额 + 赠送余额，按币种分别汇总 |
| DeepSeek API | `DEEPSEEK_API_KEY`，请求 `https://api.deepseek.com/user/balance` | 充值余额、赠送余额、总余额 |
| ModelGo | `MODELGO_ACCESS_TOKEN`（`mgpat_` 个人访问令牌），请求 `https://modelgo-web-api.modelgo.ai/api/openapi/v1/user/balance` | 可用余额与赠送余额 |
| Kimi（Moonshot） | `MOONSHOT_API_KEY` / `KIMI_API_KEY`，请求 `/v1/users/me/balance` | 现金余额、代金券、可用余额 |
| 硅基流动 | `SILICONFLOW_API_KEY`，请求 `/v1/user/info` | 充值余额、赠送余额 |
| OpenRouter | `OPENROUTER_API_KEY`，请求 `/api/v1/credits` | 总额度 − 已用（USD） |
| 小米 MiMo | `MIMO_API_KEY` / `XIAOMI_API_KEY`，请求 `/v1/platform/balance` | 现金余额、赠送余额 |
| DeepInfra | `DEEPINFRA_API_KEY`，请求 `/v1/me?checklist=true` | Stripe 余额（USD） |
| MiniMax | `MINIMAX_ADMIN_API_KEY`，请求 `/v1/admin/balance` | 可用余额 |
| 智谱 GLM | `ZHIPU_API_KEY`，请求 `/api/biz/account/query-customer-account-report` | 可用余额 |
| OpenAI（GPT） | `OPENAI_ADMIN_KEY`，请求 `/v1/organization/costs` | 近 30 天消费（官方无余额接口） |
| Claude（Anthropic） | `ANTHROPIC_ADMIN_KEY`，请求 `/v1/organizations/cost_report` | 近 30 天消费（美分折算美元） |
| 火山方舟（豆包） | `VOLCENGINE_ACCESS_KEY` + `VOLCENGINE_SECRET_KEY`，签名请求 `QueryBalanceAcct` | 可用余额、现金余额 |
| 阿里云百炼（千问） | `ALIYUN_ACCESS_KEY_ID` + `ALIYUN_ACCESS_KEY_SECRET`，签名请求 `QueryAccountBalance` | 可用余额、现金余额 |
| Gemini、xAI、Groq、Mistral、Together、千帆、混元、星火 | 只检测是否已配置 Key | 标注“该平台未提供余额查询 API” |

未检测到对应凭据的提供商会自动隐藏；已连接但平台没有余额接口的提供商会保留一行并说明原因，不会静默消失。DeepSeek 账户未登录时显示“未登录”，接口不可用时显示“读取失败”。

每行可能附带 `近 30 天消费`：OpenAI 与 Anthropic 只提供消费报表，没有预付余额接口，因此显示消费额而不是余额。

> ModelGo 的余额 OpenAPI 只接受 `mgpat_` 开头的个人访问令牌。模型调用密钥（`mgk_`）无法读取余额，因此仅在同时配置 `MODELGO_ACCESS_TOKEN` 后显示 ModelGo。若把 `mgpat_` 令牌直接存为 `MODELGO_API_KEY`，也会自动识别。

> 火山方舟与阿里云百炼的余额接口要求签名（AK/SK），不是 Bearer Token；只配推理 Key 时会显示“需 AccessKey / SecretKey 才能查询余额”。

## 配置

在 `cordis.patch.yml` 的 `model-quota` 条目中调整：

```yaml
config:
  lowThreshold: 10    # 低于该金额时高亮提醒（按钱包币种）
  pollMs: 30000       # 自动刷新间隔，最小 5000
  cacheMs: 10000      # Host 端缓存时间，0 表示每次都实时读取
  # providers:        # 可选：改某个提供商的凭据名 / 接口地址，或整个关掉
  #   moonshot: { apiKeyEnv: MY_KIMI_KEY, baseURL: https://api.moonshot.ai }
  #   volcengine: { accessKeyEnv: MY_VOLC_AK, secretKeyEnv: MY_VOLC_SK }
  #   zhipu: { enabled: false }
  # pricing:          # 可选：覆盖回答费用用的单价（CNY / 百万 tokens，峰时价）
  #   currency: CNY
  #   offPeakDiscount: 0.5
  #   models:
  #     deepseek-flash:  { cacheHit: 0.04, cacheMiss: 2, output: 8 }
  #     deepseek-v4-pro: { cacheHit: 0.3,  cacheMiss: 9, output: 27 }
  # pricingUpdate:     # 价格表自动更新（默认开启）
  #   enabled: true
  #   intervalMs: 86400000
  #   url: https://api-docs.deepseek.com/zh-cn/quick_start/pricing.md
  #   timeoutMs: 8000
```

## 每条回答的费用与缓存命中

每个已完成的回合，在底部动作行上方多出一行小字：`费用 ¥0.0182 · 命中 87.5%`，悬停可看明细。

- 费用按该回答自身的 token 用量计算：缓存命中数 × 命中价 + （未缓存输入 + 缓存写入）× 未命中价 + 输出数 × 输出价，除以 1,000,000。
- 计费时段取回答完成的时间：峰时按上表标准价，谷时（含周末与法定节假日）自动乘 `offPeakDiscount`（默认 0.5，即半价）。
- 命中率为 `缓存命中 token ÷（缓存命中 + 未缓存输入 + 缓存写入）`，保留一位小数；没有缓存统计的回答显示 `—`。
- 价格表来自 Host 路由，按模型名匹配；`deepseek-v4-flash*` 等旧名归到 `deepseek-flash`，未知模型只显示 `—` 并在悬停提示“未配置价格”。
- 单价可在上面的 `pricing` 中覆盖，改完刷新页面即生效；Host 与浏览器都会用内置默认值补齐缺失项。

## 隐私

- API Key 只在 Host 进程内读取，浏览器只收到余额数字和币种。
- 读取余额的 Host 路由为同源 `/dsh-model-quota/status`，要求自定义请求头 `x-dsh-model-quota: 1`，不返回任何凭据。
- 价格自更新只对官方文档页发一个匿名 GET，不带任何凭据；`pricingUpdate.url` 允许换成自建镜像。
- 路由响应包含 `Cache-Control: no-store`。

## 原理

- `index.js` 是 Host 端：注册同源只读 JSON 路由，聚合账户余额、DeepSeek API Key 余额和 ModelGo 余额，并做短时缓存。
- `client.js` 是浏览器端：通过 `sidebar.footer.action` 插槽渲染底部胶囊与向上展开的面板，定时拉取路由；同时通过 `conversation.chat.turnTail` 插槽在每条已完成回答下方渲染费用与命中率，价格表随同一路由下发。
