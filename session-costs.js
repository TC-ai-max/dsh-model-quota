/**
 * Cost accounting read straight from DSH's durable Session logs.
 *
 * The browser's snapshot only knows the main agent's turn usage, so this module
 * rebuilds the numbers on the Host from the authoritative event log:
 *   - only events with seq >= the persisted inheritedEventCount are billed, so
 *     a forked Session never pays for its copied history twice;
 *   - every assistant/message is priced at its own time (peak / off-peak) and
 *     its own model, so a multi-model or cross-window turn is no longer an
 *     estimate;
 *   - subagent Sessions (header.origin === 'subagent') are rolled up into the
 *     parent turn whose time window contains the child turn's start, falling
 *     back to the turn recorded by the parent's subagent/catalog event.
 *
 * The work is driven by the Host's sessionPersistence service, so it is
 * readable without owning (or touching) any Session handle.
 */

const BJ_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const PEAK_WINDOWS = [[9 * 60, 12 * 60], [14 * 60, 18 * 60]]
// Must stay in step with client.js (the calendar is not published by an API).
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

const MODEL_ALIASES = {
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-v4-flash-vision-exp': 'deepseek-flash',
  'deepseek-v4-pro-0813': 'deepseek-v4-pro',
}

const pad2 = (value) => (value < 10 ? '0' + value : String(value))

export function beijingDateKey(ms) {
  const shifted = new Date(ms + BJ_OFFSET_MS)
  return shifted.getUTCFullYear() + '-'
    + pad2(shifted.getUTCMonth() + 1) + '-'
    + pad2(shifted.getUTCDate())
}

export function beijingDayStart(ms) {
  const shifted = new Date(ms + BJ_OFFSET_MS)
  return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - BJ_OFFSET_MS
}

export function isPeakAt(ms) {
  const shifted = new Date(ms + BJ_OFFSET_MS)
  const weekday = shifted.getUTCDay()
  if (weekday === 0 || weekday === 6) return false
  const dateKey = beijingDateKey(ms)
  if (PRICING_HOLIDAYS.has(dateKey)) return false
  const minuteOfDay = shifted.getUTCHours() * 60 + shifted.getUTCMinutes()
  return PEAK_WINDOWS.some(([start, end]) => minuteOfDay >= start && minuteOfDay < end)
}

export function priceFor(pricing, model) {
  if (pricing === null || pricing === undefined) return null
  if (typeof model !== 'string' || model.length === 0) return null
  const models = pricing.models ?? {}
  const key = MODEL_ALIASES[model] ?? model
  if (models[key] !== undefined) return models[key]
  if (models[model] !== undefined) return models[model]
  const prefix = Object.keys(models).find((id) => key.startsWith(id + '-'))
  return prefix === undefined ? null : models[prefix]
}

const asCount = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

const round8 = (value) => Math.round(value * 1e8) / 1e8

const emptyUsage = () => ({
  uncachedInputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
})

function addUsage(target, source) {
  target.uncachedInputTokens += asCount(source.uncachedInputTokens)
  target.cacheReadTokens += asCount(source.cacheReadTokens)
  target.cacheWriteTokens += asCount(source.cacheWriteTokens)
  target.outputTokens += asCount(source.outputTokens)
  target.totalTokens += asCount(source.totalTokens)
  return target
}

function subtractUsage(total, part) {
  return {
    uncachedInputTokens: Math.max(0, total.uncachedInputTokens - part.uncachedInputTokens),
    cacheReadTokens: Math.max(0, total.cacheReadTokens - part.cacheReadTokens),
    cacheWriteTokens: Math.max(0, total.cacheWriteTokens - part.cacheWriteTokens),
    outputTokens: Math.max(0, total.outputTokens - part.outputTokens),
    totalTokens: Math.max(0, total.totalTokens - part.totalTokens),
  }
}

function normalizeUsage(raw) {
  const uncached = asCount(raw.inputTokens ?? raw.uncachedInputTokens)
  const hit = asCount(raw.cacheReadTokens)
  const write = asCount(raw.cacheWriteTokens)
  const output = asCount(raw.outputTokens)
  return {
    uncachedInputTokens: uncached,
    cacheReadTokens: hit,
    cacheWriteTokens: write,
    outputTokens: output,
    totalTokens: uncached + hit + write + output,
  }
}

function modelOfMessage(message) {
  const source = message !== null && typeof message === 'object' ? message.source : null
  if (source !== null && typeof source === 'object') {
    if (typeof source.model === 'string' && source.model.length > 0) return source.model
  }
  const meta = message?.providerMetadata ?? message?.requestConfig
  if (meta !== null && typeof meta === 'object' && typeof meta.model === 'string' && meta.model.length > 0) {
    return meta.model
  }
  return 'unknown'
}

const hasUsage = (record) => record !== undefined && record !== null
  && record.usage !== undefined && record.usage !== null && asCount(record.usage.totalTokens) > 0

function ensureTurn(parsed, turn) {
  const number = Number(turn)
  if (turn === null || turn === undefined || !Number.isFinite(number)) return null
  let record = parsed.turns.get(number)
  if (record === undefined) {
    record = {
      turn: number,
      startAt: null,
      endAt: null,
      open: false,
      usage: emptyUsage(),
      buckets: new Map(),
      models: [],
      steps: 0,
    }
    parsed.turns.set(number, record)
  }
  return record
}

/**
 * Fold a batch of Session events (in seq order) into one parsed Session. Safe
 * to call repeatedly with only the events beyond the previous read offset.
 */
function ingest(parsed, events) {
  for (const event of events) {
    if (event === null || typeof event !== 'object') continue
    const seq = Number(event.seq)
    if (Number.isFinite(seq)) parsed.nextSeq = Math.max(parsed.nextSeq, seq + 1)
    if (!Number.isFinite(seq) || seq < parsed.cut) continue
    const time = Number(event.time) || 0
    const data = event.data !== null && typeof event.data === 'object' ? event.data : {}

    if (event.type === 'turn/start') {
      const record = ensureTurn(parsed, data.turn)
      if (record === null) continue
      if (parsed.currentTurn !== null && parsed.currentTurn !== record.turn) {
        const previous = parsed.turns.get(parsed.currentTurn)
        if (previous !== undefined && previous.open) {
          previous.endAt = previous.endAt === null ? time : Math.max(previous.endAt, time)
          previous.open = false
        }
      }
      if (record.startAt === null) record.startAt = time
      record.open = true
      parsed.currentTurn = record.turn
      continue
    }

    if (event.type === 'turn/end') {
      const record = ensureTurn(parsed, data.turn)
      if (record === null) continue
      record.endAt = time
      record.open = false
      if (parsed.currentTurn === record.turn) parsed.currentTurn = null
      continue
    }

    if (event.type === 'subagent/catalog') {
      const childId = typeof data.childId === 'string' ? data.childId : ''
      if (childId.length > 0 && parsed.currentTurn !== null) parsed.catalog.set(childId, parsed.currentTurn)
      continue
    }

    if (event.type !== 'assistant/message') continue
    const record = ensureTurn(parsed, data.turn)
    if (record === null) continue
    if (record.startAt === null) record.startAt = time
    if (record.endAt === null || time > record.endAt) record.endAt = time
    const usage = data.usage
    if (usage === null || usage === undefined || typeof usage !== 'object') continue
    const normalized = normalizeUsage(usage)
    if (normalized.totalTokens <= 0) continue
    addUsage(record.usage, normalized)
    record.steps += 1
    const model = modelOfMessage(data.message)
    if (!record.models.includes(model)) record.models.push(model)
    const peak = isPeakAt(time)
    const date = beijingDateKey(time)
    const key = model + '\u0001' + (peak ? '1' : '0') + '\u0001' + date
    const bucket = record.buckets.get(key) ?? { model, peak, date, hit: 0, miss: 0, out: 0 }
    bucket.hit += normalized.cacheReadTokens
    bucket.miss += normalized.uncachedInputTokens + normalized.cacheWriteTokens
    bucket.out += normalized.outputTokens
    record.buckets.set(key, bucket)
  }
}

function cloneBucketMap(source) {
  const copy = new Map()
  for (const [key, bucket] of source) copy.set(key, { ...bucket })
  return copy
}

function mergeBuckets(target, source) {
  for (const [key, bucket] of source) {
    const existing = target.get(key)
    if (existing === undefined) {
      target.set(key, { ...bucket })
    } else {
      existing.hit += bucket.hit
      existing.miss += bucket.miss
      existing.out += bucket.out
    }
  }
}

/** Price a bucket map, grouped by billing currency. Amount is null if nothing was priced. */
function priceBuckets(buckets, pricing) {
  const perCurrency = new Map()
  let unpriced = 0
  for (const bucket of buckets.values()) {
    const price = priceFor(pricing, bucket.model)
    if (price === null) { unpriced += 1; continue }
    const factor = bucket.peak ? 1 : pricing.offPeakDiscount
    const amount = ((bucket.hit * price.cacheHit) + (bucket.miss * price.cacheMiss) + (bucket.out * price.output))
      * factor / 1_000_000
    if (!(amount > 0)) continue
    const currency = price.currency ?? pricing.currency ?? 'CNY'
    perCurrency.set(currency, (perCurrency.get(currency) ?? 0) + amount)
  }
  if (perCurrency.size === 0) return { amount: null, currency: null, unpriced }
  let bestCurrency = null
  let bestAmount = -1
  for (const [currency, amount] of perCurrency) {
    if (amount > bestAmount) { bestCurrency = currency; bestAmount = amount }
  }
  return { amount: round8(bestAmount), currency: bestCurrency, unpriced }
}

function peakState(buckets) {
  let peak = false
  let off = false
  for (const bucket of buckets.values()) {
    if (bucket.peak) peak = true
    else off = true
  }
  if (peak && off) return null
  if (peak) return true
  return off ? false : null
}

function makeRollup(record) {
  return {
    turn: record.turn,
    startAt: record.startAt,
    endAt: record.endAt,
    open: record.open,
    usage: { ...record.usage },
    ownUsage: { ...record.usage },
    buckets: cloneBucketMap(record.buckets),
    ownBuckets: record.buckets,
    models: [...record.models],
    ownModels: [...record.models],
    subTurns: 0,
    subSessions: new Set(),
  }
}

function mergeRollup(target, source, childId) {
  addUsage(target.usage, source.usage)
  mergeBuckets(target.buckets, source.buckets)
  for (const model of source.models) if (!target.models.includes(model)) target.models.push(model)
  target.subTurns += 1 + (source.subTurns ?? 0)
  for (const id of source.subSessions ?? []) target.subSessions.add(id)
  target.subSessions.add(childId)
}

/**
 * Find the parent turn a child turn belongs to: the newest parent turn whose
 * [start, end] window contains the child's start, else the parent's catalog
 * anchor for that child.
 */
function locateParentTurn(parent, childTurn, childId) {
  const start = Number(childTurn.startAt)
  if (Number.isFinite(start) && childTurn.startAt !== null) {
    let best = null
    for (const [turn, record] of parent.turns) {
      if (record.startAt === null) continue
      const windowStart = Number(record.startAt)
      if (!Number.isFinite(windowStart)) continue
      const windowEnd = record.open || record.endAt === null ? Infinity : Number(record.endAt)
      if (start < windowStart || start > windowEnd) continue
      if (best === null || windowStart > best.startAt) best = { turn, startAt: windowStart }
    }
    if (best !== null) return best.turn
  }
  const anchor = parent.catalog.get(childId)
  return anchor === undefined ? null : anchor
}

function buildRollups(sessions) {
  const byId = new Map()
  for (const session of sessions) byId.set(String(session.header.id), session)
  const children = new Map()
  for (const session of sessions) {
    if (session.header.origin !== 'subagent') continue
    const parentId = typeof session.header.parentSession === 'string' ? session.header.parentSession : ''
    if (parentId.length === 0 || !byId.has(parentId)) continue
    const list = children.get(parentId) ?? []
    list.push(String(session.header.id))
    children.set(parentId, list)
  }

  const memo = new Map()
  const active = new Set()
  const rollup = (session) => {
    const id = String(session.header.id)
    if (memo.has(id)) return memo.get(id)
    if (active.has(id)) return new Map()
    active.add(id)
    const map = new Map()
    for (const [turn, record] of session.turns) map.set(turn, makeRollup(record))
    for (const childId of children.get(id) ?? []) {
      const child = byId.get(childId)
      if (child === undefined) continue
      const childRollup = rollup(child)
      for (const childTurn of childRollup.values()) {
        if (!hasUsage(childTurn)) continue
        const turn = locateParentTurn(session, childTurn, childId)
        if (turn === null) continue
        let target = map.get(turn)
        if (target === undefined) {
          const record = session.turns.get(turn)
          if (record === undefined) continue
          target = makeRollup(record)
          map.set(turn, target)
        }
        mergeRollup(target, childTurn, childId)
      }
    }
    active.delete(id)
    memo.set(id, map)
    return map
  }
  for (const session of sessions) rollup(session)
  return memo
}

function serializeTurn(record, pricing) {
  const total = priceBuckets(record.buckets, pricing)
  const own = priceBuckets(record.ownBuckets, pricing)
  const subAmount = total.amount !== null && own.amount !== null && total.currency === own.currency
    ? round8(Math.max(0, total.amount - own.amount))
    : null
  return {
    turn: record.turn,
    at: record.endAt ?? record.startAt ?? 0,
    startAt: record.startAt,
    usage: { ...record.usage },
    models: [...record.models],
    cost: total.amount,
    currency: total.currency,
    unpriced: total.unpriced,
    peak: peakState(record.buckets),
    subTurns: record.subTurns,
    subSessions: record.subSessions.size,
    subUsage: subtractUsage(record.usage, record.ownUsage),
    subModels: record.models.filter((model) => !record.ownModels.includes(model)),
    subCost: subAmount,
    subCurrency: subAmount === null ? null : own.currency,
  }
}

function summarizeSessions(sessions, pricing, nowMs, days) {
  const today = beijingDateKey(nowMs)
  const month = today.slice(0, 7)
  const dayStart = beijingDayStart(nowMs)
  const currencies = {}
  const daily = new Map()
  const models = new Map()
  let turns = 0
  let subagentTurns = 0

  for (const session of sessions) {
    const isSub = session.header.origin === 'subagent'
    for (const record of session.turns.values()) {
      if (!hasUsage(record)) continue
      if (isSub) subagentTurns += 1
      else turns += 1
      const seenModels = new Set()
      const turnCurrencies = new Set()
      for (const bucket of record.buckets.values()) {
        const price = priceFor(pricing, bucket.model)
        if (price === null) continue
        const currency = price.currency ?? pricing.currency ?? 'CNY'
        turnCurrencies.add(currency)
        const factor = bucket.peak ? 1 : pricing.offPeakDiscount
        const amount = ((bucket.hit * price.cacheHit) + (bucket.miss * price.cacheMiss) + (bucket.out * price.output))
          * factor / 1_000_000
        if (!(amount > 0)) continue
        const bucketDayStart = beijingDayStart(Date.parse(bucket.date + 'T00:00:00+08:00'))
        const entry = currencies[currency] ?? { today: 0, month: 0, days7: 0, days30: 0, all: 0, turns: 0 }
        if (bucket.date === today) entry.today += amount
        if (bucket.date.slice(0, 7) === month) entry.month += amount
        if (bucketDayStart >= dayStart - 6 * DAY_MS) entry.days7 += amount
        if (bucketDayStart >= dayStart - 29 * DAY_MS) entry.days30 += amount
        entry.all += amount
        currencies[currency] = entry
        const dailyKey = bucket.date + '|' + currency
        daily.set(dailyKey, (daily.get(dailyKey) ?? 0) + amount)
        const modelKey = bucket.model + '|' + currency
        const modelEntry = models.get(modelKey) ?? { model: bucket.model, currency, amount: 0, turns: 0 }
        modelEntry.amount += amount
        models.set(modelKey, modelEntry)
        if (!isSub) seenModels.add(modelKey)
      }
      for (const currency of turnCurrencies) {
        if (currencies[currency] !== undefined) currencies[currency].turns += 1
      }
      for (const key of seenModels) {
        const entry = models.get(key)
        if (entry !== undefined) entry.turns += 1
      }
    }
  }

  for (const entry of Object.values(currencies)) {
    for (const key of Object.keys(entry)) if (key !== 'turns') entry[key] = round8(entry[key])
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
    turns,
    subagentTurns,
    estimatedTurns: 0,
    source: 'sessions',
    currencies,
    burn,
    daily: series,
    models: ranked,
  }
}

/**
 * @param {object} options
 * @param {() => object|undefined} options.resolvePersistence returns the Host's sessionPersistence service
 * @param {() => object} options.pricing returns the current price table
 */
export function createSessionCostStore(options = {}) {
  const resolvePersistence = typeof options.resolvePersistence === 'function' ? options.resolvePersistence : () => null
  const currentPricing = typeof options.pricing === 'function' ? options.pricing : () => null
  const cache = new Map()

  async function loadOne(persistence, snapshot) {
    const id = String(snapshot?.header?.id ?? '')
    if (id.length === 0) return null
    const previous = cache.get(id)
    if (previous !== undefined && previous.revision === snapshot.revision) return previous.parsed
    try {
      const handle = await persistence.open(id, 'read')
      try {
        const header = handle.header ?? snapshot.header
        const cut = Number(handle.inheritedEventCount) || 0
        const parsed = previous !== undefined && previous.parsed.cut === cut
          ? previous.parsed
          : { header, cut, turns: new Map(), catalog: new Map(), nextSeq: 0, currentTurn: null }
        parsed.header = header
        const result = await handle.read(parsed.nextSeq)
        ingest(parsed, Array.isArray(result?.events) ? result.events : [])
        cache.set(id, { revision: snapshot.revision, parsed })
        return parsed
      } finally {
        try { await handle.close() } catch (error) { /* a failed close must not hide the read */ }
      }
    } catch (error) {
      cache.delete(id)
      return null
    }
  }

  async function loadAll() {
    let persistence
    try { persistence = resolvePersistence() } catch (error) { persistence = null }
    if (persistence === null || persistence === undefined || typeof persistence.list !== 'function') return null
    let snapshots
    try { snapshots = await persistence.list() } catch (error) { return null }
    if (!Array.isArray(snapshots)) return null
    const parsed = new Array(snapshots.length)
    let cursor = 0
    const worker = async () => {
      while (true) {
        const index = cursor
        cursor += 1
        if (index >= snapshots.length) return
        parsed[index] = await loadOne(persistence, snapshots[index])
      }
    }
    const width = Math.max(1, Math.min(8, snapshots.length))
    await Promise.all(Array.from({ length: width }, () => worker()))
    return parsed.filter((entry) => entry !== null && entry !== undefined)
  }

  return {
    /** All-session spend summary in the same shape the browser panel reads. */
    async summary(nowMs, days) {
      const sessions = await loadAll()
      if (sessions === null) return null
      return summarizeSessions(sessions, currentPricing(), nowMs, days)
    },

    /** Per-turn cost for one Session, with subagent usage rolled into its parent turn. */
    async sessionTurns(sessionId) {
      const sessions = await loadAll()
      if (sessions === null) return null
      const id = String(sessionId)
      const target = sessions.find((session) => String(session.header.id) === id)
      if (target === undefined) return { sessionId: id, turns: {} }
      const rollups = buildRollups(sessions)
      const turns = {}
      const pricing = currentPricing()
      for (const record of rollups.get(id)?.values() ?? []) {
        if (!hasUsage(record)) continue
        turns[String(record.turn)] = serializeTurn(record, pricing)
      }
      return { sessionId: id, generatedAt: new Date().toISOString(), turns }
    },
  }
}

export { summarizeSessions, buildRollups, priceBuckets }
