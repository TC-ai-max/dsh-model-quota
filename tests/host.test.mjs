import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const target = pathToFileURL(process.argv[2]).href
const mod = await import(target)

const failures = []
const check = (label, condition, detail) => {
  if (condition) console.log('ok  ', label)
  else { failures.push(label); console.log('FAIL', label, detail === undefined ? '' : JSON.stringify(detail)) }
}

function makeCtx(creds, account) {
  const routes = new Map()
  const webServer = { register: (definition) => { routes.set(definition.path, definition); return () => {} } }
  const ctx = {
    webServer,
    get(name) {
      if (name === 'credentials') {
        return {
          async resolve(ref) {
            return creds.has(ref) ? { value: creds.get(ref), source: 'test' } : undefined
          },
        }
      }
      if (name === 'webServer') { return webServer }
      if (name === 'oldWebServer') {
        return { register: (definition) => { routes.set(definition.path, definition); return () => {} } }
      }
      if (name === 'deepseekAccount') return account
      return undefined
    },
    effect(fn) { return fn() },
  }
  return { ctx, getRoute: (path = '/dsh-model-quota/status') => routes.get(path) }
}

async function run({ creds = new Map(), account, respond }) {
  const { ctx, getRoute } = makeCtx(creds, account)
  const calls = []
  globalThis.fetch = async (url, init) => {
    const call = { url: String(url), headers: init?.headers ?? {} }
    calls.push(call)
    const result = respond(call)
    if (result === undefined) throw new Error('no mock for ' + call.url)
    if (result.status !== undefined && result.status !== 200) {
      return { ok: false, status: result.status, json: async () => result.body ?? {} }
    }
    return { ok: true, status: 200, json: async () => result.body }
  }
  mod.apply(ctx, { pricingUpdate: { enabled: false } })
  const route = getRoute()
  const request = new Request('http://127.0.0.1/dsh-model-quota/status', {
    headers: { 'x-dsh-model-quota': '1' },
  })
  const response = await route.resource(request)
  const body = await response.json()
  return { body, calls }
}

// 1. nothing configured -> nothing shown
{
  const { body } = await run({ respond: () => undefined })
  check('empty profile hides every provider', Array.isArray(body.providers) && body.providers.length === 0, body)
}

// 2. DeepSeek account + Moonshot
{
  const creds = new Map([['MOONSHOT_API_KEY', 'sk-moon']])
  const account = {
    async getBalance() {
      return {
        status: 'ready',
        value: [{ currency: 'CNY', balance: 5 }],
        bonusWallets: [{ currency: 'CNY', balance: 1 }],
      }
    },
  }
  const { body, calls } = await run({
    creds,
    account,
    respond: (call) => {
      if (call.url.startsWith('https://api.moonshot.cn/v1/users/me/balance')) {
        return { body: { code: 0, data: { available_balance: 12.5, cash_balance: 10, voucher_balance: 2.5 } } }
      }
      throw new Error('unexpected ' + call.url)
    },
  })
  const ids = body.providers.map((p) => p.id)
  check('account and moonshot both listed', ids.join(',') === 'deepseek-account,moonshot', ids)
  const moon = body.providers.find((p) => p.id === 'moonshot')
  check('moonshot wallet parsed', moon.wallets[0].total === '12.50' && moon.wallets[0].bonus === '2.50', moon.wallets)
  check('moonshot bearer auth', calls[0].headers.authorization === 'Bearer sk-moon', calls[0].headers)
}

// 3. ARK key without AK/SK -> explained, not hidden
{
  const creds = new Map([['ARK_API_KEY', 'ark-1']])
  const { body } = await run({ creds, respond: () => undefined })
  const ark = body.providers.find((p) => p.id === 'ark')
  check('ark key shows unsupported note', ark !== undefined && ark.status === 'unsupported' && ark.note === 'needs-aksk', body.providers)
}

// 4. OpenAI project key -> admin-only note
{
  const creds = new Map([['OPENAI_API_KEY', 'sk-proj']])
  const { body } = await run({
    creds,
    respond: (call) => {
      if (call.url.includes('/v1/organization/costs')) return { status: 401 }
      throw new Error('unexpected ' + call.url)
    },
  })
  const openai = body.providers.find((p) => p.id === 'openai')
  check('openai project key asks for admin key', openai !== undefined && openai.status === 'unsupported' && openai.note === 'needs-admin-key', body.providers)
}

// 5. OpenAI admin key -> spend
{
  const creds = new Map([['OPENAI_ADMIN_KEY', 'sk-admin']])
  const { body, calls } = await run({
    creds,
    respond: (call) => {
      if (call.url.includes('/v1/organization/costs')) {
        return { body: { data: [{ results: [{ amount: { value: 1.5, currency: 'usd' } }] }, { results: [{ amount: { value: 0.25, currency: 'usd' } }] }] } }
      }
      throw new Error('unexpected ' + call.url)
    },
  })
  const openai = body.providers.find((p) => p.id === 'openai')
  check('openai spend summed', openai.status === 'ok' && openai.spend.amount === '1.75', openai)
  check('openai admin key used', calls[0].headers.authorization === 'Bearer sk-admin', calls[0].headers)
}

// 6. Anthropic admin key -> cents converted
{
  const creds = new Map([['ANTHROPIC_ADMIN_KEY', 'sk-ant-admin']])
  const { body, calls } = await run({
    creds,
    respond: (call) => {
      if (call.url.includes('/v1/organizations/cost_report')) {
        return { body: { data: [{ results: [{ amount: '123.45', currency: 'USD' }] }] } }
      }
      throw new Error('unexpected ' + call.url)
    },
  })
  const claude = body.providers.find((p) => p.id === 'anthropic')
  check('anthropic cents convert to dollars', claude.spend.amount === '1.23', claude)
  check('anthropic sends api key + version', calls[0].headers['x-api-key'] === 'sk-ant-admin' && calls[0].headers['anthropic-version'] === '2023-06-01', calls[0].headers)
}

// 7. Volcengine signed request
{
  const creds = new Map([
    ['VOLCENGINE_ACCESS_KEY', 'AKLTtest'],
    ['VOLCENGINE_SECRET_KEY', 'c2VjcmV0'],
  ])
  const { body, calls } = await run({
    creds,
    respond: (call) => {
      if (call.url.startsWith('https://open.volcengineapi.com/?Action=QueryBalanceAcct')) {
        return { body: { Result: { AvailableBalance: 50, CashBalance: 50 } } }
      }
      throw new Error('unexpected ' + call.url)
    },
  })
  const ark = body.providers.find((p) => p.id === 'volcengine')
  check('volcengine wallet', ark.status === 'ok' && ark.wallets[0].total === '50.00', ark)
  const auth = calls[0].headers.authorization
  check('volcengine signature shape', /^HMAC-SHA256 Credential=AKLTtest\/\d{8}\/cn-north-1\/billing\/request, SignedHeaders=host;x-content-sha256;x-date, Signature=[0-9a-f]{64}$/.test(auth), auth)
  check('volcengine x-date', /^\d{8}T\d{6}Z$/.test(calls[0].headers['x-date']), calls[0].headers['x-date'])
}

// 8. Aliyun signed request
{
  const creds = new Map([
    ['ALIYUN_ACCESS_KEY_ID', 'LTAItest'],
    ['ALIYUN_ACCESS_KEY_SECRET', 'secret'],
  ])
  const { body, calls } = await run({
    creds,
    respond: (call) => {
      if (call.url.startsWith('https://business.aliyuncs.com/')) {
        return { body: { Success: true, Data: { AvailableAmount: '100.00', AvailableCashAmount: '80.00', Currency: 'CNY' } } }
      }
      throw new Error('unexpected ' + call.url)
    },
  })
  const aliyun = body.providers.find((p) => p.id === 'aliyun')
  check('aliyun wallet', aliyun.status === 'ok' && aliyun.wallets[0].total === '100.00' && aliyun.wallets[0].bonus === '20.00', aliyun)
  check('aliyun signature param', calls[0].url.includes('&Signature=') && calls[0].url.includes('Action=QueryAccountBalance'), calls[0].url)
}

// 9. Config override: renamed env + custom base URL
{
  const creds = new Map([['MY_KIMI_KEY', 'sk-custom']])
  const { ctx, getRoute } = makeCtx(creds, undefined)
  const calls = []
  globalThis.fetch = async (url) => {
    calls.push(String(url))
    return { ok: true, status: 200, json: async () => ({ data: { available_balance: 3, cash_balance: 3, voucher_balance: 0 } }) }
  }
  mod.apply(ctx, { providers: { moonshot: { apiKeyEnv: 'MY_KIMI_KEY', baseURL: 'https://kimi.internal/' } } })
  const response = await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status', {
    headers: { 'x-dsh-model-quota': '1' },
  }))
  const body = await response.json()
  check('override key and base URL', body.providers.some((p) => p.id === 'moonshot') && calls[0] === 'https://kimi.internal/v1/users/me/balance', calls)
}

// 10. Disabled provider
{
  const creds = new Map([['MIMO_API_KEY', 'sk-mimo']])
  const { ctx, getRoute } = makeCtx(creds, undefined)
  globalThis.fetch = async () => { throw new Error('must not call') }
  mod.apply(ctx, { providers: { mimo: { enabled: false } } })
  const response = await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status', {
    headers: { 'x-dsh-model-quota': '1' },
  }))
  const body = await response.json()
  check('disabled provider hidden', body.providers.every((p) => p.id !== 'mimo'), body.providers)
}

// 11. Route guard
{
  const { ctx, getRoute } = makeCtx(new Map(), undefined)
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) })
  mod.apply(ctx, { pricingUpdate: { enabled: false } })
  const response = await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status'))
  check('route rejects missing header', response.status === 403, response.status)
}

// 12. Pricing metadata survives the payload
{
  const { ctx, getRoute } = makeCtx(new Map(), undefined)
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) })
  mod.apply(ctx, { pricingUpdate: { enabled: false } })
  const response = await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status', {
    headers: { 'x-dsh-model-quota': '1' },
  }))
  const body = await response.json()
  check('pricing carries checkedAt', body.pricing.checkedAt === '2026-12-08', body.pricing)
  check('status carries cache threshold', body.cacheWarnBelow === 0.6, body.cacheWarnBelow)
  check('status carries stale window', body.pricingStaleDays === 30, body.pricingStaleDays)
}

// 12b. A price entry may carry its own currency, so a USD model never bills as CNY
{
  const { ctx, getRoute } = makeCtx(new Map(), undefined)
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) })
  mod.apply(ctx, {
    pricing: {
      currency: 'CNY',
      models: {
        'deepseek-flash': { cacheHit: 0.04, cacheMiss: 2, output: 8 },
        'my-usd-model': { cacheHit: 0.1, cacheMiss: 4, output: 12, currency: 'USD' },
      },
    },
  })
  const response = await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status', {
    headers: { 'x-dsh-model-quota': '1' },
  }))
  const body = await response.json()
  check('pricing keeps per-model currency', body.pricing.models['my-usd-model'].currency === 'USD', body.pricing.models)
  check('pricing default currency stays CNY', body.pricing.models['deepseek-flash'].currency === undefined, body.pricing.models)
}

// 12c. Pricing self-update: parse the official Markdown mirror, persist it, and
// keep the last good table when the page layout changes.
{
  const dir = mkdtempSync(join(tmpdir(), 'mq-pricing-'))
  const markdown = [
    '| 模型 | 模型 | 模型 | deepseek-flash(1) | deepseek-v4-pro |',
    '| --- | --- | --- | --- | --- |',
    '| 价格(2) | 百万tokens输入 / （缓存命中） | 空闲时段 | 0.02元 | 0.15元 |',
    '| 价格(2) | 百万tokens输入 / （缓存命中） | 高峰时段 | 0.04元 | 0.30元 |',
    '| 价格(2) | 百万tokens输入 / （缓存未命中） | 空闲时段 | 1元 | 4.5元 |',
    '| 价格(2) | 百万tokens输入 / （缓存未命中） | 高峰时段 | 2元 | 9.0元 |',
    '| 价格(2) | 百万tokens输出 | 空闲时段 | 4元 | 13.5元 |',
    '| 价格(2) | 百万tokens输出 | 高峰时段 | 8元 | 27.0元 |',
  ].join('\n')
  const { ctx, getRoute } = makeCtx(new Map(), undefined)
  globalThis.fetch = async (url) => {
    if (String(url).includes('pricing')) return { ok: true, status: 200, text: async () => markdown }
    return { ok: true, status: 200, json: async () => ({}) }
  }
  mod.apply(ctx, { dataDir: dir, pricingUpdate: { url: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing.md' } })
  const response = await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status?refresh=1', {
    headers: { 'x-dsh-model-quota': '1' },
  }))
  const body = await response.json()
  check('pricing auto-update uses official page', body.pricingUpdate.source === 'official', body.pricingUpdate)
  check('pricing auto-update keeps peak values', body.pricing.models['deepseek-v4-pro'].cacheMiss === 9, body.pricing.models)
  check('pricing auto-update records fetch day', /^\d{4}-\d{2}-\d{2}$/.test(String(body.pricing.checkedAt)), body.pricing.checkedAt)
  const cached = JSON.parse(readFileSync(join(dir, 'pricing.json'), 'utf8'))
  check('pricing auto-update persists snapshot', cached.pricing.models['deepseek-flash'].cacheHit === 0.04, cached)

  globalThis.fetch = async (url) => {
    if (String(url).includes('pricing')) return { ok: true, status: 200, text: async () => '<html>moved</html>' }
    return { ok: true, status: 200, json: async () => ({}) }
  }
  const failed = await (await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status?refresh=1', {
    headers: { 'x-dsh-model-quota': '1' },
  }))).json()
  check('pricing auto-update keeps the last table on failure', failed.pricing.models['deepseek-v4-pro'].cacheMiss === 9, failed.pricing.models)
  check('pricing auto-update reports the failure', typeof failed.pricingUpdate.error === 'string'
    && failed.pricingUpdate.error.length > 0, failed.pricingUpdate)
}

// 13. Spend ledger: accept once, drop duplicates, aggregate today
{
  const dir = mkdtempSync(join(tmpdir(), 'mq-spend-'))
  const { ctx, getRoute } = makeCtx(new Map(), undefined)
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) })
  mod.apply(ctx, { dataDir: dir })
  const spendRoute = getRoute('/dsh-model-quota/spend')
  const now = Date.now()
  const post = (body, options = {}) => new Promise((resolve) => {
    const payload = Buffer.from(JSON.stringify(body))
    const req = new EventEmitter()
    req.method = options.method ?? 'POST'
    req.headers = options.noHeader === true
      ? {}
      : { 'x-dsh-model-quota': '1', 'content-length': String(payload.length) }
    req.destroy = () => {}
    const res = {
      headersSent: false,
      statusCode: 0,
      headers: {},
      body: '',
      writeHead(status, headers) {
        this.statusCode = status
        this.headers = headers ?? {}
        this.headersSent = true
        return this
      },
      end(text) {
        this.body = text ?? ''
        resolve(res)
      },
    }
    spendRoute.handler(req, res)
    req.emit('data', payload)
    req.emit('end')
  }).then((response) => ({
    status: response.statusCode,
    body: response.body.length > 0 ? JSON.parse(response.body) : {},
  }))
  const record = { id: 's:1:1', at: now, model: 'deepseek-v4-pro', currency: 'CNY', amount: 0.5, hit: 50, input: 1000, output: 100 }
  const first = (await post(record)).body
  const duplicate = (await post(record)).body
  const invalid = (await post({ id: '', at: now, amount: 1 })).body
  check('spend record accepted', first.recorded === true, first)
  check('spend duplicate dropped', duplicate.recorded === false && duplicate.reason === 'duplicate', duplicate)
  check('spend invalid rejected', invalid.recorded === false && invalid.reason === 'invalid', invalid)
  const status = await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status', {
    headers: { 'x-dsh-model-quota': '1' },
  }))
  const body = await status.json()
  check('spend today total', body.spend.currencies.CNY.today === 0.5, body.spend.currencies)
  check('spend counts one turn', body.spend.turns === 1, body.spend.turns)
  check('spend daily series length', Array.isArray(body.spend.daily) && body.spend.daily.length === 30, body.spend.daily?.length)
  check('spend ranked models', body.spend.models[0].model === 'deepseek-v4-pro', body.spend.models)
  // A second currency must stay separate, and an upper-bound turn carries its
  // models plus the estimate flag through to the ledger.
  const usd = (await post({
    id: 's:1:2',
    at: now,
    model: 'gpt-4o',
    models: ['gpt-4o', 'deepseek-v4-pro'],
    estimated: true,
    currency: 'USD',
    amount: 0.25,
    hit: 40,
    input: 900,
    output: 120,
  })).body
  check('spend record carries its month file', typeof usd.file === 'string' && usd.file.endsWith('.jsonl'), usd)
  const body2 = await (await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status', {
    headers: { 'x-dsh-model-quota': '1' },
  }))).json()
  check('spend keeps currencies apart', body2.spend.currencies.USD?.today === 0.25, body2.spend.currencies)
  check('spend CNY total unchanged', body2.spend.currencies.CNY.today === 0.5, body2.spend)
  check('spend counts estimated turns', body2.spend.estimatedTurns === 1, body2.spend.estimatedTurns)
  check('spend writes one file per month', readdirSync(dir).some((name) => /^spend-\d{4}-\d{2}\.jsonl$/.test(name)), readdirSync(dir))
  check('spend leaves v1.3 file alone', !readdirSync(dir).includes('spend.jsonl'), readdirSync(dir))
  const guard = await post(record, { noHeader: true })
  check('spend route requires header', guard.status === 403, guard.status)
  const wrongMethod = await post(record, { method: 'GET' })
  check('spend route rejects GET', wrongMethod.status === 405, wrongMethod.status)
}

// 14. Session-log accounting: summary and per-answer route use the Host log.
{
  const costs = await import(new URL('../session-costs.js', import.meta.url).href)
  const { ctx, getRoute } = makeCtx(new Map(), undefined)
  const base = Math.floor(Date.now() / 1000) * 1000 - 120000
  const mk = (id, header, events) => ({ header: { id, createdAt: base, isSeeded: false, ...header }, events, revision: 'r' + id })
  const list = [
    mk('sess-main', {}, [
      { seq: 0, type: 'turn/start', time: base, data: { turn: 1 } },
      { seq: 1, type: 'assistant/message', time: base + 1000, data: {
        turn: 1, step: 1, message: { role: 'assistant', source: { kind: 'model', model: 'deepseek-flash' } },
        usage: { inputTokens: 1000000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 }, stream: [],
      } },
      { seq: 2, type: 'turn/end', time: base + 2000, data: { turn: 1, reason: 'stop' } },
    ]),
    mk('sess-child', { parentSession: 'sess-main', origin: 'subagent', delegationDepth: 1 }, [
      { seq: 0, type: 'turn/start', time: base + 500, data: { turn: 1 } },
      { seq: 1, type: 'assistant/message', time: base + 800, data: {
        turn: 1, step: 1, message: { role: 'assistant', source: { kind: 'model', model: 'deepseek-flash' } },
        usage: { inputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 }, stream: [],
      } },
      { seq: 2, type: 'turn/end', time: base + 900, data: { turn: 1, reason: 'stop' } },
    ]),
  ]
  const persistence = {
    async list() { return list.map((s) => ({ header: s.header, revision: s.revision })) },
    async open(id) {
      const snap = list.find((s) => s.header.id === id)
      return {
        id, header: snap.header, inheritedEventCount: 0, access: 'read',
        async read(offset = 0) { return { eventState: 'shared', events: snap.events.filter((e) => e.seq >= offset) } },
        async close() {},
      }
    },
  }
  const originalGet = ctx.get.bind(ctx)
  ctx.get = (name) => (name === 'sessionPersistence' ? persistence : originalGet(name))
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) })
  mod.apply(ctx, { pricingUpdate: { enabled: false } })
  const factor = costs.isPeakAt(base + 1000) ? 1 : 0.5
  const mainCost = 2 * factor
  const childCost = 0.002 * factor
  const status = await (await getRoute().resource(new Request('http://127.0.0.1/dsh-model-quota/status', {
    headers: { 'x-dsh-model-quota': '1' },
  }))).json()
  check('status prefers session-log summary', status.spend.source === 'sessions', status.spend.source)
  check('session summary counts only the main turn', status.spend.turns === 1 && status.spend.subagentTurns === 1, status.spend)
  check('session summary includes subagent cost', Math.abs(status.spend.currencies.CNY.all - (mainCost + childCost)) < 1e-9, status.spend.currencies)
  const sessionRoute = getRoute('/dsh-model-quota/session')
  check('session route registered', sessionRoute !== undefined)
  const forbidden = await sessionRoute.resource(new Request('http://127.0.0.1/dsh-model-quota/session?session=sess-main'))
  check('session route requires header', forbidden.status === 403, forbidden.status)
  const turnBody = await (await sessionRoute.resource(new Request('http://127.0.0.1/dsh-model-quota/session?session=sess-main', {
    headers: { 'x-dsh-model-quota': '1' },
  }))).json()
  const turn = turnBody.turns['1']
  check('session route returns the main turn', turn !== undefined && turn.subTurns === 1, turnBody)
  check('session turn cost includes the subagent', Math.abs(turn.cost - (mainCost + childCost)) < 1e-9, turn)
  check('session turn usage includes child tokens', turn.usage.uncachedInputTokens === 1001000, turn.usage)
  check('session turn reports sub usage', turn.subUsage.uncachedInputTokens === 1000 && turn.subModels.length === 0, turn.subUsage)
  const missing = await (await sessionRoute.resource(new Request('http://127.0.0.1/dsh-model-quota/session', {
    headers: { 'x-dsh-model-quota': '1' },
  }))).json()
  check('session route needs a session id', missing.error === 'missing-session', missing)
}

console.log(failures.length === 0 ? '\nALL PASS' : `\n${failures.length} FAILED`)
process.exit(failures.length === 0 ? 0 : 1)
