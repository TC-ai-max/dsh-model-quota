import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(process.argv[2], 'utf8')

let captured = null
const window = {
  __ModuleLoader__: {
    load: (definition) => { captured = definition },
  },
}
const sandbox = { window, console, Date, Math, Number, String, Object, Array, JSON, Intl, document: undefined }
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
  locale: { register: () => {} },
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

console.log(failures.length === 0 ? '\nALL PASS' : `\n${failures.length} FAILED`)
process.exit(failures.length === 0 ? 0 : 1)
