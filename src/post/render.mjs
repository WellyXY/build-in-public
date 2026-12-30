// Turns a page into pictures and pictures into a film, with a browser that has no window and no icon in the Dock, and ffmpeg. Neither
// comes with the plugin and neither is ever installed by it: without them a post gets a picture instead.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import { envFor, find } from './ask.mjs'
import { cues, start, under } from './music.mjs'

export const FPS = 60
const LONG = 6e5 // for one film, at the very most
const SONG = 6e4 // to read the user's music
const LOUD = -14.5, PEAK = .8 // LUFS, and the highest a wave may go: about -2 dB
const SHELL = /^chrome-headless-shell(?:\.exe)?$|^headless_shell$/

/** Only the browser made for this. The everyday one would put its icon in the Dock each time. */
export const browser = (env = process.env, home = os.homedir()) => {
  const runs = f => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile() } catch { return false } }
  if (env.CHROME && SHELL.test(path.basename(env.CHROME)) && runs(env.CHROME)) return env.CHROME
  const at = ['.cache/puppeteer/chrome-headless-shell', '.cache/hyperframes/chrome', '.cache/iconless-test-browser', '.cache/ms-playwright', 'Library/Caches/ms-playwright', 'AppData/Local/ms-playwright'].map(d => path.join(home, d))
  const look = (d, deep) => {
    let l = []
    try { l = fs.readdirSync(d, { withFileTypes: true }) } catch { return null }
    const f = l.find(x => x.isFile() && SHELL.test(x.name)); if (f && runs(path.join(d, f.name))) return path.join(d, f.name)
    if (deep) for (const x of l.filter(x => x.isDirectory() && /headless|chrome|mac|linux|win|^\d/i.test(x.name)).sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }))) { const r = look(path.join(d, x.name), deep - 1); if (r) return r }
    return null
  }
  for (const d of at) { const f = look(d, 4); if (f) return f }
  return null
}
export const tools = () => ({ chrome: browser(), ffmpeg: find('ffmpeg') })

/** Is all of a picture there? A browser shows one that was cut off as if it were whole, with nothing where the rest should be. */
export const whole = b => {
  if (b[0] === 0x89) { const l = []; for (let i = 8; i + 12 <= b.length;) { const n = b.readUInt32BE(i), kind = b.toString('latin1', i + 4, i + 8); if (i + 12 + n > b.length) return false; if (kind === 'IDAT') l.push(b.subarray(i + 8, i + 8 + n)); if (kind === 'IEND') try { return inflateSync(Buffer.concat(l)).length > 0 } catch { return false } i += 12 + n } return false }
  if (b[0] === 0xff) return b.subarray(-4096).includes(Buffer.from([0xff, 0xd9]))
  if (b.toString('latin1', 0, 4) === 'RIFF') return b.length >= b.readUInt32LE(4) + 8
  return b.toString('latin1', 0, 3) !== 'GIF' || b.subarray(-64).includes(0x3b)
}

/** A page in that browser. It talks through a pipe, so no port is opened, and it can reach no address at all. */
export const openPage = async (chrome, signal, at = os.tmpdir()) => { // `at`: where its own files go; the film's folder is emptied also after a crash
  const home = fs.mkdtempSync(path.join(at, 'post-film-'))
  const p = spawn(chrome, ['--headless', '--remote-debugging-pipe', `--user-data-dir=${home}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--hide-scrollbars', '--force-color-profile=srgb', '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env: envFor(), signal, killSignal: 'SIGKILL' })
  const wait = new Map(); let id = 0, had = '', gone = null
  const end = why => { gone ??= new Error(why); for (const w of wait.values()) w.no(gone); wait.clear() }
  p.on('error', e => end(e.message)); p.on('exit', () => end('the browser stopped'))
  for (const s of [p.stdio[3], p.stdio[4]]) s.on('error', () => {})
  p.stdio[4].setEncoding('utf8').on('data', d => { had += d; const l = had.split('\0'); had = l.pop(); for (const x of l) { const m = JSON.parse(x), w = wait.get(m.id); if (w) { wait.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result) } } })
  const raw = (method, params = {}, sessionId) => gone ? Promise.reject(gone) : new Promise((ok, no) => { wait.set(++id, { ok, no }); p.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0') })
  const close = async () => { if (p.exitCode === null && p.signalCode === null) { p.kill('SIGKILL'); await new Promise(ok => { p.once('exit', ok); setTimeout(ok, 3e3) }) } fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }) }
  try {
    let targetId = null, sessionId = null
    // Each page gets a tab of its own. In a tab that had one before, the names of its script are taken: the new script would not run, and the old
    // one would go on showing the old scenes.
    const fresh = async () => { const old = targetId; ({ targetId } = await raw('Target.createTarget', { url: 'about:blank' })); ({ sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true })); if (old) await raw('Target.closeTarget', { targetId: old }) }
    await fresh()
    const say = (m, x) => raw(m, x, sessionId), run = async expression => { const r = await say('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'the page failed'); return r.result.value }
    return {
      run, close,
      show: async (html, width, height) => {
        for (const [, x] of html.matchAll(/src="data:image\/[a-z+]+;base64,([^"]*)/g)) if (!whole(Buffer.from(x, 'base64'))) throw new Error('a picture is not all there')
        await fresh()
        await say('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
        const { frameTree } = await say('Page.getFrameTree')
        await say('Page.setDocumentContent', { frameId: frameTree.frame.id, html })
        await run('Promise.all([...document.images].map(i => i.decode().catch(() => {}))).then(() => window.toned).then(() => 1)')
        if (await run('[...document.images].some(i => !i.naturalWidth)')) throw new Error('a picture could not be opened')
      },
      shot: async (format = 'jpeg', quality = 93) => Buffer.from((await say('Page.captureScreenshot', { format, ...format === 'jpeg' ? { quality } : {}, optimizeForSpeed: format === 'png' })).data, 'base64')
    }
  } catch (e) { await close(); throw e }
}

/** Runs ffmpeg and gives what it wrote to its output, or with `say` what it told of itself. */
const ff = (bin, args, { input = null, signal, say = false, timeout = LONG } = {}) => new Promise((ok, no) => {
  const p = spawn(bin, ['-hide_banner', '-loglevel', say ? 'info' : 'error', '-nostats', '-nostdin', '-y', ...args], { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], env: envFor(), signal, killSignal: 'SIGKILL', timeout }), out = []; let bad = ''
  p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => { bad = (bad + d).slice(say ? -6e4 : -400) })
  p.on('error', no); p.on('close', (c, sig) => c === 0 ? ok(say ? bad : Buffer.concat(out)) : no(new Error(`ffmpeg: ${bad.trim().slice(-400) || (sig ? `stopped by ${sig}` : `ended with ${c}`)}`)))
  if (input) { p.stdin.on('error', () => {}); input(p.stdin).then(() => p.stdin.end(), e => { p.kill('SIGKILL'); no(e) }) }
})
const pour = async (to, b) => { if (!to.write(b)) await new Promise(ok => { const go = () => { to.off('drain', go); to.off('close', go); ok() }; to.on('drain', go); to.on('close', go) }); if (to.destroyed) throw new Error('ffmpeg stopped') }

/** How loud a file is as people hear it, and how high its waves go. A number is all that can be known here: nobody has listened. */
export const loudness = async (ffmpeg, file, signal) => {
  const s = await ff(ffmpeg, ['-i', file, '-map', '0:a', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { say: true, signal }), end = s.slice(s.lastIndexOf('Summary:')), n = r => Number(r.exec(end)?.[1] ?? NaN)
  return { lufs: n(/I:\s+(-?[\d.]+) LUFS/), peak: n(/Peak:\s+(-?[\d.]+) dBFS/) }
}
const TINY = [96, 54]
const tiny = b => Array.from({ length: Math.floor(b.length / (TINY[0] * TINY[1])) }, (_, i) => b.subarray(i * TINY[0] * TINY[1], (i + 1) * TINY[0] * TINY[1]))
/** Is every scene of the finished file the one the page shows now? A film with a frame too few, an empty scene, or a scene that is an older or
 *  another picture is not a film: it stops here, and nothing is put in its place. */
export const verify = async ({ page, ffmpeg, file, frames, sound, signal }) => {
  const s = (await ff(ffmpeg, ['-xerror', '-i', file, '-map', '0:v', '-f', 'null', '-progress', 'pipe:1', '-'], { signal })).toString(), had = Number(/frame=(\d+)(?![\s\S]*frame=)/.exec(s)?.[1])
  if (had !== frames) throw new Error(`the film has ${had} pictures and should have ${frames}`)
  if (sound) await ff(ffmpeg, ['-xerror', '-i', file, '-map', '0:a', '-f', 'null', '-'], { signal })
  const at = (await page.run('rests()')).map(ms => Math.round(ms / 1000 * FPS)), gray = `scale=${TINY.join(':')}:flags=area,format=gray`
  const is = tiny(await ff(ffmpeg, ['-i', file, '-vf', `select='${at.map(n => `eq(n\\,${n})`).join('+')}',${gray}`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { signal }))
  const now = tiny(await ff(ffmpeg, ['-f', 'image2pipe', '-c:v', 'mjpeg', '-i', '-', '-vf', gray, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { signal, input: async to => { for (const n of at) { await page.run(`at(${n * 1000 / FPS})`); await pour(to, await page.shot()) } } }))
  for (const [i] of at.entries()) {
    if (!is[i] || !now[i]) throw new Error(`scene ${i + 1} is missing`)
    let off = 0, sum = 0; is[i].forEach((v, k) => { off += Math.abs(v - now[i][k]); sum += v })
    const mean = sum / is[i].length, spread = Math.sqrt(is[i].reduce((n, v) => n + (v - mean) ** 2, 0) / is[i].length)
    if (off / is[i].length > 5) throw new Error(`scene ${i + 1} is not the one that was planned`)
    if (spread < 1.5) throw new Error(`scene ${i + 1} is empty`)
  }
}
/** The film of a page (stage.mjs). `need`: how long each scene has to be. `music`: a file of the user's own. Without one, or when it can't be used, the
 *  film has no sound at all, and `sound` is null. */
export const film = async ({ page, ffmpeg, file, music = null, need, signal }) => {
  const times = cues(need)
  await page.run(`cut(${JSON.stringify(times)})`)
  const bad = await page.run('faults()')
  if (bad.length) throw new Error(bad.join(', '))
  const n = Math.round(times.end * FPS), t = `${file}.new.mp4`, wav = `${file}.new.wav`, late = Date.now() + LONG
  try {
    let was = null
    // The words of ffmpeg name the file, so they are not passed on.
    if (music) try { if (!(await ff(ffmpeg, start(music), { signal, timeout: SONG })).length) throw new Error('no sound'); await ff(ffmpeg, [...under(music, times.end), '-map_metadata', '-1', '-c:a', 'pcm_s24le', wav], { signal, timeout: SONG }); was = await loudness(ffmpeg, wav, signal); if (!(was.lufs > -60)) was = null } catch { if (signal?.aborted) throw new Error('stopped') }
    await ff(ffmpeg, ['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', ...was ? ['-i', wav] : [], '-map', '0:v', ...was ? ['-map', '1:a'] : [], '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', ...was ? ['-af', `volume=${(LOUD - was.lufs).toFixed(2)}dB,alimiter=limit=${PEAK}:level=false`, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000'] : [], '-map_metadata', '-1', '-movflags', '+faststart', t], { signal, input: async to => {
      for (let i = 0; i < n; i++) {
        if (Date.now() > late) throw new Error('it took too long')
        await page.run(`at(${i * 1000 / FPS})`)
        await pour(to, await page.shot())
      }
    } })
    await verify({ page, ffmpeg, file: t, frames: n, sound: !!was, signal })
    const sound = was && await loudness(ffmpeg, t, signal)
    fs.chmodSync(t, 0o600); fs.renameSync(t, file)
    return { ms: times.end * 1000, frames: n, sound }
  } finally { fs.rmSync(t, { force: true }); fs.rmSync(wav, { force: true }) }
}
/** Pictures on one sheet. `every`: a picture of the film for so many seconds. */
export const sheet = async (ffmpeg, file, { every, width, cols, rows, skip = 0, signal }) => ff(ffmpeg, ['-ss', String(skip), '-i', file, '-vf', `fps=1/${every}:start_time=0:round=up,scale=${width}:-2,tile=${cols}x${rows}:padding=8:color=0x808080`, '-frames:v', '1', '-q:v', '3', '-f', 'image2pipe', '-c:v', 'mjpeg', '-'], { signal })
/** The same out of pictures. */
export const board = async (ffmpeg, pics, { width, cols, signal }) => ff(ffmpeg, ['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '1', '-i', '-', '-vf', `scale=${width}:-2,tile=${cols}x${Math.ceil(pics.length / cols)}:padding=8:color=0x808080`, '-frames:v', '1', '-q:v', '3', '-f', 'image2pipe', '-c:v', 'mjpeg', '-'], { signal, input: async to => { for (const p of pics) await pour(to, p) } })

/** What can be measured of a film somebody made: how long, how large, how often it changes, how long it rests, whether it has sound; and eight pictures. */
export const measure = async (ffmpeg, data, signal) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'post-ref-')), f = path.join(d, 'in.mp4')
  try {
    fs.writeFileSync(f, data, { mode: 0o600 })
    const said = await ff(ffmpeg, ['-i', f, '-t', '120', '-vf', 'fps=10', '-f', 'null', '-'], { say: true, signal }), [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(said) ?? [], seconds = Number(h) * 3600 + Number(m) * 60 + Number(s)
    const [, w, hh] = /Video:.*?(\d{2,5})x(\d{2,5})/.exec(said) ?? [], sound = /Audio:/.test(said)
    const raw = tiny(await ff(ffmpeg, ['-t', '120', '-i', f, '-vf', `fps=10,scale=${TINY.join(':')}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { signal }))
    const move = raw.slice(1).map((b, i) => { let n = 0; b.forEach((v, k) => { n += Math.abs(v - raw[i][k]) }); return n / b.length }), still = move.map(x => x < .35)
    const rests = []; let run = 0; for (const x of [...still, false]) if (x) run++; else { if (run >= 4) rests.push(run / 10); run = 0 }
    // A new scene: much of the picture changes within half a second, and not again for a second.
    let last = -20; const turns = []; move.forEach((_, i) => { const n = move.slice(i, i + 5).reduce((a, b) => a + b, 0); if (n > 14 && i - last > 10) { turns.push(i / 10); last = i } })
    const mid = l => l.length ? [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] : 0, light = raw.reduce((n, b) => n + b.reduce((a, v) => a + v, 0) / b.length, 0) / raw.length
    const every = Math.min(seconds, 120) / 8
    return { seconds: +seconds.toFixed(1), width: Number(w), height: Number(hh), sound, ...sound ? await loudness(ffmpeg, f, signal) : {}, scenes: turns.length + 1, scene: +(Math.min(seconds, 120) / (turns.length + 1)).toFixed(1), still: Math.round(100 * still.filter(Boolean).length / still.length), rest: mid(rests), dark: light < 100, sheet: await sheet(ffmpeg, f, { every, width: 640, cols: 2, rows: 4, skip: every / 2, signal }) }
  } finally { fs.rmSync(d, { recursive: true, force: true }) }
}
/** Three pictures out of a film. */
export const stills = async (ffmpeg, data, signal) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'post-still-')), f = path.join(d, 'in.mp4'), out = []
  try {
    fs.writeFileSync(f, data, { mode: 0o600 })
    const all = await ff(ffmpeg, ['-i', f, '-vf', 'fps=2,scale=\'min(1920,iw)\':-2', '-frames:v', '60', '-q:v', '3', '-f', 'image2', path.join(d, 's%03d.jpg')], { signal }).then(() => fs.readdirSync(d).filter(x => /^s\d+\.jpg$/.test(x)).sort())
    for (const k of [.15, .5, .9]) { const x = all[Math.floor(k * (all.length - 1))]; if (x) out.push(fs.readFileSync(path.join(d, x))) }
  } finally { fs.rmSync(d, { recursive: true, force: true }) }
  return out
}
