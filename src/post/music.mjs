// The music of a film. It comes with the plugin, so nothing is fetched for it. A track is used only when its licence, its maker and where it is
// from are written down and the licence lets anybody use it commercially; the maker's name then goes into the post itself. No AI can hear any of
// it: the film is made with three kinds, and the user picks by ear.
import fs from 'node:fs'
import path from 'node:path'
import { LIMIT, weigh } from './leak.mjs'

export const MEDIA = path.resolve(import.meta.dirname, '../../media')
const FREE = /^(?:CC BY [34]\.0|CC0 1\.0)$/ // not NC, not ND: it is cut and used under a film; not SA either, or the film would have to be too
export const MOODS = ['bright', 'cinematic', 'relaxed']
const sound = t => t && ['id', 'file', 'title', 'by', 'source', 'licenseUrl'].every(k => typeof t[k] === 'string' && t[k]) && FREE.test(t.license) && MOODS.includes(t.mood) && t.bar > .8 && t.bar < 4 && Number.isInteger(t.lift) && /^[\w-]+\.m4a$/.test(t.file)
export const tracks = (dir = path.join(MEDIA, 'music')) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'catalog.json'), 'utf8')).filter(t => sound(t) && fs.existsSync(path.join(dir, t.file))).map(t => ({ ...t, path: path.join(dir, t.file) })) } catch { return [] } }

/** One of each kind, the one not heard for the longest first. `used`: ids of earlier films, the newest first. */
export const three = (used = [], all = tracks()) => MOODS.map(m => all.filter(t => t.mood === m).sort((a, b) => (used.indexOf(b.id) + 1 || 1e9) - (used.indexOf(a.id) + 1 || 1e9))[0]).filter(Boolean)

/** The line that names the maker in the post, and the whole of it, for the film's last picture and for whoever asks. */
export const creditOf = t => t.license.startsWith('CC0') ? null : `Music: ${t.title} by ${t.by}, ${t.license}`
export const wholeCredit = t => `Music: "${t.title}" by ${t.by}, ${t.license}, ${t.licenseUrl} (edited)`
/** The post as it goes to X: with the maker's name below it. */
export const withCredit = (post, credit) => credit ? `${post}\n\n${credit}` : post
/** What a post has to leave free, whichever track the user picks. */
export const creditRoom = (all = tracks()) => Math.max(0, ...all.map(creditOf).filter(Boolean).map(c => weigh(c) + 2))
export const fits = (post, credit) => weigh(withCredit(post, credit)) <= LIMIT

/** When each scene begins, on the half bars of a track. `need`: how long each has to be, in seconds. `from`: where in the track the film begins,
 *  so that the music opens up with the second scene. */
export const cues = (t, need) => {
  const unit = t.bar > 2.4 ? t.bar / 4 : t.bar / 2, at = [0]; let k = 0
  for (const s of need) at.push((k += Math.max(1, Math.ceil((s - .15) / unit))) * unit)
  return { at: at.slice(0, -1).map(x => +x.toFixed(4)), end: +at.at(-1).toFixed(4), from: +Math.max(0, t.lift * t.bar - at[1]).toFixed(4) }
}

const DB = { click: -7, rise: -13, turn: -12, lift: -13 } // quiet: they stand under the music
/** What ffmpeg is told so that the music and the small sounds stand under a film. `events`: [{ at, sound }]. Gives the inputs and the filter. */
export const mix = (t, { end, from: start = 0 }, events, dir = path.join(MEDIA, 'sound')) => {
  const l = events.filter(x => Object.hasOwn(DB, x.sound) && x.at >= 0 && x.at < end - .3).slice(0, 24)
  return {
    inputs: ['-i', t.path, ...l.flatMap(x => ['-i', path.join(dir, `${x.sound}.m4a`)])],
    // `from`: the number of the first of these inputs.
    filter: from => [`[${from}:a]atrim=${start}:${+(start + end).toFixed(4)},asetpts=N/SR/TB,afade=t=in:d=0.04,afade=t=out:st=${(end - 1.8).toFixed(3)}:d=1.75:curve=qsin,aresample=48000,aformat=channel_layouts=stereo[m]`,
      ...l.map((x, i) => `[${from + 1 + i}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${DB[x.sound]}dB,adelay=${Math.round(x.at * 1000)}:all=1[s${i}]`),
      `[m]${l.map((_, i) => `[s${i}]`).join('')}amix=inputs=${l.length + 1}:normalize=0:duration=first,highpass=f=28`].join(';')
  }
}
