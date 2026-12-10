# dsh-model-quota

在 [DeepSeek Harness](https://github.com/deepseek-ai) 左侧栏底部显示已连接模型的剩余额度，并标出 DeepSeek 当前处于**峰时**还是**谷时**（含切换倒计时）；同时在每条回答下方显示这次回答的**费用**与**缓存命中率**。

![侧栏额度胶囊与展开面板](docs/screenshots/sidebar-panel.png)

侧栏收起时只留一枚小胶囊，悬停展开面板：

![侧栏收起状态](docs/screenshots/sidebar-rail.png)

## 功能

- **额度**：DeepSeek 账户余额、DeepSeek API Key 余额、ModelGo 余额；按币种分别汇总，低于阈值高亮提醒。
- **峰谷计价**：胶囊上直接显示 `峰` 或 `谷 · 5折`，展开面板给出当前时段、距下次切换的倒计时与规则说明，内置 2026 年落在工作日的法定节假日。
- **每条回答的费用**：底部动作行上方多一行小字 `费用 ¥0.0182 · 命中 87.5%`，悬停看明细。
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

没检测到凭据的提供商会自动隐藏；账户未登录显示“未登录”，接口不可用显示“读取失败”，都不影响 DSH 本身。

> ModelGo 的余额 OpenAPI 只接受 `mgpat_` 开头的个人访问令牌；模型调用密钥（`mgk_`）读不到余额。把 `mgpat_` 令牌存成 `MODELGO_API_KEY` 也能被识别。

## 配置

在 `cordis.patch.yml` 的 `model-quota` 条目里调整：

```yaml
config:
  lowThreshold: 10    # 低于该金额（按钱包币种）高亮提醒
  pollMs: 30000       # 自动刷新间隔，最小 5000
  cacheMs: 10000      # Host 端缓存，0 表示每次都实时读取
  # pricing:          # 可选：覆盖回答费用的单价（CNY / 百万 tokens，峰时价）
  #   currency: CNY
  #   offPeakDiscount: 0.5
  #   models:
  #     deepseek-flash:  { cacheHit: 0.04, cacheMiss: 2, output: 8 }
  #     deepseek-v4-pro: { cacheHit: 0.3,  cacheMiss: 9, output: 27 }
```

## 峰谷计价规则

| 时段 | 北京时间 | 价格 |
| --- | --- | --- |
| 峰时 | 周一至周五 09:00–12:00、14:00–18:00（不含中国法定节假日） | 标准价 |
| 谷时 | 其余全部时间，含周末与法定节假日全天 | 峰时价格的 50% |

价格以 [DeepSeek 官方价格页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing) 为准，内置表核对于 2026-12-08。回答费用按其自身 token 用量计算：`缓存命中 × 命中价 + (未缓存输入 + 缓存写入) × 未命中价 + 输出 × 输出价`，计费时段取该回答完成的时间。命中率 = `缓存命中 ÷ (缓存命中 + 未缓存输入 + 缓存写入)`。

## 隐私与安全

- API Key 只在 Host 进程内使用，不进响应、不进日志、不下发浏览器。
- 余额路由是同源 `/dsh-model-quota/status`，要求请求头 `x-dsh-model-quota: 1`，响应带 `Cache-Control: no-store`。
- 只做只读 GET，不写任何账户状态。

## 目录结构

```
index.js            Host 端：同源只读 JSON 路由，聚合余额 + 短时缓存，下发价格表
client.js           浏览器端：sidebar.footer.action 胶囊与面板、conversation.chat.turnTail 费用行
cordis.patch.yml    bundle patch：insert model-quota 条目
locale/zh.json      插件详情页文案（中文）
locale/en.json      插件详情页文案（英文）
docs/DETAIL.md      完整设计与行为说明
icon.svg            插件图标
```

## 开发

改动直接生效于 DSH 的 profile 链接目录，重新加载页面即可；Host 端改动需重启 DSH 进程。没有构建步骤，源码即产物（ESM，浏览器端走 DSH 的 `__ModuleLoader__`）。

## License

[MIT](LICENSE)

---

## English

A DeepSeek Harness bundle plugin that shows connected-model balances and the current DeepSeek peak/off-peak pricing window (with countdown) in the sidebar footer, and appends each answer's cost plus cache-hit rate. Credentials stay in the Host process; the browser only receives numbers. Install from GitHub by pasting `git+https://github.com/TC-ai-max/dsh-model-quota.git#<commit>` into **Plugins → Add plugin → Install third-party plugin**; see the Chinese install section above for the pinned-commit, linked-install, and blocked-network notes. See [docs/DETAIL.md](docs/DETAIL.md) (Chinese).
