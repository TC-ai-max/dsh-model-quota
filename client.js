/**
 * Browser half of the model-quota bundle.
 *
 * Renders a compact balance pill in the sidebar footer. Clicking it opens an
 * upward popover with per-provider wallets. Data comes from the same-origin
 * Host route registered by index.js; credentials stay in the Host.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-model-quota',
  factory: (require) => {
    const React = require('react')

const NS = 'dsh-model-quota'
const LOCALE_RELOAD_KEY = 'dsh-model-quota:locale-reload'

const MESSAGES = {
  zh: {
    title: '模型额度',
    remaining: '剩余可用',
    account: 'DeepSeek 账户',
    api: 'DeepSeek API',
    pricingPeriod: 'DeepSeek 峰谷计价',
    peak: '峰时',
    offPeak: '谷时',
    halfPrice: '5折',
    peakShort: '峰',
    offPeakShort: '谷',
    nextSwitch: '距 {period} {time} 还有 {duration}',
    noSwitch: '暂无切换',
    peakRule: '周一至周五 09:00–12:00、14:00–18:00',
    offPeakRule: '其余时间（周末、法定节假日全天）· 价格为峰时的 50%',
    holidayCovered: '法定节假日日历：{year} 年',
    holidayEstimate: '节假日日历未覆盖 {year} 年，按工作日估算',
    beijingTime: '北京时间 {time}',
    durationDays: '{days} 天 {hours} 小时',
    durationHours: '{hours} 小时 {minutes} 分',
    durationMinutes: '{minutes} 分 {seconds} 秒',
    refresh: '刷新',
    updated: '更新于 {time}',
    auto: '每 {seconds} 秒刷新',
    empty: '未检测到已连接的模型提供商',
    providers: '模型提供商',
    noBalanceApi: '该平台未提供余额查询 API',
    needsAdminKey: '该 Key 不是管理员 Key，查不到用量',
    needsAkSk: '需 AccessKey / SecretKey 才能查询余额',
    spend30d: '近 30 天消费 {amount}',
    balance: '余额',
    bonus: '赠送',
    low: '余额偏低',
    signedOut: '未登录',
    error: '读取失败',
    loading: '读取中…',
    close: '关闭',
    costLabel: '费用',
    hitLabel: '命中',
    dash: '—',
    answerCostLine: '本回答费用 {cost}',
    answerCostUnknown: '费用不可用（该模型未配置价格）',
    answerHitLine: '缓存命中 {percent}%（{hit} / 输入 {input} tokens，输出 {output} tokens）',
    answerHitUnknown: '无缓存命中数据',
    answerRouteLine: '计费时段：{period} · {model}',
    answerRouteMixedLine: '计费时段：按每步实际时段计价 · {model}',
    answerEstimateLine: '多模型轮次：按最贵的 {model} 估算上限',
    answerSubLine: '其中子代理 {turns} 轮：{cost} · 命中 {percent}%',
    answerPartialLine: '部分模型未定价，费用只含已定价模型',
    answerUnpriced: '未定价',
    cacheLow: '命中偏低',
    cacheLowHint: '缓存命中 {percent}% 低于 {threshold}%：前缀不稳定、上下文被裁剪、系统提示变动都会拉低命中',
    cacheSaving: '若命中提到 90%，本回答约可省 {amount}',
    priceChecked: '价格表更新于 {date}',
    priceStale: '价格表 {days} 天未更新，费用仅供参考',
    priceAutoSynced: '官方价格表已自动同步',
    priceAutoPending: '价格表待同步',
    priceAutoError: '价格自更新失败',
    priceAutoOff: '价格自动更新已关闭',
    spendTitle: '本地消费',
    spendToday: '今日 {amount}',
    spendMonth: '本月 {amount}',
    spendEmpty: '还没有本地消费记录，回答一次后开始累计',
    spendTurns: '{turns} 次回答',
    spendSubTurns: '含 {turns} 轮子代理',
    daysLeft: '预计还能用 {days} 天（近 3 日均耗 {amount}）',
    daysLeftFlat: '近 3 日几乎无消费，暂不估算可用天数',
    advicePeakSoon: '{duration}后进入峰时，长任务现在跑更划算',
    adviceOffSoon: '{duration}后进入谷时 · 5 折，可以等等再跑',
    advicePeak: '当前峰时计价；长任务可等到 {time} 之后的谷时',
    adviceOff: '谷时 5 折计价中',
  },
  en: {
    title: 'Model quota',
    remaining: 'Remaining',
    account: 'DeepSeek account',
    api: 'DeepSeek API',
    pricingPeriod: 'DeepSeek pricing',
    peak: 'Peak',
    offPeak: 'Off-peak',
    halfPrice: '50%',
    peakShort: 'Peak',
    offPeakShort: 'Off',
    nextSwitch: '{period} at {time} in {duration}',
    noSwitch: 'No switch',
    peakRule: 'Mon–Fri 09:00–12:00, 14:00–18:00',
    offPeakRule: 'All other hours (weekends and holidays all day) · 50% of peak',
    holidayCovered: 'Holiday calendar: {year}',
    holidayEstimate: 'Holiday calendar does not cover {year}; weekday estimate',
    beijingTime: 'Beijing time {time}',
    durationDays: '{days}d {hours}h',
    durationHours: '{hours}h {minutes}m',
    durationMinutes: '{minutes}m {seconds}s',
    refresh: 'Refresh',
    updated: 'Updated {time}',
    auto: 'Every {seconds}s',
    empty: 'No connected model provider',
    providers: 'Providers',
    noBalanceApi: 'This platform has no balance API',
    needsAdminKey: 'Not an admin key; usage is unreadable',
    needsAkSk: 'Requires AccessKey / SecretKey to read balance',
    spend30d: 'Spent in 30 days: {amount}',
    balance: 'Balance',
    bonus: 'Bonus',
    low: 'Low balance',
    signedOut: 'Signed out',
    error: 'Unavailable',
    loading: 'Loading…',
    close: 'Close',
    costLabel: 'Cost',
    hitLabel: 'Hit',
    dash: '—',
    answerCostLine: 'This answer cost {cost}',
    answerCostUnknown: 'Cost unavailable (no price for this model)',
    answerHitLine: 'Cache hit {percent}% ({hit} / {input} input tokens, {output} output tokens)',
    answerHitUnknown: 'No cache-hit data',
    answerRouteLine: 'Billing window: {period} · {model}',
    answerRouteMixedLine: 'Billing window: priced per step at its actual window · {model}',
    answerEstimateLine: 'Multi-model turn: upper bound at the priciest model {model}',
    answerSubLine: '{turns} subagent turns included: {cost} · {percent}% hit',
    answerPartialLine: 'Some models are unpriced; cost covers priced models only',
    answerUnpriced: 'Unpriced',
    cacheLow: 'Low hit',
    cacheLowHint: 'Cache hit {percent}% is below {threshold}%: an unstable prefix, trimmed context or changed system prompt all lower it',
    cacheSaving: 'At 90% hit this answer would cost about {amount} less',
    priceChecked: 'Price table updated {date}',
    priceStale: 'Price table is {days} days old; costs are indicative',
    priceAutoSynced: 'Official price table auto-synced',
    priceAutoPending: 'Price table pending sync',
    priceAutoError: 'Price auto-update failed',
    priceAutoOff: 'Price auto-update is off',
    spendTitle: 'Local spend',
    spendToday: 'Today {amount}',
    spendMonth: 'This month {amount}',
    spendEmpty: 'No local spend yet; the first answer starts the ledger',
    spendTurns: '{turns} answers',
    spendSubTurns: '{turns} subagent turns',
    daysLeft: 'About {days} days left (avg {amount}/day over 3 days)',
    daysLeftFlat: 'Little spending in 3 days; no estimate',
    advicePeakSoon: 'Peak starts in {duration}; start long runs now',
    adviceOffSoon: 'Off-peak (50%) starts in {duration}; you may want to wait',
    advicePeak: 'Billed at peak now; defer long runs until {time}',
    adviceOff: 'Off-peak 50% is active',
  },
}

const CSS = `
.mq-scope{font-family:inherit;line-height:1.3;width:100%;min-width:0;flex:1 1 auto}
.mq-pill{display:flex;align-items:center;gap:8px;width:100%;min-height:38px;padding:0 10px;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left;transition:background .15s ease,border-color .15s ease}
.mq-pill:hover{background:var(--dsw-alias-interactive-bg-hover)}
.mq-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:1px}
.mq-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#22c55e)}
.mq-dot-low{background:var(--dsw-alias-state-warn-primary,#f59e0b)}
.mq-dot-error{background:var(--dsw-alias-state-error-primary,#ef4444)}
.mq-text{display:flex;flex-direction:row;align-items:center;gap:7px;min-width:0;flex:1}
.mq-caption{font-size:11px;line-height:1.2;color:var(--dsw-alias-label-tertiary);letter-spacing:.02em;white-space:nowrap}
.mq-amount{font-size:13px;font-weight:600;line-height:1.25;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mq-low-text{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.mq-badge{flex:none;font-size:10px;font-weight:600;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover);border-radius:999px;padding:1px 5px}
.mq-phase{flex:none;font-size:9px;font-weight:600;line-height:1.6;padding:1px 5px;border-radius:4px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.mq-phase-peak{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.mq-phase-off{color:var(--dsw-alias-state-success-primary,#22c55e)}
.mq-phase-lg{font-size:10px;padding:2px 7px}
.mq-chevron{flex:none;font-size:9px;line-height:1;color:var(--dsw-alias-label-tertiary)}
.mq-pill-rail{width:36px;height:36px;min-height:36px;padding:0;margin:0 auto;justify-content:center;border-radius:10px;position:relative}
.mq-rail-amount{font-size:10px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums;letter-spacing:-.02em;max-width:34px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mq-rail-phase{position:absolute;top:3px;right:3px;font-size:8px;line-height:1;font-weight:700}
.mq-panel{position:fixed;z-index:1000;box-sizing:border-box;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));border-radius:14px;box-shadow:0 18px 44px rgba(0,0,0,.18),0 2px 8px rgba(0,0,0,.08);padding:14px;color:var(--dsw-alias-label-primary);max-height:min(72vh,600px);overflow:auto;outline:none}
.mq-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}
.mq-head-title{font-size:13px;font-weight:600}
.mq-refresh{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:15px;line-height:1;padding:4px 7px;border-radius:7px;cursor:pointer}
.mq-refresh:hover{background:var(--dsw-alias-interactive-bg-hover)}
.mq-refresh:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:1px}
.mq-spin{animation:mq-spin .8s linear infinite}
@keyframes mq-spin{to{transform:rotate(360deg)}}
.mq-pricing{padding:3px 0 10px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08))}
.mq-pricing-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.mq-pricing-caption{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.mq-pricing-line{margin-top:4px;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.mq-rule{margin-top:3px;font-size:10px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.mq-rule strong{font-weight:600;color:var(--dsw-alias-label-secondary)}
.mq-rule-muted{margin-top:4px;font-size:9px;line-height:1.4;color:var(--dsw-alias-label-tertiary);opacity:.85}
.mq-providers-title{margin:9px 0 0;padding-top:7px;font-size:10px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary);border-top:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08))}
.mq-provider{padding:9px 0}
.mq-provider + .mq-provider{border-top:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08))}
.mq-provider-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.mq-provider-name{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);letter-spacing:.01em}
.mq-tag{font-size:9px;line-height:1.4;padding:1px 5px;border-radius:4px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-tertiary)}
.mq-tag-error{color:var(--dsw-alias-state-error-primary,#ef4444)}
.mq-wallet{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-top:3px}
.mq-wallet-amount{font-size:19px;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.mq-wallet-sub{font-size:10px;color:var(--dsw-alias-label-tertiary);margin-top:1px}
.mq-note{font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary);padding:6px 0 2px}
.mq-note-error{color:var(--dsw-alias-state-error-primary,#ef4444)}
.mq-alert{display:flex;align-items:center;gap:6px;margin-top:8px;padding:2px 0 0;font-size:10px;color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.mq-foot{display:flex;justify-content:space-between;gap:10px;margin-top:10px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.08));font-size:10px;color:var(--dsw-alias-label-tertiary)}
@media (prefers-reduced-motion:reduce){.mq-pill,.mq-refresh{transition:none}.mq-spin{animation:none}}
`

function formatMoney(value, currency) {
  const number = Number(value)
  const symbol = currency === 'USD' ? '$' : currency === 'CNY' ? '¥' : ''
  if (!Number.isFinite(number)) return symbol + String(value ?? '--')
  const abs = Math.abs(number)
  const digits = abs > 0 && abs < 0.01 ? 4 : 2
  let text = abs.toFixed(digits)
  if (digits === 2) text = text.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
  else text = text.replace(/0+$/, '').replace(/\.$/, '')
  const parts = text.split('.')
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  text = parts.filter((part, index) => index === 0 || part.length > 0).join('.')
  return (number < 0 ? '-' : '') + symbol + text
}

/*
 * Per-answer cost and cache-hit share.
 *
 * Prices are DeepSeek list prices in CNY per million tokens at peak hours,
 * from the official Models & Pricing page (checked 2026-12-08); off-peak bills
 * at 50% of peak. The Host route publishes the effective table, so a profile
 * can override it without touching this bundle; the values here only cover the
 * window before the first successful poll.
 */
const FALLBACK_PRICING = {
  currency: 'CNY',
  offPeakDiscount: 0.5,
  checkedAt: '2026-12-08',
  models: {
    'deepseek-flash': { cacheHit: 0.04, cacheMiss: 2, output: 8 },
    'deepseek-v4-pro': { cacheHit: 0.3, cacheMiss: 9, output: 27 },
  },
}
const MODEL_ALIASES = {
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-v4-flash-vision-exp': 'deepseek-flash',
  'deepseek-v4-pro-0813': 'deepseek-v4-pro',
}
const SPEND_ROUTE = '/dsh-model-quota/spend'
const SESSION_ROUTE = '/dsh-model-quota/session'
const ANSWER_CSS = `
.mq-answer{display:flex;align-items:center;gap:5px;min-width:0;margin-bottom:-10px;font-size:10px;line-height:1.4;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.mq-answer-label{opacity:.72}
.mq-answer-value{font-weight:600;color:var(--dsw-alias-label-secondary)}
.mq-answer-sep{opacity:.45}
`
const EXTRA_CSS = `
.mq-answer-warn{margin-left:2px;color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.mq-tag-warn{color:var(--dsw-alias-state-warn-primary,#f59e0b);font-weight:600}
.mq-advice{margin-top:5px;font-size:10px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.mq-advice-peak{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
.mq-spend{padding:9px 0 2px}
.mq-spend-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.mq-spend-title{font-size:10px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary)}
.mq-spend-now{font-size:10px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.mq-bars{display:flex;align-items:flex-end;gap:2px;height:28px;margin-top:6px}
.mq-bar{flex:1 1 0;min-width:2px;background:var(--dsw-alias-brand-primary,#4d6bfe);opacity:.45;border-radius:1px}
.mq-bar:hover{opacity:.85}
.mq-model-rank{display:flex;flex-wrap:wrap;gap:3px 8px;margin-top:5px;font-size:10px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.mq-spend-meta{margin-top:4px;font-size:10px;color:var(--dsw-alias-label-tertiary)}
`

let pricingCache = FALLBACK_PRICING
let pricingSettled = false
let pricingRequest = null
let cacheWarnBelow = 0.6
let pricingStaleDays = 30

const clampUnit = (value, fallback) => {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 && number <= 1 ? number : fallback
}

function normalizePricing(raw) {
  if (raw === null || typeof raw !== 'object') return FALLBACK_PRICING
  const models = { ...FALLBACK_PRICING.models }
  const source = raw.models !== null && typeof raw.models === 'object' ? raw.models : {}
  for (const [id, entry] of Object.entries(source)) {
    if (entry === null || typeof entry !== 'object') continue
    const cacheHit = Number(entry.cacheHit)
    const cacheMiss = Number(entry.cacheMiss)
    const output = Number(entry.output)
    if (![cacheHit, cacheMiss, output].every((price) => Number.isFinite(price) && price >= 0)) continue
    const currency = entry.currency === 'USD' || entry.currency === 'CNY' ? entry.currency : undefined
    models[id] = currency === undefined
      ? { cacheHit, cacheMiss, output }
      : { cacheHit, cacheMiss, output, currency }
  }
  const discount = Number(raw.offPeakDiscount)
  const checkedAt = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.checkedAt ?? ''))
    ? String(raw.checkedAt)
    : FALLBACK_PRICING.checkedAt
  return {
    currency: raw.currency === 'USD' ? 'USD' : 'CNY',
    offPeakDiscount: Number.isFinite(discount) && discount > 0 && discount <= 1 ? discount : 0.5,
    checkedAt,
    models,
  }
}

/** Read the Host price table once per page, keeping the fallback on failure. */
function loadPricing() {
  if (pricingSettled) return Promise.resolve(pricingCache)
  if (pricingRequest !== null) return pricingRequest
  pricingRequest = fetch('/dsh-model-quota/status', {
    headers: { 'x-dsh-model-quota': '1', accept: 'application/json' },
    cache: 'no-store',
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((body) => {
      pricingCache = normalizePricing(body?.pricing)
      const warn = Number(body?.cacheWarnBelow)
      if (Number.isFinite(warn) && warn > 0 && warn <= 1) cacheWarnBelow = warn
      const stale = Number(body?.pricingStaleDays)
      if (Number.isFinite(stale) && stale >= 1) pricingStaleDays = Math.round(stale)
      pricingSettled = true
      return pricingCache
    })
    .catch(() => pricingCache)
    .finally(() => { pricingRequest = null })
  return pricingRequest
}

/*
 * Session-log costs come from the Host, which can see every turn — including
 * subagents. One request is shared by all answer rows of a Session; a row that
 * mounts before the Host has flushed its turn retries a few times.
 */
const sessionCostCache = new Map()

function loadSessionCosts(sessionId) {
  const key = String(sessionId)
  let entry = sessionCostCache.get(key)
  if (entry === undefined) {
    entry = { data: null, at: 0, failedAt: 0, inflight: null }
    sessionCostCache.set(key, entry)
  }
  const now = Date.now()
  if (entry.data !== null && now - entry.at < 8000) return Promise.resolve(entry.data)
  if (entry.data === null && now - entry.failedAt < 30000) return Promise.resolve(null)
  if (entry.inflight !== null) return entry.inflight
  if (typeof fetch !== 'function') return Promise.resolve(entry.data)
  entry.inflight = fetch(SESSION_ROUTE + '?session=' + encodeURIComponent(key), {
    headers: { 'x-dsh-model-quota': '1', accept: 'application/json' },
    cache: 'no-store',
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((body) => {
      if (body !== null && typeof body === 'object' && body.turns !== null && typeof body.turns === 'object') {
        entry.data = body
        entry.at = Date.now()
      } else {
        entry.failedAt = Date.now()
      }
      return entry.data
    })
    .catch(() => {
      entry.failedAt = Date.now()
      return entry.data
    })
    .finally(() => { entry.inflight = null })
  return entry.inflight
}

function priceFor(pricing, model) {
  if (typeof model !== 'string' || model.length === 0) return null
  const key = MODEL_ALIASES[model] ?? model
  if (pricing.models[key] !== undefined) return pricing.models[key]
  if (pricing.models[model] !== undefined) return pricing.models[model]
  const prefix = Object.keys(pricing.models).find((id) => key.startsWith(id + '-'))
  return prefix === undefined ? null : pricing.models[prefix]
}

/** Price one Turn's token buckets at the billing window the answer landed in. */
function costOf(usage, model, atMs, pricing) {
  const price = priceFor(pricing, model)
  if (price === null) return null
  const hit = Number(usage.cacheReadTokens ?? 0)
  const miss = Number(usage.uncachedInputTokens ?? 0) + Number(usage.cacheWriteTokens ?? 0)
  const output = Number(usage.outputTokens ?? 0)
  if (![hit, miss, output].every((value) => Number.isFinite(value) && value >= 0)) return null
  const factor = isPeakAt(atMs) ? 1 : pricing.offPeakDiscount
  const amount = ((hit * price.cacheHit) + (miss * price.cacheMiss) + (output * price.output)) * factor / 1_000_000
  return { amount, currency: price.currency ?? pricing.currency }
}

/**
 * An upper bound for one answer that used more than one model: bill the whole
 * turn's tokens at the most expensive priced model it touched. The Host does
 * not publish a per-route token split, so the caller labels this one ≈.
 */
function estimateOf(usage, modelList, atMs, pricing) {
  let best = null
  for (const model of Array.isArray(modelList) ? modelList : []) {
    const cost = costOf(usage, model, atMs, pricing)
    if (cost === null) continue
    if (best === null || cost.amount > best.amount) {
      best = { amount: cost.amount, currency: cost.currency, model }
    }
  }
  return best
}

/**
 * What the same answer would have cost at a 90% prompt-cache hit rate. Only a
 * prompt-cache miss is repriced; output tokens are not cacheable, so they stay
 * untouched. Returns null when the answer is already at or above that rate.
 */
function cacheSavingOf(usage, model, atMs, pricing) {
  const price = priceFor(pricing, model)
  if (price === null) return null
  const hit = Number(usage.cacheReadTokens ?? 0)
  const miss = Number(usage.uncachedInputTokens ?? 0) + Number(usage.cacheWriteTokens ?? 0)
  const output = Number(usage.outputTokens ?? 0)
  const prompt = hit + miss
  if (!(prompt > 0)) return null
  const factor = isPeakAt(atMs) ? 1 : pricing.offPeakDiscount
  const current = ((hit * price.cacheHit) + (miss * price.cacheMiss) + (output * price.output)) * factor / 1_000_000
  const target = ((prompt * 0.9 * price.cacheHit) + (prompt * 0.1 * price.cacheMiss) + (output * price.output)) * factor / 1_000_000
  return current > target ? current - target : null
}

let sessionKeyCache = ''
/** Stable per-page id prefix, so the same answer is never recorded twice. */
function sessionKey() {
  if (sessionKeyCache.length > 0) return sessionKeyCache
  try {
    sessionKeyCache = (window.location.pathname + window.location.search).slice(0, 120)
  } catch (error) {
    sessionKeyCache = 'session'
  }
  return sessionKeyCache.length > 0 ? sessionKeyCache : 'session'
}

function formatCost(amount, currency) {
  const symbol = currency === 'USD' ? '$' : '¥'
  if (!Number.isFinite(amount)) return symbol + '—'
  if (amount === 0) return symbol + '0'
  const abs = Math.abs(amount)
  const digits = abs < 0.0001 ? 7 : abs < 0.001 ? 6 : abs < 0.01 ? 5 : abs < 0.1 ? 4 : abs < 10 ? 3 : 2
  let text = abs.toFixed(digits)
  if (text.includes('.')) text = text.replace(/0+$/, '').replace(/\.$/, '')
  const parts = text.split('.')
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return (amount < 0 ? '-' : '') + symbol + parts.join('.')
}

function countText(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  return String(Math.round(number)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** Share of prompt tokens served from cache, or null when the provider omits it. */
function hitShare(usage) {
  const hit = Number(usage.cacheReadTokens)
  if (!Number.isFinite(hit)) return null
  const total = Number(usage.totalTokens)
  const output = Number(usage.outputTokens ?? 0)
  let prompt = Number.isFinite(total) ? total - output : 0
  if (!(prompt > 0)) {
    const miss = Number(usage.uncachedInputTokens ?? 0) + Number(usage.cacheWriteTokens ?? 0)
    prompt = hit + (Number.isFinite(miss) ? miss : 0)
  }
  if (prompt <= 0) return null
  return Math.round((hit / prompt) * 1000) / 10
}

/** Fold one Turn's provider usage into a value-stable selector key. */
function turnUsageKey(snapshot, turn) {
  if (snapshot === null || snapshot === undefined) return ''
  const keys = snapshot.locations?.getTurn(turn) ?? []
  let found = 0
  let time = 0
  let tailData = null
  let steps = 0
  let stepUncached = 0
  let stepHit = 0
  let stepWrite = 0
  let stepOutput = 0
  let stepTotal = 0
  const models = []
  for (let index = 0; index < keys.length; index += 1) {
    const node = snapshot.nodes.get(keys[index])
    if (node === null || node === undefined) continue
    if (node.kind === 'turn-tail') {
      if (node.data !== null && node.data !== undefined && node.data.turn === turn) {
        found = 1
        time = Math.round(Number(node.data.time) || 0)
        tailData = node.data
      }
      continue
    }
    if (node.kind !== 'assistant-step') continue
    const usage = node.data?.usage
    if (usage !== null && usage !== undefined && typeof usage === 'object') {
      steps += 1
      stepUncached += Number(usage.inputTokens) || 0
      stepHit += Number(usage.cacheReadTokens) || 0
      stepWrite += Number(usage.cacheWriteTokens) || 0
      stepOutput += Number(usage.outputTokens) || 0
      stepTotal += Number(usage.totalTokens) || 0
    }
    const finalNode = node.data?.finalNode
    const route = finalNode?.providerMetadata ?? finalNode?.requestConfig
    const routeModel = route === null || route === undefined ? '' : String(route.model ?? '')
    if (routeModel.length > 0 && !models.includes(routeModel)) models.push(routeModel)
  }
  const turnUsage = tailData === null || tailData === undefined ? undefined : tailData.tokenUsage
  let source = 'none'
  let uncached = 0
  let hit = 0
  let write = 0
  let output = 0
  let total = 0
  if (turnUsage !== null && turnUsage !== undefined) {
    source = 'turn'
    uncached = Number(turnUsage.uncachedInputTokens) || 0
    hit = Number(turnUsage.cacheReadTokens) || 0
    write = Number(turnUsage.cacheWriteTokens) || 0
    output = Number(turnUsage.outputTokens) || 0
    total = Number(turnUsage.totalTokens) || 0
    for (const route of Array.isArray(turnUsage.routes) ? turnUsage.routes : []) {
      const routeModel = String(route?.model ?? '')
      if (routeModel.length > 0 && !models.includes(routeModel)) models.push(routeModel)
    }
  } else if (steps > 0) {
    source = 'steps'
    uncached = stepUncached
    hit = stepHit
    write = stepWrite
    output = stepOutput
    total = stepTotal
  }
  return [found, time, source, uncached, hit, write, output, total, models.join(';')].join('~')
}

/** One compact footer row above a completed answer: cost and cache-hit share. */
function TurnCostRow(props) {
  const translate = typeof props.t === 'function' ? props.t : (key) => key
  const t = (key, params) => {
    const template = translate(key)
    if (typeof template !== 'string' || params === undefined) return template
    return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
  }
  // The turnTail slot hands over a TurnLocation object, not a bare number.
  // Key every lookup by the numeric turn it carries, or the snapshot index
  // answers with an empty list and the row falls back to a dash.
  const owner = props.turn
  const turn = owner !== null && typeof owner === 'object' ? owner.turn : owner
  const useChat = typeof props.useChat === 'function' ? props.useChat : null
  const sessionId = typeof props.sessionId === 'string' ? props.sessionId : ''
  const [pricing, setPricing] = React.useState(pricingCache)
  const [hostTurn, setHostTurn] = React.useState(null)
  let key = ''
  let failure = null
  if (useChat !== null) {
    try {
      key = useChat((snapshot) => turnUsageKey(snapshot, turn))
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
    }
  }
  React.useEffect(() => {
    let alive = true
    loadPricing().then((value) => { if (alive && value !== pricingCache) setPricing(value) })
    return () => { alive = false }
  }, [])
  // Ask the Host for the authoritative per-turn cost of this Session. Its log
  // already holds every subagent turn, which the browser snapshot never sees.
  React.useEffect(() => {
    if (sessionId.length === 0) return undefined
    let alive = true
    let attempt = 0
    let timer = null
    const load = () => {
      loadSessionCosts(sessionId).then((body) => {
        if (!alive) return
        const record = body !== null && body.turns !== null && typeof body.turns === 'object'
          ? body.turns[String(turn)] ?? null
          : null
        if (record !== null) { setHostTurn(record); return }
        if (attempt < 3) {
          attempt += 1
          timer = setTimeout(load, 1000)
        }
      })
    }
    load()
    return () => {
      alive = false
      if (timer !== null) clearTimeout(timer)
    }
  }, [sessionId, turn, key])
  React.useEffect(() => {
    if (document.querySelector('style[data-dsh-model-quota-answer]') !== null) return undefined
    const style = document.createElement('style')
    style.setAttribute('data-dsh-model-quota-answer', '')
    style.textContent = ANSWER_CSS + EXTRA_CSS
    document.head.appendChild(style)
    return undefined
  }, [])
  const parts = typeof key === 'string' && key.length > 0 ? key.split('~') : []
  const found = Number(parts[0]) === 1
  const snapshotAtMs = Number(parts[1]) || 0
  const source = parts[2] ?? 'none'
  const snapshotUsage = {
    uncachedInputTokens: Number(parts[3]) || 0,
    cacheReadTokens: Number(parts[4]) || 0,
    cacheWriteTokens: Number(parts[5]) || 0,
    outputTokens: Number(parts[6]) || 0,
    totalTokens: Number(parts[7]) || 0,
  }
  const snapshotModels = (parts[8] ?? '').split(';').filter((entry) => entry.length > 0)
  const snapshotHasUsage = source !== 'none'
  // The Host's session-log record (when available) supersedes the snapshot:
  // its usage and cost already include every subagent turn of this answer.
  const host = hostTurn !== null && typeof hostTurn === 'object'
    && hostTurn.usage !== null && typeof hostTurn.usage === 'object' ? hostTurn : null
  const usage = host !== null ? {
    uncachedInputTokens: Number(host.usage.uncachedInputTokens) || 0,
    cacheReadTokens: Number(host.usage.cacheReadTokens) || 0,
    cacheWriteTokens: Number(host.usage.cacheWriteTokens) || 0,
    outputTokens: Number(host.usage.outputTokens) || 0,
    totalTokens: Number(host.usage.totalTokens) || 0,
  } : snapshotUsage
  const modelList = host !== null && Array.isArray(host.models)
    ? host.models.filter((entry) => typeof entry === 'string' && entry.length > 0)
    : snapshotModels
  const hasUsage = host !== null || snapshotHasUsage
  const atMs = host !== null && Number.isFinite(Number(host.at)) && Number(host.at) > 0
    ? Number(host.at)
    : snapshotAtMs
  let model = null
  for (let index = modelList.length - 1; index >= 0; index -= 1) {
    if (priceFor(pricing, modelList[index]) !== null) { model = modelList[index]; break }
  }
  const at = atMs || Date.now()
  // More than one routed model means the Host never says which tokens went
  // where, so price the turn at its most expensive model and mark it as ≈.
  let estimated = false
  let estimate = null
  let cost = null
  let shownModel = null
  let partial = false
  if (host !== null) {
    if (host.cost !== null && host.cost !== undefined && Number.isFinite(Number(host.cost))) {
      cost = { amount: Number(host.cost), currency: host.currency === 'USD' ? 'USD' : 'CNY' }
    }
    partial = Number(host.unpriced) > 0
    shownModel = modelList.length <= 1 ? (modelList[0] ?? model) : modelList.join(' + ')
  } else {
    estimated = snapshotHasUsage && modelList.length > 1
    const exact = snapshotHasUsage && model !== null ? costOf(usage, model, at, pricing) : null
    estimate = estimated ? estimateOf(usage, modelList, at, pricing) : null
    cost = estimated ? (estimate ?? exact) : exact
    shownModel = estimated && estimate !== null ? estimate.model : model
  }
  const approximate = estimated || partial
  const percent = hasUsage ? hitShare(usage) : null
  const costText = cost === null
    ? (hasUsage ? t('answerUnpriced') : t('dash'))
    : (approximate ? '≈ ' : '') + formatCost(cost.amount, cost.currency)
  const hitText = percent === null ? t('dash') : percent.toFixed(1).replace(/\.0$/, '') + '%'
  const inputTokens = usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
  const warnBelow = clampUnit(cacheWarnBelow, 0.6) * 100
  const cacheLow = hasUsage && percent !== null && percent < warnBelow
  const saving = cacheLow ? cacheSavingOf(usage, model, atMs || Date.now(), pricing) : null
  // Record this answer once. sessionStorage stops a remount from posting again;
  // the Host deduplicates by id even when storage is unavailable.
  React.useEffect(() => {
    // With a Host session-log record the ledger is no longer the source of
    // truth; posting the snapshot estimate would only add a wrong entry.
    if (host !== null || !hasUsage || cost === null) return
    const at = atMs || Date.now()
    const id = sessionKey() + ':' + turn + ':' + Math.round(cost.amount * 1e8)
    try {
      const sent = 'mq-spend:' + id
      if (window.sessionStorage.getItem(sent) === '1') return
      window.sessionStorage.setItem(sent, '1')
    } catch (error) {
      // Private-mode storage can throw; the Host deduplicates by id anyway.
    }
    fetch(SPEND_ROUTE, {
      method: 'POST',
      headers: { 'x-dsh-model-quota': '1', 'content-type': 'application/json' },
      body: JSON.stringify({
        id,
        at,
        model: shownModel ?? model ?? 'unknown',
        models: modelList,
        estimated: estimated === true,
        currency: cost.currency,
        amount: cost.amount,
        peak: isPeakAt(at),
        hit: percent === null ? null : percent,
        input: inputTokens,
        output: usage.outputTokens,
      }),
    }).catch(() => {})
  }, [cost === null ? '' : cost.amount, turn, atMs, hasUsage, shownModel, estimated, host === null])
  const titleLines = []
  if (cost === null) {
    if (hasUsage) titleLines.push(t('answerUnpriced'))
    if (partial) titleLines.push(t('answerPartialLine'))
  } else {
    titleLines.push(t('answerCostLine', { cost: (approximate ? '≈ ' : '') + formatCost(cost.amount, cost.currency) }))
    if (partial) titleLines.push(t('answerPartialLine'))
    if (estimated && estimate !== null) {
      titleLines.push(t('answerEstimateLine', { model: estimate.model }))
    }
    if (host !== null && Number(host.subTurns) > 0) {
      const subUsage = host.subUsage !== null && typeof host.subUsage === 'object' ? host.subUsage : null
      const subPercent = subUsage !== null ? hitShare(subUsage) : null
      const subAmount = host.subCost === null || host.subCost === undefined ? NaN : Number(host.subCost)
      titleLines.push(t('answerSubLine', {
        turns: Math.round(Number(host.subTurns) || 0),
        cost: Number.isFinite(subAmount) ? formatCost(subAmount, host.subCurrency === 'USD' ? 'USD' : 'CNY') : t('dash'),
        percent: subPercent === null ? t('dash') : subPercent.toFixed(1).replace(/\.0$/, ''),
      }))
    }
  }
  if (percent === null) titleLines.push(t('answerHitUnknown'))
  else titleLines.push(t('answerHitLine', {
    percent: percent.toFixed(1).replace(/\.0$/, ''),
    hit: countText(usage.cacheReadTokens),
    input: countText(inputTokens),
    output: countText(usage.outputTokens),
  }))
  if (cacheLow) titleLines.push(t('cacheLowHint', {
    percent: percent.toFixed(1).replace(/\.0$/, ''),
    threshold: Math.round(warnBelow),
  }))
  if (saving !== null && cost !== null) titleLines.push(t('cacheSaving', {
    amount: formatCost(saving, cost.currency),
  }))
  if (shownModel !== null) {
    if (host !== null && host.peak === null) {
      titleLines.push(t('answerRouteMixedLine', { model: shownModel }))
    } else {
      const period = host !== null && typeof host.peak === 'boolean'
        ? (host.peak ? t('peak') : t('offPeak'))
        : (isPeakAt(at) ? t('peak') : t('offPeak'))
      titleLines.push(t('answerRouteLine', { period, model: shownModel }))
    }
  }
  if (failure !== null) titleLines.push('mq: ' + failure)
  else if (useChat === null) titleLines.push('mq: slot has no useChat')
  else if (!found && host === null) titleLines.push('mq: turn tail not found')
  else if (!hasUsage) titleLines.push('mq: no token usage on this turn')
  const title = titleLines.filter((line) => line.length > 0).join(' · ')
  return React.createElement('div', {
    className: 'mq-answer',
    title,
    'data-model-quota-answer': String(turn),
    'data-model-quota-source': source,
  },
  React.createElement('span', { className: 'mq-answer-label' }, t('costLabel')),
  React.createElement('span', { className: 'mq-answer-value' }, costText),
  React.createElement('span', { className: 'mq-answer-sep' }, '·'),
  React.createElement('span', { className: 'mq-answer-label' }, t('hitLabel')),
  React.createElement('span', { className: 'mq-answer-value' }, hitText),
  cacheLow ? React.createElement('span', { className: 'mq-answer-warn', title: t('cacheLow') }, '⚠') : null,
  )
}


/*
 * DeepSeek peak / off-peak pricing, per the official Models & Pricing page
 * (verified 2026-10-10):
 *   peak: Beijing time, Monday-Friday, 09:00-12:00 and 14:00-18:00,
 *         excluding Chinese statutory holidays;
 *   off-peak: every other time, including weekends and holidays all day;
 *   off-peak price = 50% of peak price.
 * Windows are half-open [start, end). Beijing is fixed UTC+8 (no DST).
 */
const BJ_OFFSET_MS = 8 * 60 * 60 * 1000
const PEAK_WINDOWS = [[9 * 60, 12 * 60], [14 * 60, 18 * 60]]
const PRICING_HOLIDAYS_2026 = [
  '2026-01-01', '2026-01-02',
  '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-23',
  '2026-04-06',
  '2026-05-01', '2026-05-04', '2026-05-05',
  '2026-06-19',
  '2026-09-25',
  '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07',
]
const PRICING_HOLIDAYS = new Set(PRICING_HOLIDAYS_2026)
const PRICING_CALENDAR_YEARS = [2026]
const MINUTE_MS = 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

function pad2(value) {
  return value < 10 ? '0' + value : String(value)
}

function beijingParts(instantMs) {
  const shifted = new Date(instantMs + BJ_OFFSET_MS)
  const year = shifted.getUTCFullYear()
  const month = shifted.getUTCMonth() + 1
  const day = shifted.getUTCDate()
  const hour = shifted.getUTCHours()
  const minute = shifted.getUTCMinutes()
  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday: shifted.getUTCDay(),
    minuteOfDay: hour * 60 + minute,
    dateKey: year + '-' + pad2(month) + '-' + pad2(day),
    dayStartMs: Date.UTC(year, month - 1, day) - BJ_OFFSET_MS,
  }
}

function isPeakAt(instantMs) {
  const parts = beijingParts(instantMs)
  if (parts.weekday === 0 || parts.weekday === 6) return false
  if (PRICING_HOLIDAYS.has(parts.dateKey)) return false
  return PEAK_WINDOWS.some(([start, end]) => parts.minuteOfDay >= start && parts.minuteOfDay < end)
}

function nextSwitchAt(instantMs) {
  const current = isPeakAt(instantMs)
  const { dayStartMs } = beijingParts(instantMs)
  const candidates = []
  for (let day = 0; day < 21; day += 1) {
    const base = dayStartMs + day * DAY_MS
    for (const [start, end] of PEAK_WINDOWS) {
      candidates.push(base + start * MINUTE_MS, base + end * MINUTE_MS)
    }
  }
  candidates.sort((left, right) => left - right)
  for (const at of candidates) {
    if (at <= instantMs) continue
    if (isPeakAt(at) !== current) return at
  }
  return null
}

function pricingAt(instantMs) {
  const parts = beijingParts(instantMs)
  const peak = isPeakAt(instantMs)
  const nextAt = nextSwitchAt(instantMs)
  return {
    peak,
    nextAt,
    nextPeak: nextAt === null ? null : isPeakAt(nextAt),
    msUntilSwitch: nextAt === null ? null : Math.max(0, nextAt - instantMs),
    year: parts.year,
    covered: PRICING_CALENDAR_YEARS.includes(parts.year),
  }
}

function formatClock(instantMs) {
  const parts = beijingParts(instantMs)
  return pad2(parts.hour) + ':' + pad2(parts.minute)
}

function durationParts(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  }
}

function QuotaAction(props) {
  const { wide } = props
  const translate = typeof props.t === 'function' ? props.t : (key) => key
  const t = (key, params) => {
    const template = translate(key)
    if (typeof template !== 'string' || params === undefined) return template
    return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
  }

  const [data, setData] = React.useState(null)
  const [phase, setPhase] = React.useState('loading')
  const [error, setError] = React.useState('')
  const [open, setOpen] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [now, setNow] = React.useState(() => Date.now())
  const [position, setPosition] = React.useState({ left: 16, bottom: 16, width: 320 })
  const buttonRef = React.useRef(null)
  const panelRef = React.useRef(null)
  const aliveRef = React.useRef(true)
  const lastDataRef = React.useRef(null)

  const load = React.useCallback(async (force) => {
    if (force) setBusy(true)
    try {
      const response = await fetch('/dsh-model-quota/status' + (force ? '?refresh=1' : ''), {
        headers: { 'x-dsh-model-quota': '1', accept: 'application/json' },
        cache: 'no-store',
      })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const body = await response.json()
      if (!aliveRef.current) return
      lastDataRef.current = body
      setData(body)
      setPhase('ready')
      setError('')
    } catch (cause) {
      if (!aliveRef.current) return
      setPhase(lastDataRef.current === null ? 'error' : 'ready')
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      if (aliveRef.current && force) setBusy(false)
    }
  }, [])

  React.useEffect(() => {
    aliveRef.current = true
    load(false)
    return () => { aliveRef.current = false }
  }, [load])

  React.useEffect(() => {
    const refreshMs = Math.max(5000, Number(data?.refreshMs) || 30000)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load(false)
    }, refreshMs)
    const onVisible = () => {
      if (document.visibilityState === 'visible') load(false)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [data?.refreshMs, load])

  React.useEffect(() => {
    const style = document.createElement('style')
    style.setAttribute('data-dsh-model-quota', '')
    style.textContent = CSS + EXTRA_CSS
    document.head.appendChild(style)
    return () => style.remove()
  }, [])

  React.useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), open ? 1000 : 30000)
    return () => window.clearInterval(timer)
  }, [open])

  React.useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const element = buttonRef.current
      if (element === null) return
      const rect = element.getBoundingClientRect()
      const width = Math.min(340, window.innerWidth - 16)
      let left = wide ? rect.left : rect.right + 10
      left = Math.min(Math.max(8, left), window.innerWidth - width - 8)
      setPosition({
        left,
        bottom: Math.max(8, window.innerHeight - rect.top + 8),
        width,
      })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, wide])

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (event) => {
      const target = event.target
      if (buttonRef.current !== null && buttonRef.current.contains(target)) return
      if (panelRef.current !== null && panelRef.current.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  React.useEffect(() => {
    if (open) panelRef.current?.focus()
  }, [open])

  const providers = data !== null && Array.isArray(data.providers) ? data.providers : []
  const connected = providers.filter((provider) =>
    provider.status === 'ok' && Array.isArray(provider.wallets) && provider.wallets.length > 0)
  const primary = connected.length > 0 ? connected[0] : null
  const primaryWallet = primary !== null ? primary.wallets[0] : null
  const threshold = Number(data?.lowThreshold) || 0
  const low = primaryWallet !== null && Number(primaryWallet.total) <= threshold
  const summary = primaryWallet !== null
    ? formatMoney(primaryWallet.total, primaryWallet.currency)
    : phase === 'loading' ? '···' : '—'
  const extra = Math.max(0, providers.filter((provider) => provider.status === 'ok').length - 1)
  const dotClass = phase === 'error' ? ' mq-dot-error' : low ? ' mq-dot-low' : ' mq-dot-ok'
  const providerName = (provider) => provider.id === 'deepseek-account'
    ? t('account')
    : provider.id === 'deepseek-official' ? t('api') : provider.label
  const noteText = (note) => note === 'needs-admin-key'
    ? t('needsAdminKey')
    : note === 'needs-aksk' ? t('needsAkSk') : t('noBalanceApi')

  // Local ledger and price freshness travel with the same status payload, so
  // the panel can say how stale the table is and how long the balance lasts.
  const priceTable = normalizePricing(data?.pricing)
  const spend = data?.spend !== null && typeof data?.spend === 'object' ? data.spend : null
  const spendCurrencies = spend?.currencies !== null && typeof spend?.currencies === 'object'
    ? spend.currencies
    : {}
  const spendKeys = Object.keys(spendCurrencies)
  const spendCurrency = spendKeys.includes(priceTable.currency) ? priceTable.currency : (spendKeys[0] ?? priceTable.currency)
  const spendBucket = spendCurrencies[spendCurrency] ?? null
  const burnOf = (currency) => Number(spend?.burn?.[currency]) || 0
  const daysLeftOf = (wallet) => {
    if (wallet === null || wallet === undefined) return null
    const burn = burnOf(wallet.currency)
    return burn > 0 ? Math.floor(Number(wallet.total) / burn) : null
  }
  // Every currency keeps its own balance and burn, so two currencies never get
  // summed into one meaningless number.
  const moneyList = (pick) => spendKeys
    .map((currency) => pick(currency))
    .filter((text) => text.length > 0)
    .join(' + ')
  const daysLeftLines = connected
    .filter((provider) => Array.isArray(provider.wallets) && provider.wallets.length > 0)
    .map((provider) => {
      const wallet = provider.wallets[0]
      const burn = burnOf(wallet.currency)
      const days = daysLeftOf(wallet)
      return days === null
        ? (burn > 0 ? t('daysLeftFlat') : '')
        : t('daysLeft', { days, amount: formatMoney(burn, wallet.currency) })
    })
    .filter((line) => line.length > 0)
  const checkedAt = /^\d{4}-\d{2}-\d{2}$/.test(String(data?.pricing?.checkedAt ?? ''))
    ? String(data.pricing.checkedAt)
    : FALLBACK_PRICING.checkedAt
  const checkedMs = Date.parse(checkedAt + 'T00:00:00+08:00')
  const priceDays = Number.isFinite(checkedMs) ? Math.max(0, Math.floor((now - checkedMs) / 86400000)) : 0
  const staleAfter = Math.max(1, Math.round(Number(data?.pricingStaleDays ?? pricingStaleDays) || 30))
  const priceStale = priceDays >= staleAfter
  const priceUpdate = data?.pricingUpdate !== null && typeof data?.pricingUpdate === 'object'
    ? data.pricingUpdate
    : null
  const priceSyncLabel = priceUpdate === null
    ? ''
    : priceUpdate.enabled === false
      ? t('priceAutoOff')
      : priceUpdate.error
        ? t('priceAutoError')
        : priceUpdate.source === 'official' || priceUpdate.source === 'official-cache'
          ? t('priceAutoSynced')
          : t('priceAutoPending')
  const series = Array.isArray(spend?.daily) ? spend.daily : []
  const bars = series.slice(-14)
  const barMax = series.reduce((max, row) => Math.max(max, Number(row?.[spendCurrency]) || 0), 0)
  const topModels = Array.isArray(spend?.models) ? spend.models.slice(0, 3) : []

  const pricing = pricingAt(now)
  const phaseLabel = pricing.peak ? t('peak') : t('offPeak')
  const phaseBadge = (pricing.peak ? t('peakShort') : t('offPeakShort'))
    + (pricing.peak ? '' : ' · ' + t('halfPrice'))
  const phaseClass = 'mq-phase-' + (pricing.peak ? 'peak' : 'off')
  const durationText = (ms) => {
    const parts = durationParts(ms)
    if (parts.days > 0) return t('durationDays', parts)
    if (parts.hours > 0) return t('durationHours', parts)
    return t('durationMinutes', parts)
  }
  const nextText = pricing.nextAt === null
    ? t('noSwitch')
    : t('nextSwitch', {
      period: pricing.nextPeak ? t('peak') : t('offPeak'),
      time: formatClock(pricing.nextAt),
      duration: durationText(pricing.msUntilSwitch),
    })
  const soon = pricing.nextAt !== null && pricing.msUntilSwitch !== null
    && pricing.msUntilSwitch <= 15 * MINUTE_MS
  const advice = soon
    ? (pricing.nextPeak
      ? t('advicePeakSoon', { duration: durationText(pricing.msUntilSwitch) })
      : t('adviceOffSoon', { duration: durationText(pricing.msUntilSwitch) }))
    : (pricing.peak
      ? t('advicePeak', { time: pricing.nextAt === null ? '—' : formatClock(pricing.nextAt) })
      : t('adviceOff'))

  const buttonProps = {
    ref: buttonRef,
    type: 'button',
    'aria-expanded': open,
    'aria-haspopup': 'dialog',
    'aria-label': t('title') + ' ' + summary + ' ' + phaseLabel,
    title: t('title') + ' ' + summary + ' · ' + phaseLabel,
    onClick: () => setOpen((value) => !value),
  }

  const button = wide
    ? React.createElement('button', {
      ...buttonProps,
      className: 'mq-pill',
    },
    React.createElement('span', { className: 'mq-dot' + dotClass }),
    React.createElement('span', { className: 'mq-text' },
      React.createElement('span', { className: 'mq-caption' }, t('remaining')),
      React.createElement('span', { className: 'mq-amount' + (low ? ' mq-low-text' : '') }, summary),
    ),
    React.createElement('span', { className: 'mq-phase ' + phaseClass }, phaseBadge),
    extra > 0 ? React.createElement('span', { className: 'mq-badge' }, '+' + extra) : null,
    React.createElement('span', { className: 'mq-chevron' }, open ? '▴' : '▾'),
    )
    : React.createElement('button', {
      ...buttonProps,
      className: 'mq-pill mq-pill-rail',
    },
    React.createElement('span', { className: 'mq-rail-amount' + (low ? ' mq-low-text' : '') }, summary),
    React.createElement('span', { className: 'mq-rail-phase ' + phaseClass }, pricing.peak ? t('peakShort') : t('offPeakShort')),
    )

  const panel = open
    ? React.createElement('div', {
      ref: panelRef,
      className: 'mq-panel',
      role: 'dialog',
      'aria-label': t('title'),
      tabIndex: -1,
      style: { left: position.left, bottom: position.bottom, width: position.width },
    },
    React.createElement('div', { className: 'mq-head' },
      React.createElement('span', { className: 'mq-head-title' }, t('title')),
      priceStale
        ? React.createElement('span', {
          className: 'mq-tag mq-tag-warn',
          title: t('priceStale', { days: priceDays }),
        }, '⚠ ' + priceDays + 'd')
        : null,
      React.createElement('button', {
        type: 'button',
        className: 'mq-refresh' + (busy ? ' mq-spin' : ''),
        title: t('refresh'),
        'aria-label': t('refresh'),
        onClick: () => load(true),
      }, '↻'),
    ),
    React.createElement('div', { className: 'mq-pricing' },
      React.createElement('div', { className: 'mq-pricing-head' },
        React.createElement('span', { className: 'mq-pricing-caption' }, t('pricingPeriod')),
        React.createElement('span', { className: 'mq-phase mq-phase-lg ' + phaseClass },
          phaseLabel + (pricing.peak ? '' : ' · ' + t('halfPrice'))),
      ),
      React.createElement('div', { className: 'mq-pricing-line' }, nextText),
      React.createElement('div', {
        className: 'mq-advice' + (pricing.peak ? ' mq-advice-peak' : ''),
      }, advice),
      React.createElement('div', { className: 'mq-rule' },
        React.createElement('strong', null, t('peak') + '：'), t('peakRule')),
      React.createElement('div', { className: 'mq-rule' },
        React.createElement('strong', null, t('offPeak') + '：'), t('offPeakRule')),
      React.createElement('div', {
        className: 'mq-rule-muted',
        title: priceUpdate?.error ? t('priceAutoError') + '：' + priceUpdate.error : undefined,
      },
        (pricing.covered
          ? t('holidayCovered', { year: pricing.year })
          : t('holidayEstimate', { year: pricing.year }))
        + ' · ' + t('beijingTime', { time: formatClock(now) })
        + ' · ' + t('priceChecked', { date: checkedAt })
        + (priceStale ? '（' + t('priceStale', { days: priceDays }) + '）' : '')
        + (priceSyncLabel.length > 0 ? ' · ' + priceSyncLabel : '')),
    ),
    React.createElement('div', { className: 'mq-spend' },
      React.createElement('div', { className: 'mq-spend-head' },
        React.createElement('span', { className: 'mq-spend-title' }, t('spendTitle')),
        spendKeys.length > 0
          ? React.createElement('span', { className: 'mq-spend-now' },
            t('spendToday', {
              amount: moneyList((currency) => Number(spendCurrencies[currency]?.today) > 0
                ? formatMoney(spendCurrencies[currency].today, currency) : '') || formatMoney(0, spendCurrency),
            })
            + ' · '
            + t('spendMonth', {
              amount: moneyList((currency) => Number(spendCurrencies[currency]?.month) > 0
                ? formatMoney(spendCurrencies[currency].month, currency) : '') || formatMoney(0, spendCurrency),
            }))
          : null,
      ),
      spend === null || Number(spend.turns) === 0
        ? React.createElement('div', { className: 'mq-note' }, t('spendEmpty'))
        : React.createElement('div', null,
          React.createElement('div', { className: 'mq-bars' },
            bars.map((row, index) => React.createElement('div', {
              key: row.date ?? index,
              className: 'mq-bar',
              title: String(row.date ?? '') + ' · ' + spendKeys
                .map((currency) => formatMoney(Number(row[currency]) || 0, currency))
                .join(' + '),
              style: {
                height: Math.max(2, Math.round(((Number(row[spendCurrency]) || 0) / (barMax || 1)) * 26)) + 'px',
              },
            }))),
          topModels.length === 0
            ? null
            : React.createElement('div', { className: 'mq-model-rank' },
              topModels.map((model) => React.createElement('span', {
                key: model.model + model.currency,
                className: 'mq-model-row',
              }, model.model + ' · ' + formatMoney(model.amount, model.currency)))),
          React.createElement('div', { className: 'mq-spend-meta' },
            t('spendTurns', { turns: spend.turns })
            + (Number(spend.subagentTurns) > 0 ? ' · ' + t('spendSubTurns', { turns: spend.subagentTurns }) : '')
            + daysLeftLines.map((line) => ' · ' + line).join('')),
        ),
    ),
    providers.length === 0
      ? React.createElement('div', {
        className: 'mq-note' + (phase === 'error' ? ' mq-note-error' : ''),
      }, phase === 'loading'
        ? t('loading')
        : phase === 'error'
          ? t('error') + (error.length > 0 ? '：' + error : '')
          : t('empty'))
      : React.createElement('div', null,
        React.createElement('div', { className: 'mq-providers-title' }, t('providers')),
        providers.map((provider) => React.createElement('div', {
          className: 'mq-provider',
          key: provider.id,
        },
        React.createElement('div', { className: 'mq-provider-head' },
          React.createElement('span', { className: 'mq-provider-name' }, providerName(provider)),
          provider.status === 'ok' || provider.status === 'unsupported'
            ? null
            : React.createElement('span', {
              className: 'mq-tag' + (provider.status === 'error' ? ' mq-tag-error' : ''),
            }, provider.status === 'signed-out' ? t('signedOut') : t('error')),
        ),
        provider.status === 'ok'
          ? provider.wallets.map((wallet) => React.createElement('div', { key: wallet.currency },
            React.createElement('div', { className: 'mq-wallet' },
              React.createElement('span', {
                className: 'mq-wallet-amount' + (Number(wallet.total) <= threshold ? ' mq-low-text' : ''),
              }, formatMoney(wallet.total, wallet.currency)),
              React.createElement('span', { className: 'mq-wallet-sub' },
                Number(wallet.bonus) > 0 ? t('bonus') + ' ' + formatMoney(wallet.bonus, wallet.currency) : '',
              ),
            ),
          ))
          : provider.status === 'unsupported'
            ? React.createElement('div', { className: 'mq-note' }, noteText(provider.note))
            : React.createElement('div', { className: 'mq-note mq-note-error' }, provider.error || t('error')),
        provider.spend === undefined || provider.spend === null
          ? null
          : React.createElement('div', { className: 'mq-wallet-sub' },
            t('spend30d', { amount: formatMoney(provider.spend.amount, provider.spend.currency) })),
        )),
      )
    ,
    low ? React.createElement('div', { className: 'mq-alert' }, '⚠ ' + t('low')) : null,
    React.createElement('div', { className: 'mq-foot' },
      React.createElement('span', null, data?.generatedAt
        ? t('updated', { time: new Date(data.generatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })
        : t('loading')),
      React.createElement('span', null, t('auto', { seconds: Math.round((Number(data?.refreshMs) || 30000) / 1000) })),
    ),
    )
    : null

  return React.createElement('div', { className: 'mq-scope' }, button, panel)
}

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        // The dictionaries belong to this activation: own them by an effect so
        // an in-place reload (HMR, profile recomposition) releases them first.
        // A bare register would leave them behind and the next activation
        // would be rejected as a duplicate.
        try {
          ctx.effect(() => ctx.locale.register(NS, MESSAGES), 'model-quota: locale dictionaries')
        } catch (error) {
          const message = error !== null && error !== undefined && typeof error.message === 'string' ? error.message : String(error)
          if (message.includes('already has locale')) {
            // An earlier build registered the dictionaries without an owning
            // effect. The page is the only thing that can clear that leftover
            // registry, so ask it for one clean reload.
            let attempted = false
            try {
              attempted = window.sessionStorage.getItem(LOCALE_RELOAD_KEY) === '1'
              if (!attempted) {
                window.sessionStorage.setItem(LOCALE_RELOAD_KEY, '1')
                location.reload()
                return
              }
            } catch (storageError) {
              // Without storage a reload retry could loop; report the failure.
            }
          }
          throw error
        }
        try { window.sessionStorage.removeItem(LOCALE_RELOAD_KEY) } catch (storageError) {
          // Storage is optional; a failed remove only costs one guarded reload.
        }
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'model-quota',
          locale: NS,
        }, QuotaAction))
        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: 'model-quota-answer-cost',
          order: 20,
          locale: NS,
        }, TurnCostRow))
      },
    }
  },
})
