// Pictures of the real product for a post. From the internet only what somebody who is not signed in can open: every one is fetched without
// any of the user's sign-ins, from GitHub's own picture addresses, and nowhere else. A card adds the ones Orca lists for it.
import { kindOf } from '../pics.mjs'
import { createHash } from 'node:crypto'
import { listed, readShown } from '../shown.mjs'
import { allOf } from './rules.mjs'
import { demoPage } from './sources.mjs'

const BIG = 5 * 2 ** 20, FILM = 40 * 2 ** 20, HOPS = 4, MOST = 6, LOOK = 14, OWN = 4 // OWN: how many of a card's own pictures
const THIN = 300 // a side panel is narrow, and a bot takes its picture as it is
const HOSTS = /^(?:github\.com|raw\.githubusercontent\.com|user-images\.githubusercontent\.com|objects\.githubusercontent\.com|github-production-user-asset-[a-z0-9]+\.s3\.amazonaws\.com)$/
const PLACE = /^https:\/\/(?:github\.com\/(?:user-attachments\/assets\/[\w-]+|[\w.-]+\/[\w.-]+\/(?:assets|raw|blob)\/.+)|user-images\.githubusercontent\.com\/.+|raw\.githubusercontent\.com\/.+)$/
const TYPE = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

const isFilm = b => b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp'
/** Fetches one address as a stranger. Each step of the way is looked at: a page to sign in, or an address inside a network, ends it. */
export const fetchOpen = async (url, get = fetch) => {
  for (let i = 0; i < HOPS; i++) {
    const u = new URL(url)
    if (u.protocol !== 'https:' || u.port || u.username || !HOSTS.test(u.hostname) || u.hostname === 'github.com' && /^\/(?:login|session)/.test(u.pathname)) return null
    const r = await get(u.href, { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(20e3) })
    if (r.status >= 300 && r.status < 400) { url = new URL(r.headers.get('location') ?? '', u).href; continue }
    if (!r.ok || Number(r.headers.get('content-length') ?? 0) > FILM) return null
    const parts = []; let size = 0
    for await (const p of r.body) { size += p.length; if (size > FILM) return null; parts.push(p) }
    const b = Buffer.concat(parts), kind = kindOf(b)
    return kind ? b.length <= BIG ? { type: TYPE[kind], data: b } : null : isFilm(b) ? { type: 'video/mp4', data: b } : null
  }
  return null
}

/** Width and height, read from the file itself; null when it does not say. */
export const sizeOf = b => {
  const kind = kindOf(b)
  if (kind === 'png') return [b.readUInt32BE(16), b.readUInt32BE(20)]
  if (kind === 'gif') return [b.readUInt16LE(6), b.readUInt16LE(8)]
  if (kind === 'webp') { const f = b.toString('latin1', 12, 16); return b.length < 30 ? null : f === 'VP8X' ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)] : f === 'VP8 ' ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : f === 'VP8L' ? [1 + (b.readUInt32LE(21) & 0x3fff), 1 + (b.readUInt32LE(21) >>> 14 & 0x3fff)] : null }
  if (kind === 'jpg') for (let i = 2; i + 9 < b.length && b[i] === 0xff;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2) }
  return null
}

// The Chinese words are those for "before" and "after" a change, in both ways of writing.
const BEFORE = /\b(?:before|previously)\b|(?:\u4fee\u6539|\u6539\u52d5|\u6539\u52a8|\u66f4\u65b0)\u524d|\u4e4b\u524d|\u4ee5\u524d/i, AFTER = /\bafter\b|(?:\u4fee\u6539|\u6539\u52d5|\u6539\u52a8|\u66f4\u65b0)[\u5f8c\u540e]|\u4e4b[\u5f8c\u540e]/i
/** Which side of the change a caption says its picture shows: 'before', 'after', null when it says both, undefined when it says nothing. */
export const sideOf = s => { const t = String(s ?? '').replace(/[-_.]/g, ' '), b = BEFORE.test(t), a = AFTER.test(t); return b && a ? null : b ? 'before' : a ? 'after' : undefined }
const cells = l => l.trim().replace(/^\||\|$/g, '').split('|'), RULED = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/

const attr = (tag, k) => new RegExp(`\\b${k}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1] ?? ''
/** The pictures and films a text shows, in order, each with what it says about them, the heading and the label they stand under, and `when`:
 *  the side of the change it is, only if the page itself says so. `demo`: the part of the page it stands in says that its data is made up. */
export const shownIn = (text, from, base = null) => {
  const out = [], lines = String(text ?? '').replace(/<!--[\s\S]*?-->/g, '').split('\n'); let under = '', label = '', cols = null, section = []
  const close = () => { const demo = demoPage(section.join('\n')); for (const x of out) x.demo ??= demo; section = [] }
  const parts = lines.flatMap((l, i) => { if (!l.includes('|')) { cols = null; return [[l, null]] } if (lines[i + 1]?.includes('-') && RULED.test(lines[i + 1])) { cols = cells(l); return [[l, null]] } return cols ? cells(l).map((c, k) => [c, cols[k]?.trim() ?? null]) : [[l, null]] })
  for (const [line, col] of parts) {
    const h = /^#{1,6}\s+(.*)/.exec(line); if (h) { close(); under = h[1].trim(); label = '' }
    section.push(line)
    const l = /^\s*(?:\*\*|__)([^*]{1,60}?)(?:\*\*|__):?\s*$/.exec(line)?.[1] ?? /^\s*((?:before|after)\b[^.!?<]{0,40})$/i.exec(line)?.[1]; if (l) label = l.trim()
    const add = (src, alt) => {
      let url
      try { url = new URL(src.replace(/&amp;/g, '&'), base ?? undefined).href } catch { return }
      url = url.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\//, 'https://raw.githubusercontent.com/$1/')
      if (PLACE.test(url) && !/\.svg(?:$|\?)/i.test(url) && !out.some(x => x.url === url)) out.push({ url, when: [alt, col ?? label, under].map(sideOf).find(x => x !== undefined) ?? null, says: [under, col ?? label, alt, decodeURIComponent(url.split('/').pop()).replace(/[-_.]/g, ' ')].filter(Boolean).join('; ').slice(0, 300), from })
    }
    for (const [t] of line.matchAll(/<(?:img|video)\b[^>]*>/gi)) add(attr(t, 'src'), attr(t, 'alt'))
    for (const [, alt, src] of line.matchAll(/!\[([^\]]*)\]\(\s*<?([^\s)>]+)/g)) add(src, alt)
    const bare = /^\s*(https:\/\/github\.com\/user-attachments\/assets\/[\w-]+)\s*$/.exec(line); if (bare) add(bare[1], '')
  }
  close()
  return out
}

const ICON = /\b(?:icon|logo)\b/i
const tokens = s => new Set(String(s ?? '').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])
/** Up to six pictures for what is told, the likeliest first: from the change's own page, the notes, the product's front page, and the card.
 *  `barred(text)`: words the user leaves out; a comment or a name that holds one gives no picture. `stills(data)`: a few pictures out of a film. Gives { list, seen }: `seen` counts what was there at all. */
export const gather = async ({ hub, o, thing, tag = thing.tag, repo, refs = [], story, get = fetch, barred = () => false, stills = async () => [] }) => {
  const found = [], had = new Set(), read = async f => { try { return await f() } catch { return null } }
  if (repo) {
    for (const n of refs) { const p = await read(() => hub.read(`repos/${repo}/issues/${n}`)); found.push(...shownIn(p?.body, `page of #${n}`)) }
    if (tag) { const r = await read(() => hub.read(`repos/${repo}/releases/tags/${encodeURIComponent(tag)}`)); found.push(...shownIn(r?.body, `notes of ${tag}`)) }
    const r = await read(() => hub.read(`repos/${repo}/readme`))
    if (r?.content) found.push(...shownIn(Buffer.from(r.content, 'base64').toString('utf8'), 'front page of the project', `https://raw.githubusercontent.com/${repo}/HEAD/${r.path ?? ''}`))
  }
  // `had`: the card's own pictures, which often stand on the project's page as well.
  const want = tokens(story), score = x => [...tokens(x.says)].filter(w => want.has(w)).length * 2 + (x.from.startsWith('page') ? 3 : x.from.startsWith('notes') ? 1 : 0)
  const list = [], keep = (data, type, x) => { const s = sizeOf(data), own = x.from === 'the card', id = createHash('sha256').update(data).digest('hex'); if (s && s[0] >= (own ? THIN : 600) && s[1] >= (own ? THIN : 200) && !(s[0] === s[1] && ICON.test(x.says)) && list.length < MOST && !(had.has(id) && !own)) { if (own) had.add(id); list.push({ data, type, width: s[0], height: s[1], says: x.says, from: x.from, when: x.when ?? null, demo: !!x.demo }) } }
  if (thing.kind === 'card' && o) {
    // All of the card's comments: the pictures often came with an early one, and only talk after it. The newest of each name, and one of a light and a dark one.
    const r = await read(() => allOf(o, thing.n)), all = listed([...r?.item?.images ?? [], ...(r?.events ?? []).filter(e => !barred(e.data?.text ?? '')).flatMap(e => e.images ?? e.data?.images ?? [])]).filter(p => !ICON.test(p.name.replace(/[-_.]/g, ' ')) && !barred(p.name))
    const alone = [...new Map(all.map(p => [p.name.replace(/[-_ ](?:dark|light)(?=[-_ .]|$)/i, '').toLowerCase(), p])).values()], rank = p => (/\.gif$/i.test(p.name) ? -9 : 0) + (sideOf(p.name) ? 5 : 0) + score({ says: p.name.replace(/[-_.]/g, ' '), from: '' })
    for (const p of alone.map((p, i) => ({ p, i })).sort((a, b) => rank(b.p) - rank(a.p) || a.i - b.i).slice(0, OWN).map(x => x.p)) {
      const parts = []; let at = 0, x
      do { x = await readShown(p.path, at); if (x.ok) parts.push(Buffer.from(x.data, 'base64')); at = x.next } while (x.ok && at !== null)
      const b = Buffer.concat(parts)
      if (x.ok && b.length <= BIG) keep(b, x.type, { says: p.name, from: 'the card', when: sideOf(p.name) })
    }
  }
  // Two places are for the front page: a page about repairs often shows only measurements.
  // A moving picture is seen by its first moment only, which is often a title: it comes after the ones that stand still.
  const front = x => x.from.startsWith('front'), all = found.map((x, i) => ({ ...x, i, s: score(x) - (/\.gif(?:$|\?)/i.test(x.url) ? 9 : 0) })).sort((a, b) => b.s - a.s || a.i - b.i), few = Math.min(2, all.filter(front).length)
  // The two sides of the change come first, so that neither is left out for want of room: the likeliest "before", and the "after" that stands next below it.
  const was = all.filter(x => x.when === 'before' && !front(x)), pairs = was.map(b => [b, all.filter(x => x.when === 'after' && !front(x)).sort((x, y) => (x.i < b.i) - (y.i < b.i) || Math.abs(x.i - b.i) - Math.abs(y.i - b.i))[0]]).filter(p => p[1]), pair = pairs.sort((p, q) => q[0].s + q[1].s - p[0].s - p[1].s)[0] ?? []
  for (const x of [...new Set([...pair, ...all.filter(x => !front(x))])].slice(0, LOOK).concat( all.filter(front).slice(0, 4))) {
    if (list.length >= MOST) break
    if (!front(x) && list.length >= MOST - few) continue
    const f = await read(() => fetchOpen(x.url, get))
    if (!f) continue
    if (f.type === 'video/mp4') for (const d of await read(() => stills(f.data)) ?? []) keep(d, 'image/jpeg', { ...x, says: `${x.says} (from a film)` })
    else keep(f.data, f.type, x)
  }
  return { list, seen: found.length }
}
