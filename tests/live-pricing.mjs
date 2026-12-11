import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const { apply } = await import(pathToFileURL('./index.js').href)

const realFetch = globalThis.fetch
const url = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing.md'
const page = await realFetch(url).then((r) => r.text())
console.log('page bytes', page.length, 'has price row:', page.includes('缓存命中'))

const routes = new Map()
const ctx = {
  webServer: { register: (definition) => { routes.set(definition.path, definition); return () => {} } },
  get: (name) => (name === 'webServer' ? ctx.webServer : undefined),
  effect: (fn) => fn(),
}
globalThis.fetch = async (target) => String(target) === url
  ? { ok: true, status: 200, text: async () => page }
  : { ok: true, status: 200, json: async () => ({}) }

const dir = mkdtempSync(join(tmpdir(), 'mq-live-'))
apply(ctx, { dataDir: dir, pricingUpdate: { url } })

const response = await routes.get('/dsh-model-quota/status').resource(new Request('http://127.0.0.1/dsh-model-quota/status?refresh=1', {
  headers: { 'x-dsh-model-quota': '1' },
}))
const body = await response.json()
console.log('source', body.pricingUpdate?.source, 'error', body.pricingUpdate?.error)
console.log('checkedAt', body.pricing?.checkedAt, 'discount', body.pricing?.offPeakDiscount)
console.log('models', JSON.stringify(body.pricing?.models))
