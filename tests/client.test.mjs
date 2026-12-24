import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(process.argv[2], 'utf8')

let captured = null
let reloads = 0
const sessionStore = new Map()
const sessionStorageStub = {
  getItem: (key) => (sessionStore.has(key) ? sessionStore.get(key) : null),
  setItem: (key, value) => { sessionStore.set(key, String(value)) },
  removeItem: (key) => { sessionStore.delete(key) },
}
const window = {
  __ModuleLoader__: {
    load: (definition) => { captured = definition },
  },
  sessionStorage: sessionStorageStub,
}
const sandbox = {
  window, console, Date, Math, Number, String, Object, Array, JSON, Intl, document: undefined,
  location: { reload: () => { reloads += 1 } },
}
sandbox.globalThis = sandbox
vm.runInNewContext(source, sandbox, { filename: 'client.js' })

let statePlan = []
let stateIndex = 0
const React = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(2) }),
  useState: (init) => {
    const index = stateIndex
    stateIndex += 1
    const planned = statePlan[index]
    const value = planned === undefined ? init : planned
    return [value, () => {}]
  },
  useEffect: () => {},
  useLayoutEffect: () => {},
  useCallback: (fn) => fn,
  useRef: (init) => ({ current: init ?? null }),
  Fragment: 'fragment',
}

const factory = captured.factory
const plugin = factory((name) => {
  if (name === 'react') return React
  throw new Error('unexpected require ' + name)
})

const components = {}
const ctx = {
  effect: (fn) => fn(),
  locale: { register: () => () => {} },
  slots: {
    inject: (name, fn) => fn(),
    register: (options, component) => { components[options.name + ':' + options.id] = component },
  },
}
plugin.apply(ctx)

const action = components['sidebar.footer.action:model-quota']
if (action === undefined) throw new Error('quota action not registered')

const MESSAGES = {
  providers: '模型提供商', remaining: '剩余可用', account: 'DeepSeek 账户', api: 'DeepSeek API',
  bonus: '赠送', low: '余额偏低', error: '读取失败', loading: '读取中…', empty: '未检测到已连接的模型提供商',
  noBalanceApi: '该平台未提供余额查询 API', needsAdminKey: '该 Key 不是管理员 Key，查不到用量',
  needsAkSk: '需 AccessKey / SecretKey 才能查询余额', spend30d: '近 30 天消费 {amount}',
  title: '模型额度', refresh: '刷新', signedOut: '未登录', updated: '更新于 {time}', auto: '每 {seconds} 秒刷新',
  pricingPeriod: 'DeepSeek 峰谷计价', peak: '峰时', offPeak: '谷时', halfPrice: '5折',
  peakRule: 'r', offPeakRule: 'r2', holidayCovered: '{year}', holidayEstimate: '{year}',
  beijingTime: '{time}', nextSwitch: '{period} {time} {duration}', noSwitch: '暂无切换',
  durationDays: '{days}', durationHours: '{hours}', durationMinutes: '{minutes}',
  peakShort: '峰', offPeakShort: '谷', dash: '—', close: '关闭',
  priceChecked: '价格表更新于 {date}', priceStale: '价格表 {days} 天未更新',
  priceAutoSynced: '官方价格表已自动同步', priceAutoPending: '价格表待同步',
  priceAutoError: '价格自更新失败', priceAutoOff: '价格自动更新已关闭',
  spendTitle: '本地消费', spendToday: '今日 {amount}', spendMonth: '本月 {amount}',
  spendEmpty: '还没有本地消费记录', spendTurns: '{turns} 次回答',
  daysLeft: '预计还能用 {days} 天（近 3 日均耗 {amount}）', daysLeftFlat: '近 3 日几乎无消费',
  advicePeakSoon: '峰', adviceOffSoon: '谷', advicePeak: '峰 {time}', adviceOff: '谷时 5 折计价中',
  costLabel: '费用', hitLabel: '命中', answerUnpriced: '未定价',
  answerCostLine: '本回答费用 {cost}', answerHitLine: '缓存命中 {percent}%',
  answerHitUnknown: '无缓存命中数据', answerRouteLine: '计费时段：{period} · {model}',
  answerRouteMixedLine: '计费时段：按每步实际时段计价 · {model}',
  answerEstimateLine: '多模型：按最贵的 {model} 估算上限',
  answerSubLine: '其中子代理 {turns} 轮：{cost} · 命中 {percent}%',
  answerPartialLine: '部分模型未定价，费用只含已定价模型',
  spendSubTurns: '含 {turns} 轮子代理',
  cacheLow: '命中偏低', cacheLowHint: '命中 {percent}% 低于 {threshold}%', cacheSaving: '可省 {amount}',
}
const t = (key, params) => {
  const template = MESSAGES[key] ?? key
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
}

const fixture = {
  generatedAt: new Date().toISOString(),
  refreshMs: 30000,
  lowThreshold: 10,
  pricing: { currency: 'CNY', offPeakDiscount: 0.5, models: {} },
  providers: [
    { id: 'deepseek-account', label: 'DeepSeek 账户', status: 'ok', wallets: [{ currency: 'CNY', balance: '5.00', bonus: '1.00', total: '6.00' }] },
    { id: 'moonshot', label: 'Kimi（Moonshot）', status: 'ok', wallets: [{ currency: 'CNY', balance: '10.00', bonus: '2.50', total: '12.50' }] },
    { id: 'google', label: 'Google Gemini', status: 'unsupported', note: 'no-balance-api' },
    { id: 'openai', label: 'OpenAI（GPT）', status: 'ok', wallets: [], spend: { amount: '1.75', currency: 'USD', period: '30d' } },
    { id: 'ark', label: '豆包 API Key', status: 'unsupported', note: 'needs-aksk' },
    { id: 'xai', label: 'xAI Grok', status: 'error', error: 'HTTP 429' },
  ],
}

stateIndex = 0
statePlan = [fixture, 'ready', '', true, false, Date.now(), { left: 16, bottom: 16, width: 320 }]
const tree = action({ t, wide: true })

const texts = []
const classes = []
const walk = (node) => {
  if (node === null || node === undefined || node === false) return
  if (typeof node === 'string' || typeof node === 'number') { texts.push(String(node)); return }
  if (Array.isArray(node)) { node.forEach(walk); return }
  if (typeof node === 'object' && node.props !== undefined) {
    if (typeof node.props.className === 'string') classes.push(node.props.className)
    walk(node.children)
  }
}
walk(tree)
const flat = texts.join(' | ')

const failures = []
const check = (label, condition, detail) => {
  if (condition) console.log('ok  ', label)
  else { failures.push(label); console.log('FAIL', label, JSON.stringify(detail ?? '')) }
}

check('panel rendered', classes.some((name) => name.split(' ').includes('mq-panel')), classes)
check('providers title', flat.includes('模型提供商'), flat)
check('deepseek wallet', flat.includes('¥6'), flat)
check('moonshot wallet', flat.includes('¥12.5'), flat)
check('google note', flat.includes('该平台未提供余额查询 API'), flat)
check('spend line', flat.includes('近 30 天消费 $1.75'), flat)
check('ark ak/sk note', flat.includes('需 AccessKey / SecretKey 才能查询余额'), flat)
check('error row', flat.includes('HTTP 429'), flat)
check('six provider rows', classes.filter((name) => name.split(' ').includes('mq-provider')).length === 6,
  classes.filter((name) => name.split(' ').includes('mq-provider')).length)

// Second render: local ledger, days left, and a stale price table.
{
  const ledger = {
    ...fixture,
    pricing: { currency: 'CNY', offPeakDiscount: 0.5, checkedAt: '2026-01-01', models: {} },
    cacheWarnBelow: 0.6,
    pricingStaleDays: 30,
    pricingUpdate: { enabled: true, source: 'official', fetchedAt: new Date().toISOString(), error: null },
    spend: {
      turns: 2,
      currencies: {
        CNY: { today: 0.5, month: 1.5, days7: 1.5, days30: 1.5, all: 1.5, turns: 2 },
        USD: { today: 0.02, month: 0.05, days7: 0.05, days30: 0.05, all: 0.05, turns: 1 },
      },
      burn: { CNY: 0.25, USD: 0.01 },
      daily: [{ date: '2026-12-10', CNY: 0.5 }, { date: '2026-12-11', CNY: 1, USD: 0.02 }],
      models: [{ model: 'deepseek-v4-pro', currency: 'CNY', amount: 1.5, turns: 2 }],
    },
  }
  stateIndex = 0
  statePlan = [ledger, 'ready', '', true, false, Date.now(), { left: 16, bottom: 16, width: 320 }]
  const tree2 = action({ t, wide: true })
  const texts2 = []
  const classes2 = []
  const walk2 = (node) => {
    if (node === null || node === undefined || node === false) return
    if (typeof node === 'string' || typeof node === 'number') { texts2.push(String(node)); return }
    if (Array.isArray(node)) { node.forEach(walk2); return }
    if (typeof node === 'object' && node.props !== undefined) {
      if (typeof node.props.className === 'string') classes2.push(node.props.className)
      walk2(node.children)
    }
  }
  walk2(tree2)
  const flat2 = texts2.join(' | ')
  check('spend section', flat2.includes('本地消费'), flat2)
  check('today total', flat2.includes('今日 ¥0.5'), flat2)
  check('month total', flat2.includes('本月 ¥1.5'), flat2)
  check('days left estimate', flat2.includes('预计还能用 24 天'), flat2)
  check('top model row', flat2.includes('deepseek-v4-pro · ¥1.5'), flat2)
  check('second currency today', flat2.includes('今日 ¥0.5 + $0.02'), flat2)
  check('second currency month', flat2.includes('本月 ¥1.5 + $0.05'), flat2)
  check('stale price badge', classes2.some((name) => name.includes('mq-tag-warn')), classes2)
  check('price checked date', flat2.includes('2026-01-01'), flat2)
  check('price auto-sync label', flat2.includes('官方价格表已自动同步'), flat2)
  check('spend bars rendered', classes2.filter((name) => name === 'mq-bar').length === 2,
    classes2.filter((name) => name === 'mq-bar').length)
}

// Third render: the answer row flags a low cache-hit rate for a priced model.
{
  const row = components['conversation.chat.turnTail:model-quota-answer-cost']
  stateIndex = 0
  statePlan = []
  const tree3 = row({
    t,
    turn: { turn: 3 },
    useChat: () => '1~1700000000000~turn~900~100~0~200~1200~deepseek-v4-pro',
  })
  const texts3 = []
  const classes3 = []
  const walk3 = (node) => {
    if (node === null || node === undefined || node === false) return
    if (typeof node === 'string' || typeof node === 'number') { texts3.push(String(node)); return }
    if (Array.isArray(node)) { node.forEach(walk3); return }
    if (typeof node === 'object' && node.props !== undefined) {
      if (typeof node.props.className === 'string') classes3.push(node.props.className)
      walk3(node.children)
    }
  }
  walk3(tree3)
  const flat3 = texts3.join(' | ')
  check('answer row renders cost and hit', flat3.includes('费用') && flat3.includes('¥'), flat3)
  check('answer row warns on low cache hit', classes3.includes('mq-answer-warn'), classes3)
  check('answer row title explains the warning', typeof tree3.props.title === 'string'
    && tree3.props.title.includes('命中'), tree3.props.title)
}

// Fourth render: a turn that routed through two models is marked as an estimate.
{
  const row = components['conversation.chat.turnTail:model-quota-answer-cost']
  stateIndex = 0
  statePlan = []
  const tree4 = row({
    t,
    turn: { turn: 4 },
    useChat: () => '1~1700000000000~turn~900~100~0~200~1200~deepseek-flash;deepseek-v4-pro',
  })
  const texts4 = []
  const walk4 = (node) => {
    if (node === null || node === undefined || node === false) return
    if (typeof node === 'string' || typeof node === 'number') { texts4.push(String(node)); return }
    if (Array.isArray(node)) { node.forEach(walk4); return }
    if (typeof node === 'object' && node.props !== undefined) walk4(node.children)
  }
  walk4(tree4)
  const flat4 = texts4.join(' | ')
  check('multi-model turn shows a bound', flat4.includes('≈'), flat4)
  check('multi-model title names the estimate', String(tree4.props.title).includes('估算上限'), tree4.props.title)
}

// Fifth render: the Host's session-log record (including subagent turns)
// supersedes the browser snapshot for cost and cache-hit.
{
  const row = components['conversation.chat.turnTail:model-quota-answer-cost']
  stateIndex = 0
  statePlan = [undefined, {
    turn: 5,
    at: 1798129303725,
    startAt: 1798127501705,
    usage: { uncachedInputTokens: 997132, cacheReadTokens: 29854720, cacheWriteTokens: 0, outputTokens: 158347, totalTokens: 31010199 },
    models: ['deepseek-flash'],
    cost: 2.4,
    currency: 'CNY',
    unpriced: 0,
    peak: false,
    subTurns: 4,
    subSessions: 4,
    subUsage: { uncachedInputTokens: 100547, cacheReadTokens: 1435264, cacheWriteTokens: 0, outputTokens: 26214, totalTokens: 1562025 },
    subModels: [],
    subCost: 0.891,
    subCurrency: 'CNY',
  }]
  const tree5 = row({
    t,
    turn: { turn: 5 },
    sessionId: 'session-x',
    useChat: () => '1~1700000000000~turn~0~0~0~0~0~deepseek-flash',
  })
  const texts5 = []
  const classes5 = []
  const walk5 = (node) => {
    if (node === null || node === undefined || node === false) return
    if (typeof node === 'string' || typeof node === 'number') { texts5.push(String(node)); return }
    if (Array.isArray(node)) { node.forEach(walk5); return }
    if (typeof node === 'object' && node.props !== undefined) {
      if (typeof node.props.className === 'string') classes5.push(node.props.className)
      walk5(node.children)
    }
  }
  walk5(tree5)
  const flat5 = texts5.join(' | ')
  check('host record supplies the answer cost', flat5.includes('¥2.4'), flat5)
  check('host record supplies the cache-hit share', flat5.includes('96.8%'), flat5)
  check('host title names the subagent turns', String(tree5.props.title).includes('其中子代理 4 轮') && String(tree5.props.title).includes('¥0.891'), tree5.props.title)
  check('host title uses the recorded billing window', String(tree5.props.title).includes('计费时段：谷时 · deepseek-flash'), tree5.props.title)
  check('host title has no snapshot estimate', !String(tree5.props.title).includes('估算上限'), tree5.props.title)
}

// Hot reload: the locale dictionaries belong to the activation as an effect,
// so a client-half reload can register them again instead of failing as a
// duplicate. Leftover dictionaries from an older build ask for one page reload.
{
  const locales = new Map()
  const disposers = []
  const lifecycle = {
    effect: (fn) => {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    locale: {
      register: (ns, dict) => {
        if (locales.has(ns)) throw new Error('locale namespace "' + ns + '" already has locale "zh"')
        locales.set(ns, dict)
        return () => { locales.delete(ns) }
      },
    },
    slots: { inject: () => {}, register: () => () => {} },
  }
  plugin.apply(lifecycle)
  check('the locale dictionaries are owned by an effect', locales.has('dsh-model-quota') && disposers.length === 1, String(disposers.length))
  for (const dispose of disposers) dispose()
  check('teardown releases the locale dictionaries', locales.size === 0, String(locales.size))
  plugin.apply(lifecycle)
  check('a reload registers the dictionaries again', locales.size === 1, String(locales.size))

  // A leftover registration from an older build: one reload is requested and
  // remembered for the tab so the retry cannot loop.
  const staleLocales = new Map([['dsh-model-quota', {}]])
  let staleDisposers = 0
  const stale = {
    effect: (fn) => { staleDisposers += 1; return fn() },
    locale: {
      register: (ns, dict) => {
        if (staleLocales.has(ns)) throw new Error('locale namespace "' + ns + '" already has locale "zh"')
        staleLocales.set(ns, dict)
        return () => {}
      },
    },
    slots: { inject: () => {}, register: () => () => {} },
  }
  reloads = 0
  sessionStore.clear()
  plugin.apply(stale)
  check('leftover dictionaries ask the page for one reload', reloads === 1, String(reloads))
  check('the reload request is remembered for this tab', sessionStore.get('dsh-model-quota:locale-reload') === '1', String(sessionStore.get('dsh-model-quota:locale-reload')))
  let secondError = null
  try { plugin.apply(stale) } catch (error) { secondError = error }
  check('a repeated leftover failure is not reloaded again', reloads === 1 && secondError !== null, String(reloads))
  sessionStore.clear()
  staleLocales.clear()
  staleDisposers = 0
  plugin.apply(stale)
  check('the clean page registers after the reload', staleLocales.size === 1 && sessionStore.size === 0, String(staleLocales.size))
}

console.log(failures.length === 0 ? '\nALL PASS' : `\n${failures.length} FAILED`)
process.exit(failures.length === 0 ? 0 : 1)
