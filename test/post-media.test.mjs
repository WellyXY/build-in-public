// What stands below a post, and the film or picture that comes with it. No real browser and no network: only what decides.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { inPost, make } from '../src/post/media.mjs'
import { find } from '../src/post/ask.mjs'
import { film as real, openPage } from '../src/post/render.mjs'
import { start, under } from '../src/post/music.mjs'
import { covered, endPlace, seenBy, stage } from '../src/post/stage.mjs'
import { fetchOpen, gather, shownIn } from '../src/post/pictures.mjs'
import { demoOf, releaseStory } from '../src/post/sources.mjs'
import { accounts, finish, roomFor, saysPlugin } from '../src/post/tail.mjs'
import { isOpen, weigh } from '../src/post/leak.mjs'
import { postCards, postsPage } from '../panel/posts.mjs'
import { tagged } from '../src/post/index.mjs'
import { brain, H, item, setup, temp } from './post-fake.mjs'

const png = (() => { const b = Buffer.alloc(40); b.writeUInt32BE(0x89504e47, 0); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(1200, 16); b.writeUInt32BE(800, 20); return b })()
const reply = (status, headers = {}, body = png) => ({ ok: status === 200, status, headers: new Headers(headers), body: [body] })
const AT = 'https://github.com/user-attachments/assets/a-1', CARD = (() => { const d = process.env.ORCA_USER_DATA_PATH = temp(), at = path.join(d, 'agent-session-attachments', 'a'); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'list.png'), png); return { path: path.join(at, 'list.png'), name: 'list.png' } })()

test('below the post, on a line of its own: the account the user typed, and none when the user typed none', () => {
  const last = lines => finish('It works.', { ats: accounts({ repo: 'me/tool' }, 'It works.', lines), topics: ['macOS'] }).split('\n\n').at(-1)
  assert.equal(last(['tool @tool_app', 'other @other_app']), '@tool_app @orca_build #BuildInPublic #macOS')
  assert.equal(last(['other @other_app']), '@orca_build #BuildInPublic #macOS')
  // The words get the room that the last line leaves, and not one character more; two subjects always stand there. X counts a Chinese character twice and an address as 23.
  const topics = ['OpenSource', 'Photography', 'SelfHosted'], ats = ['@tool_app', '@orca_build'], link = 'https://example.com/a-very-long-address/that/x/counts/as/twenty-three', credit = 'Music: Enthusiast by Tours, CC BY 3.0'
  for (const spare of [0, weigh(credit) + 2]) for (const [more, sum] of [[0, 280], [1, 281]]) {
    const room = roomFor(link, ats, spare, topics) + more, post = finish(`\u4e2d\u6587${'a'.repeat(room - 4)}`, { link, ats, topics, spare }), all = spare ? `${post}\n\n${credit}` : post
    assert.equal(weigh(all), sum); assert.ok(post.endsWith('\n\n@tool_app @orca_build #BuildInPublic #OpenSource #Photography'))
  }
})

test('a release of the user\'s own plugin for Orca is told from one that only mentions Orca, is for another Orca, or is somebody else\'s; Orca stands below every post', async () => {
  const hub = (description, plugin = true, readme = '') => ({ read: async p => { if (p.includes('/releases/tags/')) return { body: 'n' }; if (p.endsWith('/readme')) return { content: Buffer.from(readme).toString('base64') }; if (p.endsWith('/orca-plugin.json')) { if (plugin) return { type: 'file' }; throw new Error('404') } return { description } } })
  const at = async (h, priv = false, own = true, lines = []) => { const t = { repo: 'me/tool', tag: 'v1' }; return accounts(t, 'It works.', lines, (await releaseStory(h, t, priv, own)).orca).join(' ') }
  assert.equal(await at(hub('An Orca plugin that shows your tasks')), '@orca_build')
  assert.equal(await at(hub('Task cards', true, '# Cards\n\nA **plugin for [Orca](https://x.y)**.')), '@orca_build')
  assert.equal(await at(hub('看任務的 Orca 外掛'), false, true, ['@me', 'other @o']), '@me @orca_build')
  for (const [h, ...x] of [[hub('Notes app. Built with Orca')], [hub('Not an Orca plugin')], [hub('A plugin for Orca, the screen reader', false)], [hub('Profiles for OrcaSlicer')], [hub('An Orca plugin'), true], [hub('An Orca plugin'), false, false]]) { assert.equal(await at(h, ...x), '@orca_build'); assert.equal((await releaseStory(h, { repo: 'me/tool', tag: 'v1' }, x[0] ?? false, x[1] ?? true)).orca, false) }
  assert.ok(saysPlugin('a plug-in for Orca')); assert.ok(!saysPlugin('Runs next to Orca, with plugins of its own'))
})

test('only what a stranger can open is fetched, with none of the user\'s sign-ins; a way that leads to a sign-in or inside a network ends', async () => {
  const via = async to => { const asked = [], r = await fetchOpen(AT, async (u, o) => { asked.push([u, o]); return u === AT ? reply(302, { location: to }) : reply(200) }); return { r, asked } }
  const good = await via('https://objects.githubusercontent.com/x.png')
  assert.equal(good.r.type, 'image/png'); for (const [, o] of good.asked) assert.deepEqual([o.headers, o.credentials], [undefined, 'omit'])
  for (const to of ['https://github.com/login?return_to=x', 'http://127.0.0.1/x', 'https://localhost/x', 'https://192.168.1.2/x', 'https://example.com/x.png']) { const { r, asked } = await via(to); assert.deepEqual([r, asked.length], [null, 1], to) }
})

const POST = 'You lose your place in a long list. Now it stays where you left it. Scroll back at any time.\n\n#BuildInPublic', LINK = 'https://github.com/me/tool/pull/1'
const pictures = (n, x = {}) => Array.from({ length: n }, (_, i) => ({ n: i + 1, real: true, made_up: false, headless: false, list: null, fits: 'change', signs: [], ...x[i + 1] }))
const plain = (n = 1, box = null) => ({ hook: { say: 'You lose your place in a long list.' }, scenes: [{ n, box, say: 'Now it stays where you left it.', part: 'result' }] })
/** One post with one public picture. `eye`: what the last check says each time. `critic`: what whoever sees the film first says each time. */
const shoot = async ({ eye = () => ({}), tools = { chrome: 'c', ffmpeg: 'f' }, body = `![the list](${AT})`, film, direct, kind = 'release', demo = false, link = LINK, known = async () => true, critic = () => ({}), keys = () => ({}), dir = temp(), run = () => 1, ...x } = {}) => {
  const looked = [], asked = []
  const r = { stills: async () => [], sheet: async () => png, board: async () => png, openPage: async () => ({ show: async h => { looked.push(h) }, shot: async () => png, run: async s => run(s, looked.at(-1)) !== 1 ? run(s, looked.at(-1)) : s === 'faults()' ? [] : s === 'rests()' ? [0, 1, 2] : 1, close: async () => {} }), film: film ?? (async ({ file }) => { fs.writeFileSync(file, 'film'); return { ms: 12e3 } }) }
  let k = 0
  const m = await make({ thing: { kind, demo, n: 1 }, o: { call: async () => ({ item: { images: [CARD] }, events: [] }) }, post: POST, repo: 'me/tool', link, known, refs: [1], story: 'list', folder: dir, r, tools: () => tools, get: async () => reply(200), safe: async t => /dana|@\w+\.com/i.test(t) ? [{}] : [], ...x,
    hub: { read: async p => { if (p.endsWith('issues/1')) return { body }; throw new Error('none') } },
    ask: async (job, system, material, pics) => {
      asked.push({ job, material }); const n = asked.filter(a => a.job === job).length
      if (job === 'direct') return (typeof direct === 'function' ? direct(material, pics) : direct) ?? { pictures: pictures(pics.length), ...plain() }
      const headings = job === 'eye' ? null : JSON.parse(/const P=(\[.*?\]),SIZE=/.exec(looked.findLast(h => h.includes('const P=')))[1]).filter(s => s.type === 'show' && s.say).map(s => ({ says: s.say, named: [], missing: [] }))
      if (job === 'keys') return { ok: true, cut: [], must: [], headings, ...keys(n) }
      if (job === 'blind') return { product: 'Tool', new: 'the list keeps its place' }
      if (job === 'critic') return { ok: true, private: false, same: true, off: [], cut: [], must: [], headings, ...critic(n) }
      return ++k, { pictures: pics.map((p, i) => ({ n: i + 1, text: 'My list', unread: false, block: false, hide: [], signs: [], ...eye(k, i + 1, p) })) }
    } })
  return { ...m, looks: k, looked, asked, dir }
}
/** The scenes of the film that was made last. */
const scenes = m => JSON.parse(/const P=(\[.*?\]),SIZE=/.exec(m.looked.findLast(h => h.includes('const P=')))[1])

test('names stay only on pictures from the public project the post leads to, and only those of its accounts; mail and customers never do', async () => {
  const one = (kind, who = null) => ({ block: true, hide: [{ what: 'x', kind, who, box: [.1, .1, .2, .1] }] }), account = one('account', 'octo'), barred = m => m.looked.some(h => /<b style/.test(h))
  const rows = [ // the picture's project is public; the post leads to it; what is seen; does it stay
    [true, LINK, account, true], [true, 'https://github.com/other/thing', account, false], [false, LINK, account, false],
    [new Error('no answer'), LINK, account, false], [undefined, LINK, account, false], [true, null, account, false],
    [true, LINK, one('person'), false], [true, LINK, one('other'), false], [true, LINK, one(undefined, 'octo'), false], [true, LINK, one('account'), false]]
  for (const [open, link, eye, stays] of rows) {
    const m = await shoot({ link, known: async () => { if (open instanceof Error) throw open; return open }, eye: k => k === 1 ? eye : {} })
    assert.deepEqual([m.kind, barred(m), m.people], ['video', !stays, stays ? 1 : 0], JSON.stringify([String(open), link, eye.hide]))
  }
  const card = await shoot({ kind: 'card', body: '', eye: k => k === 1 ? account : {} }); assert.ok(barred(card)) // attached to the card: nobody knows where it is from
  const mail = await shoot({ eye: () => ({ ...account, text: 'octo octo@example.com' }) }); assert.deepEqual([mail.state, mail.why], ['none', 'held'])
})

test('made-up data that no page owns up to is left out of the film, and the card says so; example data that is called so goes in, and the film says so', async () => {
  const near = s => `## Proof\n\n${s}\n\n![the list](${AT})`
  assert.equal((await shoot({ body: near('Dev build.') })).kind, 'video')
  // The page owns up to it: the real product with example data, and the film says so. Nobody owns up to it: left out.
  for (const x of [{ body: near('Dev build with sample data.') }, { kind: 'card', body: '', demo: true }]) { const m = await shoot({ ...x, direct: { pictures: pictures(1, { 1: { made_up: true } }), ...plain() } }); assert.equal(m.kind, 'video'); assert.match(scenes(m).at(-1).foot, /example data/) }
  { const m = await shoot({ direct: { pictures: pictures(1, { 1: { made_up: true } }), ...plain() } }); assert.deepEqual([m.state, m.file], ['none', undefined]); assert.ok(m.why && m.notes.length) }
  for (const s of ['The people in the pictures are made up.', 'Screenshots with demo data.', '\u756b\u9762\u88e1\u7684\u6578\u5b57\u662f\u793a\u7bc4\u8cc7\u6599']) assert.ok(demoOf(s), s)
  for (const s of ['', 'It shows who is first.', 'There is no demo data in the pictures.', 'The demo went well.', 'I made up my mind. The pictures are attached.']) assert.ok(!demoOf(s), s)
})

test('a list that is there in full is in the film with its first rows; a picture with only its title is not', async () => {
  const two = [1, 2].map(n => `![list ${n}](${AT}${n})`).join('\n'), rows = [0, .2, .4].map(y => [.1, y + .1, .5, .15])
  const full = await shoot({ body: two, direct: (_, pics) => ({ pictures: pictures(pics.length, { 2: { list: { rows: 6, first: rows, whole: [0, 0, 1, 1] } } }), ...plain(1) }) })
  const s = scenes(full).find(s => s.lift?.length === 3); assert.ok(s); assert.ok(s.box[0] <= .1 && s.box[1] <= .1 && s.box[1] + s.box[3] >= .65)
  const bare = await shoot({ body: two, direct: (_, pics) => ({ pictures: pictures(pics.length, { 1: { headless: true } }), ...plain(1) }) })
  assert.ok(bare.kind !== 'video' && !bare.looked.some(h => h.includes('const P=')) && bare.notes.length)
})

test('one broken scene: it stops, hands over nothing, and what an earlier try left is gone', async () => {
  const dir = temp(), old = path.join(dir, 'video.mp4'); fs.writeFileSync(old, 'an older film')
  for (const x of [{ film: async () => { throw new Error('scene 2 is not the one that was planned') } }, { run: s => s === 'faults()' ? ['the picture of scene 2 is missing'] : 1 }]) {
    const m = await shoot({ dir, ...x }); assert.deepEqual([m.state, m.file, m.cover, fs.existsSync(old)], ['none', undefined, undefined, false]); assert.match(m.detail, /^Scene 2 .*\.$/) // in words for people, not those of the program
  }
})

test('sent back twice at most, then the film comes with what is still wrong; a small thing is looked at once; one that is private is not handed over', async () => {
  const bad = () => ({ ok: false, must: [{ at: 3, what: 'The words are too small', fix: 'go closer' }] }), count = (m, job) => m.asked.filter(a => a.job === job).length
  const m = await shoot({ critic: bad }); assert.deepEqual([m.kind, count(m, 'critic'), m.issues.map(x => x.what)], ['video', 3, ['The words are too small']]); assert.ok(m.asked.filter(a => a.job === 'direct').at(-1).material.includes('The words are too small'))
  const once = await shoot({ critic: n => n === 1 ? bad() : {} }); assert.deepEqual([count(once, 'critic'), once.issues], [2, []])
  const small = await shoot({ critic: bad, big: false }); assert.deepEqual([small.kind, count(small, 'critic'), count(small, 'keys'), small.issues.length], ['video', 1, 0, 1])
  const weak = await shoot({ keys: bad }); assert.deepEqual([weak.kind, count(weak, 'keys'), count(weak, 'critic'), weak.issues.length], ['picture', 3, 0, 1])
  assert.equal((await shoot({ critic: () => ({ private: true }) })).why, 'held')
  assert.match(postsPage({ posts: { items: [{ id: 'a', state: 'ready', where: 'you', title: 't', post: 'x', at: 1, media: { state: 'ready', kind: 'video', name: 'v.mp4', issues: m.issues, notes: [], tracks: [] } }] } }, { folds: { 'post:a': true } }, 2).map(x => x.html).join(''), /The words are too small/)
})

test('two scenes that are alike become one and the film is made; nothing else that is wrong is let through with them', async () => {
  const rows = [0, .2, .4].map(y => [.1, y + .1, .5, .15]), list = { rows: 6, first: rows, whole: [0, 0, 1, 1] }, old = { at: 3, what: 'Shows the same slide as scene 2, only closer; two scenes in a row show the same thing.', fix: 'Merge them' }
  const say = ['Now it stays where you left it.', 'Scroll back at any time.'], go = (x, l = null, n = 2) => shoot({ direct: (_, pics) => ({ pictures: pictures(pics.length, { 1: { list: l } }), hook: plain().hook, scenes: say.slice(0, n).map((s, i) => ({ n: 1, part: 'result', box: i ? [.05, .05, .6, .6] : [.5, .8, .4, .15], lift: i && l ? rows : [], say: s })) }), ...x })
  const shown = m => scenes(m).filter(s => s.type === 'show'), count = (m, job) => m.asked.filter(a => a.job === job).length, twice = { twice: [{ at: 3 }] }, cut = { cut: [{ at: 2, words: 'Now it st' }] }, secret = { must: [{ at: 3, what: 'Shows the same email address as scene 2', fix: 'x' }] }
  for (const [what, x, kind, why, left, alike] of [
    ['seen in the five', { keys: () => twice }, 'video', null, 1, false], ['said in free words', { keys: () => ({ ok: false, must: [old] }) }, 'video', null, 1, false], ['seen in the film', { critic: n => n === 1 ? { twice: [{ at: 8 }] } : {} }, 'video', null, 1, false],
    ['only one, it stays with a word about it', { keys: () => ({ twice: [{ at: 2 }] }) }, 'video', null, 1, true, 1],
    ['a word cut off besides', { keys: () => ({ ...twice, ...cut }) }, 'picture', 'weak'], ['private besides, in the five', { keys: () => ({ ...twice, ...secret }) }, 'picture', 'weak'],
    ['private in the film', { keys: () => twice, critic: () => ({ private: true }) }, undefined, 'held'], ['private in the film that was made again', { critic: n => n === 1 ? { twice: [{ at: 8 }] } : { private: true } }, undefined, 'held']]) {
    const m = await go(x, null, what.startsWith('only one') ? 1 : 2); assert.deepEqual([m.kind, m.why], [kind, why], what); assert.ok(count(m, 'direct') === 1 || why === 'weak', what)
    if (kind === 'video') { assert.deepEqual([shown(m).length, m.notes.some(x => x.what === 'alike'), m.issues], [left, alike, []], what); assert.ok(count(m, 'critic') >= 1, what) } else assert.ok(!fs.existsSync(m.dir) || !fs.readdirSync(m.dir).some(f => f.endsWith('.mp4')), what)
  }
  // The trouble, then two scenes of the result: when the first of these is like the trouble, the trouble goes, and both of the result stay, the full list too.
  const three = await shoot({ body: `![before](${AT}1)\n\n![after](${AT}2)`, keys: () => twice, direct: (_, pics) => ({ pictures: pictures(pics.length, { 2: { list } }), hook: plain().hook, scenes: [{ n: 1, part: 'trouble', box: [.5, .8, .4, .15], say: null }, { n: 2, part: 'result', box: [.5, .8, .4, .15], say: say[0] }, { n: 2, part: 'result', box: [.05, .05, .6, .6], lift: rows, say: say[1] }] }) })
  assert.deepEqual([three.kind, shown(three).map(s => s.say), shown(three).at(-1).lift.length, three.notes.some(x => x.what === 'alike')], ['video', say, 3, false])
  // What may be private is never only "two scenes look alike": the user is told what it was.
  for (const [what, word] of [['Two scenes show the same phone number', /phone/], ['Scenes 2 and 3 show the same username', /username/]]) { const m = await go({ critic: () => ({ must: [{ at: 8, what }] }) }); assert.ok(m.issues.some(x => word.test(x.what)), what) }
  const both = await go({ keys: () => twice }, list); assert.deepEqual([both.kind, shown(both).length, shown(both)[0].lift.length], ['video', 1, 3]) // the list is the one that stays
})

test('the music the user picks: its maker is named in what goes to X, 280 is the end of it, and after the user opened X the user is asked again', async () => {
  const credit = 'Music: Enthusiast by Tours, CC BY 3.0', url = 'https://example.com/a-very-long-address', tracks = [{ id: 'a', mood: 'bright', credit, file: '/a' }, { id: 'b', mood: 'relaxed', credit: 'Music: Owl by B, CC BY 3.0', file: '/b' }], s = setup()
  const at = n => { const room = n - weigh(`\u4e2d\u6587 ${url}\n\n${credit}`), post = `\u4e2d\u6587${'a'.repeat(room)} ${url}`; s.store.add({ id: `x${n}`, kind: 'card', title: 't', at: 1, found: 1, state: 'opened', post, checked: createHash('sha256').update(post).digest('hex'), media: { state: 'ready', kind: 'video', file: '/a', says: [], tracks, pick: null } }); return s.p.pick({ id: `x${n}`, track: 'a' }).posts.items.find(t => t.id === `x${n}`) }
  const fits = at(280), over = at(281)
  assert.deepEqual([fits.length, fits.state, new URL(fits.link).searchParams.get('text').endsWith(`\n\n${credit}`)], [280, 'ready', true]); assert.deepEqual([over.length, over.link], [281, null])
  s.p.opened({ id: 'x280' }); const other = s.p.pick({ id: 'x280', track: 'b' }).posts.items.find(t => t.id === 'x280')
  assert.deepEqual([other.state, other.media.pick, new URL(other.link).searchParams.get('text').endsWith('Music: Owl by B, CC BY 3.0')], ['ready', 'b', true])
})

test('the sign of another product stays where the product shows it, but never by itself, large, or at the end; that of a customer never stays', async () => {
  const small = [.1, .1, .1, .1], logo = (whose, box = small) => ({ signs: [{ what: 'Acme', ...whose && { whose }, box }] }), at = scene => (_, pics) => ({ pictures: pictures(pics.length), ...plain(1), scenes: [{ ...plain(1).scenes[0], ...scene }] })
  const barred = m => m.looked.some(h => /<b style/.test(h)), show = m => scenes(m).find(s => s.type === 'show'), end = m => scenes(m).at(-1)
  const go = (whose, scene = {}) => shoot({ eye: k => k === 1 ? logo(whose) : {}, direct: at(scene) })
  const stays = await go('other'); assert.deepEqual([stays.kind, barred(stays), end(stays).pic], ['video', false, undefined])
  assert.notEqual(end(await shoot()).pic, undefined) // without a sign the picture does stand at the end
  assert.deepEqual(show(await go('other', { box: [0, 0, 1, 1], lift: [small, [.5, .5, .3, .2]] })).lift, [[.5, .5, .3, .2]])
  assert.equal(show(await go('other', { box: [.08, .08, .14, .14] })).box, null)
  for (const whose of ['customer', 'unsure', undefined]) assert.ok(barred(await go(whose)), String(whose))
})

test('words that name something the picture does not show are sent back, also when the AI calls it good or says nothing about them', async () => {
  const says = 'Now it stays where you left it.', back = async headings => (await shoot({ keys: n => n === 1 ? { ok: true, headings } : {} })).asked.filter(a => a.job === 'keys').length
  assert.equal(await back([{ at: 2, says, named: ['A', 'B'], missing: ['B'] }]), 2)
  assert.equal(await back([{ at: 2, says, named: ['A', 'B'], missing: [] }]), 1)
  for (const none of [undefined, [], [{ at: 2, says: 'Something else', named: [], missing: [] }]]) assert.equal(await back(none), 2)
})

test('one picture carries two scenes at most, its list among them; two pictures are both in the film', async () => {
  const two = [1, 2].map(n => `![list ${n}](${AT}${n})`).join('\n'), rows = [0, .2, .4].map(y => [.1, y + .1, .5, .15]), say = ['Now it stays where you left it.', 'Scroll back at any time.', null, null]
  const run = (body, n, list = null) => shoot({ body, direct: (_, pics) => ({ pictures: pictures(pics.length, { 1: { list } }), hook: plain().hook, scenes: say.map((s, i) => ({ n: n[i], part: 'result', box: [.1 * i, .5, .4, .4], say: s })) }) })
  const shown = m => scenes(m).filter(s => s.type === 'show'), one = shown(await run(`![the list](${AT})`, [1, 1, 1, 1], { rows: 6, first: rows, whole: [0, 0, 1, 1] }))
  assert.deepEqual([one.length, one.filter(s => s.lift.length === 3).length], [2, 1])
  assert.deepEqual(shown(await run(two, [1, 1, 2, 2])).map(s => s.pic), [0, 0, 1, 1])
})

test('a picture of a phone makes a film as well, and it ends on the part it was about, not on the clock at the top', async () => {
  const tall = Buffer.from(png); tall.writeUInt32BE(1080, 16); tall.writeUInt32BE(2340, 20); const box = [.05, .55, .9, .2]
  const m = await shoot({ get: async () => reply(200, {}, tall), direct: (_, pics) => ({ pictures: pictures(pics.length), ...plain(1, box) }) }), end = scenes(m).at(-1), seen = seenBy(end.box, { width: 1080, height: 2340 }, 'x', endPlace(end.box, { width: 1080, height: 2340 }))
  assert.deepEqual([m.kind, end.pic, end.box], ['video', 0, box]); assert.ok(seen[1] > .05 && seen[1] <= box[1] && seen[1] + seen[3] >= box[1] + box[3], String(seen))
})

test('a list that the AI already shows is not put in a second time from another picture; two that say something of their own both stay', async () => {
  const two = [1, 2].map(n => `![list ${n}](${AT}${n})`).join('\n'), rows = [0, .2, .4].map(y => [.1, y + .1, .5, .15]), list = { rows: 6, first: rows, whole: [0, 0, 1, 1] }
  const go = l => shoot({ body: two, direct: (_, pics) => ({ pictures: pictures(pics.length, { 1: { list }, 2: { list } }), hook: plain().hook, scenes: l.map(([n, say]) => ({ n, part: 'result', box: [.05, .05, .6, .6], lift: rows, say })) }) }).then(m => scenes(m).filter(s => s.type === 'show'))
  assert.equal((await go([[1, 'Now it stays where you left it.']])).length, 1)
  const both = await go([[1, 'Now it stays where you left it.'], [2, 'Scroll back at any time.']]); assert.deepEqual([both.length, new Set(both.map(s => s.pic)).size], [2, 2])
})

test('the film ends with the name of the product, also when only the post has it; without one there is no film', async () => {
  const post = 'You lose your place in a long list. Karakeep is an app for saving pages. Now it stays where you left it. Scroll back at any time.'
  for (const [x, name] of [[{ name: 'Toolbox' }, 'Toolbox'], [{ post, repo: null, link: null, body: '', kind: 'card' }, 'Karakeep'], [{}, 'tool'],
    // What kind of thing it is, is never the name, also when the AI says so.
    [{ post: post.replace('Karakeep is an app', 'Our add-on is an app'), direct: (_, pics) => ({ pictures: pictures(pics.length), ...plain(), name: 'Our add-on' }) }, 'tool']]) { const m = await shoot(x), end = scenes(m).at(-1); assert.deepEqual([m.kind, end.type, end.name], ['video', 'end', name]) }
  const no = await shoot({ repo: null, link: null, body: '', kind: 'card' }); assert.deepEqual([no.kind, no.why], ['picture', 'no_name'])
  const left = await shoot({ unnamed: true }); assert.deepEqual([left.kind, left.why], ['picture', 'no_name']) // its card gives a name and the post does not
})

test('words that are cut off, or a film that somebody who has not read the post takes for something else, are sent back and never handed over', async () => {
  const count = m => m.asked.filter(a => a.job === 'critic').length, cut = () => ({ cut: [{ at: 4, words: 'Now it st' }] }), other = () => ({ same: false }), off = () => ({ off: [{ at: 5, what: 'This scene is about signing in' }] })
  for (const bad of [cut, other, off, () => ({ cut: undefined }), () => ({ same: undefined }), () => ({ off: undefined })]) {
    const m = await shoot({ critic: bad }); assert.deepEqual([m.kind, m.why, count(m), m.issues.length > 0, fs.readdirSync(m.dir).some(f => f.endsWith('.mp4'))], ['picture', 'weak', 3, true, false], String(bad))
    const once = await shoot({ critic: n => n === 1 ? bad() : {} }); assert.deepEqual([once.kind, count(once), once.issues], ['video', 2, []])
  }
  // A small post gets one correction for that and not a second one; for anything else it gets none, as before.
  for (const [critic, kind, n] of [[cut, 'picture', 2], [k => k === 1 ? cut() : {}, 'video', 2], [() => ({ ok: false, must: [{ at: 3, what: 'The words are too small', fix: 'x' }] }), 'video', 1]]) { const m = await shoot({ critic, big: false }); assert.deepEqual([m.kind, m.why, count(m)], [kind, kind === 'video' ? null : 'weak', n], String(critic)) }
  const blind = (await shoot()).asked.find(a => a.job === 'blind'); assert.ok(!blind.material.includes('place in a long list')) // it is not told what the post says
})

test('the film says only what stands in the post: words of one sentence, in their order, and none left out that turns it round', () => {
  const post = 'Its search finds phrases, takes AND and OR, and can leave words out. It does not work offline.\n\nOut soon for everybody.'
  for (const s of ['takes AND and OR', 'Its search takes OR, and can leave words out']) assert.ok(inPost(post, s), s)
  for (const s of ['It does work offline', 'Out for everybody', 'Its search takes OR offline', 'Its search takes NOT', 'words out Its search', '']) assert.ok(!inPost(post, s), s)
})

test('a picture is used only when the last check read all of it and found nothing', async () => {
  assert.equal((await shoot()).kind, 'video')
  for (const eye of [{ unread: true }, { text: undefined }, { block: true }, { text: 'Dana Smith' }, { signs: [{ what: 'Claude', box: null }] }]) { const m = await shoot({ eye: () => eye }); assert.deepEqual([m.state, m.why], ['none', 'held'], JSON.stringify(eye)) }
  const bad = { block: true, text: 'Dana', hide: [{ box: [.1, .1, .2, .1] }] }, m = await shoot({ eye: k => k === 1 ? bad : {} })
  assert.deepEqual([m.kind, m.looks, m.dots], ['video', 2, true]); assert.match(m.looked[1], /<b style/)
  assert.equal((await shoot({ eye: () => bad })).why, 'held') // still there after it was covered
})

test('what is covered is one plain colour from edge to edge, and nothing under it shows through', { skip: !process.env.CHROME && 'needs CHROME' }, async () => {
  const page = await openPage(process.env.CHROME, undefined, temp()), W = 600, H = 200, box = [.25, .3, .5, .3]
  try {
    // Black letters on two kinds of ground, one light and one dark.
    for (const [ground, ink] of [['#fafafa', '#000'], ['#15181c', '#fff']]) {
      const src = await (async () => { await page.show(`<!doctype html><body style="margin:0;background:${ground};color:${ink};font:700 40px Arial"><div style="position:absolute;left:150px;top:68px">Dana Smith</div>`, W, H); return `data:image/png;base64,${(await page.shot('png')).toString('base64')}` })()
      const inside = async shot => { await page.show(`<!doctype html><img src="data:image/png;base64,${shot.toString('base64')}">`, W, H); return page.run(`(async()=>{const i=document.images[0];await i.decode();const c=document.createElement('canvas');c.width=${W};c.height=${H};const g=c.getContext('2d');g.drawImage(i,0,0);const d=g.getImageData(${box[0] * W},${box[1] * H},${box[2] * W},${box[3] * H}).data,s=new Set();for(let k=0;k<d.length;k+=4)s.add([d[k],d[k+1],d[k+2],d[k+3]].join());return [...s]})()`) }
      assert.ok((await inside(Buffer.from(src.split(',')[1], 'base64'))).length > 5) // the name was there
      await page.show(covered({ src, width: W, height: H }, [box]), W, H); const l = await inside(await page.shot('png'))
      assert.equal(l.length, 1, `${ground}: ${l}`); assert.match(l[0], /,255$/)
    }
  } finally { await page.close() }
})

test('no row is sliced at the edge of the last picture, even when the part the AI marked ends in the next row or begins right at a word', { skip: !process.env.CHROME && 'needs CHROME' }, async () => {
  const page = await openPage(process.env.CHROME, undefined, temp()), W = 1200, H = 900, rows = ['Media server', 'Water leak', 'Storage', 'Cloud storage']
  try {
    await page.show(`<!doctype html><body style="margin:0;background:#2e2e2e;color:#fff;font:600 22px Arial"><b style="position:absolute;left:600px;top:60px">Notifications</b>${rows.map((x, i) => `<div style="position:absolute;box-sizing:border-box;left:612px;top:${110 + i * 130}px;width:560px;height:118px;border:1px solid #484848;padding:14px">${x}<br><small style="color:#999">28 minutes ago</small></div>`).join('')}<div style="position:absolute;left:590px;top:522px;width:610px;height:378px;background:#2e2e2e"></div>`, W, H)
    // The product's own list scrolls: of the fourth row only the tops of the letters are there, and then an empty strip.
    const src = `data:image/png;base64,${(await page.shot('png')).toString('base64')}`, end = { type: 'end', name: 'Homarr', what: 'A start page', link: 'example.com', foot: [], pic: 0 }
    const frame = async (scene, i) => { await page.show(stage({ pics: [{ src, width: W, height: H }], scenes: [{ type: 'words', say: 'One list', strong: 'list' }, ...i === 1 && scene.type === 'show' ? [scene, end] : [scene]] }).html, 1920, 1080); return page.run(`(()=>{const c=P[1].to,f=P[1].from;return [c.x-c.w/2,c.y-c.h/2,c.x+c.w/2,c.y+c.h/2,f?f.y+f.h/2:0]})()`) }
    // The box ends below the third row and starts a little right of the N of Notifications; the camera sees more than the box.
    for (const bottom of [488, 500, 520]) for (const scene of [{ ...end, box: [608 / W, 55 / H, 552 / W, (bottom - 55) / H] }, { type: 'show', pic: 0, say: 'One list', strong: 'list', lift: [], press: null, box: [608 / W, 55 / H, 552 / W, (bottom - 55) / H] }]) {
      const [l, t, , b, opens] = await frame(scene, 1), at = `${scene.type} ${bottom}: ${[l, t, b].map(Math.round)}`
      assert.ok(l <= 596, `the first letter has room, ${at}`); assert.ok(t <= 58, at); assert.ok(b <= 516, `the fourth row is not sliced, ${at}`); assert.ok(b >= 440, `the third row stays, ${at}`)
      assert.ok(opens <= 516, `the camera does not begin on the whole screen with the half row in it, ${at}: ${opens}`)
    }
  } finally { await page.close() }
})

test('from its beginning to its end a scene shows the same part of the picture, and no word of it is sliced, on a wide screen and on a tall one', { skip: !process.env.CHROME && 'needs CHROME' }, async () => {
  const page = await openPage(process.env.CHROME, undefined, temp())
  try {
    for (const [what, W, H, cols] of [['wide', 1600, 1000, 4], ['tall', 700, 1700, 1]]) {
      // Rows of words all over the screen: whatever way the camera takes over them, it would run through some.
      const w = W / cols, words = Array.from({ length: cols * Math.floor(H / 100) }, (_, k) => [k % cols * w + 30, Math.floor(k / cols) * 100 + 36, 260, 28])
      await page.show(`<!doctype html><body style="margin:0;background:#fff;font:600 24px/28px Arial">${words.map(([x, y], k) => `<div style="position:absolute;left:${x}px;top:${y}px;white-space:nowrap">Water the plants ${k + 10}</div>`).join('')}`, W, H)
      const src = `data:image/png;base64,${(await page.shot('png')).toString('base64')}`, box = [(W - w + 15) / W, 215 / H, (w - 30) / W, 370 / H]
      await page.show(stage({ pics: [{ src, width: W, height: H }], scenes: [{ type: 'words', say: 'One list', strong: 'list' }, { type: 'show', pic: 0, box, lift: [], press: null, say: 'One list', strong: 'list' }, { type: 'end', name: 'Tool', what: 'x', link: 'y', foot: '', pic: 0, box }] }).html, 1920, 1080)
      await page.run('cut({at:[0,2,7],end:11})')
      const seen = []
      for (const [i, t] of [[1, 2.5], [1, 3.05], [1, 6.7], [2, 7.6], [2, 10.9]]) {
        await page.run(`at(${t * 1000})`)
        const [l, t0, r, b, L, T, R, B] = await page.run(`(()=>{const w=${i}===1?wins[1]:$('#last'),a=w.getBoundingClientRect(),p=w.firstChild.getBoundingClientRect(),z=p.width/${W};return [(a.left-p.left)/z,(a.top-p.top)/z,(a.right-p.left)/z,(a.bottom-p.top)/z,a.left,a.top,a.right,a.bottom]})()`), at = `${what}, ${t} s: ${[l, t0, r, b].map(Math.round)}`
        assert.ok(L >= 0 && T >= 0 && R <= 1920 && B <= 1080, `all of the window is on the screen, ${at}`)
        const inside = words.filter(([x, y, ww, h]) => x < r && x + ww > l && y < b && y + h > t0); assert.ok(inside.length >= 3, at)
        for (const [x, y, ww, h] of inside) assert.ok(x >= l && x + ww <= r && y >= t0 && y + h <= b, `sliced at ${x},${y}, ${at}`)
        if (i === 1) seen.push([l, t0, r, b])
      }
      for (const x of seen) x.forEach((v, k) => assert.ok(Math.abs(v - seen[0][k]) < 2, `${what}: ${seen.map(q => q.map(Math.round))}`))
    }
  } finally { await page.close() }
})

test('no video where one was wanted: the board, the list and the draft say so, with one way to try again that counts once; silent when there is one or none was wanted', async () => {
  const NO = /video was not made/i, page = (media, folds = {}) => { const t = { id: 'a', kind: 'card', n: 1, state: 'ready', where: 'you', title: 't', post: 'x', link: 'https://x.com', at: 1, media: { name: 'p', issues: [], notes: [], tracks: [], can: true, ...media } }, b = { posts: { items: [t], limit: 280 } }; return [postCards(b, { folds }), postsPage(b, { folds }, 2).map(x => x.html).join(''), postsPage(b, { folds: { 'post:a': true } }, 2).map(x => x.html).join('')] }
  for (const [what, media, says] of [['a picture stands in', { state: 'ready', kind: 'picture', why: 'weak' }, true], ['nothing at all', { state: 'none', why: 'broke' }, true],
    ['a video', { state: 'ready', kind: 'video' }, false], ['a video of the user\'s own', { state: 'ready', kind: 'video', own: true }, false], ['videos are turned off', { state: 'none', why: 'off', can: false }, false], ['written before there were videos', { state: 'none', why: 'older' }, false]]) {
    const all = page(media); for (const [k, html] of all.entries()) assert.equal(NO.test(html), says, `${what}, ${['board', 'list', 'draft'][k]}`)
    if (says) assert.equal(all[2].split('data-post="remake"').length, 2, what)
  }
  const s = ready(1); await s.all(); s.store.update('card:1:done', x => ({ ...x, media: { state: 'none', why: 'broke' } })); const p = s.make(); assert.deepEqual([p.film({ id: 'card:1:done' }).ok, p.film({ id: 'card:1:done' }).ok], [true, false]); p.stop()
})

test('before and after are compared only when the page has both and both passed; the result is never told over the trouble', async () => {
  const pic = (label, n) => `**Phone, ${label}**\n\n![the list](${AT}${n})`, whole = [0, 0, 1, 1]
  const direct = (_, p) => ({ pictures: pictures(p.length), pair: { before: 1, after: 2, beforeBox: whole, afterBox: whole }, ...plain(2) }), kinds = m => scenes(m).map(s => s.type)
  const both = await shoot({ body: `${pic('before', 1)}\n\n${pic('after', 2)}`, direct: (_, p) => ({ ...direct(_, p), pictures: pictures(p.length, { 1: { headless: true } }) }) }); assert.deepEqual(kinds(both), ['words', 'pair', 'show', 'end']) // the list that is not there is what was wrong
  const one = await shoot({ body: `${pic('after', 1)}\n\n${pic('after', 2)}`, direct }); assert.deepEqual(kinds(one), ['words', 'show', 'end']) // the AI says it is a pair; the page does not
  const held = await shoot({ body: `${pic('before', 1)}\n\n${pic('after', 2)}`, direct, eye: (k, n) => n === 1 ? { text: 'Dana Smith' } : {} }); assert.deepEqual(kinds(held), ['words', 'show', 'end'])
  const wrong = await shoot({ body: pic('before', 1), direct: (_, p) => ({ pictures: pictures(p.length), ...plain(1) }) }); assert.ok(wrong.kind !== 'video')
  assert.deepEqual(shownIn(`| Before | After |\n|---|---|\n| ![a](${AT}1) | ![b](${AT}2) |\n\n![before and after](${AT}3)`, 'x').map(x => x.when), ['before', 'after', null])
})

test('mostly grey: another picture, or the part that is not, looked at again by itself, or no film and the reason', async () => {
  const two = [1, 2].map(n => `![list ${n}](${AT}${n})`).join('\n'), big = { block: true, hide: [{ box: [0, 0, .7, 1] }] }, seen = []
  const plan = (n, box) => ({ pictures: pictures(2), ...plain(n, box) })
  const run = (then, last = () => ({}), all = false) => { seen.length = 0; return shoot({ body: two, direct: m => { seen.push(m); return /PLAIN BARS/.test(m) ? then : plan(1, null) }, eye: (k, i, p) => k === 1 ? all || i === 1 ? big : {} : last(k, p) }) }
  const other = await run(plan(2, null)); assert.deepEqual([other.kind, other.dots, seen.length], ['video', false, 2])
  const right = [.75, 0, .25, 1], part = await run(plan(1, right)); assert.deepEqual([part.kind, part.dots, part.looks], ['video', false, 3]); assert.ok(part.looked.some(h => h.includes('left:-900px')))
  const slip = await run(plan(1, right), k => k === 3 ? { text: 'Dana' } : {}, true); assert.deepEqual([slip.state, slip.why], ['none', 'grey']) // a word came out at the edge of the part
  const no = await run(plan(1, null), undefined, true); assert.deepEqual([no.state, no.why], ['none', 'grey'])
})

test('an address under a post is one that a stranger can open; everything else is left out, and none of the user\'s sign-ins are used', async () => {
  const at = async (url, ...replies) => { const asked = []; const ok = await isOpen(url, async (u, o) => { asked.push(o); const [status, location] = replies.shift() ?? [200]; return reply(status, location ? { location } : {}) }); for (const o of asked) assert.deepEqual([o.headers, o.credentials], [undefined, 'omit']); return ok }
  assert.ok(await at('https://example.com/app')); assert.ok(await at('https://example.com/app', [301, 'https://www.example.com/app']))
  const no = [['https://example.com/x', [404]], ['https://example.com/x', [401]], ['https://github.com/me/private', [404]], ['https://example.com/x', [302, '/login?next=x']], ['https://example.com/x', [302, 'https://accounts.example.com/']], ['https://example.com/x', [302, 'http://127.0.0.1/']], ['http://example.com/'], ['https://localhost/x'], ['https://192.168.1.2/x'], ['https://box.local/x'], ['https://example.com:8443/x'], ['https://example.com/x?token=abc'], ['https://docs.google.com/document/d/1']]
  for (const [url, ...r] of no) assert.ok(!await at(url, ...r), `${url} ${r}`)
  assert.ok(!await isOpen('https://example.com/', async () => { throw new Error('offline') }))
})

test('no film: a picture, and why; no picture: it says so', async () => {
  const cases = [[{ tools: {} }, 'picture', 'no_browser'], [{ tools: { chrome: 'c' } }, 'picture', 'no_ffmpeg'], [{ body: 'words' }, undefined, 'no_picture']]
  for (const [x, kind, why] of cases) { const m = await shoot(x); assert.deepEqual([m.kind, m.why], [kind, why]); if (kind) assert.ok(fs.existsSync(m.file)) }
})

/** `n` posts that are ready, each waiting for its film. */
const ready = (n, x = {}) => {
  const s = setup(x), made = []
  const film = x.film ?? (async t => { made.push(t.thing.id); fs.mkdirSync(t.folder, { recursive: true }); fs.writeFileSync(path.join(t.folder, 'video.mp4'), 'v'); return { state: 'ready', kind: 'video', file: path.join(t.folder, 'video.mp4'), says: ['It works'], why: null } }), p = s.make({ film })
  s.store.memo.set({ since: s.clock.t })
  const all = async () => { for (let i = 1; i <= n; i++) { s.store.add({ id: `card:${i}:done`, kind: 'card', n: i, title: 't', at: s.clock.t, found: s.clock.t, state: 'blocked', story: 's', post: 'x', tries: 1 }); p.edit({ id: `card:${i}:done`, text: `It works, number ${i}.` }); for (let k = 0; k < 50 && s.store.get(`card:${i}:done`).state === 'checking'; k++) await new Promise(r => setTimeout(r, 5)); s.store.update(`card:${i}:done`, t => ({ ...t, ready: i, media: { state: 'waiting', tries: 0 } })) } }
  return { ...s, p, made, film, all, of: i => p.list().items.find(t => t.id === `card:${i}:done`) }
}

test('two films a day, also after a restart; the third post has its words and its link meanwhile', async () => {
  const s = ready(3); await s.all(); await s.p.tick()
  assert.equal(s.made.length, 2); assert.deepEqual([s.of(3).state, s.of(3).media.why, !!s.of(3).link], ['ready', 'today', true])
  await s.make({ film: s.film }).tick(); assert.equal(s.made.length, 2)
  s.clock.t += 24 * H; await s.make({ film: s.film }).tick(); assert.equal(s.made.length, 3)
})

test('a try that gives no film takes none of the two a day; the fourth for one post waits for tomorrow, also after a restart or a crash', async () => {
  let kind = 'picture'; const film = async t => { fs.mkdirSync(t.folder, { recursive: true }); const file = path.join(t.folder, 'x'); fs.writeFileSync(file, 'x'); return kind ? { state: 'ready', kind, file, says: [], why: null } : { state: 'none', why: 'held' } }
  const s = ready(2, { film }), id = 'card:1:done', films = () => s.store.memo.get().today.films, again = async () => { const p = s.make({ film }); p.film({ id }); await p.tick(); p.stop() }
  await s.all(); s.store.update('card:2:done', t => ({ ...t, media: null })); await s.p.tick(); assert.equal(films(), 0); kind = null; await again(); assert.equal(films(), 0)
  // The worker is killed in the middle of the third: that was a try, and not a film.
  const { day } = s.store.memo.get().today; s.store.memo.set(m => ({ today: { ...m.today, films: 1 } })); s.store.update(id, t => ({ ...t, filmed: { day, n: 3 }, media: { state: 'making', tries: 1, stops: 0, day, run: 'gone' } }))
  kind = 'video'; const p = s.make({ film }); await p.tick(); assert.deepEqual([films(), s.of(1).media.state, s.of(1).media.why, !!s.of(1).link], [0, 'waiting', 'tries', true])
  p.film({ id: 'card:2:done' }); await p.tick(); assert.deepEqual([films(), s.of(2).media.state], [1, 'ready']) // another post is not held up by it
  s.clock.t += 24 * H; await s.make({ film }).tick(); assert.deepEqual([films(), s.of(1).media.state], [1, 'ready'])
})

test('turned off: the film stops at once, none is begun, and the post is still there; a film that breaks twice leaves it too', async () => {
  let go; const s = ready(1, { film: ({ signal }) => new Promise((_, no) => { go?.(); signal.addEventListener('abort', () => no(new Error('stopped'))) }) }); await s.all()
  const begun = new Promise(ok => { go = ok }), t = s.p.tick(); await begun; await s.p.set({ on: false }); await t
  assert.deepEqual([s.of(1).state, s.of(1).media.state, !!s.of(1).link], ['ready', 'waiting', true])
  const b = ready(1, { film: async () => { throw new Error('broke') } }); await b.all(); await b.p.tick()
  assert.deepEqual([b.of(1).state, b.of(1).post, b.of(1).media.why, !!b.of(1).link], ['ready', 'It works, number 1.', 'failed', true])
})

test('opened on X before the film was there: it still comes and waits on the board, nothing is sent, and one that is held says so', async () => {
  const s = ready(1); await s.all(); s.p.opened({ id: 'card:1:done' }); assert.equal(s.of(1).media.state, 'waiting')
  await s.p.tick(); assert.deepEqual([s.of(1).state, s.of(1).media.state, s.of(1).sentAt], ['opened', 'ready', null]); assert.ok(s.p.fileOf('card:1:done'))
  let go, end; const m = ready(1, { film: t => new Promise(ok => { end = () => ok({ state: 'none', why: 'held' }); go() }) }); await m.all()
  const begun = new Promise(ok => { go = ok }), t = m.p.tick(); await begun; m.p.opened({ id: 'card:1:done' }); assert.equal(m.of(1).media.state, 'making')
  end(); await t; assert.deepEqual([m.of(1).state, m.of(1).media.state, m.of(1).media.why, m.p.fileOf('card:1:done')], ['opened', 'none', 'held', null])
})

test('a film that is cut off gives the day its place back, but is not begun for ever, and a restart does not begin the count anew', async () => {
  let begun = 0; const s = ready(1, { film: ({ signal }) => new Promise((_, no) => { begun++; go(); signal.addEventListener('abort', () => no(new Error('stopped'))) }) }); await s.all()
  let go; const films = () => s.store.memo.get().today.films
  const cut = async crash => { const p = s.make({ film: s.film }), on = new Promise(ok => { go = ok }), t = p.tick(); await on; if (crash) { const x = s.store.get('card:1:done'), m = s.store.memo.get(); p.stop(); await t; s.store.update(x.id, () => x); s.store.memo.set({ today: m.today }) } else { p.stop(); await t } }
  await cut(); assert.deepEqual([films(), s.of(1).media.state], [0, 'waiting'])
  await cut(true); assert.equal(films(), 1) // the worker died: the next one finds it and gives the place back
  await cut(); assert.equal(films(), 0)
  const four = s.make({ film: s.film }); await four.tick(); assert.deepEqual([begun, s.of(1).media.why], [3, 'tries']) // three times in a day, however they ended
  s.clock.t += 24 * H; await cut(); await cut(); assert.equal(films(), 0)
  s.clock.t += 24 * H; const last = s.make({ film: s.film }); await last.tick()
  assert.equal(begun, 5); assert.deepEqual([s.of(1).state, s.of(1).media.why, !!s.of(1).link], ['ready', 'stopped', true])
})

test('other words mean another film and another look', async () => {
  const r = ready(1); await r.all(); await r.p.tick(); assert.equal(r.of(1).media.state, 'ready'); assert.ok(r.p.fileOf('card:1:done'))
  r.p.opened({ id: 'card:1:done' }); r.p.edit({ id: 'card:1:done', text: 'Something else.' })
  assert.deepEqual([r.of(1).state, r.of(1).media.state, r.of(1).link, r.p.fileOf('card:1:done')], ['checking', 'waiting', null, null])
  assert.ok(inPost(POST, 'now it stays')); assert.ok(!inPost(POST, 'It never fails'))
})

/** A post with a film that is a real file to the reader: the first bytes of an MP4, and longer than one part. */
const filmed = async (x = {}) => {
  const bytes = tag => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(6e5, tag)]), id = i => `card:${i}:done`; let n = 0
  const s = ready(2, { film: async t => { n++; if (x.film && n > 2) return x.film(t, bytes); fs.mkdirSync(t.folder, { recursive: true }); const tracks = ['a', 'b'].map(k => { const file = path.join(t.folder, `video-${k}.mp4`); fs.writeFileSync(file, bytes(`${t.thing.n}${k}`)); return { id: k, mood: k, credit: null, file } }); return { state: 'ready', kind: 'video', file: tracks[0].file, says: [`number ${t.thing.n}`], tracks, pick: null, why: null } } })
  await s.all(); await s.p.tick(); const day = () => { s.clock.t += 24 * H }
  return { ...s, id, day, file: (i, k = 'a') => s.store.get(id(i)).media?.tracks?.find(t => t.id === k)?.file }
}

test('the page gets the film of the very post it names, part by part, and no other file whatever it asks for', async () => {
  const s = await filmed(), one = s.id(1), part = x => s.p.part({ id: one, ...x })
  const get = async x => { const l = []; for (let from = 0; from !== null;) { const r = await part({ ...x, from }); assert.ok(r.ok, r.error); assert.equal(r.type, 'video/mp4'); l.push(Buffer.from(r.data, 'base64')); from = r.next } return Buffer.concat(l) }
  assert.ok((await get({})).equals(fs.readFileSync(s.file(1)))); assert.ok((await get({ track: 'b' })).equals(fs.readFileSync(s.file(1, 'b')))); assert.ok(!(await get({})).equals(fs.readFileSync(s.file(2))))
  for (const [what, x] of Object.entries({ 'no such post': { id: 'card:9:done' }, 'no post': { id: undefined }, 'not a name': { id: { a: 1 } }, 'a way up': { id: '../../card:1:done' }, 'a whole path': { id: s.file(1) }, 'no such music': { track: 'z' }, 'a path as music': { track: s.file(2) }, 'music that leads up': { track: '../video-a.mp4' }, 'before the start': { from: -54e4 }, 'after the end': { from: 54e4 * 50 }, 'between two parts': { from: 7 }, 'not a number': { from: 'x' } })) { const r = await part(x); assert.deepEqual([r.ok, r.data], [false, undefined], what) }
  // Even when the list itself says otherwise: the file of another post, one outside, and a link in its own place that leads outside.
  const own = s.file(1), out = path.join(temp(), 'video-a.mp4'); fs.copyFileSync(own, out)
  for (const file of [s.file(2), out, path.join(path.dirname(own), '..', path.basename(path.dirname(s.file(2))), 'video-a.mp4')]) { s.store.update(one, t => ({ ...t, media: { ...t.media, file } })); assert.deepEqual([(await part({})).ok, s.p.fileOf(one)], [false, null], file) }
  s.store.update(one, t => ({ ...t, media: { ...t.media, file: own } })); assert.ok((await part({})).ok)
  fs.rmSync(own); fs.symlinkSync(out, own); assert.equal((await part({})).ok, false)
})

test('made again: the film that was there stays until the new one is good, and a new one is agreed to anew', async () => {
  // It breaks in the middle of being made, with half a film written, both times it is tried.
  const s = await filmed({ film: async t => { fs.mkdirSync(t.folder, { recursive: true }); fs.writeFileSync(path.join(t.folder, 'video-a.mp4'), 'half'); throw new Error('ffmpeg was stopped by SIGKILL') } }), old = s.file(1), was = fs.readFileSync(old)
  s.p.pick({ id: s.id(1), track: 'a' }); s.p.opened({ id: s.id(1) }); assert.equal(s.p.film({ id: s.id(1) }).ok, true)
  let v = s.of(1).media; assert.deepEqual([v.state, v.again.state, v.again.why, v.full], ['ready', 'waiting', 'today', true]) // two were made today: the limit holds for this one too
  await s.p.tick(); assert.ok(fs.readFileSync(old).equals(was)); assert.equal(s.of(1).media.again.why, 'today')
  s.day(); await s.p.tick(); await s.p.tick(); v = s.of(1)
  assert.deepEqual([v.state, v.media.state, v.media.again, v.media.pick, v.media.redo.why], ['opened', 'ready', null, 'a', 'failed']); assert.ok(fs.readFileSync(s.p.fileOf(s.id(1))).equals(was))
  // It works: the new one is there, the old one is gone, and what the user agreed to was the old one.
  const g = await filmed({ film: async (t, bytes) => { fs.mkdirSync(t.folder, { recursive: true }); const file = path.join(t.folder, 'video-a.mp4'); fs.writeFileSync(file, bytes('new')); return { state: 'ready', kind: 'video', file, says: ['number 1'], tracks: [{ id: 'a', mood: 'a', credit: null, file }], pick: null, why: null } } }), gone = g.file(1)
  g.p.pick({ id: g.id(1), track: 'b' }); g.p.opened({ id: g.id(1) }); g.p.film({ id: g.id(1) }); g.day(); await g.p.tick()
  assert.deepEqual([g.of(1).state, g.of(1).media.pick, g.of(1).media.redo, fs.existsSync(gone)], ['ready', null, null, false]); assert.notEqual(g.p.fileOf(g.id(1)), null)
  // It has no film at first, and gets one when the user asks.
  let ok = false; const l = ready(1, { film: async t => { if (!ok) throw new Error('x'); fs.mkdirSync(t.folder, { recursive: true }); const file = path.join(t.folder, 'video.mp4'); fs.writeFileSync(file, 'v'); return { state: 'ready', kind: 'video', file, says: [], why: null } } }); await l.all(); await l.p.tick(); await l.p.tick()
  assert.deepEqual([l.of(1).media.state, l.of(1).media.can], ['none', true]); ok = true; l.p.film({ id: 'card:1:done' }); l.clock.t += 24 * H; await l.p.tick(); assert.equal(l.of(1).media.state, 'ready')
})

test('a film is shown only with the words it was made for: changed words take it away at once, and the card of another post never has it', async () => {
  const s = await filmed({ film: async () => new Promise(() => {}) }), [a, b] = [1, 2].map(i => s.p.fileOf(s.id(i))); assert.ok(a && b && a !== b)
  s.p.edit({ id: s.id(1), text: 'Something else altogether.' }); for (let k = 0; k < 50 && s.of(1).state === 'checking'; k++) await new Promise(r => setTimeout(r, 5))
  const v = s.of(1); assert.deepEqual([v.state, v.media.state, v.media.old, s.p.fileOf(s.id(1)), (await s.p.part({ id: s.id(1) })).ok, s.p.fileOf(s.id(2))], ['ready', 'waiting', true, null, false, b])
  // Words that leave every line of the film standing keep it.
  s.p.edit({ id: s.id(2), text: 'It works well, number 2.' }); assert.equal(s.p.fileOf(s.id(2)), b)
})

test('a draft of an older version gets Orca\'s account on its last line, once, keeps its link, and says that a film can be made', async () => {
  for (const [post, now] of [['It works.', 'It works.\n\n@orca_build #BuildInPublic'], ['It works.\n\n@me #BuildInPublic #macOS', 'It works.\n\n@me @orca_build #BuildInPublic #macOS'], ['It works.\n\n@me', 'It works.\n\n@me @orca_build'], ['For @orca_build.', 'For @orca_build.']]) assert.equal(tagged(post), now)
  const s = setup(), sum = x => createHash('sha256').update(x).digest('hex'), old = (n, x) => s.store.add({ id: `o${n}`, kind: 'card', n, title: 't', at: 1, found: 1, state: 'ready', story: 's', post: 'It works.', checked: sum('It works.'), blocked: [], ...x }), of = n => s.p.list().items.find(t => t.id === `o${n}`)
  old(1); old(2, { checked: 'something else' }); old(3, { state: 'opened' }); old(4, { state: 'sent' }); s.p.start(); s.p.stop()
  assert.deepEqual([of(1).post, !!of(1).link, of(1).media.why, of(1).media.can], ['It works.\n\n@orca_build #BuildInPublic', true, 'older', true])
  assert.deepEqual([of(2).link, of(3).post, of(4).post], [null, 'It works.', 'It works.']) // what was not checked gets no link; what the user may have posted stays as it was
  const p = s.make(); p.film({ id: 'o1' }); assert.equal(p.list().items.find(t => t.id === 'o1').media.state, 'waiting'); p.stop()
})

test('what does not fit below an old draft is left out step by step, and when nothing fits the card says by how much', () => {
  const url = 'https://example.com/a-very-long-address/that/x/counts/as/twenty-three', fill = n => `\u4e2d\u6587 ${url} ${'a'.repeat(n - 29)}`, big = '@orca_build #BuildInPublic', least = '@orca_build'
  for (const [tags, below, next] of [['', big, least], ['\n\n@me #BuildInPublic #macOS', '@me @orca_build #BuildInPublic #macOS', '@me @orca_build #BuildInPublic'], ['\n\n@me #macOS', '@me @orca_build #macOS', '@me @orca_build'], ['\n\n@me', '@me @orca_build', least]]) {
    const room = 280 - weigh(below) - 2, end = n => { const p = tagged(fill(n) + tags); assert.ok(p.startsWith(`${fill(n)}\n\n`) && weigh(p) <= 280); return p.split('\n\n').at(-1) }
    assert.deepEqual([end(room), end(room + 1)], [below, next])
  }
  const room = 280 - weigh(least) - 2, s = setup(), sum = x => createHash('sha256').update(x).digest('hex'); assert.equal(weigh(tagged(fill(room))), 280)
  for (const [n, k] of [[1, room], [2, room + 1]]) s.store.add({ id: `o${n}`, kind: 'card', n, title: 't', at: 1, found: 1, state: 'ready', story: 's', post: fill(k), checked: sum(fill(k)), blocked: [] })
  s.p.start(); s.p.stop(); const b = { posts: s.p.list() }, of = n => b.posts.items.find(t => t.id === `o${n}`), page = n => postsPage(b, { folds: { [`post:o${n}`]: true } }, 2).map(x => x.html).join('')
  assert.deepEqual([of(1).length, !!of(1).link, of(2).length, of(2).link], [280, true, 281, null]); assert.match(page(2), /It is 1 too long\. Press Edit/); assert.doesNotMatch(page(1), /too long/)
})

test('the user\'s own words, reply and film: checked together, taken only when whole, and Posted takes it off the user\'s list', async () => {
  const s = await filmed({ film: async () => { throw new Error('x') } }), id = s.id(1), settled = async () => { for (let k = 0; k < 50 && s.of(1).state === 'checking'; k++) await new Promise(r => setTimeout(r, 5)) }
  s.p.edit({ id, text: 'My own words.', reply: 'Music by Somebody, CC BY 3.0' }); await settled(); const link = s.of(1).link
  assert.deepEqual([s.of(1).state, s.of(1).reply, decodeURIComponent(link).includes('Somebody')], ['ready', 'Music by Somebody, CC BY 3.0', false])
  assert.ok(s.ai.calls.findLast(c => c.job === 'guard').material.includes('Somebody'))
  s.p.edit({ id, text: 'My own words.', reply: 'write to me@example.com' }); await settled(); assert.deepEqual([s.of(1).state, s.of(1).link], ['blocked', null]) // a reply is as public as the post
  s.p.edit({ id, text: 'My own words.', reply: '' }); await settled(); assert.deepEqual([s.of(1).state, s.of(1).reply], ['ready', null])
  const film = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(1e5, 7)]), l = [0, 44e3, 88e3].map(a => film.subarray(a, a + 44e3).toString('base64')), put = (at, data = l[at], x = {}) => s.p.own({ id, at, of: 3, data, ...x })
  assert.equal(put(1).ok, false); put(0); assert.equal(put(2).ok, false); assert.equal(put(0, Buffer.from('not a film at all').toString('base64')).ok, false); assert.equal(put(0, l[0], { id: '../x' }).ok, false); assert.equal(put(0, 'A'.repeat(2e5)).ok, false)
  assert.equal(s.p.fileOf(id), null)
  put(0); put(1); assert.equal(s.p.fileOf(id), null); assert.equal(put(2).ok, true); assert.ok(fs.readFileSync(s.p.fileOf(id)).equals(film)); assert.deepEqual([s.of(1).media.own, s.of(1).media.kind, s.p.fileOf(s.id(2)) === s.p.fileOf(id)], [true, 'video', false])
  s.p.sent({ id }); assert.equal(s.of(1).where, 'done')
})

test('written again: judged by the rules of now; when it is too small for a post, it says so and waits to be put away', async () => {
  const go = async write => { const s = setup({ ai: brain({ judge: () => write ? undefined : { write: false, same: null, story: null, why: 'Only a few people would notice', small: null, does: '' } }) }); item(s.w, 'b1', 7, { status: 'done', events: [], description: '<!-- card -->\n\u4efb\u52d9\uff1ax\n\u968e\u6bb5\uff1a\u5b8c\u6210\n' }); s.store.add({ id: 'card:7:done', kind: 'card', n: 7, bot: 'b1', title: 't', at: 1, found: 1, state: 'ready', story: 'old', post: 'Old words.', checked: 'x', tries: 1, asks: 4 }); s.p.again({ id: 'card:7:done' }); await s.p.tick(); return s.p.list().items.find(t => t.id === 'card:7:done') }
  const small = await go(false); assert.deepEqual([small.state, small.where, small.why, small.reason, small.post, small.link], ['maybe', 'you', 'small', 'Only a few people would notice', null, null])
})

test('a music file of the user\'s own: only one that is there is kept; it reaches the film and nothing else, and one that can\'t be used is said without its name', async () => {
  const dir = temp(), song = path.join(dir, 'somebody song.mp3'); fs.writeFileSync(song, 'x'); let given
  const s = setup({}), p = s.make({ film: async t => { given = t.music; return { state: 'none', why: 'no_picture' } } }), set = async music => { const r = await p.set({ music }); return r.ok ? r.posts.music : r.error }
  for (const [x, kept] of [[song, song], [`'${song}'`, song], [path.join(dir, 'gone.mp3'), 'music'], [dir, 'music'], ['song.mp3', 'music'], ['', '']]) assert.equal(await set(x), kept, x)
  for (const [music, sound, notes] of [[song, { lufs: -14, peak: -2 }, []], [song, null, ['music']], [null, null, []]]) {
    let n = 0; const m = await shoot({ music, film: async x => { n++; given = x.music; fs.writeFileSync(x.file, 'film'); return { ms: 12e3, sound } } })
    assert.deepEqual([m.kind, n, given, m.notes.map(x => x.what)], ['video', 1, music, notes]); assert.ok(!JSON.stringify([m.notes, m.says, m.asked]).includes('somebody'))
  }
})

const CHROME = process.env.CHROME, FFMPEG = find('ffmpeg')
test('music with no sound in it, and a list that names another file, also when it is called .mp3: nothing is played from them, and nobody waits', { skip: !FFMPEG && 'needs ffmpeg' }, () => {
  const dir = temp(), at = f => path.join(dir, f), run = (a, o = {}) => spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...a], { timeout: 2e4, ...o })
  run(['-f', 'lavfi', '-i', 'sine', '-t', '0', at('empty.wav')]); run(['-f', 'lavfi', '-i', 'sine', '-t', '2', '-f', 'mpegts', at('other.ts')]); run(['-f', 'lavfi', '-i', 'sine', '-t', '1', at('song.wav')])
  for (const f of ['list.m3u8', 'list.mp3']) fs.writeFileSync(at(f), `#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\n${at('other.ts')}\n#EXT-X-ENDLIST\n`)
  for (const [f, sounds] of [['empty.wav', false], ['list.m3u8', false], ['list.mp3', false], ['song.wav', true]]) { const r = run(start(at(f))); assert.equal(r.error, undefined, f); assert.equal(r.stdout.length > 0, sounds, f) }
  for (const f of ['list.m3u8', 'list.mp3']) { run([...under(at(f), 1), at('out.wav')]); assert.ok(!fs.existsSync(at('out.wav')), f) }
})
test('a real film: silent without music; a short file lasts to the end; one that is no sound gives a silent film; no name of the file is in it', { skip: !(CHROME && FFMPEG) && 'needs CHROME and ffmpeg' }, async () => {
  const dir = temp(), run = (...a) => { const r = spawnSync(FFMPEG, ['-hide_banner', '-y', ...a], { encoding: 'utf8' }); return r.stderr }, at = f => path.join(dir, f)
  run('-f', 'lavfi', '-i', 'sine=440:duration=1', '-metadata', 'title=Secret Title', '-metadata', 'artist=Secret Artist', at('Secret Name.mp3')); fs.writeFileSync(at('picture.mp3'), png)
  const page = await openPage(CHROME, undefined, dir)
  try {
    await page.show(stage({ pics: [], scenes: [{ type: 'words', say: 'One thing.' }, { type: 'words', say: 'Another thing.' }] }).html, 1920, 1080)
    for (const [music, sounds] of [[null, false], [at('picture.mp3'), false], [at('Secret Name.mp3'), true]]) {
      const file = at('out.mp4'), r = await real({ page, ffmpeg: FFMPEG, file, music, need: [1.4, 1.4] }), said = run('-i', file, '-af', 'silencedetect=n=-40dB:d=0.5', '-f', 'null', '-')
      assert.deepEqual([!!r.sound, /Audio:/.test(said)], [sounds, sounds], String(music)); assert.ok(!/Secret/.test(said + fs.readFileSync(file, 'latin1')))
      if (sounds) for (const [, from] of said.matchAll(/silence_start: ([\d.]+)/g)) assert.ok(from > r.ms / 1000 - 1, `silent from ${from}`)
    }
  } finally { await page.close() }
})

const sized = (w, h, k) => { const b = Buffer.alloc(41); png.copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[40] = k; return b }
const attach = (name, w, h, k) => { const f = path.join(process.env.ORCA_USER_DATA_PATH, 'agent-session-attachments', `p${k}`, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, sized(w, h, k)); return { name, path: f } }
const comment = (n, text, images = []) => ({ id: `e${n}`, kind: 'commented', at: 1, actor: { kind: 'bot' }, data: { text, images } })
test('the pictures for a film: from the project beside the market page, early comments and narrow panels; never icons, a stranger, a private project, another task or a left-out comment', async () => {
  const MARKET = 'https://market.example/plugins/me/tool', README = `# Tool Box\n\nIt keeps lists.\n\n![the list](${AT})`
  const early = [comment(1, 'see', [attach('list.png', 1600, 1000, 1), attach('icon.png', 400, 400, 2)]), comment(2, 'made for Larkspur', [attach('client.png', 1600, 1000, 3)]), ...Array.from({ length: 20 }, (_, i) => comment(3 + i, 'talk'))], sides = [comment(40, 'both', [attach('panel-before.png', 350, 900, 4), attach('panel-after.png', 350, 900, 5)])]
  // The whole way: a finished task, what its film is asked for, and what is gathered for that.
  const run = async ({ lines, events = [], open = async () => true, push = true, dead = false }) => {
    const hub = { read: async p => { if (dead) throw new Error('404'); if (p.endsWith('/readme')) return { path: 'README.md', content: Buffer.from(README).toString('base64') }; if (/^repos\/[^/]+\/[^/]+$/.test(p)) return { private: false, permissions: { push } }; throw new Error('none') }, remote: async () => null }
    let got = null, asked = null; const s = setup({ hub }), p = s.make({ open, film: async x => { asked = x; got = await gather({ ...x, barred: t => /Larkspur/.test(t), get: async () => reply(200, {}, sized(1200, 800, 9)) }); return { state: 'none', why: 'no_picture' } } })
    item(s.w, 'b1', 8, { events: [comment(90, 'x', [attach('other.png', 1600, 1000, 6)])] }); const i = item(s.w, 'b1', 7, { description: `<!-- card -->\n${lines}\n` }); await p.tick(); s.clock.t += 3e5
    Object.assign(i, { status: 'done', closedAt: s.clock.t - 6e4, updatedAt: s.clock.t - 6e4, events }); await p.tick()
    return { from: (got?.list ?? []).map(x => x.from === 'the card' ? x.says : 'project').sort(), repo: asked?.repo ?? null, link: asked?.link ?? null, name: asked?.name ?? null, state: p.list().items[0].state }
  }
  const market = `\u6210\u54c1\uff1a\u5e02\u5834\u9801\u9762\uff5c${MARKET}`, both = `${market}\n\u6210\u54c1\uff1a\u7a0b\u5f0f\u78bc\uff5chttps://github.com/me/tool`
  for (const [what, x, from, repo] of [
    ['the project beside the market page', { lines: both }, ['project'], 'me/tool'],
    ['an early comment, no icon, no left-out comment, no other task', { lines: market, events: early }, ['list.png'], null],
    ['a narrow panel, before and after', { lines: market, events: sides }, ['panel-after.png', 'panel-before.png'], null],
    ['a private project', { lines: both, open: async () => false }, [], null],
    ['a project that cannot be read, and is not the page\'s', { lines: both.replace('me/tool\n', 'x/y\n'), dead: true }, [], null],
    ['somebody else\'s project', { lines: both.replace('com/me/tool', 'com/other/thing'), push: false }, [], null],
    ['nothing at all', { lines: market }, [], null]
  ]) { const r = await run(x); assert.deepEqual([r.from, r.repo, r.state], [from, repo, 'ready'], what); assert.ok(r.link.startsWith('https://market.example/'), what); assert.ok(!/\u9801\u9762|other|thing/.test(r.name ?? ''), what) }
})
