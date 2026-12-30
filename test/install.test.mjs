// The plugin's own worker, src/worker.mjs, in a process of its own: with an empty home folder, and a made-up orca and claude that only write
// down that they were asked. What the drafts themselves do is in the other tests.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const home = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'install-')), bin = path.join(dir, 'bin'), log = path.join(dir, 'log')
  fs.mkdirSync(bin); fs.writeFileSync(log, '')
  const put = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\necho "${name} $*" >> '${log}'\n${body}\n`, { mode: 0o755 }), ok = r => `echo '${JSON.stringify({ ok: true, result: r })}'`
  put('orca', `case "$*" in "bot list"*) ${ok({ bots: [{ id: 'b1', name: 'helper' }], unreachable: [] })};; "bot item list"*) ${ok({ items: [], nextCursor: null })};; "repo list"*) ${ok({ repos: [] })};; *) echo '{"ok":false,"error":{"message":"no"}}';; esac`)
  for (const name of ['claude', 'gh', 'git']) put(name, 'exit 1')
  return { dir, bin, log, posts: path.join(dir, '.orca-task-cards', 'auto-posts') }
}
/** Runs `steps` in the started plugin and gives what they return. There: ask(name, input), nap(ms), asked() for the commands run so far, and wake() for an agent that stopped. */
const inside = (h, steps, given = null) => new Promise((yes, no) => {
  const body = `import fs from 'node:fs'
    globalThis.fetch = async () => { throw new Error('offline') }
    const { default: activate, deactivate } = await import(${JSON.stringify(new URL('../src/worker.mjs', import.meta.url).href)}), on = new Map(), given = ${JSON.stringify(given)}; let wake
    const start = () => activate({ log: () => {}, events: { on: (_, f) => { wake = f } }, panels: { handle: (k, f) => on.set(k, f), post: () => {} } })
    const ask = (name, input = {}) => on.get(name)(input), nap = ms => new Promise(r => setTimeout(r, ms)), asked = () => fs.readFileSync(${JSON.stringify(h.log)}, 'utf8').split('\\n').filter(l => /^(?:orca|claude)/.test(l))
    const result = await (${steps})({ start, ask, nap, asked, given, wake: () => wake() }); await deactivate(); process.stdout.write(JSON.stringify(result), () => process.exit(0))`
  const c = spawn(process.execPath, ['--input-type=module', '-e', body], { env: { HOME: h.dir, USERPROFILE: h.dir, PATH: `${h.bin}:/usr/bin:/bin`, ELECTRON_RUN_AS_NODE: '1' } }); let out = '', bad = ''
  c.stdout.on('data', d => out += d); c.stderr.on('data', d => bad += d); c.on('exit', k => k ? no(new Error(bad)) : yes(JSON.parse(out)))
})

test('newly installed it is off: no task is read and no AI is asked, until the switch is turned on; off again, it stops', async () => {
  const r = await inside(home(), async ({ start, ask, nap, asked, wake }) => {
    start(); await nap(4000); wake(); await nap(500)
    const on = (await ask('board.get')).posts.on, before = asked()
    await ask('post.set', { on: true }); await nap(6500); const during = asked()
    // Without the switch it would look again now: an agent stopped, and turning it on looks a few seconds later.
    await ask('post.set', { on: true }); await ask('post.set', { on: false }); wake(); await nap(6500)
    return { on, before, during, after: asked().slice(during.length) }
  })
  assert.equal(r.on, false); assert.deepEqual(r.before, [])
  assert.ok(r.during.some(l => l.startsWith('orca bot list'))); assert.ok(!r.during.some(l => l.startsWith('claude')))
  assert.deepEqual(r.after, [])
})

const mark = s => createHash('sha256').update(s).digest('hex'), folderOf = id => `${mark(id).slice(0, 20)}-0123abcd`
/** A post that is ready, written the way the plugin keeps it. */
const ready = (h, id, media, more = {}) => {
  fs.mkdirSync(h.posts, { recursive: true }); const post = `Words of ${id}`
  fs.writeFileSync(path.join(h.posts, `thing-${mark(id).slice(0, 20)}.json`), JSON.stringify({ id, kind: 'card', n: 1, title: id, at: Date.now(), found: Date.now(), ready: Date.now(), state: 'ready', post, tagged: true, checked: mark(post), blocked: [], media, ...more }))
}

test('the page gets the video of the post it names, and no other file, however it asks', async () => {
  const h = home(), film = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(6e5, 7)]), put = id => { const d = path.join(h.posts, 'media', folderOf(id)), f = path.join(d, 'video.mp4'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(f, film); return f }
  const mine = put('one'), others = put('two'), outside = path.join(h.dir, 'private.mp4'); fs.writeFileSync(outside, film)
  const video = file => ({ state: 'ready', kind: 'video', file, says: [], tracks: [], pick: null, at: 1 })
  ready(h, 'one', video(mine)); ready(h, 'two', video(others))
  // Its own note of where the video is could be wrong or changed: another post's, an absolute path outside, and a way out of the folder.
  ready(h, 'three', video(others)); ready(h, 'four', video(outside)); ready(h, 'five', video(`${path.join(h.posts, 'media', folderOf('five'))}/../../../../private.mp4`))
  const r = await inside(h, async ({ start, ask, given }) => {
    start(); const parts = []; let from = 0
    do { const p = await ask('post.part', { id: 'one', from }); if (!p.ok) return { parts: p }; parts.push(p.data); from = p.next } while (from !== null)
    const no = []; for (const id of ['three', 'four', 'five', ...given]) no.push(await ask('post.part', { id }), await ask('post.file', { id })); for (const track of ['../two/video.mp4', given[1]]) no.push(await ask('post.part', { id: 'one', track }))
    return { parts, no }
  }, ['../two', outside, '/etc/hosts', '', null, {}])
  assert.ok(r.parts.length > 1); assert.ok(Buffer.concat(r.parts.map(p => Buffer.from(p, 'base64'))).equals(film))
  assert.equal(r.no.length, 20); for (const x of r.no) assert.deepEqual(x, { ok: false, error: 'gone' })
})

test('two videos a day: asked for another one, it waits for tomorrow and does not begin', async () => {
  const h = home(), d = new Date(), day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5
  ready(h, 'one', { state: 'none', why: 'no_picture' })
  fs.writeFileSync(path.join(h.posts, 'memory.json'), JSON.stringify({ settings: { on: true }, since: Date.now(), today: { day, asked: 0, films: 2 } }))
  const r = await inside(h, async ({ start, ask, nap, asked }) => { start(); const said = await ask('post.film', { id: 'one' }); await nap(4500); return { ok: said.ok, media: (await ask('board.get')).posts.items[0].media, asked: asked() } })
  assert.equal(r.ok, true); assert.deepEqual([r.media.state, r.media.why], ['waiting', 'today']); assert.ok(!r.asked.some(l => l.startsWith('claude')))
  const kept = JSON.parse(fs.readFileSync(path.join(h.posts, 'memory.json'))); assert.equal(kept.today.films, 2)
})

test('a draft of version 0.1.0 with three kinds of music: it is there as it was, every one plays, the maker is named, and nothing is made anew', async () => {
  const h = home(), id = 'old', dir = path.join(h.posts, 'media', folderOf(id)); fs.mkdirSync(dir, { recursive: true })
  const tracks = ['bright', 'cinematic', 'relaxed'].map(mood => { const file = path.join(dir, `video-${mood}.mp4`); fs.writeFileSync(file, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.from(mood)])); return { id: mood, mood, title: 'Song', by: 'Maker', license: 'CC BY 3.0', source: 'https://example.com', credit: 'Music: Song by Maker, CC BY 3.0', whole: 'x', file, ms: 12e3 } })
  ready(h, id, { state: 'ready', kind: 'video', file: tracks[1].file, says: [], notes: [], issues: [], tracks, pick: 'cinematic', at: 1 })
  fs.writeFileSync(path.join(h.posts, 'memory.json'), JSON.stringify({ settings: { on: true, media: true }, since: Date.now() }))
  const before = fs.readdirSync(dir).sort(), r = await inside(h, async ({ start, ask, nap, asked }) => {
    start(); await nap(6500); const plays = []; for (const track of ['bright', 'cinematic', 'relaxed']) plays.push(Buffer.from((await ask('post.part', { id: 'old', track })).data, 'base64').subarray(12).toString())
    const p = (await ask('board.get')).posts; return { plays, error: p.error, music: p.music, post: p.items[0], claude: asked().filter(l => l.startsWith('claude')).length }
  })
  assert.deepEqual([r.plays, r.error, r.music, r.claude], [['bright', 'cinematic', 'relaxed'], null, '', 0])
  assert.deepEqual([r.post.state, r.post.media.state, r.post.media.pick, r.post.credit], ['ready', 'ready', 'cinematic', 'Music: Song by Maker, CC BY 3.0'])
  assert.ok(new URL(r.post.link).searchParams.get('text').endsWith('Music: Song by Maker, CC BY 3.0')); assert.deepEqual(fs.readdirSync(dir).sort(), before)
})
