/**
 * Host half of the model-quota bundle.
 *
 * Reads balances that DSH can verify without exposing credentials to the
 * browser:
 *  - DeepSeek account wallets through the mounted `deepseekAccount` service;
 *  - DeepSeek API-key balance through GET https://api.deepseek.com/user/balance;
 *  - ModelGo balance through GET .../api/openapi/v1/user/balance.
 *
 * The browser half polls one same-origin JSON route. API keys never leave the
 * Host and are never written to the response or logs.
 */

const ROUTE = '/dsh-model-quota/status'
const DEFAULT_POLL_MS = 30_000
const DEFAULT_CACHE_MS = 10_000
const DEFAULT_LOW_THRESHOLD = 10

/**
 * DeepSeek list prices in CNY per million tokens at peak hours, from the
 * official Models & Pricing page (checked 2026-12-08). Off-peak hours bill at
 * 50% of these, so the browser applies the discount by the answer's own clock.
 * A profile may override any entry through the bundle's `pricing` config.
 */
const DEFAULT_PRICING = {
  currency: 'CNY',
  offPeakDiscount: 0.5,
  models: {
    'deepseek-flash': { cacheHit: 0.04, cacheMiss: 2, output: 8 },
    'deepseek-v4-pro': { cacheHit: 0.3, cacheMiss: 9, output: 27 },
  },
}

export const inject = ['webServer']

const clamp = (value, min, max, fallback) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

const fixed = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(2) : String(value ?? '0')
}

const toNumber = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const timeout = (promise, ms, label) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`${label}超时`)), ms)
  promise.then(
    (value) => { clearTimeout(timer); resolve(value) },
    (error) => { clearTimeout(timer); reject(error) },
  )
})

/**
 * Accept only finite non-negative prices, so one malformed config row cannot
 * turn a displayed cost into NaN.
 */
function sanitizePricing(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const models = { ...DEFAULT_PRICING.models }
  const source = raw.models !== null && typeof raw.models === 'object' ? raw.models : {}
  for (const [id, entry] of Object.entries(source)) {
    if (entry === null || typeof entry !== 'object') continue
    const cacheHit = Number(entry.cacheHit)
    const cacheMiss = Number(entry.cacheMiss)
    const output = Number(entry.output)
    if (![cacheHit, cacheMiss, output].every((price) => Number.isFinite(price) && price >= 0)) continue
    models[id] = { cacheHit, cacheMiss, output }
  }
  const discount = Number(raw.offPeakDiscount)
  return {
    currency: raw.currency === 'USD' ? 'USD' : 'CNY',
    offPeakDiscount: Number.isFinite(discount) && discount > 0 && discount <= 1 ? discount : 0.5,
    models,
  }
}

const messageOf = (error) => {
  if (error instanceof Error && error.message.length > 0) return error.message
  return '读取失败'
}

/** Aggregate recharge and bonus wallets by currency. */
function accountWallets(normalWallets, bonusWallets) {
  const byCurrency = new Map()
  const add = (wallets, field) => {
    for (const wallet of Array.isArray(wallets) ? wallets : []) {
      const currency = wallet?.currency === 'USD' ? 'USD' : 'CNY'
      const row = byCurrency.get(currency) ?? { currency, balance: 0, bonus: 0 }
      row[field] += toNumber(wallet?.balance)
      byCurrency.set(currency, row)
    }
  }
  add(normalWallets, 'balance')
  add(bonusWallets, 'bonus')
  if (byCurrency.size === 0) byCurrency.set('CNY', { currency: 'CNY', balance: 0, bonus: 0 })
  return [...byCurrency.values()].map((row) => ({
    currency: row.currency,
    balance: fixed(row.balance),
    bonus: fixed(row.bonus),
    total: fixed(row.balance + row.bonus),
  }))
}

async function readAccount(ctx) {
  const account = ctx.get('deepseekAccount')
  if (account === undefined) return null
  try {
    const details = await timeout(account.getBalance({
      version: '0.0.0',
      locale: 'zh',
      timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
    }), 12_000, 'DeepSeek 账户余额')
    if (details === null) {
      return { id: 'deepseek-account', label: 'DeepSeek 账户', status: 'signed-out', error: '未登录' }
    }
    if (details.status !== 'ready') {
      return { id: 'deepseek-account', label: 'DeepSeek 账户', status: 'error', error: '余额读取失败' }
    }
    return {
      id: 'deepseek-account',
      label: 'DeepSeek 账户',
      status: 'ok',
      wallets: accountWallets(details.value, details.bonusWallets),
    }
  } catch (error) {
    return { id: 'deepseek-account', label: 'DeepSeek 账户', status: 'error', error: messageOf(error) }
  }
}

async function readCredential(ctx, ref) {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) return undefined
  const hit = await credentials.resolve(ref)
  return hit?.value
}

async function fetchJson(url, apiKey) {
  const response = await fetch(url, {
    headers: {
      authorization: `Bearer ${apiKey}`,
      accept: 'application/json',
      'user-agent': 'dsh-model-quota/1.0',
    },
    signal: AbortSignal.timeout(9_000),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

async function readDeepSeekApiKey(ctx) {
  let key
  try {
    key = await readCredential(ctx, 'DEEPSEEK_API_KEY')
  } catch (error) {
    return { id: 'deepseek-official', label: 'DeepSeek API', status: 'error', error: messageOf(error) }
  }
  if (key === undefined || key.length === 0) return null
  try {
    const body = await fetchJson('https://api.deepseek.com/user/balance', key)
    const infos = Array.isArray(body?.balance_infos) ? body.balance_infos : []
    if (infos.length === 0) {
      return { id: 'deepseek-official', label: 'DeepSeek API', status: 'error', error: '余额响应为空' }
    }
    return {
      id: 'deepseek-official',
      label: 'DeepSeek API',
      status: 'ok',
      wallets: infos.map((info) => ({
        currency: info?.currency === 'USD' ? 'USD' : 'CNY',
        balance: fixed(info?.topped_up_balance),
        bonus: fixed(info?.granted_balance),
        toppedUp: fixed(info?.topped_up_balance),
        total: fixed(info?.total_balance),
      })),
    }
  } catch (error) {
    return { id: 'deepseek-official', label: 'DeepSeek API', status: 'error', error: messageOf(error) }
  }
}

async function readModelGo(ctx) {
  let key
  try {
    key = await readCredential(ctx, 'MODELGO_ACCESS_TOKEN')
    if (key === undefined || key.length === 0) key = await readCredential(ctx, 'MODELGO_API_KEY')
  } catch (error) {
    return { id: 'modelgo', label: 'ModelGo', status: 'error', error: messageOf(error) }
  }
  // The OpenAPI balance endpoint reads a personal access token (`mgpat_`).
  // An inference key (`mgk_`) is valid for model calls but cannot read balance,
  // so leave the provider out instead of showing a permanent 401.
  if (key === undefined || key.length === 0 || !key.startsWith('mgpat_')) return null
  try {
    const body = await fetchJson('https://modelgo-web-api.modelgo.ai/api/openapi/v1/user/balance', key)
    const items = Array.isArray(body?.items) ? body.items : [body]
    const byCurrency = new Map()
    for (const item of items) {
      if (item === null || typeof item !== 'object' || item.balance_status === 'unavailable') continue
      const currency = item.currency === 'USD' ? 'USD' : 'CNY'
      const row = byCurrency.get(currency) ?? { currency, balance: 0, bonus: 0 }
      row.balance += toNumber(item.available ?? item.balance)
      row.bonus += toNumber(item.gift)
      byCurrency.set(currency, row)
    }
    if (byCurrency.size === 0) {
      return { id: 'modelgo', label: 'ModelGo', status: 'error', error: '余额不可用' }
    }
    return {
      id: 'modelgo',
      label: 'ModelGo',
      status: 'ok',
      wallets: [...byCurrency.values()].map((row) => ({
        currency: row.currency,
        balance: fixed(row.balance),
        bonus: fixed(row.bonus),
        total: fixed(row.balance),
      })),
    }
  } catch (error) {
    return { id: 'modelgo', label: 'ModelGo', status: 'error', error: messageOf(error) }
  }
}

function apply(ctx, config = {}) {
  const pollMs = clamp(config.pollMs, 5_000, 600_000, DEFAULT_POLL_MS)
  const cacheMs = clamp(config.cacheMs, 0, 600_000, DEFAULT_CACHE_MS)
  const lowThreshold = clamp(config.lowThreshold, 0, 1_000_000_000, DEFAULT_LOW_THRESHOLD)
  const pricing = sanitizePricing(config.pricing ?? DEFAULT_PRICING)

  let cached = null
  let cachedAt = 0
  let inflight = null

  const collect = async () => {
    const providers = (await Promise.all([
      readAccount(ctx),
      readDeepSeekApiKey(ctx),
      readModelGo(ctx),
    ])).filter((provider) => provider !== null)
    return {
      generatedAt: new Date().toISOString(),
      refreshMs: pollMs,
      lowThreshold,
      pricing,
      providers,
    }
  }

  const read = (force) => {
    if (!force && cached !== null && Date.now() - cachedAt < cacheMs) return Promise.resolve(cached)
    if (inflight !== null) return inflight
    inflight = collect()
      .then((value) => {
        cached = value
        cachedAt = Date.now()
        return value
      })
      .finally(() => { inflight = null })
    return inflight
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE,
    resource: async (request) => {
      // A custom header makes cross-origin reads require a CORS preflight,
      // which this route does not answer. Balances are read-only and contain
      // no credentials.
      if (request.headers.get('x-dsh-model-quota') !== '1') {
        return new Response(JSON.stringify({ error: 'forbidden' }), {
          status: 403,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      }
      const url = new URL(request.url)
      try {
        const value = await read(url.searchParams.get('refresh') === '1')
        return new Response(JSON.stringify(value), {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      } catch (error) {
        return new Response(JSON.stringify({ error: 'quota-unavailable', message: messageOf(error) }), {
          status: 500,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
      }
    },
  }), 'model-quota: status route')
}

export { apply }
