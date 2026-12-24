const mod = await import(new URL('../session-costs.js', import.meta.url).href)

const failures = []
const check = (label, condition, detail) => {
  if (condition) console.log('ok  ', label)
  else { failures.push(label); console.log('FAIL', label, detail === undefined ? '' : JSON.stringify(detail)) }
}
const close = (left, right) => Math.abs(left - right) < 1e-9

const pricing = {
  currency: 'CNY',
  offPeakDiscount: 0.5,
  models: {
    'deepseek-flash': { cacheHit: 0.04, cacheMiss: 2, output: 8 },
    'deepseek-v4-pro': { cacheHit: 0.3, cacheMiss: 9, output: 27 },
  },
}

const at = (text) => Date.parse('2026-12-' + text + '+08:00')
const event = (seq, type, time, data) => ({ seq, type, time, data })
const assistant = (seq, turn, time, usage, model = 'deepseek-flash') => event(seq, 'assistant/message', time, {
  turn,
  step: 1,
  message: { role: 'assistant', source: { kind: 'model', model } },
  usage,
  stream: [],
})
const usage = (inputTokens, cacheReadTokens, outputTokens) => ({
  inputTokens, cacheReadTokens, cacheWriteTokens: 0, outputTokens, totalTokens: inputTokens + cacheReadTokens + outputTokens,
})

// --- main-a: three turns, a subagent, and a catalog anchor fallback ---------
const mainEvents = [
  event(0, 'turn/start', at('09T10:00:00'), { turn: 1 }),
  assistant(1, 1, at('09T10:01:00'), usage(900000, 100000, 1000)),
  event(2, 'turn/end', at('09T10:02:00'), { turn: 1, reason: 'stop' }),
  event(3, 'turn/start', at('09T20:00:00'), { turn: 2 }),
  assistant(4, 2, at('09T20:00:10'), usage(1000, 1000, 100)),
  event(5, 'subagent/catalog', at('09T20:00:20'), { version: 3, childId: 'child-1', mode: 'continuable' }),
  event(6, 'turn/end', at('09T20:02:00'), { turn: 2, reason: 'stop' }),
  event(7, 'turn/start', at('10T10:00:00'), { turn: 3 }),
  assistant(8, 3, at('10T10:00:05'), usage(10, 0, 10)),
  assistant(9, 3, at('10T20:00:00'), usage(0, 1000, 0)),
  event(10, 'turn/end', at('10T20:00:10'), { turn: 3, reason: 'stop' }),
]
const childEvents = [
  event(0, 'turn/start', at('09T10:00:30'), { turn: 1 }),
  assistant(1, 1, at('09T10:00:40'), usage(1000, 0, 100)),
  event(2, 'turn/end', at('09T10:00:50'), { turn: 1, reason: 'stop' }),
  event(3, 'turn/start', at('09T20:00:30'), { turn: 2 }),
  assistant(4, 2, at('09T20:00:40'), usage(0, 1000, 100), 'deepseek-v4-pro'),
  event(5, 'turn/end', at('09T20:00:50'), { turn: 2, reason: 'stop' }),
  // Out of every parent window: must fall back to the catalog anchor (turn 2).
  event(6, 'turn/start', at('09T23:00:00'), { turn: 3 }),
  assistant(7, 3, at('09T23:00:10'), usage(0, 0, 10)),
  event(8, 'turn/end', at('09T23:00:20'), { turn: 3, reason: 'stop' }),
]
// --- fork-b: a seeded fork whose prefix must never be billed ----------------
const forkEvents = [
  assistant(0, 1, at('09T10:01:00'), usage(1000000, 0, 1000)),
  event(1, 'turn/end', at('09T10:02:00'), { turn: 1, reason: 'stop' }),
  event(2, 'turn/start', at('09T10:03:00'), { turn: 2 }),
  event(3, 'session/end-seed', at('09T10:03:00'), { inherited: true }),
  event(4, 'turn/start', at('10T10:00:00'), { turn: 3 }),
  assistant(5, 3, at('10T10:00:05'), usage(1000, 0, 100)),
  event(6, 'turn/end', at('10T10:00:10'), { turn: 3, reason: 'stop' }),
]

let sessions = [
  { header: { id: 'main-a', createdAt: at('09T09:59:00'), isSeeded: false }, events: mainEvents, revision: 'a1', cut: 0 },
  { header: { id: 'child-1', parentSession: 'main-a', origin: 'subagent', delegationDepth: 1, createdAt: at('09T10:00:00'), isSeeded: false }, events: childEvents, revision: 'c1', cut: 0 },
  { header: { id: 'fork-b', createdAt: at('09T10:00:00'), isSeeded: true }, events: forkEvents, revision: 'f1', cut: 4 },
]

const persistence = {
  async list() { return sessions.map((s) => ({ header: s.header, revision: s.revision })) },
  async open(id) {
    const snap = sessions.find((s) => s.header.id === id)
    const handle = {
      id,
      header: snap.header,
      inheritedEventCount: snap.cut,
      access: 'read',
      async read(offset = 0) { return { eventState: 'shared', events: snap.events.filter((e) => e.seq >= offset) } },
      async close() { handle.closed = true },
    }
    return handle
  },
}

const store = mod.createSessionCostStore({ resolvePersistence: () => persistence, pricing: () => pricing })
const now = at('10T12:00:00')
const summary = await store.summary(now, 30)

check('summary turns only main sessions', summary.turns === 4, summary.turns)
check('subagent turns counted separately', summary.subagentTurns === 3, summary.subagentTurns)
check('fork prefix is not billed', close(summary.currencies.CNY.all, 1.82068), summary.currencies)
check('today is Beijing day', close(summary.currencies.CNY.today, 0.00292), summary.currencies.CNY)
check('daily series splits by message date', close(summary.daily.find((d) => d.date === '2026-12-09').CNY, 1.81776)
  && close(summary.daily.find((d) => d.date === '2026-12-10').CNY, 0.00292), summary.daily.filter((d) => d.CNY > 0))
check('summary is marked as sessions source', summary.source === 'sessions', summary.source)

const mainTurns = await store.sessionTurns('main-a')
const t1 = mainTurns.turns['1']
const t2 = mainTurns.turns['2']
check('turn 1 rolls its subagent turn in', t1.subTurns === 1 && close(t1.subCost, 0.0028), t1)
check('turn 1 total cost includes child', close(t1.cost, 1.8148), t1.cost)
check('turn 1 usage includes child tokens', t1.usage.uncachedInputTokens === 901000 && t1.usage.outputTokens === 1100, t1.usage)
check('turn 1 is peak state', t1.peak === true, t1.peak)
check('turn 1 sub usage is reported', t1.subUsage.uncachedInputTokens === 1000 && t1.subUsage.outputTokens === 100, t1.subUsage)
check('turn 2 rolls two child turns in', t2.subTurns === 2, t2)
check('turn 2 mixes models', t2.models.includes('deepseek-flash') && t2.models.includes('deepseek-v4-pro'), t2.models)
check('turn 2 prices child model and off-peak', close(t2.cost, 0.00296), t2.cost)
check('turn 2 is all off-peak', t2.peak === false, t2.peak)
check('catalog anchor fallback attributes out-of-window turn', t2.subUsage.outputTokens === 110, t2.subUsage)
check('turn 3 is priced at each step own window', close(mainTurns.turns['3'].cost, 0.00012), mainTurns.turns['3'])
check('turn 3 is mixed peak state', mainTurns.turns['3'].peak === null, mainTurns.turns['3'].peak)

const forkTurns = await store.sessionTurns('fork-b')
check('fork session counts only its own turns', Object.keys(forkTurns.turns).join(',') === '3', Object.keys(forkTurns.turns))
check('fork own turn excludes inherited tokens', forkTurns.turns['3'].usage.uncachedInputTokens === 1000 && close(forkTurns.turns['3'].cost, 0.0028), forkTurns.turns['3'])

// Incremental read: append one more assistant message to main-a turn 3.
sessions = sessions.map((s) => (s.header.id === 'main-a' ? {
  ...s,
  revision: 'a2',
  events: [...s.events,
    assistant(11, 3, at('10T10:00:07'), usage(0, 1000, 0)),
  ],
} : s))
const after = await store.summary(now, 30)
check('incremental read picks up the delta once', close(after.currencies.CNY.all, 1.82068 + 0.00004), after.currencies)
const mainTurns2 = await store.sessionTurns('main-a')
check('incremental turn usage updated', mainTurns2.turns['3'].usage.cacheReadTokens === 2000, mainTurns2.turns['3'])

// No persistence service: caller falls back to the legacy ledger.
const offline = mod.createSessionCostStore({ resolvePersistence: () => undefined, pricing: () => pricing })
check('no persistence returns null', await offline.summary(now, 30) === null)
check('no persistence session turns returns null', await offline.sessionTurns('main-a') === null)
const unknown = await store.sessionTurns('does-not-exist')
check('unknown session yields empty turns', unknown.turns !== null && Object.keys(unknown.turns).length === 0, unknown)
check('peak detector knows weekday and weekend', mod.isPeakAt(at('09T10:00:00')) === true
  && mod.isPeakAt(at('12T10:00:00')) === false && mod.isPeakAt(at('09T20:00:00')) === false)

console.log(failures.length === 0 ? '\nALL PASS' : `\n${failures.length} FAILED`)
process.exit(failures.length === 0 ? 0 : 1)
