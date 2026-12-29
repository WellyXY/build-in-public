// The page of drafts as a panel of its own. What it shows and does is in posts.mjs and posts-app.mjs.
import { postsPanel } from './posts-app.mjs'

const s = { board: null, folds: { posts: true }, drafts: {}, postOops: {} }
const AGAIN = 15e3 // Task Cards may change the same drafts, and only its own page hears of that
const wait = document.getElementById('wait')
const ask = async (name, input, timeoutMs = 20000) => { try { return await orca.plugin.request(name, input, { timeoutMs }) } catch (e) { return { ok: false, error: e.message } } }

let keeping = false, kept = '', timer = null
const save = async () => {
  timer = null
  const drafts = Object.fromEntries(Object.entries(s.drafts).map(([k, d]) => [k, { text: d.text, error: d.error ?? null, ...typeof d.reply === 'string' && { reply: d.reply } }])), view = { folds: s.folds, drafts }, text = JSON.stringify(view)
  if (text === kept) return
  kept = text
  if (!(await ask('view.save', { view }, 3000)).ok && kept === text) kept = ''
}
const draw = () => { s.folds.posts = true; page.draw(s.board); if (keeping) timer ??= setTimeout(save, 350) }
const page = postsPanel({ s, ask, draw })
const load = async () => {
  const r = await ask('board.get', {})
  if (r.posts) { s.board = r; wait.hidden = true; draw() } else if (!s.board) wait.textContent = `Couldn't load the drafts: ${r.error ?? 'no answer'}`
}

// There is nothing under this page, so Esc must not close it.
addEventListener('keydown', ev => { if (ev.key === 'Escape') ev.preventDefault() }, true)
document.addEventListener('cancel', ev => ev.preventDefault(), true)
orca.plugin.on('board.changed', () => void load())
document.addEventListener('visibilitychange', () => { if (!document.hidden) void load() })
setInterval(() => { if (!document.hidden) void load() }, AGAIN)

const { view } = await ask('view.get', {}, 3000)
if (view) { Object.assign(s.folds, view.folds); for (const [k, d] of Object.entries(view.drafts ?? {})) s.drafts[k] = { ...d, sending: false } }
keeping = true
await load()
