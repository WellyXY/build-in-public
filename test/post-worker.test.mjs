import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import http from 'node:http'
import net from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { asker, find, online, places } from '../src/post/ask.mjs'

// The whole plugin as Orca starts it, in a process of its own with an empty HOME. Every command it runs and
// every address it asks for is written down. `claude`, if any, is a script; the real one is hidden.
const T = Date.now()
const session = async ({ claude }) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-')), bin = path.join(home, 'bin'), log = path.join(home, 'log')
  fs.mkdirSync(bin)
  const put = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nl='${name}'; for a in "$@"; do case "$a" in --system-prompt) break;; esac; l="$l $a"; done; echo "$l" >> '${log}'\n${body}\n`, { mode: 0o755 })
  const ok = x => `echo '${JSON.stringify({ ok: true, result: x })}'`
  const item = (status, more = {}) => ({ number: 5, title: 'Card five', description: null, doneMeans: 'it works', status, createdAt: T, updatedAt: T + 1e7, closedAt: null, chat: null, wait: null, question: null, links: [], lastEventId: null, ...more })
  put('orca', `case "$*" in
    *--help*) echo '--retry-request <id>';;
    "bot list"*) ${ok({ bots: [{ id: 'b1', name: 'helper' }], unreachable: [] })};;
    "bot item list"*) if [ -e '${home}/done' ]; then ${ok({ items: [item('done', { closedAt: T + 1e7 })], nextCursor: null })}; else ${ok({ items: [item('in_progress')], nextCursor: null })}; fi;;
    "bot item show"*) ${ok({ item: item('done', { closeNote: 'done' }), events: [] })};;
    "repo list"*) ${ok({ repos: [{ path: home, gitUsername: 'me' }] })};;
    *worker-list*) ${ok({ workers: [] })};; *run-list*) ${ok({ runs: [] })};; *task-list*) ${ok({ tasks: [] })};; *inbox*) ${ok({ messages: [] })};; *"worktree ps"*) ${ok({ worktrees: [], truncated: false })};;
    *) echo '{"ok":false,"error":{"message":"no"}}';; esac`)
  put('git', 'case "$*" in *remote*) echo git@github.com:me/tool.git;; esac')
  put('gh', 'exit 1')
  const say = x => `echo '${JSON.stringify({ is_error: false, result: JSON.stringify(x) })}'`
  if (claude) put('claude', `cat > /dev/null; case "$*" in *"last check before"*) ${say({ block: false, found: [] })};; *"You are the editor"*) ${say({ does: 'Card five', write: true, same: null, why: 'w', wrong: [], post: 'It works. Not out yet.', early: 'Not out yet', is: 'It', who: 'works', from: ['Card five'], topics: ['Lists', 'Reading'], problem: 'p', people: 'q', now: 'n' })};; *"You decide whether"*) ${say({ write: true, same: null, story: 's', kind: 'new', why: 'w', also: [] })};; *) ${say({ post: 'It works. Not out yet.', early: 'Not out yet', is: 'It', who: 'works', from: ['Card five'], topics: ['Lists', 'Reading'], problem: 'p', people: 'q', now: 'n' })};; esac`)
  const body = `
    import fs from 'node:fs'
    const real = fs.accessSync; fs.accessSync = (f, m) => { if (/claude$/.test(String(f)) && !String(f).startsWith(${JSON.stringify(bin)})) throw Object.assign(new Error('hidden'), { code: 'ENOENT' }); return real(f, m) }
    globalThis.fetch = async (u, o = {}) => { fs.appendFileSync(${JSON.stringify(log)}, 'fetch ' + (o.method ?? 'GET') + ' ' + u + '\\n'); return { ok: true, status: 200, json: async () => /releases/.test(u) ? [] : { private: false, permissions: { push: true } } } }
    const { default: activate, deactivate } = await import(${JSON.stringify(new URL('../src/worker.mjs', import.meta.url).href)})
    fs.mkdirSync(process.env.HOME + "/.orca-task-cards/auto-posts", { recursive: true }); fs.writeFileSync(process.env.HOME + "/.orca-task-cards/auto-posts/memory.json", JSON.stringify({ settings: { on: true }, since: Date.now() - 1000 }))
    const on = new Map(), logs = []; let heard
    activate({ log: s => logs.push(s), events: { on: (k, f) => heard = f }, commands: { register: () => {} }, panels: { handle: (k, f) => on.set(k, f), post: () => {} } })
    const nap = ms => new Promise(r => setTimeout(r, ms)), get = async () => (await on.get('board.get')({})).posts
    for (let i = 0; i < 100 && !fs.existsSync(process.env.HOME + '/.orca-task-cards/auto-posts/memory.json'); i++) await nap(100)
    const first = await get(); await nap(700)
    fs.writeFileSync(process.env.HOME + '/done', ''); deactivate(); activate({ log: s => logs.push(s), events: { on: (k, f) => heard = f }, commands: { register: () => {} }, panels: { handle: (k, f) => on.set(k, f), post: () => {} } })
    let after; for (let i = 0; i < 100; i++) { after = await get(); if (after.items[0] && ${claude ? "after.items[0].state === 'ready'" : 'true'}) break; await nap(100) }
    const steps = []
    if (after.items[0]?.link) for (const k of ['opened', 'sent']) { const r = await on.get('post.' + k)({ id: after.items[0].id }); steps.push(r.posts.items[0].where) }
    deactivate(); console.log(JSON.stringify({ first, after, steps, logs })); process.exit(0)`
  const out = await new Promise((yes, no) => { let s = '', e = ''; const c = spawn(process.execPath, ['--input-type=module', '-e', body], { env: { HOME: home, PATH: `${bin}:/usr/bin:/bin`, ELECTRON_RUN_AS_NODE: '1' } }); c.stdout.on('data', d => s += d); c.stderr.on('data', d => e += d); c.on('exit', k => k ? no(new Error(e)) : yes(s)) })
  return { ...JSON.parse(out), did: fs.readFileSync(log, 'utf8').split('\n').map(l => l.trim()).filter(Boolean), home }
}
const READS = /^(?:orca (?:bot list|bot item (?:list|show)|repo list|orchestration (?:worker-list|run-list|task-list|inbox)|worktree ps|(?:agent send|plugin open) --help)\b|git (?:-C \S+ remote get-url origin|config --global user\.email)$|gh api --method GET \S+$|claude -p --model \w+ --tools\s+--setting-sources\s+--strict-mcp-config --no-session-persistence --output-format json$|fetch (?:GET https:\/\/api\.github\.com\/|HEAD https:\/\/github\.com\/))/

const without = session({ claude: false }), withIt = session({ claude: true }) // side by side: each waits on real timers
without.catch(() => {}); withIt.catch(() => {})
test('empty HOME, no Claude: it runs, says what is missing, and loses nothing', async () => {
  const s = await without
  assert.deepEqual(s.first.engine, { ok: false, why: 'missing' }); assert.equal(s.first.language, 'English'); assert.equal(s.first.error, null)
  assert.deepEqual(s.after.items.map(t => [t.id, t.state, t.where]), [['card:5:done', 'pending', 'busy']])
  assert.deepEqual(s.did.filter(l => !READS.test(l)), [])
})
test('empty HOME with Claude: from a finished card to sent, and nothing was written to anywhere outside', async () => {
  const s = await withIt
  assert.equal(s.after.items[0].post, 'It works. Not out yet.\n\n@orca_build #BuildInPublic #Lists #Reading'); assert.deepEqual(s.steps, ['you', 'done'])
  assert.equal(s.did.filter(l => l.startsWith('claude')).length, 4)
  assert.deepEqual(s.did.filter(l => !READS.test(l)), []); assert.ok(!s.did.some(l => /x\.com|twitter/.test(l)))
  assert.deepEqual(fs.readdirSync(s.home).sort(), ['.orca-task-cards', 'bin', 'done', 'log'])
})
test('no names, paths or Chinese of ours in the post writer; no way to publish', () => {
  const dir = new URL('../src/post/', import.meta.url)
  for (const f of fs.readdirSync(dir)) {
    const s = fs.readFileSync(new URL(f, dir), 'utf8')
    assert.ok(!/[\u4e00-\u9fff]/.test(s), f); assert.ok(!/\/Users\/\w/i.test(s.replace(/\(\?:Users\|home/g, '')), f)
    assert.ok(!/POST'|'PUT|'PATCH|'DELETE|api\.x\.com|api\.twitter|openExternal/.test(s), f)
  }
})
test('Claude gets no tools, no settings of anybody, and a model by name; a slow answer is told apart from no network', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ask-')); fs.writeFileSync(path.join(dir, 'claude'), '', { mode: 0o755 })
  let got; const run = (err, out) => (bin, args, o, done) => { got = { args, o }; queueMicrotask(() => done(err, out, '')); return {} }
  const ask = (err, out, reach) => asker({ dirs: () => [dir], run: run(err, out), reach: async () => reach }).ask('SYSTEM', 'm', 'haiku')
  assert.deepEqual(await ask(null, JSON.stringify({ is_error: false, result: '{"a":1}' })), { a: 1 })
  const after = f => got.args[got.args.indexOf(f) + 1]
  assert.deepEqual([after('--tools'), after('--setting-sources'), after('--model'), got.args.includes('--strict-mcp-config'), got.o.env.DISABLE_AUTOUPDATER], ['', '', 'haiku', true, '1'])
  const killed = Object.assign(new Error('x'), { killed: true })
  await assert.rejects(ask(killed, '', true), { why: 'error' }); await assert.rejects(ask(killed, '', false), { why: 'offline' })
  await assert.rejects(ask(null, JSON.stringify({ is_error: true, result: 'API Error: Unable to connect to API (ENOTFOUND)' })), { why: 'offline' })
})
test('a line that is picked up but never answered is no network; a refusal is one', async () => {
  const on = async (server, wait) => { await new Promise(r => server.listen(0, '127.0.0.1', r)); try { return await online(`http://127.0.0.1:${server.address().port}`, wait) } finally { server.closeAllConnections?.(); server.close() } }
  assert.equal(await on(net.createServer(c => { c.on('error', () => {}); setTimeout(() => c.destroy(), 400) }), 200), false)
  assert.equal(await on(http.createServer((q, a) => { a.statusCode = 401; a.end() }), 2e3), true)
})
test('looks for tools where an app started from the Dock would not', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-')), d = path.join(home, '.local/bin'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'claude'), '', { mode: 0o755 })
  assert.equal(find('claude', places({ PATH: '/usr/bin' }, home)), path.join(d, 'claude')); assert.equal(find('claude', ['/nowhere']), null)
})
