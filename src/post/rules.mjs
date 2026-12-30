// What is never written about, and at what hours the AI may be asked. The user's own list, in rules.json beside the drafts. It is compared
// here, on this computer, by fixed rules: whatever it holds back is not shown to the AI, not even to ask whether it should be held back.
// A list that cannot be read is not an empty list: then nothing at all is written.
import { createHash } from 'node:crypto'

const MIN = 6e4, DAY = 864e5
export const EMPTY = { version: 1, bots: [], words: [], cards: [], hours: null }
export const SHORTEST = 60 // minutes: in less than that no video would ever be begun

/** Something the list holds back. `rule`: { by: bot | word | card | unread, what, where }. */
export class Excluded extends Error { constructor(rule) { super('left out by the user\'s list'); this.rule = rule } }
/** The AI may not be asked now, which is nobody's fault: it waits. */
export class Halt extends Error { constructor(halt) { super(`not now: ${halt}`); this.halt = halt } }

const decoded = s => s.replace(/(?:%[0-9a-f]{2})+/gi, x => { try { return decodeURIComponent(x) } catch { return x } })
/** The same words however they are typed: capitals, full-width letters, characters that cannot be seen, and any kind of space, dash, dot or low line between them. */
export const fold = s => decoded(String(s ?? '')).normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase().normalize('NFKC').replace(/[\s\p{Pd}_.]+/gu, ' ').trim()
const tight = s => s.replaceAll(' ', '')
/** Is it there? Also inside a longer word: held back once too often costs a post, once too little cannot be taken back. */
const holds = (text, word) => { const w = fold(word), t = tight(w); return text.includes(w) || (t.length >= 6 || /[^\x00-\x7f]/.test(t) ? tight(text).includes(t) : apart(t).test(text)) }
/** A short word taken apart, "ac me" for "acme". Only as words of their own, or the end of one word and the beginning of the next would make it up in ordinary sentences. */
const apart = t => new RegExp(`(?<![a-z0-9])${[...t].map(c => c.replace(/[^a-z0-9]/, '\\$&')).join(' ?')}(?![a-z0-9])`)
/** The first word of the list that stands in this text, or null. */
export const wordIn = (text, words) => { if (!words.length) return null; const f = fold(text); return words.find(w => holds(f, w)) ?? null }

const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/, minutes = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
const long = h => (minutes(h.to) - minutes(h.from) + 1440) % 1440
/** What is wrong with a list, in words for whoever typed it; null when nothing is. A name nobody knows is wrong too: "word" for "words" would hold back nothing. */
const amiss = x => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return 'it is not a list of settings'
  const odd = Object.keys(x).find(k => !Object.hasOwn(EMPTY, k)), gone = Object.keys(EMPTY).find(k => !Object.hasOwn(x, k))
  if (odd) return `it has “${odd.slice(0, 40)}”, which this version does not know`
  if (gone) return `“${gone}” is missing`
  if (x.version !== 1) return 'it was written by another version'
  for (const k of ['bots', 'words']) if (!Array.isArray(x[k]) || x[k].some(w => typeof w !== 'string' || !fold(w))) return `“${k}” has to be a list of names in quotation marks, none of them empty`
  if (!Array.isArray(x.cards) || x.cards.some(c => !(Number.isInteger(c) && c > 0) && !(typeof c === 'string' && /^release:./.test(c)))) return '“cards” has to be a list of task numbers'
  const h = x.hours
  if (h !== null && !(h && typeof h === 'object' && Object.keys(h).sort().join() === 'from,to' && [h.from, h.to].every(t => typeof t === 'string' && CLOCK.test(t)) && long(h) >= SHORTEST)) return '“hours” has to be null, or a time from and to such as 09:30 and 23:30, at least an hour apart'
  return null
}
/** What a rules.json says: { rules, id } or { bad, detail }. `id` changes with the bots and words, for which a task has to be read, and is '' while
 *  there are none. Single tasks are told by their number at any time. */
export const readRules = text => {
  let x
  try { x = JSON.parse(text) } catch { return { bad: 'broken', detail: 'it is not complete JSON' } }
  const detail = amiss(x)
  return detail ? { bad: 'broken', detail } : { rules: x, id: x.bots.length + x.words.length ? createHash('sha256').update(JSON.stringify([x.bots, x.words])).digest('hex').slice(0, 16) : '' }
}

/** "09:30-23:30", as people type it: { from, to }, null for no hours at all, undefined for anything else. */
export const hoursOf = s => {
  s = String(s ?? '').normalize('NFKC').trim()
  if (!s) return null
  const m = /^(\d{1,2}):(\d\d)\s*(?:\p{Pd}|~|to)\s*(\d{1,2}):(\d\d)$/iu.exec(s), h = m && { from: `${m[1].padStart(2, '0')}:${m[2]}`, to: `${m[3].padStart(2, '0')}:${m[4]}` }
  return h && !amiss({ ...EMPTY, hours: h }) ? h : undefined
}
/** How long, in milliseconds, the AI may still be asked by the user's own clock: 0 outside the hours, Infinity without any. */
export const openFor = (hours, at) => {
  if (!hours) return Infinity
  const d = new Date(at), is = d.getHours() * 60 + d.getMinutes(), from = minutes(hours.from), to = minutes(hours.to)
  if (from < to ? is < from || is >= to : is < from && is >= to) return 0
  const end = new Date(at); end.setHours(Math.floor(to / 60), to % 60, 0, 0)
  if (end <= d) end.setDate(end.getDate() + 1)
  return Math.min(DAY, end - d)
}

const keyOf = thing => thing.kind === 'card' ? thing.n : thing.id
export { keyOf as ruleKey }
/** What can be told without reading anything: the task itself, its bot, and the words that are kept with it. `names`: what the bots are called, by id. */
export const known = (thing, rules, names = {}, more = []) => {
  if (rules.cards.includes(keyOf(thing))) return { by: 'card', what: null, where: null }
  const id = /^bot:(.+)$/.exec(thing.project ?? '')?.[1], bot = id && botIn([id, names[id]], rules.bots)
  if (bot) return { by: 'bot', what: names[id] ?? bot, where: null }
  for (const [where, text] of [['title', thing.title], ['title', thing.repo], ['notes', thing.story], ['notes', thing.small], ['notes', thing.does], ...more]) { const what = text && wordIn(text, rules.words); if (what) return { by: 'word', what, where } }
  return null
}
const botIn = (names, bots) => bots.find(b => names.some(n => n && fold(n) === fold(b))) ?? null

// Of what Orca tells about a task, these say who and where and not what it is about; bots have a rule of their own.
const ASIDE = /^(?:chat|owner|assignee|actor|actsFor|madeBy|kind|state|status|agent)$|(?:^|[a-z])[iI]ds?$|^uid$/
const texts = (x, out = []) => { if (typeof x === 'string') out.push(x); else if (Array.isArray(x)) for (const y of x) texts(y, out); else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) if (!ASIDE.test(k)) texts(y, out); return out }
const PAGES = 40 // of 50 events each
/** Everything a task says, to its very first and last comment, not only what the AI would be shown of it. Throws when any of it cannot be read. */
export const allOf = async (o, n) => {
  let item = null, after = null; const events = []
  for (let i = 0; ; i++) {
    if (i >= PAGES) throw new Error('too long to read')
    const r = await o.call('item', 'events', 'bot', 'item', 'show', String(n), ...after ? ['--after', after] : [])
    item ??= r.item; events.push(...r.events)
    const next = r.nextCursor ?? r.page?.nextCursor ?? null
    if (!next || next === after) break
    after = next
  }
  if (!item) throw new Error('no such task')
  return { item, events }
}
/** Which rule holds back a task that was read. */
export const cardRule = ({ item, events }, rules) => {
  const people = [item.owner, item.assignee].filter(Boolean), bot = botIn(people.flatMap(p => [p.botId, p.name]), rules.bots)
  if (bot) return { by: 'bot', what: people.find(p => botIn([p.botId, p.name], [bot])).name ?? bot, where: null }
  const { title, links, ...notes } = item
  for (const [where, x] of [['title', title], ['notes', notes], ['comment', events.filter(e => e.kind === 'commented')], ['report', links], ['history', events]]) { const what = wordIn(texts(x).join('\n'), rules.words); if (what) return { by: 'word', what, where } }
  return null
}
