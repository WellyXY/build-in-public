// An example film, when the user gave one: a video attached to the card and called so, or a line on the card that points to it. It is measured, and what
// was measured is written down, before anything is planned. Without one the film is planned as always: nobody is asked and nothing waits.
// Only the places pictures may come from are opened (pictures.mjs). A link to X or anywhere else is not fetched, and the card says so.
import { filesIn, readShown } from '../shown.mjs'
import { fetchOpen } from './pictures.mjs'
import { reader } from './prompts.mjs'

// "Reference (film)", in English and both ways of writing Chinese.
const NAMED = /(?:^|[^a-z])ref(?:erence)?(?:[^a-z]|$)|\u53c3\u8003|\u53c2\u8003/i
const LINE = /^\s*(?:reference(?:[ -](?:film|video))?|\u53c3\u8003\u5f71\u7247|\u53c2\u8003\u5f71\u7247|\u53c2\u8003\u89c6\u9891)\s*[:\uff1a]\s*(\S.*)$/im
/** { data } | { closed: true } when there is one that may not be opened | null when the user gave none. */
export const referenceOf = async ({ o, thing, get }) => {
  if (thing.kind !== 'card' || !o) return null
  let r; try { r = await o.call('item', 'events', 'bot', 'item', 'show', String(thing.n)) } catch { return null }
  const texts = [r?.item?.description, ...(r?.events ?? []).map(e => e.data?.text ?? e.data?.comment)].filter(Boolean).map(String), line = texts.map(t => LINE.exec(t)?.[1].trim()).filter(Boolean).at(-1) ?? null
  const all = texts.flatMap(t => filesIn(t).videos), one = all.findLast(v => line ? line.includes(v.name) : NAMED.test(v.name)) ?? all.findLast(v => NAMED.test(v.name))
  if (one) { const parts = []; let at = 0, x; do { x = await readShown(one.path, at); if (x.ok) parts.push(Buffer.from(x.data, 'base64')); at = x.next } while (x.ok && at !== null); return x.ok ? { data: Buffer.concat(parts) } : { closed: true } }
  if (!line) return null
  const url = /https:\/\/\S+/.exec(line)?.[0]
  if (url) try { const f = await fetchOpen(url, get); if (f?.type === 'video/mp4') return { data: f.data } } catch {}
  return { closed: true }
}
/** Measured, and looked at. Gives { sheet, notes: words for the plan, short: a line for the card }. */
export const study = async ({ data, r, ffmpeg, ask, signal }) => {
  const m = await r.measure(ffmpeg, data, signal), a = await ask('reader', reader, `EIGHT PICTURES OUT OF A FILM OF ${m.seconds} SECONDS`, [{ type: 'image/jpeg', data: m.sheet }]).catch(e => { if (e.why && e.why !== 'error' || signal?.aborted) throw e; return null })
  const pct = x => Number.isFinite(x) ? `${Math.round(x * 100)}% of the height` : 'not known', short = `${m.seconds} s, ${m.scenes} scenes, about ${m.scene} s each, at rest ${m.still}% of the time, ${m.sound ? `sound at ${m.lufs} LUFS` : 'no sound'}`
  return { sheet: m.sheet, dark: m.dark, scene: m.scene, short, notes: [`Measured: ${short}. ${m.width}x${m.height}, ${m.dark ? 'dark' : 'light'}. It rests about ${m.rest} s at a time.`, ...a ? [`Largest words: ${pct(a.heading)}; words inside the product: ${pct(a.product)}; at most ${a.words} words at once.`, `Layout: ${a.layout}`, `Camera: ${a.camera}`, `Look: ${a.look}`, `Learn from it: ${(Array.isArray(a.good) ? a.good : []).join('; ')}`] : []].join('\n') }
}
