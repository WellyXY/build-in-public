// A film for a post that is already written, or else a picture, or else a plain word why there is neither. Nothing here can touch the post.
// The order matters: real pictures are found, one AI plans with them, and then the last check looks
// at every picture exactly as it will be seen. What it cannot read, it does not pass. A plan becomes a film only after five still pictures of it
// were good enough, and the film is handed over only after somebody who knows nothing about it has seen it.
import fs from 'node:fs'
import path from 'node:path'
import { cues, MEDIA } from './music.mjs'
import { gather } from './pictures.mjs'
import { blind, critic, director, eye, keys } from './prompts.mjs'
import { referenceOf, study } from './refs.mjs'
import * as render from './render.mjs'
import { covered, endPlace, needOf, part, seenBy, stage, STYLES } from './stage.mjs'

const EACH = 4, USED = 4, TWICE = 2 // scenes of the result; pictures; scenes of one and the same picture
const SIGN = .2 // a part that is somebody else's sign to this much is not lifted out or gone up to
const MUCH = .1 // of what is shown, at most this much may be grey
const BACKS = 2 // times a plan may be sent back: for its five pictures, and again for the film
const ISSUES = 4
const bare = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
/** What must not be left out of a sentence: without it the rest would say something else. */
const TURNS = /^(?:not|no|never|none|nor|without|only|unless|until|except|if|when|soon|later|next|will|almost|may|might|could|cannot|\w+n't|before|after|but)$/i
const wordsOf = s => String(s ?? '').normalize('NFKC').replace(/\u2019/g, "'").split(/\s+/).map(w => w.replace(/^[^\p{L}\p{N}@#]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean)
/** Words on the film have to stand in the post itself: that was checked, and the user has read it. In a row, or out of one sentence in their order, with
 *  only such words left out between them as do not turn its meaning. */
export const inPost = (post, say) => {
  if (typeof say !== 'string' || bare(say).length < 2) return false
  if (bare(post).includes(bare(say))) return true
  const want = wordsOf(say).map(w => w.toLowerCase()); if (want.length < 3) return false
  return String(post ?? '').split(/(?<=[.!?])\s+|\n+/).some(line => { const l = wordsOf(line); let k = 0, last = -1; l.forEach((w, i) => { if (w.toLowerCase() === want[k]) { k++; last = i } }); if (k < want.length) return false; let j = 0; return !l.some(w => { if (w.toLowerCase() === want[j]) { j++; return false } return TURNS.test(w) }) })
}
/** "our add-on", "The app": what kind of thing it is, and nobody's name. */
const NOUN = '(?:app|application|add-?on|plug-?in|extension|tool|web ?site|site|service|program|product|project|library|package|bot|assistant|feature|update)s?'
const KIND = [/^(?:Our|our|My|my|Your|your|This|this|These|these|An?|an?|The|the)\s+\p{Ll}/u, new RegExp(`^(?:(?:our|my|your|this|these)\\s.*\\b|(?:(?:the|an?)\\s+)?(?:(?:new|little|small|free|own|mac|web|phone|mobile|desktop|orca)\\s+)*)${NOUN}$`, 'i')]
export const isKind = s => KIND.some(k => k.test(String(s ?? '').trim()))
/** Does this name stand in the words, letter by letter and by itself? */
export const stands = (text, name) => typeof name === 'string' && !!name.trim() && new RegExp(`(?<![\\p{L}\\p{N}#@])${name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'u').test(String(text ?? ''))
/** The product's name as it stands in the post: the AI's word for it only when the post has it so, else what the post itself calls "an app", "a tool". */
export const nameIn = (post, said = null) => {
  const s = String(post ?? ''), whole = n => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(s)
  if (typeof said === 'string' && bare(said).length > 1 && [...said.trim()].length <= 40 && !isKind(said) && whole(said.trim())) return said.trim()
  return [...s.matchAll(/(?<![\p{L}\p{N}])(\p{Lu}[\p{L}\p{N}.-]*(?: \p{Lu}[\p{L}\p{N}.-]*)?)(?:,| is) (?:an?|our|the) /gu)].map(m => m[1]).find(n => !isKind(n) && !/^(?:this|it|that|there|here|now|he|she|what)$/i.test(n)) ?? null
}
const box = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > .01 && b[3] > .01 && b[0] >= -.02 && b[1] >= -.02 && b[0] + b[2] <= 1.02 && b[1] + b[3] <= 1.02 ? b.map(x => Math.min(1, Math.max(0, x))) : null
const boxes = l => (Array.isArray(l) ? l : []).map(box).filter(Boolean)
const around = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > 0 && b[3] > 0 ? b : null
const union = l => { const x = Math.min(...l.map(b => b[0])), y = Math.min(...l.map(b => b[1])); return [x, y, Math.max(...l.map(b => b[0] + b[2])) - x, Math.max(...l.map(b => b[1] + b[3])) - y] }
const grown = (b, d) => { const x = Math.max(0, b[0] - d), y = Math.max(0, b[1] - d); return [x, y, Math.min(1, b[0] + b[2] + d) - x, Math.min(1, b[1] + b[3] + d) - y] }

/** What the first AI answered, with everything left out that cannot be used. `fake(n)`: the page or the card itself says that its data is made up. Such a
 *  picture is the real product with example data, and the film says so; made-up data that nobody owns up to is not shown. */
export const planOf = (r, list, post, fake = () => false) => {
  const said = (Array.isArray(r?.pictures) ? r.pictures : []).filter(p => list[p?.n - 1]), fits = p => p.real === true && ['change', 'place'].includes(p.fits)
  // A heading with nothing under it promises too much, but on a picture of the trouble that may be the very trouble.
  const invented = said.filter(p => fits(p) && p.made_up !== false && !fake(p.n)).map(p => p.n), headless = said.filter(p => fits(p) && p.headless === true && list[p.n - 1].when !== 'before').map(p => p.n)
  const good = new Map(said.filter(p => fits(p) && !invented.includes(p.n) && !headless.includes(p.n)).map(p => [p.n, p]))
  // Which side of the change a picture shows is what its own caption says; the AI only chooses among those that say it.
  const side = n => list[n - 1].when, isPair = p => p && good.get(p.before)?.fits === 'change' && good.get(p.after)?.fits === 'change' && side(p.before) === 'before' && side(p.after) === 'after'
  const pair = isPair(r?.pair) ? { before: { n: r.pair.before, box: box(r.pair.beforeBox) }, after: { n: r.pair.after, box: box(r.pair.afterBox) } } : null
  const words = (s, max) => inPost(post, s) && [...s.trim()].length <= max ? s.trim().replace(/\s+/g, ' ').replace(/^\p{Ll}/u, c => c.toUpperCase()) : null, strong = (s, say) => typeof s === 'string' && say?.toLowerCase().includes(s.trim().toLowerCase()) && s.trim().length > 1 ? s.trim() : null
  const seen = new Set(), once = s => { const k = bare(s); if (!s || [...seen].some(x => x.includes(k) || k.includes(x))) return null; seen.add(k); return s }
  // The film opens on words alone. When the AI's cannot be used, the first sentence of the post is there, which is its trouble.
  const first = post.trim().split(/\n/)[0].match(/^.*?[.!?\u3002\uff01\uff1f](?=\s|$|[\u3400-\u9fff])/u)?.[0] ?? null, open = once(words(r?.hook?.say, 90) ?? words(first, 90))
  const all = (Array.isArray(r?.scenes) ? r.scenes : []).filter(s => good.has(s?.n) && (s.part === 'trouble' ? side(s.n) === 'before' : s.part === 'result')).map(s => { const say = once(words(s.say, 90)); return { part: s.part, n: s.n, box: box(s.box), lift: boxes(s.lift).slice(0, 3), press: box(s.press), say, strong: strong(s.strong, say) } })
  // The result is never told over a picture of the trouble, and the trouble only over one that says it is of it.
  const result = all.filter(s => s.part === 'result').map(s => side(s.n) === 'before' ? pair && { ...s, ...pair.after, lift: [], press: null } : s).filter(Boolean).slice(0, EACH)
  // A list that is there in full is shown: all of it first, then its first rows. That does not hang on what the AI thought of.
  const lists = [...good.values()].filter(p => p.fits === 'change' && side(p.n) !== 'before' && p.list?.rows >= 3 && boxes(p.list.first).length >= 2)
  const rowsOf = p => boxes(p.list.first).slice(0, 3)
  // One of the scenes may show a list already: its beginning, one row below the other, and enough of each to read. Then no other picture of a list is put
  // in beside it: two pictures of the same list are the rule, and a second one that says something new the AI has asked for itself.
  const shows = p => result.find(s => { if (s.n !== p.n) return false; const [x, y, w, h] = s.box ? seenBy(s.box, list[p.n - 1], s.say) : [0, 0, 1, 1]; return rowsOf(p).filter(r => r[0] >= x - .02 && r[1] >= y - .02 && r[1] + r[3] <= y + h + .02 && Math.min(r[0] + r[2], x + w) - r[0] >= r[2] * .25).length >= 2 })
  const there = lists.map(shows).filter(Boolean)
  for (const s of there) s.list = true
  const p = there.length ? null : lists.find(p => result.some(s => s.n === p.n)) ?? lists[0]
  if (p) {
    const rows = rowsOf(p), all3 = grown(union(rows), .012),
      // From all of it to its first rows; when they are large, to the first two, so that they can be read on a phone.
      large = all3[2] * all3[3] > .4, near = large ? grown(union(rows.slice(0, 2)), .008) : all3, holds = b => rows.every(r => { const [x, y, w, h] = b ?? [0, 0, 1, 1]; return r[0] >= x - .03 && r[1] >= y - .03 && r[0] + r[2] <= x + w + .03 && r[1] + r[3] <= y + h + .03 })
    // One of the AI's own scenes becomes the list only when it already looks at those rows without having picked something else to point at.
    const had = result.findLast(s => s.n === p.n && (s.lift.length ? s.lift.every(l => rows.some(r => greyOf([l], r) > .6)) : holds(s.box))), scene = { part: 'result', n: p.n, box: near, lift: large ? rows.slice(0, 2) : rows, press: null, say: had?.say ?? null, strong: had?.strong ?? null, list: true, near: true }
    if (had) Object.assign(had, scene, { press: had.press }); else result.splice(Math.max(0, result.length - 1), 0, scene)
  }
  // One picture carries two scenes at most, and a list that is there is one of them. With little to show the film is short.
  const room = n => TWICE - result.filter(s => s.n === n && s.list).length, kept = result.filter((s, i) => s.list || result.slice(0, i).filter(x => x.n === s.n && !x.list).length < room(s.n))
  const scenes = [...all.filter(s => s.part === 'trouble').slice(0, 1), ...kept]
  const used = [...new Set([...pair ? [pair.before.n, pair.after.n] : [], ...scenes.toSorted((a, b) => !!b.list - !!a.list).map(s => s.n), ...good.keys()])].slice(0, USED)
  return { used, pair, invented, headless, list: lists.length > 0, hook: open && { say: open, strong: strong(r?.hook?.strong, open) }, what: words(r?.what, 60), name: nameIn(post, r?.name), style: Object.hasOwn(STYLES, r?.style) ? r.style : null, signs: new Map(used.map(n => [n, good.get(n).signs])), scenes: scenes.filter(s => used.includes(s.n)) }
}
const boxesOf = signs => (Array.isArray(signs) ? signs : []).map(s => around(s?.box)).filter(Boolean)
const repoOf = url => /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/?#]|$)/i.exec(url ?? '')?.[1].toLowerCase() ?? null

// "As it was" and "put right", in characters that Chinese writes the same way everywhere.
const labels = post => /[\u3400-\u9fff]/.test(post) && !/[\u3040-\u30ff]/.test(post) ? ['\u539f\u672c', '\u6539\u597d'] : ['Before', 'After']

/** How much of a part of a picture lies under grey, from 0 to 1. `marks`: boxes in parts of the picture; a sign's dot reaches further than its box. */
export const greyOf = (marks, part = null) => {
  const [x, y, w, h] = part ?? [0, 0, 1, 1], N = 60; let n = 0
  for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) { const px = x + (i + .5) / N * w, py = y + (k + .5) / N * h; if (marks.some(([a, b, c, d]) => px >= a && px <= a + c && py >= b && py <= b + d)) n++ }
  return n / N / N
}
const GREY = '\n\nPLAIN BARS cover private things in some of these pictures, and they stay. Never show a part with many bars in it: choose another picture, or a box with hardly any that still shows what the words say. If there is none, leave that scene out.'


/** Said in free words that two scenes show the same, and nothing else: whatever could also mean something private, or words one cannot read, is not that. */
const alikeIn = s => /\bscenes?\b/i.test(s) && /\b(?:same|identical|repeats?|duplicates?|nothing new)\b/i.test(s) && !/private|e-?mail|address|names?\b|password|\bkeys?\b|\bpath|customer|person|people|account|token|phone|\bnumbers?\b|log-?in|\bchats?\b|messages?\b|overlap|missing|\bcut\b|slice|small|blank|empty|\bread|words?\b|heading/i.test(s)
/** What was found wrong, in a line each, for the card. `says`: the words that stand beside a picture. Whoever looked has to say of each whether what
 *  it names can be seen; one that was passed over counts as not seen. */
const issuesOf = (a, says = []) => {
  const seen = (Array.isArray(a?.headings) ? a.headings : []).filter(h => typeof h?.says === 'string' && Array.isArray(h.missing)), q = w => `\u201c${w}\u201d`
  const gone = seen.flatMap(h => h.missing.filter(w => typeof w === 'string' && w.trim()).map(w => ({ at: h.at, what: `The words say ${q(w.trim())}, and the picture does not show it`, fix: `Shorter words from the POST without ${q(w.trim())}, or another picture`, say: h.says })))
  const passed = says.filter(w => !seen.some(h => bare(h.says) === bare(w))).map(w => ({ at: null, what: `Nobody confirmed that the picture shows what ${q(w)} says`, fix: 'Words that name only what the picture shows' }))
  // A word that is cut through is never a matter of taste, whatever else was said of the film.
  const cut = Array.isArray(a?.cut) ? a.cut.filter(c => typeof c?.words === 'string' && c.words.trim()).map(c => ({ at: c.at, what: `${q(c.words.trim())} is cut off`, fix: 'A box that ends in the empty space around it, or that leaves it out', hard: true })) : [{ at: null, what: 'Nobody looked whether a word is cut off', fix: '', hard: true }]
  // Two scenes that are alike make a film longer and not wrong: `twin`, which is put right here and never costs the user the film.
  const twice = (Array.isArray(a?.twice) ? a.twice : []).filter(t => Number.isFinite(t?.at)).map(t => ({ at: t.at, what: 'It shows the same as the scene before it', fix: 'One scene instead of the two, with the words that say the most', twin: true }))
  const must = (Array.isArray(a?.must) ? a.must : []).map(m => typeof m?.what === 'string' && !m.off && alikeIn(m.what) ? { ...m, twin: true } : m)
  return [...cut, ...gone, ...passed, ...twice, ...must].map(m => typeof m?.what === 'string' ? { at: Number.isFinite(m.at) ? m.at : null, what: m.what.trim().slice(0, 160), fix: String(m.fix ?? '').slice(0, 200), ...m.say ? { say: m.say } : {}, ...m.twin ? { twin: true } : {}, ...m.hard === true && (cut.includes(m) || m.off) ? { hard: true } : {} } : null).filter(m => m?.what)
}

/** What went wrong, for somebody who does not know how films are made. The words of the program itself go to the log. */
export const plainly = e => {
  const s = String(e?.message ?? e), scene = /scene (\d+)/.exec(s)?.[1]
  return /ENOSPC|no space/i.test(s) ? 'There is no room left on this computer.' : /took too long/.test(s) ? 'It took too long.' : /ffmpeg.*(?:stopped|null|SIG)/i.test(s) ? 'The program that puts the video together was closed before it was done.' : /^ffmpeg|the film has/.test(s) ? 'The program that puts the video together could not finish it.' : /browser/.test(s) ? 'The browser that draws it stopped.' : /words cut off/.test(s) ? 'Some words did not fit on the screen.' : /a picture/.test(s) ? 'One of the screenshots is damaged.' : scene ? `Scene ${scene} did not come out right.` : 'Something went wrong while it was made.'
}

/** `unnamed`: the post leaves out the name its card gives. Then there is no film, whatever else the AI takes for a name. `ask(job, system, material, pictures)`, `safe(text)`: the same first check as for the words. `folder`: where this post's files go. `link`: where
 *  the post leads, `known(repo)`: can a stranger open it. `big`: made with all the care there is; otherwise it is looked at once and not sent back.
 *  `past`: { style, keys } of the films before. `music`: a file of the user's own, or null. `step(name)` is told where it is. */
export const make = async ({ thing, tag = thing.tag, post, name = null, unnamed = false, repo, link = null, refs, story, early = null, big = true, past = {}, music = null, o, hub, known = async () => false, ask, safe, barred, folder, signal, get, tools = render.tools, r = render, step = () => {}, log = () => {} }) => {
  const { chrome, ffmpeg } = tools(), notes = [], none = (why, x = {}) => ({ state: 'none', why, notes, ...x }), stop = () => { if (signal?.aborted) throw new Error('stopped') }
  // Whatever an earlier try left is gone before anything begins, so nothing old can ever be taken for new.
  fs.rmSync(folder, { recursive: true, force: true }); fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  const put = (file, data) => { const f = path.join(folder, file); fs.writeFileSync(`${f}.new`, data, { mode: 0o600 }); fs.renameSync(`${f}.new`, f); return f }
  step('pictures')
  const { list, seen } = await gather({ hub, o, thing, tag, repo, refs, story, get, barred, ...ffmpeg ? { stills: d => r.stills(ffmpeg, d, signal) } : {} })
  stop()
  if (!list.length) return none(seen ? 'none_fit' : 'no_picture')
  // People stay on show only in pictures from the public project the post itself leads to. Whatever is not known to be that is not.
  const linked = !!repo && repoOf(link) === repo.toLowerCase() && await known(repo).then(x => x === true, () => false), pub = n => linked && list[n - 1].from !== 'the card'
  const given = await referenceOf({ o, thing, get }); let ref = null
  if (given?.closed) notes.push({ what: 'ref_closed' })
  if (given?.data && ffmpeg) try { step('reference'); ref = await study({ data: given.data, r, ffmpeg, ask, signal }); put('reference.txt', ref.notes); notes.push({ what: 'ref', text: ref.short }) } catch (e) { stop(); if (e.why && e.why !== 'error') throw e; log(`film: ${e.message}`); notes.push({ what: 'ref_closed' }) }
  const full = big || !!ref, fake = n => { const p = list[n - 1]; return p.demo || !!thing.demo && p.from === 'the card' }
  const sampled = () => list.some((_, i) => fake(i + 1)) ? '\n\nEXAMPLE DATA: the pictures are the real product with example data in it, as its own page says, and the film says so at the end. That is no fault.' : ''
  const passed = new Map(), refused = new Set(), signs = new Map(), bars = new Map(), people = new Map()
  /** Asks for a plan with the pictures as they are now: those that were covered are shown covered, those that were refused not at all. */
  const planned = async (more = '') => {
    const at = list.map((_, i) => i + 1).filter(n => !refused.has(n)), now = at.map(n => passed.get(n) ?? list[n - 1])
    const answer = await ask('direct', director, `POST:\n${post}\n\nPICTURES:\n${now.map((p, i) => `${i + 1}. ${p.width}x${p.height}, from ${p.from}${p.when ? `, captioned ${p.when.toUpperCase()}` : ''}: ${p.says}${fake(at[i]) ? ' (EXAMPLE DATA)' : ''}`).join('\n')}${ref ? `\n\nREFERENCE:\n${ref.notes}` : ''}${past.style ? `\n\nNOT THIS LOOK: ${past.style}` : ''}${more}`, now), p = planOf(answer, now, post, n => fake(at[n - 1])), own = x => ({ ...x, n: at[x.n - 1] })
    for (const x of Array.isArray(answer?.pictures) ? answer.pictures : []) log(`film: picture ${at[x?.n - 1]} of ${list.length} (${list[at[x?.n - 1] - 1]?.from}): real ${x?.real}, fits ${x?.fits}, made up ${x?.made_up}, no rows ${x?.headless}`)
    return { ...p, used: p.used.map(n => at[n - 1]), invented: p.invented.map(n => at[n - 1]), headless: p.headless.map(n => at[n - 1]), signs: new Map([...p.signs].map(([n, s]) => [at[n - 1], s])), scenes: p.scenes.map(own), pair: p.pair && { before: own(p.pair.before), after: own(p.pair.after) } }
  }
  step('plan')
  let plan = await planned(), page = null, held = false
  const told = new Set(), tell = p => { for (const [what, l] of [['invented', p.invented], ['headless', p.headless]]) if (l.length && !told.has(what)) { told.add(what); notes.push({ what, n: l.length }) } }
  tell(plan)
  if (!plan.used.length) return none(plan.invented.length ? 'invented' : 'none_fit')
  try {
    if (chrome) try { page = await r.openPage(chrome, signal, folder) } catch (e) { stop(); log(`film: ${e.message}`) }
    const src = p => `data:${p.type};base64,${p.data.toString('base64')}`
    /** The picture with its bars, as a new file: nothing that was hidden in the old one comes along. */
    const clean = async n => { const p = list[n - 1]; if (!page) return !['image/png', 'image/jpeg'].includes(p.type) ? null : p; await page.show(covered({ ...p, src: src(p) }, bars.get(n)), p.width, p.height); return { ...p, data: await page.shot('png'), type: 'image/png' } }
    /** The logo of another product stays; that of a customer goes, and so does one of which it is not clear whose it is.
     *  What the last check says of one picture. No clear answer about it, or words in it that could not be read, is not a pass. An account of a
     *  public project may stay on a picture from that project; anybody and anything else may not, and what has no kind is something else. */
    const verdict = async (n, a) => {
      const unsure = !a || typeof a.block !== 'boolean' || a.unread !== false || typeof a.text !== 'string' || !Array.isArray(a.signs), l = Array.isArray(a?.hide) ? a.hide : [], stays = l.filter(h => pub(n) && h?.kind === 'account' && typeof h.who === 'string' && h.who.trim()), maker = x => x?.whose === 'other', hide = [...l.filter(h => !stays.includes(h)), ...(Array.isArray(a?.signs) ? a.signs : []).filter(x => !maker(x))]
      return { unsure, hide, who: stays.map(h => h.who.trim().toLowerCase()), bad: unsure || hide.length > 0 || a.block && !stays.length || (await safe(a.text)).length > 0 }
    }
    const look = async pics => { const said = await ask('eye', eye, `PICTURES: ${pics.length}`, pics); return pics.map((_, i) => (Array.isArray(said?.pictures) ? said.pictures : []).find(a => a?.n === i + 1)) }
    const check = async waiting => {
      for (const n of waiting) signs.set(n, boxesOf(plan.signs.get(n)))
      for (let round = 0; round < 2 && waiting.length; round++) {
        const l = [], again = []
        for (const n of waiting) { stop(); const p = await clean(n); if (p) l.push({ n, p }) }
        if (!l.length) break
        for (const [i, a] of (await look(l.map(x => x.p))).entries()) {
          const { n, p } = l[i], { unsure, bad, hide: found, who } = await verdict(n, a)
          if (Array.isArray(a?.signs)) signs.get(n).push(...boxesOf(a.signs))
          if (sign(n, null) > SIGN) { held = true; continue }
          if (!bad) { passed.set(n, p); people.set(n, who); continue }
          // What it could point at is covered, once, and then all of the picture is looked at anew.
          const hide = boxesOf(found)
          if (unsure || bad && !hide.length || hide.length < found.length) { held = true; continue }
          bars.set(n, hide)
          if (page && !round) again.push(n); else held = true
        }
        waiting = again
      }
    }
    const grey = (n, box) => greyOf(bars.get(n) ?? [], box), sign = (n, box) => greyOf(signs.get(n) ?? [], box)
    const clear = x => grey(x.n, x.box) <= MUCH && sign(x.n, x.box) <= SIGN, sides = () => plan.pair && [plan.pair.before, plan.pair.after]
    // Where there is much grey in all of a picture, or around the part the camera goes to, only that part is taken; cut from the covered one, and looked at again by itself.
    const cuts = new Map(), key = x => `${x.n} ${x.box}`
    const inner = (s, l) => l.map(b => { const [x, y, w, h] = s.box; return box([(b[0] - x) / w, (b[1] - y) / h, b[2] / w, b[3] / h]) }).filter(Boolean)
    let grown = false, list_ = false
    /** From a plan to the scenes that may be shown: every picture of it passed, none of it mostly grey. */
    const settle = async () => {
      await check(plan.used.filter(n => !passed.has(n) && !refused.has(n)))
      list_ ||= plan.list
      // Too much had to be covered: planned once more, by somebody who sees what is left. Nothing is uncovered for it.
      if (!grown && [...plan.scenes, ...sides() ?? []].some(x => passed.has(x.n) && !clear(x))) {
        stop(); grown = true
        for (const n of plan.used) if (!passed.has(n)) refused.add(n)
        plan = await planned(GREY); tell(plan); await check(plan.used.filter(n => !passed.has(n)))
      }
      for (const n of plan.used) if (!passed.has(n)) refused.add(n)
      stop()
      // Both sides, or no comparison at all.
      const pair = sides()?.every(x => passed.has(x.n) && clear(x)) ? plan.pair : null
      // Words of the result whose own picture was not let through go with the other one of the result.
      // Somebody else's sign stays where the product itself shows it, but it is never what a scene goes up to, and never rises out by itself.
      const own = s => ({ ...s, box: s.box && sign(s.n, s.box) > SIGN ? null : s.box, lift: s.lift.filter(b => sign(s.n, b) <= SIGN) })
      const told = plan.scenes.map(own).map(s => pair && s.part === 'result' && !(passed.has(s.n) && clear(s)) ? { ...s, ...pair.after, lift: [], press: null } : s).filter(s => passed.has(s.n) && clear(s))
      const tight = told.filter(s => s.box && !cuts.has(key(s)) && (grey(s.n) > MUCH || grey(s.n, seenBy(s.box, passed.get(s.n), s.say)) > MUCH)).filter((s, i, l) => l.findIndex(y => key(y) === key(s)) === i)
      if (tight.length && page) {
        const l = []
        for (const s of tight) { const p = passed.get(s.n), [x, y, w, h] = s.box, width = Math.max(1, Math.floor(w * p.width)), height = Math.max(1, Math.floor(h * p.height)); await page.show(part({ ...p, src: src(p) }, Math.ceil(x * p.width), Math.ceil(y * p.height)), width, height); l.push({ ...p, data: await page.shot('png'), type: 'image/png', width, height }) }
        for (const [i, a] of (await look(l)).entries()) if (!(await verdict(tight[i].n, a)).bad) cuts.set(key(tight[i]), l[i]); else held = true
      }
      const shows = told.filter(s => !tight.some(t => key(t) === key(s)) || cuts.has(key(s)))
      return { pair, trouble: shows.filter(s => s.part === 'trouble'), result: shows.filter(s => s.part === 'result') }
    }
    step('check')
    const failed = e => { stop(); if (e.why && e.why !== 'error') throw e; log(`film: ${e.message}`); fs.rmSync(folder, { recursive: true, force: true }); return none('broke', { detail: plainly(e) }) }
    let now
    try { now = await settle() } catch (e) { return failed(e) }
    if (!passed.size) return none(held ? 'held' : 'none_fit')
    const picOf = s => cuts.get(key(s)) ?? passed.get(s.n), marked = s => grey(s.n, s.only || cuts.has(key(s)) ? s.box : null) > 0
    const faces = l => new Set(l.flatMap(n => people.get(n) ?? [])).size
    // A picture by itself has to show the result, not the trouble, and more than grey.
    const image = (why, x = {}) => {
      const s = [...now.result.toReversed(), ...now.pair ? [now.pair.after] : [], ...[...passed.keys()].filter(n => list[n - 1].when !== 'before' && !plan.invented.includes(n) && !plan.headless.includes(n)).map(n => ({ n, box: null }))].find(s => cuts.has(key(s)) || grey(s.n) <= MUCH)
      if (!s) return none([...passed.keys()].some(n => grey(n) > MUCH) ? 'grey' : held ? 'held' : 'none_fit', x)
      const p = picOf(s), file = put(`picture.${p.type === 'image/jpeg' ? 'jpg' : 'png'}`, p.data)
      return { state: 'ready', kind: 'picture', file, cover: p.data.length < 5e5 ? file : null, says: [], dots: marked(s), why, people: faces([s.n]), notes, ...x }
    }
    if (!page || !ffmpeg) return image(page ? 'no_ffmpeg' : 'no_browser')
    const letters = `data:font/woff2;base64,${fs.readFileSync(path.join(MEDIA, 'Inter.woff2')).toString('base64')}`, where = link?.replace(/^https:\/\/(?:www\.)?/, '').replace(/\/(?:pull|releases\/tag|issues)\/.*$/, '').replace(/\/$/, '') ?? ''
    const title = () => unnamed ? null : name ?? plan.name ?? repo?.split('/')[1] ?? null
    /** The page for the scenes there are now. Gives null when they are too few to tell anything. */
    // Words that name something no picture can show ("your fingerprint") stand alone, before the picture, instead of beside it. One line at most.
    const apart = new Set()
    const build = async () => {
      const { pair, trouble, result } = now
      if (!result.length && !pair || !plan.hook) return null
      const used = [], at = s => { const p = picOf(s); if (!used.includes(p)) used.push(p); return used.indexOf(p) }
      const show = s => { const c = cuts.has(key(s)), alone = s.say && apart.has(bare(s.say)); return [...alone ? [{ type: 'words', say: s.say, strong: s.strong }] : [], { type: 'show', pic: at(s), box: c ? null : s.box, lift: c ? inner(s, s.lift) : s.lift, press: c ? s.press && inner(s, [s.press])[0] : s.press, say: alone ? null : s.say, strong: alone ? null : s.strong, tight: !c && s.lift.length > 0 && !!s.near }] }
      const views = [...trouble, ...pair ? [pair.before, pair.after].map(x => ({ ...x, only: true })) : [], ...result], web = repo && views.some(s => list[s.n - 1].from !== 'the card')
      // The film ends on the part of the product it was about, large and clear, and only on one with nobody else's sign in what is seen of it; best without a bar.
      const ends = [...result.toReversed(), ...pair ? [pair.after] : []].map(s => { const p = picOf(s), c = cuts.has(key(s)), b = c ? null : s.box, seen = c ? s.box : seenBy(b ?? [0, 0, 1, 1], p, 'x', endPlace(b, p)); return { s, b, seen, grey: c ? 0 : grey(s.n, seen) } }).filter(x => sign(x.s.n, x.seen) === 0 && x.grey <= MUCH).sort((a, b) => (a.grey > 0) - (b.grey > 0) || !!b.s.list - !!a.s.list), last = ends[0]
      // Whether what they show is somebody's real work is not known for certain, so it is not said.
      const foot = `${web ? `Screenshots from github.com/${repo}` : 'Product screenshots'}${views.some(s => fake(s.n)) ? ' \u00b7 example data' : ''}${views.some(marked) ? ' \u00b7 private things are covered' : ''}`
      const from = [null, ...trouble.flatMap(s => show(s).map(() => s)), ...pair ? [null] : [], ...result.flatMap(s => show(s).map(() => s)), null] // which part of the plan each scene is
      const scenes = [{ type: 'words', ...plan.hook }, ...trouble.flatMap(show), ...pair ? [{ type: 'pair', split: [pair.before, pair.after].map(x => ({ pic: at({ n: x.n }), box: x.box })) }] : [], ...result.flatMap(show), { type: 'end', name: title(), what: plan.what ?? '', link: where, early: early ?? '', foot, ...last ? { pic: at(last.s), box: last.b } : {} }]
      const style = plan.style && plan.style !== past.style ? plan.style : Object.keys(STYLES).find(k => k !== past.style && (!ref || STYLES[k].dark === ref.dark))
      // As quick as the example, within what reading allows.
      const pace = ref ? Math.min(1.25, Math.max(1, ref.scene / 4)) : 1, need = scenes.map(s => needOf(s) * (s.type === 'show' ? pace : 1))
      await page.show(stage({ pics: used.map(p => ({ ...p, src: src(p) })), scenes, style, labels: labels(post), font: letters }).html, 1920, 1080)
      return { scenes, from, need, style, dots: views.some(marked), people: faces(views.map(s => s.n)), says: [...scenes.map(s => s.say), plan.what, early, !name && plan.name].filter(Boolean), listed: result.some(s => s.list) }
    }
    const FEW = () => image(grown ? 'grey' : 'no_scenes')
    if (!title()) return image('no_name')
    let shown
    try { shown = await build() } catch (e) { return failed(e) }
    if (!shown) return FEW()
    /** Sent back with what was wrong. What only stood at the wrong place is moved here. The plan may take other pictures, which then go through the same check. */
    const again = async wrong => {
      const says = [...new Set(wrong.filter(w => w.say).map(w => bare(w.say)))]
      if (says.length === 1 && !apart.size) {
        apart.add(says[0]); const at = wrong.find(w => w.say).at
        // Nothing else was wrong: no new plan is needed for it.
        if (wrong.every(w => w.say || !w.hard && w.at !== null && w.at === at)) { shown = await build(); return }
      }
      step('plan')
      plan = await planned(`\n\nLAST PLAN:\n${JSON.stringify({ style: shown.style, hook: plan.hook, scenes: plan.scenes.map(({ list, near, ...s }) => ({ ...s, n: list_at(s.n) })) })}\n\nWHAT WAS WRONG:\n${wrong.map(w => `- ${w.at === null ? '' : `at ${w.at}: `}${w.what}. ${w.fix}`).join('\n')}`); tell(plan)
      step('check'); now = await settle(); shown = await build()
    }
    /** Two scenes that are alike become one, without a new plan: the later goes, unless it is the list or the only one of them with words. When the first of
     *  the result is like the trouble before it, the trouble goes. `sceneAt`: from
     *  where somebody saw it to the number of the scene. Gives what is wrong besides, and whether two that are alike had to stay. */
    const merge = async (wrong, sceneAt) => {
      const { from } = shown, gone = new Set(), whose = w => w.at === null ? -1 : sceneAt(w.at); let stay = false
      for (const w of wrong.filter(w => w.twin)) {
        const left = now.result.filter(s => !gone.has(s)), first = s => from.indexOf(s), i = whose(w)
        const before = now.trouble.filter(s => !gone.has(s)).at(-1)
        if (i >= 0 && before && !now.pair && left.length && first(left[0]) <= i && (left.length < 2 || i < first(left[1]))) { gone.add(before); continue }
        const k = i < 0 ? left.findLastIndex((s, k) => k && s.n === left[k - 1].n) : left.findLastIndex(s => first(s) <= i), b = left[k > 0 || now.pair ? k : 1], a = left[left.indexOf(b) - 1]
        if (k < 0 || !b) { stay = true; continue }
        gone.add(a && (b.list && !a.list || b.say && !a.say) ? a : b)
      }
      // Only what was wrong with the words or the edge of a scene goes with it. Anything else may be in the one that stays as well.
      const rest = wrong.filter(w => !w.twin && !((w.hard || w.say) && gone.has(from[whose(w)])))
      if (gone.size) { now = { ...now, trouble: now.trouble.filter(s => !gone.has(s)), result: now.result.filter(s => !gone.has(s)) }; shown = await build() }
      return { rest, stay, merged: gone.size > 0 }
    }
    const list_at = n => list.map((_, i) => i + 1).filter(k => !refused.has(k)).indexOf(n) + 1
    const jpeg = data => ({ type: 'image/jpeg', data })
    const besides = l => l.filter(s => s.type === 'show' && s.say).map(s => s.say)
    const five = async () => {
      await page.run(`cut(${JSON.stringify(cues(shown.need))})`); const bad = await page.run('faults()'); if (bad.length) throw new Error(bad.join(', '))
      const at = await page.run('rests()'), which = at.length <= 5 ? at.map((_, i) => i) : [0, ...shown.scenes.map((_, i) => i).slice(1, -1).toSorted((a, b) => (shown.scenes[b].lift?.length ?? 0) - (shown.scenes[a].lift?.length ?? 0)).slice(0, 3).sort((a, b) => a - b), at.length - 1], l = []
      for (const ms of which.map(i => at[i])) { await page.run(`at(${ms})`); l.push(await page.shot()) }
      return { file: put('keys.jpg', await r.board(ffmpeg, l, { width: 960, cols: 2, signal })), phone: await r.board(ffmpeg, l, { width: 390, cols: 2, signal }), which, says: besides(which.map(i => shown.scenes[i])) }
    }
    let issues = [], sheet, broken = null, alike = false
    const beside = ref?.sheet ?? (past.keys && fs.existsSync(past.keys) ? fs.readFileSync(past.keys) : null)
    for (let i = 0; ; i++) {
      step('keys')
      try { sheet = await five() } catch (e) { return failed(e) }
      if (!full) break
      const a = await ask('keys', keys, `POST:\n${post}\n\n${beside ? '' : 'There is no example this time.'}${sampled()}`, [jpeg(fs.readFileSync(sheet.file)), jpeg(sheet.phone), ...beside ? [jpeg(beside)] : []]); stop()
      issues = issuesOf(a, sheet.says); if (a?.ok === true && !issues.length) break
      // When nothing else is wrong, two that are alike need no new plan and no new look at the five: the film is looked at all the same.
      if (issues.some(x => x.twin) && (i >= BACKS || issues.every(x => x.twin))) {
        try { const m = await merge(issues, at => sheet.which[at - 1] ?? -1); issues = m.rest; alike ||= m.stay; if (!shown) return FEW(); if (!issues.length) { if (m.merged) sheet = await five(); break } } catch (e) { return failed(e) }
      }
      // The five pictures were not good enough, and there is no film of them.
      if (i >= BACKS) return image('weak', { issues: issues.slice(0, ISSUES) })
      await again(issues.length ? issues : [{ at: null, what: 'It was not good enough', fix: 'Make it clearer' }]).catch(e => { broken = e }); if (broken) return failed(broken); if (!shown) return FEW()
    }
    const file = path.join(folder, 'video.mp4')
    let first, backs = 0; issues = []
    for (;; backs++) {
      step('film')
      try { first = await r.film({ page, ffmpeg, file, music, need: shown.need, signal }) } catch (e) { return failed(e) }
      step('critic')
      const secs = Math.ceil(first.ms / 1000), sheets = []
      for (let at = 0; at < secs; at += 12) sheets.push(jpeg(await r.sheet(ffmpeg, file, { every: 1, width: 800, cols: 3, rows: 4, skip: at, signal })))
      sheets.push(jpeg(await r.sheet(ffmpeg, file, { every: Math.max(1, secs / 12), width: 390, cols: 3, rows: 4, signal })))
      // Somebody who gets the pictures and not one word of the post says what is new. Then another one compares.
      const seen = await ask('blind', blind, 'THE FILM', sheets.slice(-5)); stop()
      const a = await ask('critic', critic, `POST:\n${post}\n\nWHO SAW ONLY THE FILM SAID: ${JSON.stringify({ product: seen?.product ?? null, new: seen?.new ?? null })}\n\nThe film is ${secs} s long. SOUND: ${first.sound ? `${first.sound.lufs} LUFS, highest ${first.sound.peak} dBTP` : 'none, on purpose'}. Sheet k begins at second 12 × (k − 1); the last sheet is the one at phone width.${sampled()}`, sheets.slice(-5)); stop()
      if (a?.private !== false) { fs.rmSync(folder, { recursive: true, force: true }); return none('held') }
      issues = [...a.same === true && Array.isArray(a.off) && !a.off.length ? [] : [...(Array.isArray(a.off) ? a.off : []).filter(x => typeof x?.what === 'string'), ...a.same === true && Array.isArray(a.off) ? [] : [{ at: null, what: a.same === true ? 'Nobody looked whether each scene is about the same change' : `Somebody who saw only the film took it for: ${String(seen?.new ?? 'nothing')}`.slice(0, 160) }]].map(x => ({ at: x.at, what: x.what, fix: 'Scenes and words about the very change the POST tells', off: true, hard: true }))]
      issues = issuesOf({ ...a, must: [...issues, ...Array.isArray(a.must) ? a.must.map(m => ({ ...m, off: false, hard: false })) : []] }, besides(shown.scenes)); if (a.ok !== true && !issues.length) issues = [{ at: null, what: 'The last look at it gave no clear answer', fix: '' }]
      // Words cut off, or a film about something else, are never handed over. A small post gets one correction for that, and none for anything else.
      const hard = issues.some(x => x.hard)
      if (hard && backs >= (full ? BACKS : 1)) { fs.rmSync(file, { force: true }); return image('weak', { issues: issues.slice(0, ISSUES) }) }
      if (!issues.length || !full && !hard || backs >= BACKS) break
      // One scene less is another film: it is made and looked at anew, for private things too.
      if (issues.every(x => x.twin)) {
        const at = cues(shown.need).at
        try { const m = await merge(issues, s => at.findLastIndex(t => t <= s + .5)); if (!shown) return FEW(); if (!m.merged) break; fs.rmSync(file, { force: true }); alike = m.stay; sheet = await five(); continue } catch (e) { return failed(e) }
      }
      fs.rmSync(file, { force: true })
      await again(issues).catch(e => { broken = e }); if (broken) return failed(broken); if (!shown) return FEW()
      try { sheet = await five() } catch (e) { return failed(e) }
    }
    if (alike || issues.some(x => x.twin)) notes.push({ what: 'alike' })
    issues = issues.filter(x => !x.twin)
    if (list_ && !shown.listed) notes.push({ what: 'no_list' })
    if (music && !first.sound) notes.push({ what: 'music' })
    try { await page.run(`cut(${JSON.stringify(cues(shown.need))})`) } catch (e) { return failed(e) }
    await page.run(`at((rests())[${shown.scenes.findIndex((s, i) => i && s.type !== 'words')}])`); const cover = put('cover.jpg', await page.shot('jpeg', 72))
    return { state: 'ready', kind: 'video', file, cover, keys: sheet.file, says: shown.says, dots: shown.dots, ms: first.ms, why: null, style: shown.style, people: shown.people, notes, issues: issues.slice(0, ISSUES), backs, short: !full, pick: null, tracks: [] }
  } finally { await page?.close() }
}
