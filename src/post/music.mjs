// The sound of a film. The plugin brings none: a film is silent, unless the user names a music file of their own in Settings. That file is only
// read, on this computer, and nobody but the user can know what it is or who made it.
// Drafts made by version 0.1.0 can still have a choice of music. The line that names its maker belongs to the post, and is put there below.
import path from 'node:path'
import { LIMIT, weigh } from './leak.mjs'

export const MEDIA = path.resolve(import.meta.dirname, '../../media')
/** The post as it goes to X: with the maker's name below it. */
export const withCredit = (post, credit) => credit ? `${post}\n\n${credit}` : post
export const fits = (post, credit) => weigh(withCredit(post, credit)) <= LIMIT

const BEAT = .75
/** When each scene begins, on an even beat. `need`: how long each has to be, in seconds. */
export const cues = need => {
  const at = [0]; let k = 0
  for (const s of need) at.push((k += Math.max(1, Math.ceil((s - .15) / BEAT))) * BEAT)
  return { at: at.slice(0, -1), end: at.at(-1) }
}

const SOUNDS = 'mp3,mov,wav,w64,aiff,caf,au,flac,ogg,aac,ac3,eac3,amr,ape,wv,tta,asf,matroska'
const from = file => ['-protocol_whitelist', 'file', '-format_whitelist', SOUNDS, '-i', file, '-map', '0:a:0']
/** The same for its first second only, as plain numbers: when there are none, the file has no sound in it, and playing it over and over would never end. */
export const start = file => ['-t', '1', ...from(file), '-f', 's16le', '-']
/** What ffmpeg is told so that a file of the user's becomes the sound of a film: from its beginning, again from there when it is shorter than the
 *  film, and faded out at the end. Only kinds of file that hold their sound themselves are
 *  read, whatever the file is called: a list that names other files, on this computer or elsewhere, gets none of them opened. */
export const under = (file, end) => ['-stream_loop', '-1', ...from(file), '-af', `atrim=0:${end},asetpts=N/SR/TB,afade=t=in:d=0.04,afade=t=out:st=${(end - 1.8).toFixed(3)}:d=1.75:curve=qsin,aresample=48000,aformat=channel_layouts=stereo,highpass=f=28`, '-t', String(end)]
