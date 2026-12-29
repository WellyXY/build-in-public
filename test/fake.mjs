// Made-up Orca answers in the CLI's own shape. No real names, accounts or numbers.
export const T = Date.parse('2030-01-02T03:04:00Z'), MIN = 6e4
const sid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const world = () => ({
  bots: [{ id: 'b1', name: '甲 bot' }, { id: 'b2', name: '乙 bot' }, { id: 'b3', name: '丙 bot' }],
  items: { b1: [], b2: [], b3: [] }, workers: [], tasks: {}, mail: [], agents: [], unreachable: []
})
export const item = (w, bot, n, x = {}) => {
  const i = { number: n, title: `任務 ${n}`, description: null, doneMeans: '', status: 'in_progress', createdAt: T, updatedAt: T, closedAt: null, chat: { id: `home-${bot}` }, wait: null, question: null, links: [], lastEventId: null, ...x }
  w.items[bot].push(i)
  return i
}
/** A bot's own chat, in the bot's home; `chat` is the id its items name. */
export const chat = (w, name, state, id = `home-${w.bots.find(b => b.name === name)?.id}`) => {
  (w.homes ??= []).find(h => h.bot === name)?.agents.push({ orcaSessionId: id, state }) ?? w.homes.push({ worktreeId: `folder:${name}`, botHome: true, bot: name, agents: [{ orcaSessionId: id, state }] })
}
/** The bot comments on an item. */
export const comment = (w, i, text) => { (i.events ??= []).push({ id: `e${w.ev = (w.ev ?? 0) + 1}`, kind: 'commented', at: T, actor: { kind: 'bot' }, data: { text } }); i.lastEventId = `e${w.ev}` }
/** Starts an agent; `on` is the item that links it, `by` the task that sent it. `end` is how Orca says its turn ended, `live` its word on the process. `term`: in a terminal, not a chat. */
export const start = (w, k, { on, by, title = `agent ${k}`, session = k, state = 'working', at = T, end, live, term } = {}) => {
  w.workers.push({ dispatchId: `d${k}`, taskId: `t${k}`, agentTerminalHandle: `h${session}`, resource: { endpointIncarnation: `structured:${sid(session)}`, worktreeId: 'ws1' }, projection: { outcome: 'in_progress', parent: by ? { taskId: `t${by}` } : null, provider: { id: 'claude' }, ...live && { liveness: { verdict: live } } } })
  w.tasks[`t${k}`] = title
  w.agents.push({ orcaSessionId: sid(session), taskTitle: title, state, stateStartedAt: at, updatedAt: at, lastAssistantMessage: '正在看第一個檔案，等等回報。', ...end && { mainAgent: { state, outcome: end } } })
  if (term) { const job = w.workers.at(-1), a = w.agents.at(-1); job.agentTerminalHandle = a.address = `term_${session}`; job.resource.endpointIncarnation = 'ws1@@1:2'; delete a.orcaSessionId; a.paneKey = `tab${session}:leaf` }
  on?.links.push({ kind: 'dispatch', ref: `d${k}`, latest: null, title, state: 'working', agent: 'claude', startedAt: at, settledAt: null, report: null })
}
export const finish = (w, k, { body = `agent ${k} 做好了該做的事。其他細節在這裡。`, outcome = 'succeeded', at = T + 5 * MIN, session = k, id = `d${k}` } = {}) => {
  w.workers.find(x => x.dispatchId === id).projection.outcome = outcome
  w.agents = w.agents.filter(a => a.orcaSessionId !== sid(session))
  w.mail.push({ type: 'worker_done', subject: `完成 ${k}`, body, created_at: new Date(at).toISOString(), sender_pane_key: `structured-agent-session-${sid(session)}:x`, payload: JSON.stringify({ dispatchId: id, taskId: `t${k}`, outcome }) })
  for (const l of Object.values(w.items).flat().flatMap(i => i.links)) if (l.ref === id) Object.assign(l, { state: outcome === 'succeeded' ? 'completed' : 'failed', settledAt: at, report: { subject: `完成 ${k}`, body } })
}
/** Orca drops a settled batch: its workers, mail and the reports on links go. */
export const forget = (w, k) => {
  w.workers = w.workers.filter(x => x.dispatchId !== `d${k}`)
  w.mail = w.mail.filter(m => !m.payload.includes(`"d${k}"`))
  for (const l of Object.values(w.items).flat().flatMap(i => i.links)) if (l.ref === `d${k}`) l.report = null
}
export const exec = (w, broken = () => {}) => async args => {
  const [a, b, c] = args, flag = f => args[args.indexOf(f) + 1], cmd = args.slice(0, 3).join(' ')
  const bad = broken(cmd)
  if (bad !== undefined) { if (bad instanceof Error) throw bad; return bad }
  const page = (key, l) => { const from = args.includes('--cursor') ? Number(flag('--cursor')) : 0, n = Number(flag('--limit')); return { [key]: l.slice(from, from + n), nextCursor: from + n < l.length ? String(from + n) : null } }
  const log = l => ({ events: l.slice(0, 50), ...l.length > 50 ? { nextCursor: l[49].id } : {} }) // the oldest 50, as Orca does
  const result = a === 'bot' && b === 'list' ? { bots: w.bots, unreachable: w.unreachable }
    : a === 'bot' && c === 'list' ? page('items', w.items[flag('--bot')])
    : a === 'bot' && c === 'show' ? log(Object.values(w.items).flat().find(i => i.number === Number(args[3])).events.filter(e => !args.includes('--after') || Number(e.id.slice(1)) > Number(flag('--after').slice(1))))
    : b === 'worker-show' ? { dispatch: w.shown[flag('--dispatch')] }
    : b === 'worker-list' ? page('workers', w.workers)
    : b === 'run-list' ? page('runs', [{ id: 'r1' }])
    : b === 'task-list' ? { tasks: Object.entries(w.tasks).map(([id, title]) => ({ id, title })) }
    : b === 'inbox' ? { messages: w.mail }
    : b === 'ps' ? { worktrees: [{ worktreeId: 'ws1', displayName: '工作區', agents: w.agents }, ...w.homes ?? []], truncated: false }
    : null
  if (!result) throw new Error('沒有這個指令：' + args.join(' '))
  return JSON.stringify({ ok: true, result })
}
