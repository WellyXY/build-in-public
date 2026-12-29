// A made-up Orca, GitHub and AI for the post writer. The AI answers by which of its four jobs it is given.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { reader } from '../src/read.mjs'
import { editor, guard, judge } from '../src/post/prompts.mjs'
import { postStore } from '../src/post/keep.mjs'
import { posts } from '../src/post/index.mjs'
import { exec, item, T, world } from './fake.mjs'

export { T }
export const H = 36e5
export const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'posts-'))
export const card = (stage, extra = '') => `<!-- card -->\n任務：做一個東西\n階段：${stage}\n${extra}`
export const orca = w => {
  const plain = exec(w), calls = []
  const o = reader({ env: {}, exec: async args => {
    calls.push(args.join(' '))
    if (args[0] === 'repo') return JSON.stringify({ ok: true, result: { repos: w.repos ?? [] } })
    const r = JSON.parse(await plain(args))
    if (args[2] === 'show') r.result.item = Object.values(w.items).flat().find(i => i.number === Number(args[3]))
    return JSON.stringify(r)
  } })
  return { o, calls }
}
/** What stands below every post, when no account is known. */
export const TOPICS = ['Lists', 'Reading'], TAIL = '\n\n@orca_build #BuildInPublic #Lists #Reading'
export const POST = 'You could lose your place in a long list. Now it stays where you left it. Not out yet.'
export const brain = (x = {}) => {
  const calls = []
  const ask = async (system, material, model) => {
    const job = system === judge ? 'judge' : system === guard ? 'guard' : system.slice(0, 60) === editor('').slice(0, 60) ? 'edit' : 'write'
    calls.push({ job, system, material, model })
    let r = x[job]?.(material, calls.filter(c => c.job === job).length)
    if (r instanceof Promise) r = await r
    if (r instanceof Error) throw r
    // An editor nobody told otherwise lets the draft through as it is.
    if (job === 'edit' && (r === undefined || !('write' in r))) { const d = calls.findLast(c => c.job === 'write' && c.gave)?.gave ?? {}; return calls.at(-1).gave = { does: 'KIND:', write: true, same: null, why: 'w', wrong: [], topics: TOPICS, ...d, ...r } }
    if (r?.post && job === 'write') r = { early: r.post, is: r.post, who: r.post, from: ['KIND:'], ...r }
    if (['write', 'edit'].includes(job) && r && !('topics' in r)) r = { ...r, topics: TOPICS }
    const gave = r ?? { judge: { write: true, same: null, story: 'The list keeps its place', ref: null, kind: 'new', why: 'w', also: ['another'] }, write: { post: POST, problem: 'p', people: 'q', now: 'n', out: null, early: 'Not out yet.', is: 'long list', who: 'You', from: ['KIND:'], topics: TOPICS }, guard: { block: false, found: [] } }[job]
    calls.findLast(c => c.job === job && c.material === material).gave = gave
    return gave
  }
  return { able: () => x.able?.() ?? true, ask, calls }
}
/** Never starts a real timer; the test says when to look. */
export const still = { setTimeout: () => 1, clearTimeout: () => {} }
export const setup = ({ ai = brain(), w = world(), hub, dir = temp(), clock = { t: T + H } } = {}) => {
  const { o, calls } = orca(w)
  hub ??= { read: async () => { throw new Error('offline') }, remote: async () => null }
  const make = (x = {}) => posts({ o, dir, hub, ai, local: () => [], open: async () => true, reach: async () => true, now: () => clock.t, timers: still, film: async () => ({ state: 'none', why: 'no_picture' }), log: s => w.log?.push(s), ...x })
  return { w, ai, dir, clock, calls, make, p: make(), store: postStore(path.join(dir, 'auto-posts')) }
}
export { item, world }
