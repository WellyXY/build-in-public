// What the user leaves out never reaches the AI. The made-up AI writes down every word and picture it is given, and those are searched for
// a client's name that was put into the task. Clients, bots and tasks are made up.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { wordIn } from '../src/post/rules.mjs'
import { brain, H, item, POST, setup, T, TAIL, temp, world } from './post-fake.mjs'

const MIN = 6e4, SECRET = 'Larkspur', LIST = { version: 1, bots: [], words: [SECRET], cards: [], hours: null }
const list = (s, x = {}) => { fs.mkdirSync(s.store.dir, { recursive: true }); fs.writeFileSync(path.join(s.store.dir, 'rules.json'), typeof x === 'string' ? x : JSON.stringify({ ...LIST, ...x })) }
const said = s => JSON.stringify(s.ai.calls.map(c => c.material)), one = (s, n) => s.p.list().items.find(t => t.n === n)
const end = (s, i, x = {}) => Object.assign(i, { status: 'done', closedAt: s.clock.t - MIN, updatedAt: s.clock.t - MIN, events: [], ...x })
const note = (text, more = {}) => ({ id: 'e1', kind: 'commented', at: T, actor: { kind: 'bot' }, data: { text }, ...more })
const settle = async f => { for (let i = 0; i < 200 && !f(); i++) await new Promise(r => setTimeout(r, 5)) }
const later = async (s, ms = 5 * MIN) => { s.clock.t += ms; await s.p.tick() }

test('a task that is left out is never queued and not one word of it reaches the AI; an ordinary one of the same look has its draft', async () => {
  const many = Array.from({ length: 70 }, (_, k) => ({ ...note(k === 60 ? `ask ${SECRET} first` : `step ${k}`), id: `e${k + 1}` }))
  for (const [what, x, by, bot = 'b1'] of [
    ['in the title', { title: `${SECRET} report` }, 'word'], ['only in a comment', { events: [note(`Sent to ${SECRET} today`)] }, 'word'],
    ['only in a comment far down', { events: many }, 'word'], ['only in the closing note, far beyond what the AI is shown', { closeNote: 'x'.repeat(9e3) + SECRET }, 'word'],
    ['only in an agent\'s report', { links: [{ kind: 'dispatch', ref: 'd1', title: 'agent', state: 'completed', report: { subject: 'done', body: `for ${SECRET}` } }] }, 'word'],
    ['only in the name of a picture', { events: [note('see the picture', { images: [{ path: '/nowhere/1.png', name: `${SECRET.toLowerCase()}-numbers.png` }] })] }, 'word'],
    ['of a bot that is left out', { title: 'Quarterly numbers' }, 'bot', 'b2']]) {
    const s = setup(), i = item(s.w, bot, 7), other = item(s.w, 'b1', 8, { title: 'The list keeps its place' }); list(s, { bots: ['b2'] })
    await s.p.tick(); s.clock.t += 5 * MIN; end(s, i, x); end(s, other); await s.p.tick()
    assert.deepEqual([one(s, 7).state, one(s, 7).rule.by, one(s, 7).where], ['excluded', by, 'out'], what)
    assert.ok(!/larkspur|quarterly|task 7|任務 7/i.test(said(s)), what); assert.ok(s.ai.calls.every(c => !/TITLE: (?!The list keeps)/.test(c.material)), what)
    assert.deepEqual([one(s, 8).state, one(s, 8).post], ['ready', POST + TAIL], what)
  }
})
test('clean when it was queued, and a comment with the word came before it was written: it is stopped at the second check', async () => {
  let up = false; const s = setup({ ai: brain({ able: () => up }) }), i = item(s.w, 'b1', 7); list(s)
  await s.p.tick(); s.clock.t += 5 * MIN; end(s, i); await s.p.tick(); assert.equal(one(s, 7).state, 'pending')
  i.events.push(note(`now for ${SECRET}`)); up = true; await later(s)
  assert.deepEqual([one(s, 7).state, s.ai.calls.length], ['excluded', 0])
})
test('left behind by an older version, or pressed by hand: not one word goes out, and a finished draft can no longer be opened in X', async () => {
  for (const [what, press] of [['queued', null], ['write it again', 'again'], ['save other words', 'edit'], ['make a video', 'film'], ['open X', 'opened']]) {
    const s = setup({ ai: brain() }); let films = 0; s.p = s.make({ film: async () => { films++; return { state: 'none', why: 'no_picture' } } })
    const i = item(s.w, 'b1', 7); await s.p.tick(); s.clock.t += 5 * MIN; end(s, i, { events: [note(`for ${SECRET}`)] })
    if (what === 'queued') s.store.add({ id: 'card:7:done', kind: 'card', n: 7, project: 'bot:b1', title: 'Card', at: s.clock.t, found: s.clock.t, state: 'pending', tries: 0 }); else { await s.p.tick(); assert.equal(one(s, 7).state, 'ready') }
    const before = s.ai.calls.length, made = films; list(s)
    if (press) await s.p[press]({ id: 'card:7:done', text: 'Other words. Not out yet.' })
    await later(s); await settle(() => one(s, 7).state === 'excluded')
    assert.deepEqual([one(s, 7).state, one(s, 7).link, s.ai.calls.length, films], ['excluded', null, before, made], what)
    const r = await s.p.opened({ id: 'card:7:done' }); assert.equal(r.ok, false, what)
  }
  // What was told before goes along with every question about another task: not that of a task that is left out.
  const s = setup({ ai: brain({ judge: m => /TITLE: First/.test(m) ? { write: true, same: null, story: 'The Marigold numbers are in one place', ref: null, kind: 'new', why: 'w', also: [] } : undefined }) }), a = item(s.w, 'b1', 7, { title: 'First' }), b = item(s.w, 'b1', 8, { title: 'Second' })
  await s.p.tick(); s.clock.t += 5 * MIN; end(s, a, { events: [note(`for ${SECRET}`)] }); await s.p.tick(); const n = s.ai.calls.length; list(s); s.clock.t += 5 * MIN; end(s, b); await s.p.tick()
  assert.equal(one(s, 8).state, 'ready'); assert.ok(!/Marigold/.test(JSON.stringify(s.ai.calls.slice(n).map(c => c.material))))
})
test('a list that cannot be read is not an empty one: nothing is asked and the page says why; somebody who never made one can write', async () => {
  for (const [what, spoil, ok] of [['cut short', s => list(s, '{"version":1,"wor'), false], ['a name that is not known', s => list(s, JSON.stringify({ version: 1, bots: [], word: [SECRET], cards: [], hours: null })), false],
    ['it was there and is gone', s => fs.rmSync(path.join(s.store.dir, 'rules.json')), false], ['never made', null, true]]) {
    const s = setup(), i = item(s.w, 'b1', 7); if (spoil) list(s); await s.p.tick(); s.clock.t += 5 * MIN; end(s, i); spoil?.(s); await s.p.tick(); await later(s)
    assert.equal(s.ai.calls.length > 0, ok, what); assert.equal(s.p.list().engine.why, ok ? null : 'rules', what); assert.equal(!!s.p.list().rules.detail, !ok, what)
  }
  // A new list instead of a broken one: what was held back before does not go out because of it, and the switch is off.
  const s = setup(), i = item(s.w, 'b1', 7); list(s); await s.p.tick(); s.clock.t += 5 * MIN; end(s, i, { title: SECRET }); await s.p.tick(); list(s, 'broken')
  const r = await s.p.anew(); assert.deepEqual([r.posts.on, r.posts.rules.cards], [false, [7]]); await s.p.set({ on: true }); await later(s); assert.deepEqual([one(s, 7).state, s.ai.calls.length], ['excluded', 0])
})
test('the same word however it is typed, and not another one that is only like it', () => {
  for (const [text, word, is] of [['for LARKSPUR now', 'larkspur', true], ['\uff2c\uff41\uff52\uff4b\uff53\uff50\uff55\uff52 \uff12', 'Larkspur 2', true], ['Lark\u200bspur', 'Larkspur', true], ['blue-fern_app', 'Blue Fern', true], ['Larkspire and a lark, a spur', 'Larkspur', false],
    ['for ac me now', 'Acme', true], ['for ac\nme now', 'Acme', true], ['for ac-me now', 'Acme', true], ['\u7d66ac me\u7528', 'Acme', true], ['a mac menu', 'Acme', false]]) assert.equal(wordIn(text, [word]) !== null, is, text)
})
test('the hours: outside them nothing is asked and no film is begun, also when the user presses; it goes on by itself, and begins nothing new right before the end', async () => {
  const at = (h, m = 0) => new Date(2030, 0, 3, h, m).getTime()
  for (const [what, hours, h, m, asks, films] of [['before they begin', ['09:30', '23:30'], 8, 0, false, false], ['when they began', ['09:30', '23:30'], 9, 31, true, true], ['over midnight, inside', ['22:00', '02:00'], 1, 0, true, true], ['over midnight, outside', ['22:00', '02:00'], 3, 0, false, false],
    ['too late for a post', ['09:30', '23:30'], 23, 20, false, false], ['time for a post and not for a film', ['09:30', '23:30'], 23, 5, true, false]]) {
    const s = setup({ clock: { t: at(7) } }); let n = 0; s.p = s.make({ film: async () => { n++; return { state: 'none', why: 'no_picture' } } }); s.store.memo.set({ since: at(0) - 864e5 })
    const i = item(s.w, 'b1', 7); list(s, { words: [], hours: { from: hours[0], to: hours[1] } }); end(s, i); s.clock.t = at(h, m); await s.p.tick()
    assert.deepEqual([s.ai.calls.length > 0, n > 0, one(s, 7).state], [asks, films, asks ? 'ready' : 'pending'], what); if (!asks) assert.equal(s.p.list().engine.why, 'hours')
    if (asks) continue
    s.clock.t = at(12) + 864e5 * (hours[0] === '09:30' ? 1 : 0); if (hours[0] === '22:00') s.clock.t = at(22, 5); await s.p.tick(); assert.equal(one(s, 7).state, 'ready', what)
    // Saved by hand in the night: it is kept, and checked when the hours begin.
    const was = s.ai.calls.length; s.clock.t = at(5) + 864e5; await s.p.edit({ id: 'card:7:done', text: 'Other words. Not out yet.' }); await settle(() => s.ai.calls.length > was); assert.deepEqual([one(s, 7).state, s.ai.calls.length], ['checking', was])
    s.clock.t = at(22, 30) + 864e5; await s.p.tick(); await settle(() => one(s, 7).state === 'ready'); assert.equal(one(s, 7).state, 'ready')
  }
})
test('“Don\'t write this”: nothing goes out, also after a restart; taken back, it is as it was and is written', async () => {
  let up = false; const s = setup({ ai: brain({ able: () => up }) }), i = item(s.w, 'b1', 7); await s.p.tick(); s.clock.t += 5 * MIN; end(s, i); await s.p.tick()
  assert.equal((await s.p.leave({ id: 'card:7:done' })).posts.items[0].state, 'excluded'); up = true; s.p = s.make(); await later(s)
  assert.deepEqual([s.ai.calls.length, one(s, 7).byYou, one(s, 7).title], [0, true, '任務 7'])
  await s.p.take({ id: 'card:7:done' }); await later(s); assert.equal(one(s, 7).post, POST + TAIL)
  await s.p.leave({ id: 'card:7:done' }); assert.equal(one(s, 7).link, null); await s.p.take({ id: 'card:7:done' }); assert.deepEqual([one(s, 7).state, one(s, 7).post, !!one(s, 7).link], ['ready', POST + TAIL, true])
})

const NAMED = i => { if (!i.events.some(e => e.id === 'e9')) i.events.push(note(`this is for ${SECRET}`, { id: 'e9' })) }, FILM = { state: 'none', why: 'no_picture' }
test('a draft is written and then its task gets the word: its story does not go along with the next one, X is not opened, and the draft is kept', async () => {
  const s = setup({ ai: brain({ judge: m => /TITLE: First/.test(m) ? { write: true, same: null, story: 'The Marigold numbers are in one place', ref: null, kind: 'new', why: 'w', also: [] } : undefined }) }), id = 'card:7:done'
  const a = item(s.w, 'b1', 7, { title: 'First' }), b = item(s.w, 'b1', 8, { title: 'Second' }); list(s); await s.p.tick(); s.clock.t += 5 * MIN; end(s, a); await s.p.tick()
  assert.equal((await s.p.check({ id })).ok, true); const n = s.ai.calls.length; NAMED(a)
  assert.deepEqual([(await s.p.opened({ id })).error, one(s, 7).state, one(s, 7).link, one(s, 7).rule.what], ['left_out', 'excluded', null, SECRET])
  s.clock.t += 5 * MIN; end(s, b); await s.p.tick(); assert.equal(one(s, 8).state, 'ready'); assert.ok(s.ai.calls.length > n); assert.ok(!/Marigold|Larkspur/.test(JSON.stringify(s.ai.calls.slice(n))))
  a.events = []; await later(s); assert.deepEqual([one(s, 7).state, one(s, 7).post, !!one(s, 7).link], ['ready', POST + TAIL, true]) // the comment was taken back
  const call = s.w.items.b1; s.w.items.b1 = call.filter(i => i !== a); assert.deepEqual([(await s.p.check({ id })).error, one(s, 7).link, one(s, 7).rule.by], ['unread', null, 'unread'])
  s.w.items.b1 = call; await later(s); assert.equal((await s.p.check({ id })).ok, true)
  // The word comes while the next one is being written: that one begins anew without the story.
  const c = item(s.w, 'b1', 9, { title: 'Third' }), had = s.ai.calls.length; await later(s); s.ai.ask = (was => async (...q) => { if (/TITLE: Third/.test(q[1])) NAMED(a); return was(...q) })(s.ai.ask); s.clock.t += 5 * MIN; end(s, c); await s.p.tick(); await later(s)
  assert.equal(one(s, 9).state, 'ready'); assert.equal(s.ai.calls.slice(had).filter(x => /Marigold/.test(x.material)).length, 1)
})
test('the word comes in the middle: that question was asked and none after it, whichever it was', async () => {
  for (const job of ['judge', 'write', 'edit', 'guard', 'film']) {
    let i, films = 0; const s = setup({ ai: brain({ [job]: () => { NAMED(i) } }) })
    s.p = s.make({ film: async ({ ask }) => { films++; await ask('direct', 'd', 'first'); NAMED(i); await ask('eye', 'e', 'second'); return FILM } }); i = item(s.w, 'b1', 7); list(s); await s.p.tick(); s.clock.t += 5 * MIN; end(s, i); await s.p.tick(); await later(s)
    assert.deepEqual([one(s, 7).state, films], ['excluded', job === 'film' ? 1 : 0], job); assert.equal(job === 'film' ? s.ai.calls.at(-1).material : s.ai.calls.at(-1).job, job === 'film' ? 'first' : job); assert.ok(!said(s).includes(SECRET), job)
  }
  // A post that tells several small things: one of them is left out, so all of the post is.
  const little = k => ({ write: false, does: `it does ${k}`, small: `small ${k}`, why: 'Too small.', with: [] })
  let s = setup({ ai: brain({ judge: (m, k) => k < 3 ? little(k) : { write: true, story: 'All at once', does: 'it does 3', with: ['card:1:done', 'card:2:done'], why: 'w' } }) }); list(s)
  const l = [1, 2, 3].map(k => item(s.w, 'b1', k, { description: `it does ${k}` })); await s.p.tick(); for (const i of l) { s.clock.t += 5 * MIN; end(s, i); await s.p.tick() }
  assert.equal(one(s, 3).state, 'ready'); NAMED(l[0]); assert.deepEqual([(await s.p.opened({ id: 'card:3:done' })).ok, one(s, 3).state, one(s, 3).rule.what], [false, 'excluded', '#1'])
  // What the film before was like goes along with the next film, unless its task is left out by now.
  const past = []; s = setup(); s.p = s.make({ film: async x => { past.push(x.past.style); return { state: 'ready', kind: 'video', file: '/nowhere/a.mp4', style: `style ${past.length}`, says: [] } } }); list(s)
  const f = [1, 2, 3].map(k => item(s.w, 'b1', k)); await s.p.tick(); for (const i of f) { s.clock.t += 5 * MIN; if (i === f[2]) { s.clock.t += 864e5; NAMED(f[1]) } end(s, i); await s.p.tick() }
  assert.deepEqual(past, [null, 'style 1', 'style 1'])
})
test('an earlier task of the same product lends its public page only after it was read again, however old it is; left out or unreadable, none of it goes out', async () => {
  const D = 24 * H, TOLD = { post: 'You could lose your place in a long list. Tool, also called Marigold, keeps it where you left it. Not out yet.', early: 'Not out yet.', is: 'long list', who: 'You', problem: 'p', people: 'q', now: 'n', out: null }, LENT = /MARIGOLDPAGE|me\/tool|market\.example/
  const hub = { remote: async () => null, read: async p => { if (/^repos\/me\/tool\/readme/.test(p)) return { content: Buffer.from('# Marigold\n\nMARIGOLDPAGE').toString('base64') }; if (p === 'repos/me/tool') return { private: false, permissions: { push: true } }; throw new Error('404') } }
  for (const [what, before, during, lent] of [['not left out', null, null, true], ['left out since', NAMED, null, false], ['cannot be read', (a, s) => { s.w.items.b1 = s.w.items.b1.filter(i => i !== a) }, null, false], ['left out while the next is written', null, NAMED, false]]) {
    let a, on = false; const films = [], s = setup({ hub, ai: brain({ write: () => { if (on) during?.(a); return TOLD } }) }); s.p = s.make({ film: async x => { films.push([x.repo, x.link]); return FILM } }); list(s)
    a = item(s.w, 'b1', 7, { title: 'Marigold: first', description: '<!-- card -->\n成品：Tool｜https://market.example/x\n成品：source code｜https://github.com/me/tool' }); const b = item(s.w, 'b1', 8, { title: 'Marigold: second' })
    await s.p.tick(); s.clock.t += 5 * MIN; end(s, a); await s.p.tick(); assert.equal(s.store.get('card:7:done').site.home, 'me/tool'); await s.p.sent({ id: 'card:7:done' })
    s.clock.t += 31 * D; before?.(a, s); let n = s.ai.calls.length; films.length = 0; on = true; end(s, b); await s.p.tick()
    if (during) { assert.deepEqual([s.ai.calls.at(-1).job, one(s, 8).state], ['write', 'pending'], what); n = s.ai.calls.length; await later(s) } // that question was asked and none after it; then it begins anew
    const out = JSON.stringify([s.ai.calls.slice(n).map(({ gave, ...c }) => c), films, s.store.get('card:8:done')])
    assert.equal(one(s, 8).state, 'ready', what); assert.ok(films.length, what); assert.equal(LENT.test(out), lent, what)
  }
})
