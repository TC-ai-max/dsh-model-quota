/**
 * Host half of the model-quota bundle.
 *
 * Reads balances that DSH can verify without exposing credentials to the
 * browser. A provider only appears once one of its credential references is
 * configured, so the panel lists exactly the models this profile can actually
 * reach:
 *  - DeepSeek account wallets through the mounted `deepseekAccount` service;
 *  - DeepSeek API-key balance through GET https://api.deepseek.com/user/balance;
 *  - ModelGo balance through GET .../api/openapi/v1/user/balance;
 *  - other vendors that publish a balance endpoint (Kimi, SiliconFlow,
 *    OpenRouter, Xiaomi MiMo, DeepInfra, MiniMax, Zhipu);
 *  - vendors that only expose spend through an admin key (OpenAI, Anthropic);
 *  - vendors whose balance needs a signed request (Volcengine Ark / Doubao,
 *    Aliyun Bailian / Qwen).
 *
 * The browser half polls one same-origin JSON route. API keys never leave the
 * Host and are never written to the response or logs.
 */

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createSessionCostStore } from './session-costs.js'

const ROUTE = '/dsh-model-quota/status'
const SPEND_ROUTE = '/dsh-model-quota/spend'
const SESSION_ROUTE = '/dsh-model-quota/session'
const DEFAULT_POLL_MS = 30_000
const DEFAULT_CACHE_MS = 10_000
const DEFAULT_LOW_THRESHOLD = 10
const DEFAULT_CACHE_WARN_BELOW = 0.6
const DEFAULT_PRICING_STALE_DAYS = 30
const DEFAULT_SPEND_DAYS = 30
const DEFAULT_DATA_DIR = join(homedir(), '.dsh', 'dsh-model-quota')
// The docs site serves a Markdown mirror of the pricing page; it is far more
// stable to parse than the rendered HTML and needs no credentials.
const DEFAULT_PRICING_URL = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing.md'
const DEFAULT_PRICING_INTERVAL_MS = 24 * 60 * 60 * 1000
const DEFAULT_PRICING_TIMEOUT_MS = 8_000
const PRICING_MAX_BYTES = 512 * 1024
const PRICING_FILE = 'pricing.json'
const SPEND_MAX_LINES = 20_000
const SPEND_MAX_IDS = 4_000
const SPEND_MAX_BODY = 8_192
const REQUEST_TIMEOUT_MS = 9_000
const USER_AGENT = 'dsh-model-quota/1.5.0'

/**
 * DeepSeek list prices in CNY per million tokens at peak hours, from the
 * official Models & Pricing page (checked 2026-12-08). Off-peak hours bill at
 * 50% of these, so the browser applies the discount by the answer's own clock.
 * A profile may override any entry through the bundle's `pricing` config.
 */
const DEFAULT_PRICING = {
  currency: 'CNY',
  offPeakDiscount: 0.5,
  // Date the table was last verified against the vendor's page. The browser
  // shows how old it is, so a stale table never passes for a current one.
  checkedAt: '2026-12-08',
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
    // A vendor may bill one model in USD while the table's default is CNY; the
    // entry owns its currency so a mislabelled model cannot poison a total.
    const currency = entry.currency === 'USD' ? 'USD' : entry.currency === 'CNY' ? 'CNY' : undefined
    models[id] = currency === undefined
      ? { cacheHit, cacheMiss, output }
      : { cacheHit, cacheMiss, output, currency }
  }
  const discount = Number(raw.offPeakDiscount)
  const checkedAt = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.checkedAt ?? '').trim())
    ? String(raw.checkedAt).trim()
    : DEFAULT_PRICING.checkedAt
  return {
    currency: raw.currency === 'USD' ? 'USD' : 'CNY',
    offPeakDiscount: Number.isFinite(discount) && discount > 0 && discount <= 1 ? discount : 0.5,
    checkedAt,
    models,
  }
}

const parsePriceCell = (cell) => {
  if (typeof cell !== 'string') return NaN
  const yuan = cell.match(/^([0-9]+(?:\.[0-9]+)?)\s*元/)
  if (yuan !== null) return Number(yuan[1])
  const dollar = cell.match(/^\$\s*([0-9]+(?:\.[0-9]+)?)/)
  return dollar === null ? NaN : Number(dollar[1])
}

/**
 * Parse the Markdown mirror of the pricing page. Price rows carry a kind cell
 * ("cache hit", "cache miss", "output"), a billing window cell (peak / idle)
 * and then one value per model column named by the header row. The whole
 * update is rejected when any expected cell is missing, so a layout change can
 * never quietly produce a half-priced table.
 */
function parsePricingMarkdown(text) {
  if (typeof text !== 'string' || text.length === 0) return null
  let modelNames = []
  const peak = { cacheHit: [], cacheMiss: [], output: [] }
  const idle = { cacheHit: [], cacheMiss: [], output: [] }
  for (const line of text.split('\n')) {
    if (!line.includes('|')) continue
    const cells = line.split('|').map((cell) => cell.trim())
    if (cells.includes('模型')) {
      const names = cells.slice(cells.indexOf('模型') + 1)
        .filter((cell) => cell.length > 0 && cell !== '模型' && !cell.includes(' '))
        .map((cell) => cell.replace(/\(\d+\)$/, '').trim())
        .filter((cell) => /^[A-Za-z0-9][\w.\-]*$/.test(cell))
      if (names.length > 0) modelNames = names
      continue
    }
    const windowIndex = cells.findIndex((cell) => cell === '高峰时段' || cell === '空闲时段')
    if (windowIndex < 1) continue
    const kindText = cells[windowIndex - 1] ?? ''
    const kind = kindText.includes('缓存命中')
      ? 'cacheHit'
      : kindText.includes('缓存未命中') ? 'cacheMiss' : kindText.includes('输出') ? 'output' : ''
    if (kind.length === 0) continue
    const bucket = cells[windowIndex] === '空闲时段' ? idle : peak
    bucket[kind] = cells.slice(windowIndex + 1).map(parsePriceCell)
  }
  if (modelNames.length === 0) return null
  const models = {}
  for (let index = 0; index < modelNames.length; index += 1) {
    const cacheHit = peak.cacheHit[index]
    const cacheMiss = peak.cacheMiss[index]
    const output = peak.output[index]
    if (![cacheHit, cacheMiss, output].every((price) => Number.isFinite(price) && price >= 0)) return null
    models[modelNames[index]] = { cacheHit, cacheMiss, output }
  }
  // Off-peak is documented as half price; the page's own ratio wins when both
  // windows are present, and 0.5 stays the fallback.
  let discount = 0.5
  const ratios = []
  for (const kind of ['cacheHit', 'cacheMiss', 'output']) {
    for (let index = 0; index < modelNames.length; index += 1) {
      const p = peak[kind][index]
      const o = idle[kind][index]
      if (Number.isFinite(p) && Number.isFinite(o) && p > 0) ratios.push(o / p)
    }
  }
  if (ratios.length > 0) {
    const average = ratios.reduce((sum, value) => sum + value, 0) / ratios.length
    if (Number.isFinite(average) && average > 0 && average <= 1) discount = Math.round(average * 100) / 100
  }
  return { currency: 'CNY', offPeakDiscount: discount, models }
}

/** Validate a previously persisted auto table without merging the built-in one. */
function normalizeAutoPricing(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const source = raw.models !== null && typeof raw.models === 'object' ? raw.models : null
  if (source === null) return null
  const models = {}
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
  if (Object.keys(models).length === 0) return null
  const discount = Number(raw.offPeakDiscount)
  const checkedAt = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.checkedAt ?? '').trim())
    ? String(raw.checkedAt).trim()
    : undefined
  return {
    currency: raw.currency === 'USD' ? 'USD' : 'CNY',
    offPeakDiscount: Number.isFinite(discount) && discount > 0 && discount <= 1 ? discount : 0.5,
    ...(checkedAt === undefined ? {} : { checkedAt }),
    models,
  }
}

/**
 * Keeps the price table current from the official Markdown page: load the last
 * persisted snapshot, refresh on a timer, persist every success, and fall back
 * to the built-in/config table with an explicit error instead of guessing.
 */
function createPricingUpdater(config, fallbackPricing, onUpdate) {
  const update = config.pricingUpdate !== null && typeof config.pricingUpdate === 'object'
    ? config.pricingUpdate
    : {}
  const enabled = update.enabled !== false
  const url = typeof update.url === 'string' && /^https?:\/\//i.test(update.url)
    ? update.url
    : DEFAULT_PRICING_URL
  const intervalMs = Math.round(clamp(update.intervalMs, 60_000, 7 * 24 * 60 * 60 * 1000, DEFAULT_PRICING_INTERVAL_MS))
  const timeoutMs = Math.round(clamp(update.timeoutMs, 1_000, 30_000, DEFAULT_PRICING_TIMEOUT_MS))
  const dir = typeof config.dataDir === 'string' && config.dataDir.trim().length > 0
    ? config.dataDir.trim()
    : DEFAULT_DATA_DIR
  const file = join(dir, PRICING_FILE)
  let table = { ...fallbackPricing }
  let source = 'builtin'
  let fetchedAt = 0
  let lastCheck = 0
  let lastError = null
  let inflight = null
  let ready = null

  const meta = () => ({
    enabled,
    source,
    url,
    intervalMs,
    fetchedAt: fetchedAt > 0 ? new Date(fetchedAt).toISOString() : null,
    lastCheck: lastCheck > 0 ? new Date(lastCheck).toISOString() : null,
    checkedAt: table.checkedAt ?? null,
    error: lastError,
  })

  const adopt = (next, origin, atMs) => {
    table = next
    source = origin
    fetchedAt = atMs
    lastError = null
    if (typeof onUpdate === 'function') onUpdate(table, meta())
  }

  const persist = async () => {
    try {
      await mkdir(dir, { recursive: true })
      await writeFile(file, JSON.stringify({ fetchedAt, source, pricing: table }, null, 2), 'utf8')
    } catch (error) {
      // A read-only profile still gets the live table; only the cache is lost.
    }
  }

  const readCache = async () => {
    let text = ''
    try {
      text = await readFile(file, 'utf8')
    } catch (error) {
      return false
    }
    let raw = null
    try {
      raw = JSON.parse(text)
    } catch (error) {
      return false
    }
    const pricing = normalizeAutoPricing(raw?.pricing)
    const at = Number(raw?.fetchedAt)
    if (pricing === null || !Number.isFinite(at) || at <= 0 || at > Date.now() + 60_000) return false
    if (pricing.checkedAt === undefined) pricing.checkedAt = beijingDateKey(at)
    table = pricing
    source = 'official-cache'
    fetchedAt = at
    return true
  }

  const refresh = async (force) => {
    if (!enabled && force !== true) return { skipped: true, reason: 'disabled' }
    if (inflight !== null) return inflight
    const now = Date.now()
    if (force !== true) {
      if (fetchedAt > 0 && now - fetchedAt < intervalMs) return { skipped: true, reason: 'fresh' }
      // After a failure, wait a little before trying the network again.
      if (lastError !== null && lastCheck > 0 && now - lastCheck < Math.min(intervalMs, 10 * 60 * 1000)) {
        return { skipped: true, reason: 'retry-later' }
      }
    }
    inflight = (async () => {
      lastCheck = now
      try {
        const response = await fetch(url, {
          headers: {
            'user-agent': USER_AGENT,
            accept: 'text/markdown, text/plain;q=0.9, */*;q=0.8',
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(timeoutMs),
        })
        if (!response.ok) throw new Error('HTTP ' + response.status)
        const text = await response.text()
        if (typeof text !== 'string' || text.length > PRICING_MAX_BYTES) throw new Error('pricing page too large')
        const parsed = parsePricingMarkdown(text)
        if (parsed === null) throw new Error('pricing page was not recognized')
        const at = Date.now()
        parsed.checkedAt = beijingDateKey(at)
        adopt(parsed, 'official', at)
        await persist()
        return { updated: true, checkedAt: parsed.checkedAt, models: Object.keys(parsed.models).length }
      } catch (error) {
        lastError = messageOf(error)
        if (typeof onUpdate === 'function') onUpdate(table, meta())
        return { updated: false, error: lastError }
      } finally {
        inflight = null
      }
    })()
    return inflight
  }

  const init = () => {
    if (ready !== null) return ready
    ready = (async () => {
      // A disabled updater keeps the configured table; it does not silently
      // adopt an old snapshot.
      if (enabled) {
        await readCache()
        await refresh(false)
      }
      return meta()
    })().catch(() => meta())
    return ready
  }

  return { table: () => table, meta, refresh, init, intervalMs }
}

const messageOf = (error) => {
  if (error instanceof Error && error.message.length > 0) return error.message
  return '读取失败'
}

/**
 * Translate transport failures into one readable state. A vendor that cannot
 * be reached from this machine is a network fact, not a broken contract, and
 * the panel says so instead of printing undici's "fetch failed".
 */
const NETWORK_FAILURE = /fetch failed|network|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|aborted|超时/i

const failureText = (error) => {
  const message = messageOf(error)
  return NETWORK_FAILURE.test(message) ? '网络不可达' : message
}

const bearer = (key) => ({ authorization: `Bearer ${key}` })

const trimSlash = (value) => value.replace(/\/+$/, '')

async function requestJson(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      accept: 'application/json',
      'user-agent': USER_AGENT,
      ...headers,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** One currency wallet; `total` defaults to cash plus bonus. */
function wallet(currency, balance, bonus = 0, total) {
  const cash = toNumber(balance)
  const gift = toNumber(bonus)
  const explicit = Number(total)
  return {
    currency: currency === 'USD' ? 'USD' : 'CNY',
    balance: fixed(cash),
    bonus: fixed(gift),
    total: fixed(Number.isFinite(explicit) ? explicit : cash + gift),
  }
}

/**
 * First finite number whose key matches the pattern anywhere in a small JSON
 * tree. Vendors rename wallet fields between console versions, so balance
 * probes read defensively instead of pinning one exact shape.
 */
function pickNumber(source, pattern, depth = 4) {
  if (source === null || typeof source !== 'object' || depth < 0) return undefined
  for (const [key, value] of Object.entries(source)) {
    if (pattern.test(key)) {
      if (typeof value === 'number' && Number.isFinite(value)) return value
      if (typeof value === 'string' && value.trim().length > 0 && Number.isFinite(Number(value))) return Number(value)
    }
  }
  for (const value of Object.values(source)) {
    if (value !== null && typeof value === 'object') {
      const found = pickNumber(value, pattern, depth - 1)
      if (found !== undefined) return found
    }
  }
  return undefined
}

/** Aggregate recharge and bonus wallets by currency. */
function accountWallets(normalWallets, bonusWallets) {
  const byCurrency = new Map()
  const add = (wallets, field) => {
    for (const entry of Array.isArray(wallets) ? wallets : []) {
      const currency = entry?.currency === 'USD' ? 'USD' : 'CNY'
      const row = byCurrency.get(currency) ?? { currency, balance: 0, bonus: 0 }
      row[field] += toNumber(entry?.balance)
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

/** First configured reference in the candidate list, or undefined. */
async function resolveFirst(ctx, refs) {
  for (const ref of refs) {
    let value
    try {
      value = await readCredential(ctx, ref)
    } catch (error) {
      continue
    }
    if (typeof value === 'string' && value.trim().length > 0) return value.trim()
  }
  return undefined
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
    const body = await requestJson('https://api.deepseek.com/user/balance', bearer(key))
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
    const body = await requestJson('https://modelgo-web-api.modelgo.ai/api/openapi/v1/user/balance', bearer(key))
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

/**
 * Vendors with a documented balance endpoint that takes the model API key as
 * a bearer token. `refs` lists the environment names a profile may use; the
 * first one that resolves wins.
 */
const KEY_PROVIDERS = [
  {
    id: 'moonshot',
    label: 'Kimi（Moonshot）',
    refs: ['MOONSHOT_API_KEY', 'KIMI_API_KEY'],
    baseURL: 'https://api.moonshot.cn',
    async read(key, base) {
      const body = await requestJson(`${base}/v1/users/me/balance`, bearer(key))
      const data = body?.data ?? body
      const total = data?.available_balance
      const cash = data?.cash_balance
      const voucher = data?.voucher_balance
      if (total === undefined && cash === undefined) throw new Error('余额响应为空')
      return { wallets: [wallet('CNY', cash ?? total, voucher, total)] }
    },
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    refs: ['SILICONFLOW_API_KEY', 'SILICON_FLOW_API_KEY'],
    baseURL: 'https://api.siliconflow.cn',
    async read(key, base) {
      const body = await requestJson(`${base}/v1/user/info`, bearer(key))
      const data = body?.data ?? body
      const total = data?.totalBalance
      const charge = data?.chargeBalance
      const gift = data?.balance
      if (total === undefined && charge === undefined) throw new Error('余额响应为空')
      return { wallets: [wallet('CNY', charge ?? total, gift, total)] }
    },
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    refs: ['OPENROUTER_API_KEY'],
    baseURL: 'https://openrouter.ai',
    async read(key, base) {
      const body = await requestJson(`${base}/api/v1/credits`, bearer(key))
      const data = body?.data ?? body
      const credits = toNumber(data?.total_credits ?? data?.credits)
      const usage = toNumber(data?.total_usage ?? data?.usage)
      if (data?.total_credits === undefined && data?.credits === undefined) throw new Error('余额响应为空')
      return { wallets: [wallet('USD', credits - usage, 0, credits - usage)] }
    },
  },
  {
    id: 'mimo',
    label: '小米 MiMo',
    refs: ['MIMO_API_KEY', 'XIAOMI_API_KEY', 'XIAOMIMIMO_API_KEY'],
    baseURL: 'https://api.xiaomimimo.com',
    async read(key, base) {
      // The platform accepts either header form; send both so a console-issued
      // `sk-` key works whichever one the gateway checks first.
      const body = await requestJson(`${base}/v1/platform/balance`, { ...bearer(key), 'api-key': key })
      const data = body?.data ?? body
      const cash = data?.cash_balance ?? data?.cashBalance
      const gift = data?.gift_balance ?? data?.giftBalance
      const total = data?.available_balance ?? data?.availableBalance
      const currency = data?.currency === 'USD' ? 'USD' : 'CNY'
      if (cash === undefined && total === undefined) throw new Error('余额响应为空')
      return { wallets: [wallet(currency, cash ?? total, gift, total)] }
    },
  },
  {
    id: 'deepinfra',
    label: 'DeepInfra',
    refs: ['DEEPINFRA_API_KEY'],
    baseURL: 'https://api.deepinfra.com',
    async read(key, base) {
      const body = await requestJson(`${base}/v1/me?checklist=true`, bearer(key))
      const balance = body?.checklist?.stripe_balance ?? body?.stripe_balance
      if (balance === undefined) throw new Error('余额响应为空')
      return { wallets: [wallet('USD', balance)] }
    },
  },
  {
    id: 'minimax',
    label: 'MiniMax',
    // The Admin API is the only balance surface; an inference key answers 401.
    refs: ['MINIMAX_ADMIN_API_KEY', 'MINIMAX_API_KEY'],
    baseURL: 'https://api.minimax.io',
    async read(key, base) {
      const body = await requestJson(`${base}/v1/admin/balance`, bearer(key))
      const available = pickNumber(body?.data ?? body, /^(available|balance|remaining)/i)
      if (available === undefined) throw new Error('余额响应为空')
      return { wallets: [wallet('USD', available)] }
    },
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    refs: ['ZHIPU_API_KEY', 'GLM_API_KEY', 'BIGMODEL_API_KEY'],
    baseURL: 'https://open.bigmodel.cn',
    async read(key, base) {
      // BigModel publishes no documented balance endpoint; this is the console
      // query the web app itself uses. Keys are sent as a bare bearer token.
      const body = await requestJson(`${base}/api/biz/account/query-customer-account-report`, bearer(key))
      const available = pickNumber(body?.data ?? body, /balance/i)
      if (available === undefined) throw new Error('余额响应为空')
      return { wallets: [wallet('CNY', available)] }
    },
  },
  {
    id: 'openai',
    label: 'OpenAI（GPT）',
    refs: ['OPENAI_ADMIN_KEY', 'OPENAI_API_KEY'],
    baseURL: 'https://api.openai.com',
    adminOnly: true,
    // No prepaid-balance endpoint exists for project keys; the organization
    // costs report (Admin key) is the only programmatic money view.
    async read(key, base) {
      const start = Math.floor((Date.now() - 30 * 86_400_000) / 1000)
      const body = await requestJson(
        `${base}/v1/organization/costs?start_time=${start}&bucket_width=1d&limit=31`,
        bearer(key),
      )
      let total = 0
      let currency = 'USD'
      for (const bucket of Array.isArray(body?.data) ? body.data : []) {
        for (const result of Array.isArray(bucket?.results) ? bucket.results : []) {
          total += toNumber(result?.amount?.value)
          if (typeof result?.amount?.currency === 'string') currency = result.amount.currency
        }
      }
      return { wallets: [], spend: { amount: fixed(total), currency, period: '30d' } }
    },
  },
  {
    id: 'anthropic',
    label: 'Claude（Anthropic）',
    refs: ['ANTHROPIC_ADMIN_KEY', 'ANTHROPIC_API_KEY'],
    baseURL: 'https://api.anthropic.com',
    adminOnly: true,
    // Anthropic has no balance endpoint at all; the Admin cost report exposes
    // spend in USD cents, so every amount is divided by 100 before display.
    async read(key, base) {
      const end = new Date()
      const start = new Date(end.getTime() - 30 * 86_400_000)
      const iso = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z')
      const query = `starting_at=${encodeURIComponent(iso(start))}&ending_at=${encodeURIComponent(iso(end))}&bucket_width=1d&limit=31`
      const body = await requestJson(`${base}/v1/organizations/cost_report?${query}`, {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      })
      let cents = 0
      for (const bucket of Array.isArray(body?.data) ? body.data : []) {
        for (const result of Array.isArray(bucket?.results) ? bucket.results : []) {
          cents += toNumber(result?.amount)
        }
      }
      return { wallets: [], spend: { amount: fixed(cents / 100), currency: 'USD', period: '30d' } }
    },
  },
]

/**
 * Vendors whose billing endpoint needs a signed request. The access key and
 * secret key are both required; a missing pair hides the provider.
 */
const PAIR_PROVIDERS = [
  {
    id: 'volcengine',
    label: '火山方舟（豆包）',
    accessKeyRefs: ['VOLCENGINE_ACCESS_KEY', 'VOLC_ACCESSKEY', 'VOLC_ACCESS_KEY_ID'],
    secretKeyRefs: ['VOLCENGINE_SECRET_KEY', 'VOLC_SECRETKEY', 'VOLC_SECRET_ACCESS_KEY'],
    baseURL: 'https://open.volcengineapi.com',
    async read(accessKey, secretKey, base) {
      const { createHash, createHmac } = await import('node:crypto')
      const host = new URL(base).host
      const region = 'cn-north-1'
      const service = 'billing'
      const query = 'Action=QueryBalanceAcct&Version=2022-01-01'
      const payloadHash = createHash('sha256').update('').digest('hex')
      const xDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
      const shortDate = xDate.slice(0, 8)
      const canonicalHeaders = `host:${host}\nx-content-sha256:${payloadHash}\nx-date:${xDate}`
      const signedHeaders = 'host;x-content-sha256;x-date'
      const canonicalRequest = [
        'GET', '/', query, canonicalHeaders, signedHeaders, payloadHash,
      ].join('\n')
      const scope = `${shortDate}/${region}/${service}/request`
      const stringToSign = [
        'HMAC-SHA256', xDate, scope,
        createHash('sha256').update(canonicalRequest).digest('hex'),
      ].join('\n')
      const sign = (key, value) => createHmac('sha256', key).update(value).digest()
      const signingKey = sign(sign(sign(sign(secretKey, shortDate), region), service), 'request')
      const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex')
      const authorization = `HMAC-SHA256 Credential=${accessKey}/${scope}, `
        + `SignedHeaders=${signedHeaders}, Signature=${signature}`
      const body = await requestJson(`${trimSlash(base)}/?${query}`, {
        authorization,
        'x-date': xDate,
        'x-content-sha256': payloadHash,
      })
      const failure = body?.ResponseMetadata?.Error
      if (failure !== undefined && failure !== null) {
        throw new Error(String(failure.Code ?? '签名请求失败') + '：' + String(failure.Message ?? ''))
      }
      const result = body?.Result ?? body ?? {}
      const available = toNumber(result.AvailableBalance)
      const cash = toNumber(result.CashBalance)
      const credit = Math.max(0, available - cash)
      return { wallets: [wallet('CNY', cash, credit, available)] }
    },
  },
  {
    id: 'aliyun',
    label: '阿里云百炼（通义千问）',
    accessKeyRefs: ['ALIYUN_ACCESS_KEY_ID', 'ALIBABA_CLOUD_ACCESS_KEY_ID'],
    secretKeyRefs: ['ALIYUN_ACCESS_KEY_SECRET', 'ALIBABA_CLOUD_ACCESS_KEY_SECRET'],
    baseURL: 'https://business.aliyuncs.com',
    async read(accessKey, secretKey, base) {
      const { createHmac, randomUUID } = await import('node:crypto')
      const params = {
        AccessKeyId: accessKey,
        Action: 'QueryAccountBalance',
        Format: 'JSON',
        SignatureMethod: 'HMAC-SHA1',
        SignatureNonce: randomUUID(),
        SignatureVersion: '1.0',
        Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        Version: '2017-12-14',
      }
      const encode = (value) => encodeURIComponent(value)
        .replace(/[!'()*]/g, (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase())
      const canonical = Object.keys(params).sort()
        .map((key) => `${encode(key)}=${encode(params[key])}`)
        .join('&')
      const stringToSign = `GET&%2F&${encode(canonical)}`
      const signature = createHmac('sha1', secretKey + '&').update(stringToSign).digest('base64')
      const body = await requestJson(`${trimSlash(base)}/?${canonical}&Signature=${encode(signature)}`)
      if (body?.Success === false || (body?.Code !== undefined && body?.Data === undefined)) {
        throw new Error(String(body?.Message ?? body?.Code ?? '签名请求失败'))
      }
      const data = body?.Data ?? {}
      const available = toNumber(data.AvailableAmount)
      const cash = toNumber(data.AvailableCashAmount)
      const currency = data.Currency === 'USD' ? 'USD' : 'CNY'
      return { wallets: [wallet(currency, cash, Math.max(0, available - cash), available)] }
    },
  },
]

/**
 * Vendors that DSH can connect but that publish no queryable balance for an
 * API key. They still appear once connected, labelled with what is missing,
 * so the panel never silently drops a model the user pays for.
 */
const NO_BALANCE_PROVIDERS = [
  {
    id: 'google',
    label: 'Google Gemini',
    refs: ['GOOGLE_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GOOGLE_AI_STUDIO_API_KEY'],
    note: 'no-balance-api',
  },
  {
    id: 'ark',
    label: '豆包 API Key',
    refs: ['ARK_API_KEY', 'DOUBAO_API_KEY'],
    note: 'needs-aksk',
  },
  {
    id: 'dashscope',
    label: '通义千问 DashScope',
    refs: ['DASHSCOPE_API_KEY', 'QWEN_API_KEY'],
    note: 'needs-aksk',
  },
  {
    id: 'xai',
    label: 'xAI Grok',
    refs: ['XAI_API_KEY', 'GROK_API_KEY'],
    note: 'no-balance-api',
  },
  {
    id: 'groq',
    label: 'Groq',
    refs: ['GROQ_API_KEY'],
    note: 'no-balance-api',
  },
  {
    id: 'mistral',
    label: 'Mistral',
    refs: ['MISTRAL_API_KEY'],
    note: 'no-balance-api',
  },
  {
    id: 'together',
    label: 'Together AI',
    refs: ['TOGETHER_API_KEY', 'TOGETHER_AI_API_KEY'],
    note: 'no-balance-api',
  },
  {
    id: 'qianfan',
    label: '百度千帆',
    refs: ['QIANFAN_API_KEY', 'BAIDU_API_KEY'],
    note: 'no-balance-api',
  },
  {
    id: 'hunyuan',
    label: '腾讯混元',
    refs: ['HUNYUAN_API_KEY', 'TENCENT_API_KEY'],
    note: 'no-balance-api',
  },
  {
    id: 'spark',
    label: '讯飞星火',
    refs: ['SPARK_API_KEY', 'IFLYTEK_API_KEY'],
    note: 'no-balance-api',
  },
]

function providerConfig(config, id) {
  const table = config.providers
  if (table === null || typeof table !== 'object') return {}
  const entry = table[id]
  return entry !== null && typeof entry === 'object' ? entry : {}
}

function normalizeRefs(value) {
  if (typeof value === 'string' && value.length > 0) return [value]
  if (Array.isArray(value)) {
    const refs = value.filter((item) => typeof item === 'string' && item.length > 0)
    if (refs.length > 0) return refs
  }
  return undefined
}

function baseURLOf(config, spec) {
  const override = providerConfig(config, spec.id).baseURL
  const base = typeof override === 'string' && override.length > 0 ? override : spec.baseURL
  return trimSlash(base)
}

function errorOf(spec, error) {
  const message = failureText(error)
  // A project key on an admin-only endpoint is a configuration fact, not a
  // transport failure: say so instead of printing a bare "HTTP 401".
  if (spec.adminOnly === true && /HTTP (401|403)/.test(message)) {
    return { id: spec.id, label: spec.label, status: 'unsupported', note: 'needs-admin-key' }
  }
  return { id: spec.id, label: spec.label, status: 'error', error: message }
}

async function readKeyProvider(ctx, config, spec) {
  const override = providerConfig(config, spec.id)
  if (override.enabled === false) return null
  const refs = normalizeRefs(override.apiKeyEnv) ?? spec.refs
  const key = await resolveFirst(ctx, refs)
  if (key === undefined) return null
  try {
    const result = await spec.read(key, baseURLOf(config, spec))
    const wallets = Array.isArray(result?.wallets) ? result.wallets : []
    const spend = result?.spend
    if (wallets.length === 0 && spend === undefined) throw new Error('余额响应为空')
    return {
      id: spec.id,
      label: spec.label,
      status: 'ok',
      wallets,
      ...(spend === undefined ? {} : { spend }),
    }
  } catch (error) {
    return errorOf(spec, error)
  }
}

async function readPairProvider(ctx, config, spec) {
  const override = providerConfig(config, spec.id)
  if (override.enabled === false) return null
  const accessRefs = normalizeRefs(override.accessKeyEnv) ?? spec.accessKeyRefs
  const secretRefs = normalizeRefs(override.secretKeyEnv) ?? spec.secretKeyRefs
  const accessKey = await resolveFirst(ctx, accessRefs)
  if (accessKey === undefined) return null
  const secretKey = await resolveFirst(ctx, secretRefs)
  if (secretKey === undefined) return null
  try {
    const result = await spec.read(accessKey, secretKey, baseURLOf(config, spec))
    const wallets = Array.isArray(result?.wallets) ? result.wallets : []
    if (wallets.length === 0) throw new Error('余额响应为空')
    return { id: spec.id, label: spec.label, status: 'ok', wallets }
  } catch (error) {
    return { id: spec.id, label: spec.label, status: 'error', error: failureText(error) }
  }
}

async function readUnsupportedProvider(ctx, config, spec) {
  const override = providerConfig(config, spec.id)
  if (override.enabled === false) return null
  const refs = normalizeRefs(override.apiKeyEnv) ?? spec.refs
  const key = await resolveFirst(ctx, refs)
  if (key === undefined) return null
  return { id: spec.id, label: spec.label, status: 'unsupported', note: spec.note }
}

/*
 * Local spend ledger. The browser knows each answer's own billing window, so it
 * posts one record per answer; the Host validates the record, deduplicates by
 * id, appends one JSON line and aggregates. The file stays on this machine.
 */
const BJ_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const beijingDateKey = (ms) => {
  const shifted = new Date(ms + BJ_OFFSET_MS)
  return shifted.getUTCFullYear() + '-'
    + String(shifted.getUTCMonth() + 1).padStart(2, '0') + '-'
    + String(shifted.getUTCDate()).padStart(2, '0')
}

const beijingDayStart = (ms) => {
  const shifted = new Date(ms + BJ_OFFSET_MS)
  return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - BJ_OFFSET_MS
}

const round8 = (value) => Math.round(value * 1e8) / 1e8

function createSpendStore(config, onRecord) {
  const dir = typeof config.dataDir === 'string' && config.dataDir.trim().length > 0
    ? config.dataDir.trim()
    : DEFAULT_DATA_DIR
  const cache = new Map()
  const ids = new Set()
  let legacy = null

  const parseLines = (text) => {
    const parsed = []
    for (const line of text.split('\n')) {
      const trimmed = line.trim()
      if (trimmed.length === 0) continue
      try {
        const item = JSON.parse(trimmed)
        if (item !== null && typeof item === 'object' && Number.isFinite(Number(item.amount))) parsed.push(item)
      } catch (error) {
        continue
      }
    }
    return parsed.length > SPEND_MAX_LINES ? parsed.slice(parsed.length - SPEND_MAX_LINES) : parsed
  }

  /*
   * One file per Beijing month, so a year of records never becomes one
   * unbounded tail read. v1.3's single spend.jsonl is still read as a legacy
   * source and is never rewritten or deleted.
   */
  const loadMonth = async (month) => {
    if (cache.has(month)) return cache.get(month)
    let text = ''
    try {
      text = await readFile(join(dir, 'spend-' + month + '.jsonl'), 'utf8')
    } catch (error) {
      text = ''
    }
    const records = parseLines(text)
    cache.set(month, records)
    for (const item of records) {
      if (typeof item.id === 'string') ids.add(item.id)
    }
    return records
  }

  const loadLegacy = async () => {
    if (legacy !== null) return legacy
    let text = ''
    try {
      text = await readFile(join(dir, 'spend.jsonl'), 'utf8')
    } catch (error) {
      text = ''
    }
    legacy = parseLines(text)
    for (const item of legacy) {
      if (typeof item.id === 'string') ids.add(item.id)
    }
    return legacy
  }

  /*
   * Accept only a well-formed, non-negative cost. One malformed post must not
   * be able to poison every later total, so anything out of range is dropped.
   */
  const sanitize = (body) => {
    if (body === null || typeof body !== 'object') return null
    const id = typeof body.id === 'string' ? body.id.trim().slice(0, 200) : ''
    if (id.length === 0) return null
    const amount = Number(body.amount)
    if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) return null
    const at = Number(body.at)
    if (!Number.isFinite(at) || at <= 0 || at > Date.now() + DAY_MS) return null
    const numberOrNull = (value) => {
      const number = Number(value)
      return Number.isFinite(number) && number >= 0 ? number : null
    }
    const hit = numberOrNull(body.hit)
    return {
      id,
      at: Math.round(at),
      model: typeof body.model === 'string' ? body.model.slice(0, 120) : 'unknown',
      models: Array.isArray(body.models)
        ? body.models.filter((entry) => typeof entry === 'string' && entry.length > 0).slice(0, 8)
          .map((entry) => entry.slice(0, 120))
        : (typeof body.model === 'string' ? [body.model.slice(0, 120)] : []),
      estimated: body.estimated === true,
      currency: body.currency === 'USD' ? 'USD' : 'CNY',
      amount: round8(amount),
      peak: body.peak === true,
      hit: hit === null ? null : Math.min(100, hit),
      input: numberOrNull(body.input) ?? 0,
      output: numberOrNull(body.output) ?? 0,
    }
  }

  const record = async (body) => {
    const item = sanitize(body)
    if (item === null) return { recorded: false, reason: 'invalid' }
    const month = beijingDateKey(item.at).slice(0, 7)
    const bucket = await loadMonth(month)
    await loadLegacy()
    if (ids.has(item.id)) return { recorded: false, reason: 'duplicate' }
    const file = join(dir, 'spend-' + month + '.jsonl')
    try {
      await mkdir(dir, { recursive: true })
      await appendFile(file, JSON.stringify(item) + '\n', 'utf8')
    } catch (error) {
      return { recorded: false, reason: 'write-failed', message: messageOf(error) }
    }
    ids.add(item.id)
    bucket.push(item)
    while (ids.size > SPEND_MAX_IDS) {
      ids.delete(ids.values().next().value)
    }
    if (bucket.length > SPEND_MAX_LINES) bucket.splice(0, bucket.length - SPEND_MAX_LINES)
    if (typeof onRecord === 'function') onRecord(item)
    return { recorded: true, id: item.id, file: 'spend-' + month + '.jsonl' }
  }

  const summary = async (nowMs, days) => {
    const today = beijingDateKey(nowMs)
    const month = today.slice(0, 7)
    const dayStart = beijingDayStart(nowMs)
    const months = new Set([month])
    for (let offset = 0; offset < days; offset += 1) {
      months.add(beijingDateKey(dayStart - offset * DAY_MS).slice(0, 7))
    }
    const list = []
    for (const key of months) list.push(...await loadMonth(key))
    list.push(...await loadLegacy())
    const currencies = {}
    const daily = new Map()
    const models = new Map()
    let estimatedTurns = 0
    for (const item of list) {
      const at = Number(item.at) || 0
      const amount = Number(item.amount) || 0
      if (item.estimated === true) estimatedTurns += 1
      const currency = item.currency === 'USD' ? 'USD' : 'CNY'
      const date = beijingDateKey(at)
      const bucket = currencies[currency] ?? { today: 0, month: 0, days7: 0, days30: 0, all: 0, turns: 0 }
      if (date === today) bucket.today += amount
      if (date.slice(0, 7) === month) bucket.month += amount
      if (at >= dayStart - 6 * DAY_MS) bucket.days7 += amount
      if (at >= dayStart - 29 * DAY_MS) bucket.days30 += amount
      bucket.all += amount
      bucket.turns += 1
      currencies[currency] = bucket
      const dailyKey = date + '|' + currency
      daily.set(dailyKey, (daily.get(dailyKey) ?? 0) + amount)
      const modelKey = (item.model || 'unknown') + '|' + currency
      const model = models.get(modelKey) ?? { model: item.model || 'unknown', currency, amount: 0, turns: 0 }
      model.amount += amount
      model.turns += 1
      models.set(modelKey, model)
    }
    for (const bucket of Object.values(currencies)) {
      for (const key of Object.keys(bucket)) if (key !== 'turns') bucket[key] = round8(bucket[key])
    }
    const burn = {}
    for (const currency of Object.keys(currencies)) {
      let sum = 0
      for (let offset = 0; offset < 3; offset += 1) {
        sum += daily.get(beijingDateKey(dayStart - offset * DAY_MS) + '|' + currency) ?? 0
      }
      burn[currency] = round8(sum / 3)
    }
    const series = []
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const date = beijingDateKey(dayStart - offset * DAY_MS)
      const row = { date }
      for (const currency of Object.keys(currencies)) {
        row[currency] = round8(daily.get(date + '|' + currency) ?? 0)
      }
      series.push(row)
    }
    const ranked = [...models.values()]
      .map((model) => ({ ...model, amount: round8(model.amount) }))
      .sort((left, right) => right.amount - left.amount)
      .slice(0, 50)
    return {
      generatedAt: new Date(nowMs).toISOString(),
      days,
      turns: list.length,
      estimatedTurns,
      currencies,
      burn,
      daily: series,
      models: ranked,
    }
  }

  return { record, summary }
}

function apply(ctx, config = {}) {
  const pollMs = clamp(config.pollMs, 5_000, 600_000, DEFAULT_POLL_MS)
  const cacheMs = clamp(config.cacheMs, 0, 600_000, DEFAULT_CACHE_MS)
  const lowThreshold = clamp(config.lowThreshold, 0, 1_000_000_000, DEFAULT_LOW_THRESHOLD)
  const cacheWarnBelow = clamp(config.cacheWarnBelow, 0, 1, DEFAULT_CACHE_WARN_BELOW)
  const pricingStaleDays = clamp(config.pricingStaleDays, 1, 365, DEFAULT_PRICING_STALE_DAYS)
  const spendDays = Math.round(clamp(config.spendDays, 7, 90, DEFAULT_SPEND_DAYS))
  const pricing = sanitizePricing(config.pricing ?? DEFAULT_PRICING)

  let cached = null
  let cachedAt = 0
  let inflight = null

  const invalidate = () => {
    cached = null
    cachedAt = 0
  }

  // A fresh ledger record must not wait out the status cache, or the panel
  // keeps showing yesterday's total for up to cacheMs after a new answer. The
  // same applies when the auto price table lands.
  const spend = createSpendStore(config, invalidate)
  const pricingUpdater = createPricingUpdater(config, pricing, invalidate)
  // Session-log accounting supersedes the browser-posted ledger whenever the
  // Host has a sessionPersistence service: it sees every turn (including
  // subagents and turns rendered by another window) without the browser.
  const sessionCosts = createSessionCostStore({
    resolvePersistence: () => {
      try { return ctx.get('sessionPersistence') ?? null } catch (error) { return null }
    },
    pricing: () => pricingUpdater.table(),
  })

  const collect = async () => {
    const tasks = [
      readAccount(ctx),
      readDeepSeekApiKey(ctx),
      readModelGo(ctx),
      ...KEY_PROVIDERS.map((spec) => readKeyProvider(ctx, config, spec)),
      ...PAIR_PROVIDERS.map((spec) => readPairProvider(ctx, config, spec)),
      ...NO_BALANCE_PROVIDERS.map((spec) => readUnsupportedProvider(ctx, config, spec)),
    ]
    const settled = await Promise.all(tasks.map((task) => Promise.resolve(task).catch((error) => ({
      id: 'unknown',
      label: 'unknown',
      status: 'error',
      error: messageOf(error),
    }))))
    const providers = settled.filter((provider) => provider !== null && provider !== undefined)
    let ledger = null
    try {
      const fromSessions = await sessionCosts.summary(Date.now(), spendDays)
      ledger = fromSessions !== null ? fromSessions : await spend.summary(Date.now(), spendDays)
    } catch (error) {
      try {
        ledger = await spend.summary(Date.now(), spendDays)
      } catch (fallbackError) {
        ledger = { error: messageOf(fallbackError), turns: 0, currencies: {}, burn: {}, daily: [], models: [] }
      }
    }
    return {
      generatedAt: new Date().toISOString(),
      refreshMs: pollMs,
      lowThreshold,
      cacheWarnBelow,
      pricingStaleDays,
      pricing: pricingUpdater.table(),
      pricingUpdate: pricingUpdater.meta(),
      providers,
      spend: ledger,
    }
  }

  const read = (force) => {
    if (!force && cached !== null && Date.now() - cachedAt < cacheMs) return Promise.resolve(cached)
    if (inflight !== null) return inflight
    inflight = (async () => {
      // The panel's refresh button also asks for a fresh price check, so a new
      // vendor price is one click away instead of waiting for the daily timer.
      if (force) await pricingUpdater.refresh(true).catch(() => null)
      return collect()
    })()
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

  /*
   * Per-answer cost for one Session, rebuilt from its durable log and with
   * every subagent turn folded into the parent turn that spawned it. The
   * browser only knows the main-agent snapshot, so it asks here for `sessionId`
   * (a slot prop) rather than trying to sum subagents itself.
   */
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SESSION_ROUTE,
    resource: async (request) => {
      const json = (status, body) => new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      })
      if (request.headers.get('x-dsh-model-quota') !== '1') return json(403, { error: 'forbidden' })
      const url = new URL(request.url)
      const id = url.searchParams.get('session') ?? url.searchParams.get('id') ?? ''
      if (id.length === 0 || id.length > 240) return json(400, { error: 'missing-session' })
      try {
        const value = await sessionCosts.sessionTurns(id)
        if (value === null) return json(503, { error: 'sessions-unavailable' })
        return json(200, value)
      } catch (error) {
        return json(500, { error: 'session-costs-unavailable', message: messageOf(error) })
      }
    },
  }), 'model-quota: session cost route')

  /*
   * One record per finished answer. The browser computes the amount because it
   * alone knows the answer's own billing window; the Host only validates it.
   * A resource route answers GET/HEAD only, so this one is a raw handler: the
   * record arrives as a small POST body that never reaches a page.
   */
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SPEND_ROUTE,
    handler: async (req, res) => {
      const send = (status, body) => {
        const text = JSON.stringify(body)
        res.writeHead(status, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'content-length': Buffer.byteLength(text),
        })
        res.end(text)
      }
      if (req.headers['x-dsh-model-quota'] !== '1') {
        send(403, { error: 'forbidden' })
        return
      }
      if (req.method !== 'POST') {
        res.writeHead(405, { allow: 'POST' })
        res.end()
        return
      }
      const declared = Number(req.headers['content-length'] ?? 0)
      if (Number.isFinite(declared) && declared > SPEND_MAX_BODY) {
        send(413, { error: 'payload-too-large' })
        return
      }
      const chunks = []
      let size = 0
      const overflow = await new Promise((resolve) => {
        req.on('data', (chunk) => {
          size += chunk.length
          if (size > SPEND_MAX_BODY) {
            resolve(true)
            req.destroy()
            return
          }
          chunks.push(chunk)
        })
        req.on('end', () => resolve(false))
        req.on('error', () => resolve(false))
        // An aborted upload may emit neither end nor error; never leak the wait.
        req.on('close', () => resolve(false))
      })
      if (overflow) {
        if (!res.headersSent) send(413, { error: 'payload-too-large' })
        return
      }
      let body = null
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch (error) {
        send(400, { error: 'invalid-json' })
        return
      }
      try {
        send(200, await spend.record(body))
      } catch (error) {
        send(500, { recorded: false, reason: 'error', message: messageOf(error) })
      }
    },
  }), 'model-quota: spend route')

  /*
   * Price table self-update: adopt the persisted snapshot first, then keep it
   * current on a timer. The timer is unref'd so it never keeps the Host alive,
   * and its first tick is the one initialised here.
   */
  ctx.effect(() => {
    void pricingUpdater.init()
    const timer = setInterval(() => { void pricingUpdater.refresh(false) }, pricingUpdater.intervalMs)
    if (typeof timer.unref === 'function') timer.unref()
    return () => clearInterval(timer)
  })
}

export { apply }
