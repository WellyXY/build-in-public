// Writes one draft post when something big was finished: a card, or a stable release. Small things of one
// project are remembered for a week, and make one post together when that is big enough.
// It never publishes: it makes a link to X with the words filled in, which only a person can open and post.
// The AI is asked only when there is something new. States: pending → skip | maybe | ready | blocked |
// failed; an edit goes through `checking`; the user takes it to opened → sent, or dropped. What the user leaves out (rules.mjs) is
// `excluded`, before it is queued and again before anything of it goes to the AI, and comes back as it was when the user lets it.
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { asker, EngineError, MODELS } from './ask.mjs'
import { postStore } from './keep.mjs'
import { isOpen, isPublic, leaks, LIMIT, linkFor, localWords, weigh } from './leak.mjs'
import { inPost, isKind, make, stands } from './media.mjs'
import { fits, withCredit } from './music.mjs'
import { editor, guard, judge, writer } from './prompts.mjs'
import { accountOf, accounts, enough, finish, roomFor } from './tail.mjs'
import { allOf, cardRule, Excluded, fold, Halt, hoursOf, known, openFor, ruleKey, wordIn } from './rules.mjs'
import { readShown } from '../shown.mjs'
import { cardNews, cardStory, frontPage, github, pages, releaseNews, releaseStory, repoList } from './sources.mjs'

const MIN = 6e4, HOUR = 36e5, DAY = 864e5
const FIRST = 3e3, NEAR = 5e3, GAP = MIN, EVERY = 2 * MIN // cards: soon after an agent moved, and at least this often
const HUNT = 30 * MIN                                     // releases
const ASKS = 6, PER_DAY = 40, HARD = 100 // questions to the AI: about one thing in all; in a day about everything; and in a day with the user's own edits
const TRIES = 3, OLD = 3 * DAY, REST = 30 * MIN
const WEEK = 7 * DAY, PER_WEEK = 2, TOLD = 30 * DAY
const MOST = 8 // small things offered to be told together
const SHOWN = 30, SEEN = 10
const FILMS = 2, FILM_TRIES = 2 // films made in a day, and how often one that breaks is begun again by itself
const PER_POST = 3 // times in a day a film is begun for one post, whatever became of it: a try that gives no film is not one of the day's films
const TAG = '@orca_build', PIECE = 6e4, HEAVY = 5e7 // below every post; what one part of a film of the user's own may hold; and all of it, which is Orca's own limit
const STOPS = 3 // times a film may be cut off, by the switch or by Orca, before being cut off counts as one that broke
const ALIVE = 2 * MIN // Orca stops a plugin that has said nothing for five minutes; a film takes longer than that
const LAST = 5 * MIN, WORDS = 15 * MIN, FILMING = 40 * MIN // before the user's hours end: one more question (it may take four minutes), one more post, one more film
const HELD = ['pending', 'checking', 'ready', 'blocked', 'maybe', 'failed'] // what a rule of the user's takes away. What is on X already stays the user's to look after
const CLEAR = 30 * DAY // how long the files of a post that is done with stay
const WROTE = ['ready', 'opened', 'sent', 'dropped', 'blocked', 'checking'], EDITS = ['ready', 'opened', 'blocked'], YOURS = ['ready', 'opened', 'blocked', 'checking', 'failed']
const DEFAULTS = { on: true, media: true, accounts: [], language: 'English', words: [], allow: [], music: '', repos: {} }
const mark = s => createHash('sha256').update(s).digest('hex')
/** A music file of the user's own by its whole path, as Finder copies it: '' for none, null when there is no such file. */
const musicOf = x => { const s = String(x ?? '').trim().replace(/^(['"])(.*)\1$/, '$2'), f = s.replace(/^~(?=\/)/, os.homedir()); if (!s) return ''; try { return path.isAbsolute(f) && fs.statSync(f).isFile() ? f : null } catch { return null } }
const words = l => [...new Set((Array.isArray(l) ? l : []).map(w => String(w).trim()).filter(w => w && w.length <= 80))].slice(0, 500)
/** What was looked at before it got its link: the post, and the reply that goes below it. */
const whole = t => t.reply ? `${t.post}\n\n${t.reply}` : t.post
/** The post with Orca's account on its last line, for one that an older version wrote without. What does not fit is left out: first the subjects from the last
 *  one on, then #BuildInPublic, then other accounts. The user's own words are never cut: when not even Orca's account fits, the post is too long and the card says by how much. */
export const tagged = post => {
  if (/@orca_build(?!\w)/i.test(post)) return post
  const all = post.trimEnd(), l = all.split('\n'), has = /^(?:[@#][\p{L}\p{N}_]+\s*)+$/u.test(l.at(-1)), old = has ? l.at(-1).trim().split(/\s+/) : [], words = has ? l.slice(0, -1).join('\n').trimEnd() : all, gap = has ? all.slice(words.length, all.lastIndexOf('\n') + 1) : '\n\n'
  const main = t => /^#buildinpublic$/i.test(t), at = old.findIndex(t => t[0] === '#'), tags = has ? old.toSpliced(at < 0 ? old.length : at, 0, TAG) : [TAG, '#BuildInPublic'], make = () => `${words}${gap}${tags.join(' ')}`
  for (const goes of [t => t[0] === '#' && !main(t), main, t => t !== TAG]) for (let i; weigh(make()) > LIMIT && (i = tags.findLastIndex(goes)) >= 0;) tags.splice(i, 1)
  return make()
}
const no = error => ({ ok: false, error })
/** The user's calendar's day, as a number that only grows. */
const dayOf = at => { const d = new Date(at); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY }
const AHEAD = 2 // days
const bare = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
/** Are these words there? Case, spaces and marks aside; "one … two" is two pieces. */
const has = (s, part) => typeof part === 'string' && bare(part).length > 1 && part.split(/\.{3}|…/).every(p => bare(s).includes(bare(p)))
/** The number of the change on the line of the notes that holds these words. Its page is read before anything is written. */
export const refOf = (notes, words) => { const l = notes.split('\n').find(l => has(l, words)); return Number(/#(\d+)|\/(?:pull|issues)\/(\d+)/.exec(l ?? '')?.slice(1).find(Boolean)) || null }
/** What is wrong with a draft, in words for whoever writes it again; null when nothing is. `src` is all it was given. */
export const faults = (d, src, card, room = LIMIT, name = null) => {
  const post = typeof d.post === 'string' ? d.post.trim() : '', from = Array.isArray(d.from) ? d.from.filter(q => typeof q === 'string' && bare(q)) : []
  if (!post) return 'IT WAS EMPTY'
  if (weigh(post) > room) return `IT WAS ${weigh(post)} CHARACTERS AS X COUNTS THEM, THE LIMIT IS ${room}. WRITE IT SHORTER`
  if (/https?:\/\/|www\.|(?<![\w.])@\w|(?<![\w&])#[\p{L}_]/iu.test(post)) return 'IT HAD A LINK, AN @NAME OR A HASHTAG; THEY ARE ADDED LATER'
  if (name && !has(post, name)) return `IT DID NOT NAME THE PRODUCT. WRITE "${name}" IN IT, LETTER BY LETTER`
  // A finished card is not a release. Unless the notes say people can get it, the post has to say they cannot yet.
  if (card && !has(src, d.out) && !has(post, d.early)) return 'IT DID NOT SAY PLAINLY THAT THIS IS NOT OUT YET'
  if (!has(post, d.is)) return 'IT DID NOT SAY WHAT KIND OF THING THE PRODUCT IS (OR "is" WAS NOT COPIED FROM THE POST)'
  if (!has(post, d.who)) return 'IT DID NOT SAY WHO IT IS FOR (OR "who" WAS NOT COPIED FROM THE POST)'
  const lost = from.find(q => !has(src, q))
  if (lost) return `THESE WORDS ARE NOT IN THE MATERIAL: "${lost.slice(0, 200)}". COPY EXACTLY, AND LEAVE OUT WHATEVER THE MATERIAL DOES NOT SAY`
  return from.length ? null : 'IT DID NOT SAY WHAT IN THE MATERIAL IT RESTS ON'
}
// Words of an advert. A person who tells what happened does not ask "Want to …?" nor say "try my …".
const ADVERT = [/^(?:want|looking|ready|need|tired|sick|struggling|ever wish\w*|imagine|introducing|meet|discover|say (?:hello|goodbye))\b[^.!\n]{0,90}(?:\?|\bintroducing\b)|^(?:introducing|imagine|discover|say (?:hello|goodbye))\b/i, /(?:^|[.!?,]\s+|\n)(?:(?:so|then|and|just|please)\s+)?(?:try|check out|grab|download|install|get)\s+(?:my|our)\b/i, /(?:^|[.!?]\s+|\n)now you can\b/i, /\b(?:excited|thrilled|happy|proud) to (?:announce|share|introduce)\b|\bgame.?changer\b/i]
/** The words of a draft that sound like an advert, or null. */
export const advert = post => { for (const r of ADVERT) { const m = r.exec(String(post ?? '').trim()); if (m) return m[0].trim() } return null }
// What a card calls the place and not the product: "the market page", "source code".
const PLACE = /^(?:(?:the|public|plugin|orca|github|market(?:place)?|source|code|web|home|front|listing|store|app|download|release|project|repo(?:sitory)?|page|site|website|link)s?\s*)+$|(?:\u9801\u9762|\u9875\u9762|\u7db2\u9801|\u7f51\u9875|\u7a0b\u5f0f\u78bc|\u539f\u59cb\u78bc|\u4ee3\u78bc|\u4ee3\u7801|\u6e90\u7801|\u5c08\u6848|\u9879\u76ee|\u9023\u7d50|\u94fe\u63a5|\u4e0b\u8f09|\u4e0b\u8f7d)$/i
const repoIn = url => /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:\/releases(?:\/.*)?)?\/?$/.exec(url ?? '')?.[1] ?? null
/** "Tool: a new list" and "Tool: a fix" are of one product, when the same bot keeps both. */
const family = title => /^\s*([^\uff1a:]{2,40})[\uff1a:]/.exec(title ?? '')?.[1].trim().toLowerCase() ?? null
/** Private repository names that could not be mistaken for an everyday word. */
const telling = name => /[-_\d]/.test(name) && name.length >= 5 || name.length >= 8

export const posts = ({ o, dir, store = postStore(path.join(dir, 'auto-posts')), hub = github(), ai = asker(), local = localWords, open = isPublic, reach = isOpen, film = make, changed = () => {}, log = () => {}, now = Date.now, timers = globalThis }) => {
  const rechecks = new Set()
  let sifting = null, onceMore = false
  let timer = null, due = Infinity, looked = -Infinity, busy = null, stopped = false, mine = null, current = null, filming = null
  const settings = () => ({ ...DEFAULTS, ...store.memo.get().settings })
  /** The day being counted and what was asked in it. Only a later day starts at nothing: a clock turned back goes
   *  on with the same count. One that had run far ahead keeps its count too, but not its day, or it would wait for years. */
  const today = (m = store.memo.get()) => {
    const is = dayOf(now()), had = m.today
    return !Number.isInteger(had?.day) || is > had.day ? { day: is, asked: 0, films: 0 } : { day: had.day - is > AHEAD ? is : had.day, asked: had.asked, films: had.films ?? 0 }
  }
  const spent = m => today(m).asked
  /** Counted on disk before it is asked, and given back when the AI was never reached. */
  const count = (id, n) => {
    store.memo.set(m => { const t = today(m); return { today: { ...t, asked: Math.max(0, t.asked + n) } } })
    if (id) store.update(id, t => ({ ...t, asks: Math.max(0, (t.asks ?? 0) + n) }))
  }
  const left = id => ASKS - (store.get(id)?.asks ?? 0)
  const names = () => Object.fromEntries((store.memo.get().bots ?? []).map(b => [b.id, b.name]))
  /** How long the AI may still be asked by the user's hours. */
  const hoursLeft = () => { const r = store.rules.get(); return r.bad ? 0 : openFor(r.rules.hours, now()) }
  /** The only way to the AI: every question about anything passes here, with all the words that go along. `list`: the rules the thing was held against when all
   *  of it was read. When they are others by now, or the words hold one of them (a page the notes lead to may), nothing is sent. The task is read again before
   *  every question, for a comment may have come since; so are those `along`, whose words go with it: without one of them it has to begin anew.
   *  `mine`: the thing is counted. `still`: throws when nobody waits for the answer any more. */
  const tell = async (thing, list, { mine = false, along = [], still = () => {} }, job, system, material, pictures) => {
    still()
    const was = store.rules.get(); if (was.bad) throw new Halt('rules')
    const held = await fresh(store.get(thing.id) ?? thing, was); if (held) throw new Excluded(held)
    if ((await cleared(along, was, fresh)).length < along.length) throw new Halt('changed')
    still()
    if (spent() >= HARD) throw new Error(`asked ${HARD} times today`)
    const r = store.rules.get(), t = store.get(thing.id)
    if (r.bad) throw new Halt('rules')
    if (r.id !== list || t?.state === 'excluded') throw new Halt('changed')
    if (openFor(r.rules.hours, now()) < LAST) throw new Halt('hours')
    const word = wordIn(material, r.rules.words), rule = known(t ?? thing, r.rules, names()) ?? (word && { by: 'word', what: word, where: 'pages' })
    if (rule) throw new Excluded(rule)
    count(mine ? thing.id : null, 1)
    try { return await ai.ask(system, material, MODELS[job], ...pictures ? [pictures] : []) } catch (e) { if (e instanceof EngineError && e.why !== 'error') count(mine ? thing.id : null, -1); throw e }
  }
  const asking = (id, run, list, along) => (job, system, material) => tell({ id }, list, { mine: true, along, still: () => {
    if (!settings().on || store.get(id)?.run !== run) throw new Error('stopped')
    if (left(id) < 1) throw new Error(`asked ${ASKS} times about one thing`)
  } }, job, system, material)
  /** Which rule holds a thing back, after reading all there is of it; null when none does. What cannot be read is held back too, and looked at again.
   *  A post that tells several things together is held back with any of them. */
  const ruleOf = async (thing, r, more = []) => {
    const own = await ruleOfOne(thing, r, more); if (own) return own
    for (const id of thing.with ?? []) { const t = store.get(id), rule = t && await ruleOfOne(t, r); if (rule) return rule.by === 'unread' ? rule : { by: 'with', what: t.n ? `#${t.n}` : t.tag ?? t.id, where: null } }
    return null
  }
  /** The same for something that was read before. The notes of a release stay as they are, and GitHub is not asked for them again and again. */
  const fresh = (t, r) => t.kind === 'card' ? ruleOf(t, r) : known(t, r.rules, names())
  const ruleOfOne = async (thing, r, more = []) => {
    const at = known(thing, r.rules, names(), more)
    if (at || !r.rules.words.length && !r.rules.bots.length) return at
    try {
      if (thing.kind === 'card') return cardRule(await allOf(o, thing.n), r.rules)
      if (!r.rules.words.length) return null
      const x = await hub.read(`repos/${thing.repo}/releases/tags/${encodeURIComponent(thing.tag)}`), what = wordIn(`${thing.repo}\n${x.name}\n${x.body}`, r.rules.words)
      return what ? { by: 'word', what, where: 'notes' } : null
    } catch (e) { log(`posts: ${e.message}`); return { by: 'unread', what: null, where: null } }
  }
  /** Writes down what the rules say of a thing: put away as it is, or given back as it was. */
  const ruled = (id, rule, list) => {
    const is = store.get(id); if (is && (is.ruled ?? '') === list && JSON.stringify(is.rule ?? null) === JSON.stringify(rule) && (rule ? !HELD.includes(is.state) : is.state !== 'excluded')) return // nothing new
    store.update(id, t => {
      if (rule && HELD.includes(t.state)) return { ...t, state: 'excluded', was: t.state, rule, ruled: list, run: null }
      if (rule || t.state !== 'excluded') return { ...t, rule, ruled: list }
      const { was, ...x } = t
      return { ...x, state: was ?? 'pending', rule: null, ruled: list, ...(was ?? 'pending') === 'pending' ? { tries: 0, asks: 0, next: null, found: now() } : {} }
    })
    if (rule && filming?.id === id) filming.stop.abort()
    changed()
  }
  /** Held against the rules there are now, by reading it, and it passed. Only such a thing may be spoken of to the AI beside another one. */
  const passed = t => { const r = store.rules.get(); return !r.bad && t.state !== 'excluded' && !t.rule && (t.ruled ?? '') === r.id && !known(t, r.rules, names()) }
  /** Not held against the list as it is now. */
  const stale = (t, r) => (t.ruled ?? '') !== r.id || ['unread', 'with'].includes(t.rule?.by) || (t.rule?.by === 'card') !== r.rules.cards.includes(ruleKey(t))
  /** Has to be read before it is used: also a draft that could be opened in X, for its task may have got a comment since, or lost one. */
  const unsure = (t, r) => stale(t, r) || (['ready', 'opened'].includes(t.state) || t.state === 'excluded' && !!t.post) && (t.kind === 'card' && !!r.id || !!t.with?.length)
  /** Everything that may still be used is held against the list: all of it after the list changed, and the drafts every time. */
  const sift = () => sifting ? (onceMore = true, sifting) : sifting = (async () => {
    await null // `sifting` is set before anything below can clear it
    try {
      do {
        onceMore = false
        const r = store.rules.get(); if (r.bad) return
        const used = t => t.state === 'excluded' || HELD.includes(t.state) || t.story && now() - t.found < TOLD || t.state === 'skip' && t.small && now() - t.at < WEEK
        for (const t of store.all()) {
          if (stopped || onceMore) break
          if (used(t) && unsure(t, r)) { const rule = await ruleOf(t, r, wordsOf(t)); if (!stopped && store.rules.get().id === r.id) ruled(t.id, rule, r.id) }
        }
      } while (onceMore && !stopped)
    } catch (e) { log(`posts: ${e.message}`) } finally { sifting = null }
  })()
  /** What the AI wrote about it earlier. */
  const wordsOf = t => [['draft', t.post], ['draft', t.reply]]
  /** What can be told at once is not left for later: the page shows it with the user's next look. */
  const quick = () => { const r = store.rules.get(); if (!r.bad) for (const t of store.all()) if (HELD.includes(t.state)) { const rule = known(t, r.rules, names(), wordsOf(t)); if (rule) ruled(t.id, rule, r.id) } }
  const engine = () => { const e = store.memo.get().engine; if (store.rules.get().bad) return { ok: false, why: 'rules' }; if (hoursLeft() < WORDS) return { ok: false, why: 'hours' }; if (!ai.able()) return { ok: false, why: 'missing' }; return e && e.why !== 'missing' && e.until > now() ? { ok: false, why: e.why } : spent() + ASKS > PER_DAY ? { ok: false, why: 'today' } : { ok: true, why: null } }
  /** Names of private projects, but for the ones the user allowed. */
  const hidden = () => { const m = store.memo.get(), ok = new Set(settings().allow.map(w => w.toLowerCase())); return [...(m.repos ?? []).filter(r => r.private !== false).map(r => r.repo.split('/')[1]), ...m.names ?? []].filter(w => !ok.has(w.toLowerCase())) }
  const safe = async post => { mine ??= local(); const r = store.rules.get(), left = r.bad ? null : wordIn(post, r.rules.words); return [...left ? [{ by: 'rule', what: 'left_out', found: left }] : [], ...(await leaks(post, [...settings().words, ...mine, ...hidden().filter(telling)], open)).map(x => ({ by: 'rule', ...x }))] }
  /** Both checks. A second check that gave no clear answer is not a pass. */
  const check = async (post, ask) => {
    const bad = await safe(post)
    if (bad.length) return bad // what the first check found does not go to the AI
    const few = hidden().filter(w => !telling(w) && !wordIn(w, store.rules.get().rules?.words ?? [])) // what the user leaves out was looked for above and is not named to the AI; short everyday words: only somebody who reads the post can tell
    const r = await ask('guard', guard, `POST:\n${post}${few.length ? `\n\nPRIVATE PROJECTS: ${few.join(', ')}` : ''}`)
    if (typeof r?.block !== 'boolean') throw new Error('the check gave no clear answer')
    return r.block ? (Array.isArray(r.found) && r.found.length ? r.found : ['']).map(f => ({ by: 'ai', what: 'private', found: String(f).slice(0, 80) })) : []
  }

  /** The first of the two checks: whether it may be queued at all. */
  const queued = async x => { if (store.get(x.id)) return; const r = store.rules.get(); if (r.bad) throw new Error('the list of what to leave out cannot be read'); const rule = await ruleOf(x, r); store.add({ ...x, state: rule ? 'excluded' : 'pending', tries: 0, ...rule ? { was: 'pending', rule } : {}, ruled: r.id }) }
  const look = async () => {
    if (store.memo.get().today && today().day < store.memo.get().today.day) store.memo.set(m => ({ today: today(m) }))
    const t = now(), m = store.memo.get().since ? store.memo.get() : store.memo.set(m => ({ since: m.since ?? t })), found = []
    let bad = null
    try {
      const { news, stages, bots } = await cardNews(o, m, t)
      if (JSON.stringify(bots) !== JSON.stringify(m.bots)) store.memo.set({ bots })
      found.push(...news)
      for (const x of news) await queued(x)
      store.memo.set(m => ({ stages: { ...m.stages, ...stages }, cardsAt: t })) // only after the news is on disk
    } catch (e) { bad = e }
    if (t - (m.huntedAt ?? 0) >= HUNT) {
      try {
        const s = settings(), { repos, names } = await repoList(o, hub, m.repos)
        // What a repository released before it was opened in Orca, or before it was turned on, is not news.
        for (const r of repos) r.from = m.repos?.find(k => k.repo === r.repo)?.from ?? (m.repos ? t : m.since)
        store.memo.set({ repos, names })
        for (const r of repos) if (s.repos[r.repo] ?? r.own) try { for (const x of await releaseNews(hub, r.repo, r.from, t)) await queued(x) } catch (e) { bad = e }
      } catch (e) { bad = e }
      store.memo.set({ huntedAt: t }) // after a failure too: GitHub answers a stranger 60 times an hour
    }
    if (bad) log(`posts: ${bad.message}`)
  }

  const told = id => store.all().filter(t => t.id !== id && WROTE.includes(t.state) && passed(t) && t.story && now() - t.found < TOLD)
  const read = thing => { if (thing.kind === 'card') return cardStory(o, thing); const r = store.memo.get().repos?.find(r => r.repo === thing.repo); return releaseStory(hub, thing, r?.private, r?.own) }
  /** What was too small for a post in the same project this week, and is not in one yet. */
  const smalls = thing => !thing.project ? [] : store.all().filter(t => t.id !== thing.id && t.project === thing.project && passed(t) && t.state === 'skip' && t.why === 'small' && t.small && now() - t.at < WEEK).sort((a, b) => b.at - a.at).slice(0, MOST)
  /** What the writer needs to know about them. The words that were found in their notes come first: the rest may be cut. */
  const together = async l => (await Promise.all(l.map(async t => { let text = ''; try { text = (await read(t)).text.slice(0, 5e3) } catch {} return `\n\nANOTHER SMALL THING OF THE SAME PROJECT, TOLD IN THE SAME POST: ${t.title}\n${t.does}\n${text}` }))).join('')
  /** A public project of the user's own: GitHub says that the user may write to it, or the page beside it is of the same owner and name. Whatever cannot be read is not. */
  const isMine = async (repo, beside = []) => {
    try {
      if (!await open(repo) || (await safe(repo)).length) return false
      if (beside.some(x => !repoIn(x.url) && new URL(x.url).pathname.toLowerCase().replace(/\/$/, '').endsWith(`/${repo.toLowerCase()}`))) return true
      const g = await hub.read(`repos/${repo}`); return g.private === false && g.permissions?.push === true
    } catch { return false }
  }
  /** Where the product's own public page is: the project the card names beside the first address, or the one an earlier card of the same product had.
   *  That card is read again first, however old it is: it may have been left out since. `from`: that card. */
  const homeOf = async (thing, src, r) => {
    for (const x of src.made ?? []) { const r = repoIn(x.url); if (r && await isMine(r, src.made)) return { repo: r, link: null } }
    const f = !src.made?.length && !src.pulls?.length && family(thing.title), had = f ? store.all().filter(t => t.id !== thing.id && t.project === thing.project && family(t.title) === f && t.site?.home && passed(t)).sort((a, b) => b.at - a.at) : []
    let t = null; for (const x of had) if ((await cleared([x], r, fresh)).length) { t = x; break }
    return t && await isMine(t.site.home, [{ url: t.site.link }]) ? { repo: t.site.home, link: t.site.link && await reach(t.site.link) ? t.site.link : `https://github.com/${t.site.home}`, from: t } : null
  }
  /** What the card says was made: the first with an address a stranger can open and nothing private in it. */
  const product = async src => { for (const [k, x] of (src.made ?? []).entries()) if ((!k || !repoIn(x.url) || await isMine(repoIn(x.url), src.made)) && !(await safe(`${x.name ?? ''} ${x.url}`)).length && await reach(x.url)) return x; return null }
  /** A name the post can be held to: not a whole sentence, and in letters the post is written in. */
  const nameFor = (name, language) => name && [...name].length <= 40 && (!/[^\x00-\u024f]/.test(name) || /[^\x00-\u024f]|chinese|japanese|korean/i.test(language)) ? name : null
  /** The name the notes themselves give the product, for a card that does not say what was made. The AI points at it; it counts only when it stands there
   *  letter by letter, is a name, and may be public. */
  const calledIn = async (said, src, s) => {
    const name = typeof said === 'string' ? said.trim() : ''
    return name && !/\n/.test(name) && !isKind(name) && stands(src.text, name) && nameFor(name, s.language) && !hidden().some(w => w.toLowerCase() === name.toLowerCase()) && !(await safe(name)).length ? name : null
  }
  /** Where people can see the change themselves: the release, or what a card says was made, or else the one public pull request it names. */
  const web = async (thing, src, made = null, home = null) => {
    if (thing.kind === 'release') return store.memo.get().repos?.find(r => r.repo === thing.repo)?.private === false && await open(thing.repo) ? { repo: thing.repo, ref: null, link: `https://github.com/${thing.repo}/releases/tag/${encodeURIComponent(thing.tag)}` } : null
    const [p, other] = src.pulls ?? []
    const change = p && !other && await open(p.repo) ? { ...p, link: `https://github.com/${p.repo}/pull/${p.ref}` } : null
    const [, its = null, tag = null] = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:\/releases\/tag\/([^/?#]+))?\/?$/.exec(made?.url ?? '') ?? []
    const own = home && { home: home.repo }
    return made ? { repo: its ?? home?.repo ?? null, ref: null, ...change, link: made.url, tag: tag && decodeURIComponent(tag), name: PLACE.test(made.name ?? '') ? null : made.name ?? null, ...own } : change ? { ...change, ...own } : home ? { repo: home.repo, ref: null, link: home.link, tag: null, name: null, ...own } : null
  }
  /** Those of them that no rule holds back, each read again: a comment may have come since. */
  const cleared = async (l, r, read = ruleOf) => { const out = []; for (const t of l) { const rule = await read(t, r); if (rule) ruled(t.id, rule, r.id); else out.push(t) } return out }
  const compose = async (thing, put, r) => {
    let called = thing.called ?? null; const save = x => put({ ...x, called }) // kept with it: written again, nobody is asked for the name
    const s = settings(), src = await read(thing), few = thing.asked ? [] : await cleared(smalls(thing), r), before = thing.asked ? [] : await cleared(told(thing.id), r, fresh)
    const along = [...few, ...before], ask = asking(thing.id, thing.run, r.id, along)
    // One that had a draft and does not get another stays before the user with the reason, until the user puts it away.
    const putBy = why => thing.anew ? { state: 'maybe', why, post: null, reply: null, media: null } : { state: 'skip', why }
    if (src.hasPost && !thing.asked) return save(putBy('has_post'))
    const material = `${src.text}\n\nALREADY TOLD:\n${JSON.stringify(before.map(t => ({ id: t.id, story: t.story })))}${few.length ? `\n\nSMALL THINGS NOT TOLD YET:\n${JSON.stringify(few.map(t => ({ id: t.id, what: t.small })))}` : ''}\n\nLANGUAGE: ${s.language}`
    let v = thing.asked ? thing : await ask('judge', judge, material), refs = thing.refs ?? [], more = await pages(hub, thing, refs)
    if (!thing.asked) {
      // Only names in the notes: read those changes' own pages before saying anything about them.
      const named = (Array.isArray(v.look) ? v.look : []).map(Number).filter(n => new RegExp(`[#/]${n}(?!\\d)`).test(src.text)).slice(0, 3)
      if (v.write !== true && !v.same && named.length && thing.kind === 'release') { more = await pages(hub, thing, refs = named); v = await ask('judge', judge, `${material}${more}`) }
      if (v.same) return save({ ...putBy('same'), reason: v.why ?? null })
    }
    const home = thing.kind === 'card' ? await homeOf(thing, src, r) : null, front = home && await frontPage(hub, home.repo)
    if (home?.from && !along.some(t => t.id === home.from.id)) along.push(home.from) // its address goes with every question from here on
    if (thing.kind === 'card' && !thing.asked) called = await calledIn(v.product, src, s)
    if (front?.name) called = await calledIn(front.name, { text: front.name }, s) ?? called // the product's own page knows best what it is called
    const ids = Array.isArray(v.with) ? v.with : [], group = thing.asked ? await cleared(store.all().filter(t => ids.includes(t.id) && t.state !== 'excluded'), r) : few.filter(t => ids.includes(t.id)) // written again: they are marked as told by now
    // Too small, and it stays so with only one other. What it does is kept: a third may make a post of them.
    if (!thing.asked && (v.write !== true || !v.story || ids.length && group.length < 2)) return save({ ...putBy('small'), reason: v.why ?? null, ...typeof v.small === 'string' && has(src.text, v.does) ? { small: v.small.slice(0, 300), does: v.does.slice(0, 500) } : {} })
    if (thing.asked) along.push(...group)
    more += await together(group)
    const made = thing.kind === 'card' ? await product(src) : null, site = await web(thing, src, made, home), name = nameFor(made && site.name, s.language), own = name ? null : called
    if (front) more += `\n\nTHE PRODUCT'S OWN PUBLIC PAGE (what it is, whom it helps, what people can already get; none of it is news by itself):\n${front.text}`
    if (site?.ref) more += await pages(hub, thing, [site.ref], site.repo)
    // Before it is written it is not known whom it will name, so room is kept for all that may be there.
    const lines = s.accounts, whom = [...new Set([...accounts(thing, `${v.story} ${src.text}`, lines, src.orca), ...lines.map(accountOf).filter(a => a && !a.name).map(a => a.at)])].slice(0, 3)
    const room = roomFor(site?.link, whom)
    const ref = Number(v.ref) || refOf(src.text, v.does) || null, also = (Array.isArray(v.also) ? v.also : []).slice(0, 5).map(String)
    let story = String(v.story)
    if (ref && !refs.includes(ref)) { refs = [...refs, ref]; more += await pages(hub, thing, [ref]) }
    const all = `${src.text}${more}`, unwanted = (thing.blocked ?? []).map(b => b.found).filter(w => w && !wordIn(w, r.rules.words)), avoid = unwanted.length ? `\n\nDO NOT MENTION: ${unwanted.join(', ')}` : ''
    const brief = `${name || own ? `PRODUCT NAME: ${name || own}${name || own ? ' (it has to stand in the post, letter by letter)' : ''}\n` : ''}STORY (a summary of what to write about; it is not a source, never copy it into "from"): ${story}${group.length ? '\nSEVERAL SMALL THINGS TOLD TOGETHER: judge and tell them as one' : ''}${avoid}`
    // Without its subjects, or the name its notes give it, it is sent back once like anything else, but a good post is not thrown away over them.
    const amiss = d => faults(d, all, thing.kind === 'card', roomFor(site?.link, whom, 0, d.topics), name), wrong = d => amiss(d) ?? (own && !stands(d.post, own) ? `IT DID NOT NAME THE PRODUCT. WRITE "${own}" IN IT, LETTER BY LETTER, AND NOT ONLY WHAT KIND OF THING IT IS` : null) ?? (advert(d.post) ? `IT SOUNDS LIKE AN ADVERT: "${advert(d.post)}". TELL WHAT HAPPENED TO SOMEBODY INSTEAD` : null) ?? (enough(d.topics) ? null : 'IT NEEDED 3 SUBJECTS IN "topics"')
    let d = await ask('write', writer(s.language, room), `${brief}\n\nMATERIAL:\n${all}`), e
    // Somebody else reads the draft next to the material: is it big enough, and does the material say so?
    for (let i = 0; i < 2 && (!e || wrong(d)) && left(thing.id) > 1; i++) { // one question is kept for the last check
      e = await ask('edit', editor(s.language, room), `${thing.asked ? 'THE DEVELOPER ASKED FOR THIS POST\n\n' : ''}${brief}${also.length && !thing.asked ? `\n\nOTHER CANDIDATES: ${also.join('; ')}` : ''}\n\nDRAFT:\n${d.post ?? ''}${wrong(d) ? `\n\nALREADY FOUND WRONG: ${wrong(d)}` : ''}\n\nMATERIAL:\n${thing.asked ? src.text : material}${more}`)
      if (e.same && !thing.asked) return save({ ...putBy('same'), reason: e.why ?? null })
      if (!thing.asked && e.write === true && typeof e.story === 'string' && e.story.trim()) story = e.story.trim()
      // Its own words for what the change does, or those of the first question: one of them is really in the notes.
      if (e.write !== true || !has(all, e.does) && (story !== v.story || !has(src.text, v.does))) return save({ state: 'maybe', why: 'unsure', story, ref, refs, with: group.map(t => t.id), trouble: thing.asked ? !!thing.trouble : v.kind === 'trouble', reason: e.why ?? null })
      d = e
    }
    if (!e || amiss(d)) throw new Error(`the post was not usable: ${amiss(d)?.toLowerCase() ?? 'nobody read it'}`)
    const post = finish(d.post, { link: site?.link, ats: accounts(thing, d.post, lines, src.orca), topics: d.topics })
    const blocked = await check(post, ask), line = x => typeof x === 'string' ? x.slice(0, 200) : null
    save({ state: blocked.length ? 'blocked' : 'ready', story, ref, refs, with: group.map(t => t.id), from: d.from, trouble: thing.asked ? !!thing.trouble : v.kind === 'trouble', post, reply: null, tagged: true, checked: blocked.length ? null : mark(post), blocked, problem: line(d.problem), people: line(d.people), now: line(d.now), early: thing.kind === 'card' && !has(all, d.out) ? line(d.early) : null, also, ready: now(), site, demo: !!src.demo, media: s.media ? { state: 'waiting', tries: 0 } : null })
    if (store.get(thing.id)?.post === post) for (const t of group) store.update(t.id, t => t.why === 'small' ? { ...t, why: 'same', reason: null } : null)
  }

  const write = async () => {
    const waiting = () => store.all().filter(t => t.state === 'pending' && !(t.next > now())).sort((a, b) => a.at - b.at)
    if (!waiting().length || !engine().ok) return
    const lock = store.hold()
    if (!lock) return
    try {
      for (let thing; !stopped && settings().on && lock.mine() && engine().ok && (thing = waiting()[0]);) {
        const run = randomUUID(), save = x => { if (lock.mine() && !stopped) store.update(thing.id, t => t.run === run && t.state === 'pending' ? { ...t, ...x, run: null } : null); changed() }
        const same = thing.kind === 'card' ? store.all().filter(t => t.n === thing.n && t.id !== thing.id) : []
        // Counted before the AI is asked, so that something that crashes the writer is not tried for ever.
        const t = store.update(thing.id, t => t.state === 'pending' ? { ...t, run, tries: t.tries + 1 } : null)
        if (t?.run !== run) continue
        if (!t.anew && same.some(x => WROTE.includes(x.state))) { save({ state: 'skip', why: 'same' }); continue }
        if (!t.asked) {
          if (same.some(x => x.state === 'pending' && x.at > t.at)) { save({ state: 'skip', why: 'newer' }); continue }
          if (t.stage !== undefined) { save({ state: 'skip', why: 'small' }); continue } // left by an older version, which also looked at stages
          if (!t.anew && (now() - t.found > OLD || now() - t.at > WEEK)) { save({ state: 'skip', why: 'old' }); continue }
        }
        if (t.tries > TRIES) { save({ state: 'failed', why: 'error' }); continue }
        // The second check, right before anything of it is sent: all of it is read anew, for it may have been queued by an older version, or been added to since.
        const r = store.rules.get(), rule = r.bad ? null : await ruleOf(t, r)
        if (r.bad) { save({ tries: t.tries - 1 }); break }
        if (rule) { ruled(t.id, rule, r.id); continue }
        store.update(t.id, x => ({ ...x, rule: null, ruled: r.id }))
        changed()
        current = { id: t.id, run }
        try { await compose(t, save, r); if (store.memo.get().engine) store.memo.set({ engine: null }) } catch (e) {
          log(`posts: ${e.message}`)
          if (e instanceof Excluded) { ruled(t.id, e.rule, r.id); continue }
          if (e instanceof Halt) { save({ tries: t.tries - 1, asks: 0 }); if (e.halt === 'changed') void sift(); break } // the hours are over, or the list is another: it waits
          if (!settings().on) { save({ tries: t.tries - 1 }); break } // turned off meanwhile: it waits, and nothing more is asked
          if (e instanceof EngineError && e.why !== 'error') { // not this post's fault: it waits, and nothing else is tried
            save({ tries: t.tries - 1 }); store.memo.set({ engine: { why: e.why, until: now() + REST } }); changed(); break
          }
          save(t.tries >= TRIES || left(t.id) < 1 ? t.anew && t.post && t.checked === mark(whole(t)) ? { state: 'ready', why: 'error' } : { state: 'failed', why: 'error' } : { next: now() + t.tries * MIN })
        }
      }
    } finally { current = null; lock.free() }
  }

  // Each film is made in a folder of its own, named by its post, so an earlier one is untouched until the new one is there and written down.
  const films = path.join(dir, 'auto-posts', 'media'), nameOf = id => mark(id).slice(0, 20), folderOf = (id, run) => path.join(films, `${nameOf(id)}-${run.slice(0, 8)}`)
  const its = (id, f) => { const [d, name, ...more] = path.relative(films, f).split(path.sep); return !more.length && !!name && name !== '..' && /^[0-9a-f]{20}(?:-[0-9a-f]{8})?$/.test(d) && d.slice(0, 20) === nameOf(id) }
  const homes = () => { try { return fs.readdirSync(films).filter(d => /^[0-9a-f]{20}(?:-[0-9a-f]{8})?$/.test(d)) } catch { return [] } }
  /** What a film that was cut off left behind, and what a newer one took the place of. Only by whoever holds the lock, and only of posts that are known. */
  const sweep = () => { const all = store.all(), known = new Set(all.map(t => nameOf(t.id))), used = new Set(all.flatMap(t => [t.media, t.media?.had]).flatMap(m => [m?.file, m?.cover, m?.keys, ...(m?.tracks ?? []).map(x => x.file)]).filter(Boolean).map(f => path.basename(path.dirname(f)))); for (const d of homes()) if (known.has(d.slice(0, 20)) && !used.has(d)) fs.rmSync(path.join(films, d), { recursive: true, force: true }) }
  /** A film belongs to the words it was made for: each line on it stands in the post as it is now. Any other is not shown and not handed out. */
  const suits = (m, post) => m?.state === 'ready' && typeof post === 'string' && (m.says ?? []).every(s => inPost(post, s))
  /** The film or picture of a post that the user may use now: the newest, or the earlier one while, or because, there is no newer. */
  const good = t => suits(t.media, t.post) ? t.media : suits(t.media?.had, t.post) ? t.media.had : null
  const bareOf = m => { if (!m) return null; const { had, redo, ...x } = m; return x }
  /** What becomes of a post's film once a try has ended with `m`. A good earlier one stays unless there is a new film; then the user is told how it went. */
  const ended = (x, m) => { const had = x.media?.had ?? null; if (m.state === 'waiting') return { ...m, had, asked: x.media?.asked }; if (!had || m.state === 'ready' && !(m.kind === 'picture' && had.kind === 'video' && suits(had, x.post))) return m; return suits(had, x.post) ? { ...had, redo: { why: m.why ?? null, detail: m.detail ?? null, issues: m.issues ?? [] } } : { ...m, had } }
  const FILMED = ['ready', 'opened'] // the user may have opened X while it was being made: it still comes, and lies here until the user fetches it
  /** Begun today for this post, however it ended: also when it was cut off, so that one that brings the plugin down is not begun for ever. */
  const begun = t => t.filmed?.day === today().day ? t.filmed.n : 0
  /** A film that was cut off did not break: that try is not counted against it. After too many times it is. Gives the day it was begun on. */
  const halted = (id, run) => {
    let day = null
    store.update(id, x => { if (x.media?.run !== run || x.media.state !== 'making') return null; const stops = (x.media.stops ?? 0) + 1, free = stops <= STOPS; day = x.media.day; return { ...x, media: { state: 'waiting', tries: Math.max(0, x.media.tries - (free ? 1 : 0)), stops, had: x.media.had ?? null, asked: x.media.asked } } })
    return day
  }
  /** Only a film that is there takes one of the day's places. */
  const giveBack = day => store.memo.set(m => { const d = today(m); return d.day === day ? { today: { ...d, films: Math.max(0, d.films - 1) } } : {} })
  let swept = false
  /** One film at a time, for a post whose words are ready. */
  const shoot = async () => {
    const next = () => store.all().filter(t => FILMED.includes(t.state) && !t.rule && ['waiting', 'making'].includes(t.media?.state) && begun(t) < PER_POST).sort((a, b) => a.ready - b.ready)[0]
    const wanted = () => settings().on && settings().media && next() && engine().ok && hoursLeft() >= FILMING
    if (stopped || swept && !wanted()) return
    const lock = store.hold()
    if (!lock) return
    try {
      swept = true; sweep()
      // Nobody else holds the lock, so one that is still being made was left by a worker that is gone.
      for (const t of store.all()) if (t.media?.state === 'making') { const day = halted(t.id, t.media.run); if (day !== null) giveBack(day) }
      if (!wanted()) return
      for (let t; !stopped && settings().on && settings().media && lock.mine() && engine().ok && hoursLeft() >= FILMING && (t = next());) {
        const r = store.rules.get(), rule = r.bad ? null : await ruleOf(t, r, wordsOf(t)); let barred = null
        if (r.bad) return
        if (rule) { ruled(t.id, rule, r.id); continue }
        if (t.media.tries >= FILM_TRIES) { store.update(t.id, x => x.media?.tries >= FILM_TRIES && FILMED.includes(x.state) ? { ...x, media: ended(x, { ...bareOf(x.media), state: 'none', why: x.media.stops > STOPS ? 'stopped' : 'failed', run: null }) } : null); changed(); continue }
        if (today().films >= FILMS) return // the words are ready all the same; this one is made tomorrow
        const run = randomUUID(), stop = new AbortController(), day = today().day, theirs = x => x.media?.run === run && x.post === t.post, here = x => theirs(x) && FILMED.includes(x.state)
        // Counted on disk before it begins, so that something that crashes it is not tried for ever.
        store.memo.set(m => { const d = today(m); return { today: { ...d, films: d.films + 1 } } })
        const had = store.update(t.id, x => FILMED.includes(x.state) && x.post === t.post && x.checked === mark(whole(x)) ? { ...x, filmed: { day, n: begun(x) + 1 }, media: { state: 'making', tries: x.media.tries + 1, stops: x.media.stops ?? 0, day, run, had: x.media.had ?? null, asked: x.media.asked } } : null)
        if (had?.media?.run !== run) { giveBack(day); continue }
        let made = false
        // What the user looked at before was another film: when the user had opened X already, the user is asked again, and the user picks the music anew.
        const save = m => { if (lock.mine()) { store.update(t.id, x => { if (!theirs(x)) return null; const is = ended(x, { ...m, tries: m.tries ?? x.media.tries, stops: x.media.stops, run: null, at: now() }), other = x.media.had && is.state === 'ready' && !is.redo; made = m.state === 'ready' && m.kind === 'video'; return { ...x, media: is, ...other && x.state === 'opened' ? { state: 'ready' } : {} } }); sweep() } changed() }
        filming = { id: t.id, run, stop, step: null }; changed()
        const beat = timers.setInterval?.(() => { changed(); if (!hoursLeft()) stop.abort() }, ALIVE); beat?.unref?.()
        const along = [], still = () => { if (stop.signal.aborted || !settings().on || !settings().media || !here(store.get(t.id) ?? {})) { stop.abort(); throw new Error('stopped') } }
        const ask = async (job, system, material, pictures) => {
          // Whoever makes the film goes on after some mistakes. Not after this one.
          try { return await tell(t, r.id, { along, still }, job, system, material, pictures ?? []) } catch (e) { if (e instanceof Excluded || e instanceof Halt) { barred = e; stop.abort() } throw e }
        }
        try {
          const refs = [...new Set([...t.site?.ref ? [t.site.ref] : [], ...t.ref ? [t.ref] : [], ...t.refs ?? []])]
          const before = store.all().filter(x => x.id !== t.id && passed(x) && x.media?.state === 'ready' && x.media.kind === 'video').sort((a, b) => b.media.at - a.media.at)
          const last = async fits => { for (const x of before) if (fits(x) && (await cleared([x], r, fresh)).length) { along.push(x); return x.media } }
          const past = { style: (await last(() => true))?.style ?? null, keys: (await last(x => x.state === 'sent' && x.media.keys))?.keys ?? null }
          const is = await film({ thing: t, tag: t.site?.tag ?? t.tag ?? null, post: t.post, name: t.site?.name ?? (stands(t.post, t.called) ? t.called : null), unnamed: unnamed(t), repo: t.site?.repo ?? null, link: t.site?.link ?? null, refs, story: t.story, early: t.early ?? null, big: !t.trouble && !t.with?.length, past, music: settings().music || null, o, hub, known: open, ask, safe, barred: text => !!wordIn(text, r.rules.words), folder: folderOf(t.id, run), signal: stop.signal, step: s => { if (filming) filming.step = s; changed() }, log })
          if (barred) throw barred
          save(is)
        } catch (e) {
          log(`film: ${e.message}`)
          if (stop.signal.aborted) { if (lock.mine()) halted(t.id, run); if (barred instanceof Excluded) ruled(t.id, barred.rule, r.id); changed(); if (stopped || !settings().on || !settings().media) break; continue }
          if (e instanceof EngineError && e.why !== 'error') { save({ state: 'waiting', tries: t.media.tries }); store.update(t.id, x => x.filmed?.day === day ? { ...x, filmed: { day, n: x.filmed.n - 1 } } : null); store.memo.set({ engine: { why: e.why, until: now() + REST } }); changed(); break }
          save(t.media.tries + 1 >= FILM_TRIES ? { state: 'none', why: 'failed' } : { state: 'waiting' })
        } finally { timers.clearInterval?.(beat); filming = null; if (!made && lock.mine()) giveBack(day) }
      }
    } finally { lock.free() }
  }
  /** Drafts that an older version left. Orca's own account is put on the last line, once: that is a word of this plugin, so what was checked stays checked.
   *  Only of those the user has not taken to X yet: what the user may have posted already stays as the user posted it. */
  const mend = () => { for (const t of store.all()) if (['ready', 'blocked'].includes(t.state) && t.post && !t.tagged) store.update(t.id, x => { if (x.tagged || x.post !== t.post) return null; const post = tagged(x.post); return { ...x, post, tagged: true, checked: x.checked === mark(whole(x)) ? mark(whole({ ...x, post })) : x.checked } }) }
  let taking = null
  /** A film of the user's own, in parts, one after the other. It takes the place of what is there only when all of it has come, and nothing is made after that unless the user asks. */
  const own = ({ id, at, of, data } = {}) => {
    const t = typeof id === 'string' ? store.get(id) : null, file = path.join(films, 'yours.part'), stop = why => { taking = null; fs.rmSync(file, { force: true }); return no(why) }
    if (!t || !FILMED.includes(t.state)) return no(t ? 'state' : 'unknown')
    if (!Number.isInteger(at) || !Number.isInteger(of) || at < 0 || at >= of || typeof data !== 'string' || data.length > PIECE * 4 / 3 + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return no('film')
    if (at === 0) { fs.mkdirSync(films, { recursive: true, mode: 0o700 }); fs.rmSync(file, { force: true }); taking = { id, of, next: 0, size: 0 } }
    if (taking?.id !== id || taking.of !== of || taking.next !== at) return stop('film')
    const part = Buffer.from(data, 'base64'); taking.next++; taking.size += part.length
    if (taking.size > HEAVY) return stop('film_big')
    if (at === 0 && part.toString('latin1', 4, 8) !== 'ftyp') return stop('film')
    fs.appendFileSync(file, part, { mode: 0o600 })
    if (taking.next < of) return { ok: true, error: null }
    taking = null; if (filming?.id === id) filming.stop.abort()
    const dir = folderOf(id, randomUUID()), to = path.join(dir, 'your-video.mp4'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.renameSync(file, to)
    return move(FILMED, () => ({ state: 'ready', media: { state: 'ready', kind: 'video', own: true, file: to, cover: null, says: [], why: null, notes: [], issues: [], pick: null, at: now() } }))({ id })
  }
  /** Films of posts the user is done with go after a month. Only this plugin's own folder of that one post. */
  const tidy = () => { for (const t of store.all()) if (['sent', 'dropped'].includes(t.state) && t.media?.file && now() - (t.sentAt ?? t.at) > CLEAR) { for (const d of homes()) if (d.slice(0, 20) === nameOf(t.id)) fs.rmSync(path.join(films, d), { recursive: true, force: true }); store.update(t.id, x => ({ ...x, media: null })) } }

  const plan = wait => { if (stopped) return; const at = now() + wait; if (timer && due <= at) return; timers.clearTimeout(timer); due = at; timer = timers.setTimeout(() => { timer = null; due = Infinity; tick() }, wait); timer?.unref?.() }
  const tick = () => busy ??= (async () => {
    await null // `busy` is set before anything below can clear it
    try {
      const r = store.rules.get(); if (r.kept) store.rules.known()
      if (!r.bad && hoursLeft() >= LAST) for (const t of store.all()) if (t.state === 'checking') void recheck(t.id, t.post, whole(t)) // saved outside the hours
      if (!r.bad) await sift() // reads nothing while there are no drafts
      if (settings().on && !r.bad) { looked = now(); await look(); if (!stopped) await write(); if (!stopped) await shoot() }
      // Orca stops a plugin that says nothing for five minutes. One that has something to do when the hours begin has to be there then.
      if (!stopped && !hoursLeft() && store.all().some(t => t.state === 'checking' || settings().on && (t.state === 'pending' || FILMED.includes(t.state) && t.media?.state === 'waiting'))) changed()
    } catch (e) { log(`posts: ${e.message}`) } finally { busy = null; plan(EVERY) }
  })()

  /** Only what is really being made says so. The others wait, and say for what. */
  const filmOf = t => {
    const s = settings(), m = t.media ?? { state: 'none', why: s.media ? 'older' : 'off' }, wait = ['waiting', 'making'].includes(m.state) && filming?.id !== t.id, e = wait ? engine() : null, g = good(t)
    const state = wait ? s.media ? 'waiting' : 'none' : m.state === 'ready' && !g ? 'none' : m.state
    const why = m.state === 'ready' && !g ? 'other' : m.why ?? (!wait ? null : !s.media ? 'off' : !s.on ? 'paused' : e.why === 'rules' ? 'engine' : today().films >= FILMS || e.why === 'today' ? 'today' : hoursLeft() < FILMING ? 'hours' : begun(t) >= PER_POST ? 'tries' : e.ok ? null : 'engine'), step = filming?.id === t.id ? filming.step : null
    // While another one is made, or waits for that, the one that is there stays to be looked at.
    const x = g ?? m, again = g && g !== m ? { state, why, step } : null
    return { state: g ? 'ready' : state, kind: x.kind ?? null, why: g ? g.why ?? null : why, name: g?.file ? path.basename(g.file) : null, dots: !!x.dots, cover: !!g?.cover, at: x.at ?? null, step, people: x.people ?? 0, detail: x.detail ?? null, notes: x.notes ?? [], issues: x.issues ?? [], short: !!x.short, own: !!g?.own, again, redo: g?.redo ?? null, old: !g && !!(m.had || m.state === 'ready'), can: s.media && s.on && ['none', 'ready'].includes(m.state) && FILMED.includes(t.state), full: today().films >= FILMS, tired: begun(t) >= PER_POST, pick: g?.pick ?? null, ms: g?.ms ?? null, tracks: (g?.tracks ?? []).map(({ id, mood, title, by, license, source, credit, whole, ms }) => ({ id, mood, title, by, license, source, credit, whole, ms })) }
  }
  /** The line for the maker of the music the user picked. It stands below the post on X, and only words that leave room for it get a link. */
  const creditFor = t => { const m = good(t); return m?.tracks?.find(x => x.id === m.pick)?.credit ?? null }
  /** The name its notes give the product, when the words leave it out. */
  const unnamed = t => !t.site?.name && !!t.called && !stands(t.post, t.called)
  const show = t => ({
    id: t.id, kind: t.kind, n: t.n ?? null, repo: t.repo ?? null, tag: t.tag ?? null, title: t.title, at: t.at, ready: t.ready ?? null, state: t.state === 'pending' && t.run ? 'writing' : t.state, why: t.why ?? null, reason: t.reason ?? null,
    rule: t.rule ?? null, byYou: t.rule?.by === 'card',
    where: t.state === 'excluded' ? 'out' : YOURS.includes(t.state) ? 'you' : t.state === 'sent' ? 'done' : t.state === 'pending' ? 'busy' : t.state === 'maybe' && t.anew ? 'you' : 'more',
    post: t.state === 'excluded' ? null : t.post ?? null, reply: t.reply ?? null, length: t.post ? weigh(withCredit(t.post, creditFor(t))) : 0, credit: creditFor(t), story: t.story ?? null, problem: t.problem ?? null, people: t.people ?? null, now: t.now ?? null, also: t.also ?? [], blocked: t.state === 'blocked' ? t.blocked : [],
    // Only the very words that passed both checks get a link.
    link: ['ready', 'opened'].includes(t.state) && passed(t) && t.checked === mark(whole(t)) && fits(t.post, creditFor(t)) ? linkFor(withCredit(t.post, creditFor(t))) : null, sentAt: t.sentAt ?? null, unnamed: t.post && EDITS.includes(t.state) && unnamed(t) ? t.called : null, advert: t.post && EDITS.includes(t.state) ? advert(t.post) : null,
    media: t.media || FILMED.includes(t.state) ? filmOf(t) : null
  })
  const list = () => {
    const r = store.rules.get(), x = r.rules ?? null, rules = { detail: r.detail ?? null, file: r.file ?? null, words: x?.words ?? [], cards: x?.cards ?? [], bots: x?.bots ?? [], hours: x?.hours ?? null, open: hoursLeft() > 0, soon: hoursLeft() > 0 && hoursLeft() < WORDS }
    try {
      const every = store.all().sort((a, b) => b.at - a.at), all = every.filter(t => t.state !== 'excluded'), s = settings(), m = store.memo.get(), is = b => x?.bots.some(w => [b.id, b.name].some(n => fold(n) === fold(w)))
      rules.known = (m.bots ?? []).map(b => ({ ...b, out: !!is(b) })); rules.strangers = m.bots ? rules.bots.filter(w => !m.bots.some(b => [b.id, b.name].some(n => fold(n) === fold(w)))) : []; rules.first = !m.since
      // Two a week is plenty for whoever reads them. A third is written, with a day to wait for.
      const out = all.filter(t => ['opened', 'sent'].includes(t.state)).map(t => t.sentAt ?? t.openedAt).filter(at => now() - at < WEEK).sort((a, b) => b - a)
      const later = out.length >= PER_WEEK ? out[PER_WEEK - 1] + WEEK : null
      const seen = [...all.filter(t => t.state === 'dropped').sort((a, b) => (b.droppedAt ?? b.at) - (a.droppedAt ?? a.at)).slice(0, SEEN), ...all.filter(t => t.state === 'skip').slice(0, SEEN)].sort((a, b) => b.at - a.at)
      return { ...s, rules, repos: (m.repos ?? []).map(r => ({ repo: r.repo, own: r.own, watch: s.repos[r.repo] ?? r.own })), limit: LIMIT, today: { asked: spent(m), limit: PER_DAY }, engine: engine(), error: null, items: [...all.filter(t => !seen.includes(t) && !['skip', 'dropped', 'lost'].includes(t.state)).slice(0, SHOWN), ...seen, ...every.filter(t => t.state === 'excluded')].map(t => ({ ...show(t), later: t.state === 'ready' && !t.trouble ? later : null })) }
    } catch (e) { return { ...DEFAULTS, rules, repos: [], limit: LIMIT, today: { asked: 0, limit: PER_DAY }, engine: { ok: false, why: 'error' }, error: e.message, items: [] } }
  }
  const answer = r => { changed(); return { ok: true, error: null, ...r, posts: list() } }
  const move = (from, to) => ({ id } = {}) => {
    if (typeof id !== 'string') return no('unknown')
    let done = false
    const t = store.update(id, t => { if (!from.includes(t.state)) return null; done = true; return { ...t, ...to(t) } })
    return answer(done ? {} : no(t ? 'state' : 'unknown'))
  }

  /** The words on a film stand in the post. When the user changes them there, the film would say something else, so it is made again. */
  const remade = (t, post) => {
    const m = t.media; if (!m) return {}
    const had = m.state === 'ready' ? m : m.had ?? null
    if (suits(had, post) && !m.asked) return { media: had } // still true, or true again
    return { media: { state: 'waiting', tries: 0, had: bareOf(had), asked: m.state === 'ready' ? false : m.asked } }
  }
  const recheck = async (id, post, all = post) => {
    if (rechecks.has(id)) return
    rechecks.add(id)
    try { await rechecked(id, post, all) } finally { rechecks.delete(id) }
    const t = store.get(id); if (t?.state === 'checking' && whole(t) !== all) return recheck(id, t.post, whole(t)) // other words since
  }
  const rechecked = async (id, post, all) => {
    let x
    const r = store.rules.get(), t = store.get(id); if (r.bad || !t) return
    const rule = await ruleOf(t, r); if (rule) return ruled(id, rule, r.id)
    try { const blocked = await check(all, (...q) => tell(t, r.id, {}, ...q)); x = { state: blocked.length ? 'blocked' : 'ready', blocked, checked: blocked.length ? null : mark(all) } } catch (e) { log(`posts: ${e.message}`); if (e instanceof Halt) return; if (e instanceof Excluded) return ruled(id, e.rule, r.id); x = { state: 'blocked', checked: null, blocked: [{ by: 'ai', what: 'not_checked', found: '' }] } }
    store.update(id, t => t.state === 'checking' && whole(t) === all ? { ...t, ...x, ready: t.ready ?? now() } : null)
    changed(); if (store.get(id)?.media?.state === 'waiting') plan(NEAR)
  }

  // The disk may be full or read-only. The panel gets a code for that, not a crash.
  /** The one being written goes back to waiting, as if it had not been begun; an answer still on its way is thrown away. */
  const cut = () => filming?.stop.abort()
  const release = x => current && store.update(current.id, t => t.run === current.run ? { ...t, run: null, tries: t.tries - 1, ...x } : null)
  const sure = f => { const bad = e => { log(`posts: ${e.message}`); return no('disk') }; return x => { try { const r = f(x); return r instanceof Promise ? r.catch(bad) : r } catch (e) { return bad(e) } } }
  /** Goes on with a draft only when its task, read now, may still be used. Otherwise the page gets the list too, where it says why. */
  const usable = (x, go) => {
    const t = typeof x?.id === 'string' ? store.get(x.id) : null, r = store.rules.get(), then = () => { const is = t && store.get(t.id); return is && !passed(is) ? answer(no(is.rule?.by === 'unread' ? 'unread' : 'left_out')) : go(is) }
    return r.bad ? no('rules') : t && unsure(t, r) ? ruleOf(t, r, wordsOf(t)).then(rule => { ruled(t.id, rule, r.id); return then() }) : then()
  }
  const all = {
    list, tick,
    poke: () => plan(Math.max(NEAR, GAP - (now() - looked))),
    start: () => { try { tidy(); mend() } catch (e) { log(`posts: ${e.message}`) } try { for (const t of store.all()) if (t.state === 'checking' && hoursLeft() >= LAST) void recheck(t.id, t.post, whole(t)) } catch (e) { log(`posts: ${e.message}`) } plan(FIRST) },
    // Orca stops an idle worker. That is not a failed try: whoever starts next writes it.
    stop: () => { stopped = true; cut(); timers.clearTimeout(timer); try { release() } catch {} },
    /** Asked right before X is opened: whether it still may be. */
    check: x => usable(x, t => answer(t ? {} : no('unknown'))),
    opened: x => usable(x, () => move(['ready', 'opened'], () => ({ state: 'opened', openedAt: now() }))(x)),
    /** Never write about this one. It is put away as it is, in the middle of being written too, and nothing of it is deleted. */
    leave: ({ id } = {}) => { const t = typeof id === 'string' ? store.get(id) : null; if (!t) return no('unknown'); if (!store.rules.set(r => ({ ...r, cards: [...new Set([...r.cards, ruleKey(t)])] }))) return no('rules'); quick(); return answer({}) },
    /** Takes that back. A word or a bot on the list still holds. */
    take: async ({ id } = {}) => { const t = typeof id === 'string' ? store.get(id) : null; if (!t) return no('unknown'); if (!store.rules.set(r => ({ ...r, cards: r.cards.filter(c => c !== ruleKey(t)) }))) return no('rules'); const r = store.rules.get(); ruled(t.id, await ruleOf(t, r, wordsOf(t)), r.id); if (settings().on) plan(NEAR); return answer({}) },
    /** When the list cannot be read: a new one without its words and bots, but with every task it held back until now, and nothing is written before the user turns it on again. */
    anew: () => { store.rules.anew([...new Set(store.all().filter(t => t.state === 'excluded').map(ruleKey))]); cut(); quick(); return answer({}) },
    sent: move(['ready', 'opened'], () => ({ state: 'sent', sentAt: now() })),
    /** The music, picked by ear. What goes to X is another post and another film now: when the user had opened X already, the user is asked again. */
    pick: ({ id, track } = {}) => { const t = typeof id === 'string' ? store.get(id) : null, x = t && good(t)?.tracks?.find(x => x.id === track); return !x ? no('gone') : move(['ready', 'opened'], t => { const g = good(t), is = g && { ...g, pick: x.id, file: x.file }; return !g ? {} : { state: 'ready', media: g === t.media ? is : { ...t.media, had: is } } })({ id }) },
    /** Another film, because the user asks for it. It counts like any other, and what is there stays until the new one is good. */
    film: ({ id } = {}) => { const t = typeof id === 'string' ? store.get(id) : null; if (!t || !['none', 'ready'].includes(t.media?.state ?? 'none') || !settings().media) return no(t ? 'state' : 'unknown'); const r = move(FILMED, t => ({ media: { state: 'waiting', tries: 0, stops: 0, asked: true, had: t.media?.state === 'ready' ? bareOf(t.media) : t.media?.had ?? null } }))({ id }); if (r.ok) plan(0); return r },
    own,
    drop: move(['ready', 'opened', 'blocked', 'failed', 'maybe'], t => ({ state: 'dropped', from: t.state, droppedAt: now() })),
    /** Takes back `sent` or `dropped`. */
    back: move(['sent', 'dropped'], t => t.state === 'dropped' && t.rule ? { state: 'excluded', was: t.from ?? 'ready' } : { state: t.state === 'sent' ? 'opened' : t.from ?? 'ready', sentAt: null }),
    /** Without an id: try the AI again now, after signing in for instance. */
    again: input => { if (input?.id === undefined) { store.memo.set({ engine: null }); plan(0); return answer({}) } const r = move(['ready', 'maybe', 'failed', 'blocked'], t => ({ state: 'pending', why: null, asked: t.state !== 'ready' && !!t.story, anew: t.state === 'ready' || !!t.anew, tries: 0, asks: 0, next: null, run: null, found: now() }))(input); if (r.ok) plan(0); return r },
    edit: ({ id, text, reply } = {}) => {
      const post = typeof text === 'string' ? text.trim() : '', below = typeof reply === 'string' ? reply.trim() || null : reply === undefined && typeof id === 'string' ? store.get(id)?.reply ?? null : null
      if (!post) return no('empty')
      if (weigh(post) > LIMIT) return no('too_long')
      if (below && weigh(below) > LIMIT) return no('reply_long')
      const r = move(['ready', 'opened', 'blocked'], t => ({ state: 'checking', post, reply: below, tagged: true, checked: null, blocked: [], ...remade(t, post) }))({ id })
      if (r.ok) recheck(id, post, whole({ post, reply: below }))
      return r
    },
    set: async (x = {}) => {
      const s = {}, list = {}
      if (store.memo.lost() === true) return no('rules')
      // What is never written about, and when the AI may be asked. In a file of its own, which has to be whole.
      if ('leaveWords' in x) { const l = words(x.leaveWords); if (l.length !== (Array.isArray(x.leaveWords) ? x.leaveWords.length : -1) || l.some(w => !fold(w))) return no('leave_word'); list.words = l }
      if ('leaveCards' in x) { const l = (Array.isArray(x.leaveCards) ? x.leaveCards : ['?']).map(c => String(c).trim()).map(c => /^#?[1-9]\d{0,8}$/.test(c) ? Number(c.replace('#', '')) : /^release:./.test(c) ? c : null); if (l.includes(null)) return no('leave_card'); list.cards = [...new Set(l)] }
      if ('hours' in x) { list.hours = hoursOf(x.hours); if (list.hours === undefined) return no('hours') }
      const bot = 'bot' in x ? store.memo.get().bots?.find(b => b.id === x.bot) : null
      if ('bot' in x && !bot) return no('unknown')
      if (bot || Object.keys(list).length) {
        if (!store.rules.set(r => ({ ...r, ...list, ...bot ? { bots: [...r.bots.filter(w => ![bot.id, bot.name].some(n => fold(n) === fold(w))), ...x.write === true ? [] : [bot.id]] } : {} }))) return no('rules')
        quick(); void sift(); if (settings().on) plan(NEAR)
        if (!Object.keys(x).some(k => !['leaveWords', 'leaveCards', 'hours', 'bot', 'write'].includes(k))) return answer({})
      }
      if ('on' in x) s.on = x.on === true
      if ('media' in x) s.media = x.media === true
      if ('accounts' in x) { s.accounts = words(x.accounts); if (s.accounts.some(l => !accountOf(l))) return no('account') }
      if ('language' in x) { const l = String(x.language ?? '').replace(/\s+/g, ' ').trim(); if (!l || l.length > 40) return no('language'); s.language = l }
      if ('music' in x) { s.music = musicOf(x.music); if (s.music === null) return no('music') }
      if ('words' in x) s.words = words(x.words)
      if ('allow' in x) s.allow = words(x.allow)
      if ('repo' in x) { if (typeof x.repo !== 'string' || !store.memo.get().repos?.some(r => r.repo === x.repo)) return no('unknown'); s.repos = { ...settings().repos, [x.repo]: x.watch === true } }
      // Turned on again: what happened meanwhile is not written about.
      const fresh = s.on && !settings().on, t = now()
      store.memo.set(m => ({ settings: { ...m.settings, ...s }, ...fresh ? { since: t } : {}, ...fresh || 'repo' in x ? { repos: m.repos?.map(r => fresh || r.repo === x.repo && x.watch === true ? { ...r, from: t } : r) } : {} }))
      if (s.on === false || s.media === false) cut()
      if (s.on === false) release({ asks: 0 })
      // A new word also holds for what is already waiting to be opened.
      if (s.words || s.allow) for (const t of store.all()) if (['ready', 'opened'].includes(t.state)) { const blocked = await safe(whole(t)); if (blocked.length) store.update(t.id, y => whole(y) === whole(t) && ['ready', 'opened'].includes(y.state) ? { ...y, state: 'blocked', checked: null, blocked } : null) }
      if (s.on || s.media || 'repo' in x) plan(NEAR)
      return answer({})
    }
  }
  /** Where a post's film or picture is: only a file this plugin made for that very post, and for the words it has now. */
  const fileOf = (id, which = 'file', track = null) => { const t = typeof id === 'string' ? store.get(id) : null, m = t && good(t), f = !m || !['file', 'cover'].includes(which) ? null : track === null ? m[which] : m.tracks?.find(x => x.id === track)?.file; return f && its(id, f) && fs.existsSync(f) ? f : null }
  /** A part of it for the page, which plays it. The page names a post and a kind of music, never a file. */
  all.part = async ({ id, track = null, from = 0 } = {}) => { const f = fileOf(id, 'file', track); return f ? readShown(f, from, films) : no('gone') }
  all.media = ({ id } = {}) => { const f = fileOf(id, 'cover'); try { return f ? { ok: true, type: f.endsWith('.png') ? 'image/png' : 'image/jpeg', data: fs.readFileSync(f, 'base64') } : no('gone') } catch { return no('gone') } }
  all.fileOf = fileOf
  for (const k of ['leave', 'take', 'anew', 'check', 'opened', 'sent', 'pick', 'film', 'own', 'drop', 'back', 'again', 'edit', 'set']) all[k] = sure(all[k])
  return all
}
