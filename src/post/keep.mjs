// What the post writer remembers, in ~/.orca-task-cards/auto-posts. One file per thing worth a look (a
// card, a release), made once and never made again: that file is why there is only ever one post about it,
// after a crash, a restart, or with two Orcas running. Nothing here leaves this computer.
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { EMPTY, readRules } from './rules.mjs'

const QUICK = 1e4    // a write takes milliseconds; a lock this old was left by a crash
const BEAT = 1e4, DEAD = 45e3 // whoever writes a post touches its lock every 10 s
const nap = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const text = f => { try { return fs.readFileSync(f, 'utf8') } catch (e) { if (e.code === 'ENOENT') return null; throw e } }

/** Takes a lock or gives null. A dead one is moved aside first: a rename succeeds for one process only. */
const take = (file, dead) => {
  const token = randomUUID(), make = () => { try { fs.writeFileSync(file, token, { flag: 'wx', mode: 0o600 }); return token } catch (e) { if (e.code === 'EEXIST') return null; throw e } }
  if (make()) return token
  let was
  try { if (Date.now() - fs.statSync(file).mtimeMs < dead) return null; was = text(file); fs.renameSync(file, `${file}.${token}`) } catch (e) { if (e.code === 'ENOENT') return make(); throw e }
  const aside = `${file}.${token}`
  // Somebody else broke it first and this one is alive: put it back.
  if (text(aside) !== was) { try { fs.linkSync(aside, file) } catch {} fs.rmSync(aside, { force: true }); return null }
  fs.rmSync(aside, { force: true })
  return make()
}
const drop = (file, token) => { if (text(file) === token) fs.rmSync(file, { force: true }) }

export const postStore = dir => {
  const at = name => path.join(dir, name), fileOf = id => at(`thing-${createHash('sha256').update(id).digest('hex').slice(0, 20)}.json`)
  const ready = () => fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const put = (f, x) => { const t = `${f}.${randomUUID()}.new`; fs.writeFileSync(t, JSON.stringify(x, null, 1) + '\n', { mode: 0o600 }); fs.renameSync(t, f) }
  // A file that cannot be read still counts as known. Taking it for new would write a second post.
  const load = f => { const s = text(f); if (s === null) return null; try { const x = JSON.parse(s); return x && typeof x === 'object' ? x : { state: 'lost' } } catch { return { state: 'lost' } } }
  const locked = fn => {
    ready()
    let key
    for (let i = 0; !(key = take(at('files.lock'), QUICK)); i++) { if (i > 100) throw new Error('auto-posts is locked by another program'); nap(20) }
    try { return fn() } finally { drop(at('files.lock'), key) }
  }
  const memo = {
    /** `since`: nothing older than the first run is ever written about. */
    get: () => { const m = load(at('memory.json')); return m && m.state !== 'lost' ? m : {} },
    /** There, and not to be read: then it is left as it is, for its list of private words went with it. */
    lost: () => { try { return load(at('memory.json'))?.state === 'lost' } catch { return 'disk' } },
    set: patch => locked(() => { if (memo.lost()) throw new Error('memory.json cannot be read'); const m = { ...memo.get() }; Object.assign(m, typeof patch === 'function' ? patch(m) : patch); put(at('memory.json'), m); return m })
  }
  /** What is never written about. None was ever made: nothing is left out. One that was there and is gone, or cannot be read, is `bad`. */
  const rules = {
    get: () => {
      let s
      if (memo.lost()) return { bad: 'broken', file: at('memory.json'), detail: memo.lost() === 'disk' ? 'this computer did not let it be read' : 'it is not complete JSON' }
      try { s = text(at('rules.json')) } catch (e) { return { bad: 'broken', file: at('rules.json'), detail: `this computer did not let it be read (${e.code ?? 'no reason given'})` } }
      if (s === null) return memo.get().ruled ? { bad: 'gone', file: at('rules.json'), detail: 'the file is no longer there' } : { rules: EMPTY, id: '' }
      const r = readRules(s)
      return r.bad ? { ...r, file: at('rules.json') } : { ...r, kept: true }
    },
    /** Remembered beside it that there is one, before it is written: from then on its absence is noticed. */
    known: () => { if (!memo.get().ruled) memo.set({ ruled: true }) },
    /** `fn` gets the list and gives it back changed. False when the one that is there cannot be read: it is never written over. */
    set: fn => { if (rules.get().bad) return false; rules.known(); return locked(() => { const s = text(at('rules.json')), was = s === null ? { rules: EMPTY } : readRules(s); if (was.bad) return false; const is = JSON.stringify(fn(was.rules)); if (readRules(is).bad) return false; put(at('rules.json'), JSON.parse(is)); return true }) },
    /** A new list and a switch that is off. `cards`: the tasks that were held back until now, which stay so one by one. What could not be read is put aside and not deleted. */
    anew: cards => {
      const aside = f => { try { fs.renameSync(at(f), at(`${f}.unread-${Date.now()}`)) } catch (e) { if (e.code !== 'ENOENT') throw e } }
      const r = rules.get(); if (!r.bad) return
      if (memo.lost()) locked(() => aside('memory.json')); if (r.file === at('rules.json')) locked(() => aside('rules.json'))
      memo.set(m => ({ ruled: true, settings: { ...m.settings, on: false } })); locked(() => { if (text(at('rules.json')) === null) put(at('rules.json'), { ...EMPTY, cards }) })
    }
  }
  return {
    dir, memo, rules,
    get: id => load(fileOf(id)),
    /** True for the one caller that made it. */
    add: thing => {
      ready()
      const f = fileOf(thing.id), t = `${f}.${randomUUID()}.new`
      fs.writeFileSync(t, JSON.stringify(thing, null, 1) + '\n', { mode: 0o600 })
      try { fs.linkSync(t, f); return true } catch (e) { if (e.code === 'EEXIST') return false; if (fs.existsSync(f)) return false; fs.writeFileSync(f, JSON.stringify(thing), { flag: 'wx', mode: 0o600 }); return true } finally { fs.rmSync(t, { force: true }) }
    },
    /** `fn` gets the thing as it is now and gives it back changed, or null to leave it. Gives what is there after. */
    update: (id, fn) => locked(() => { const f = fileOf(id), was = load(f); if (!was || was.state === 'lost') return null; const is = fn(was); if (is) put(f, is); return is ?? was }),
    all: () => { let l; try { l = fs.readdirSync(dir) } catch (e) { if (e.code === 'ENOENT') return []; throw e } return l.filter(f => /^thing-[0-9a-f]+\.json$/.test(f)).map(f => load(at(f))).filter(t => t?.id) },
    /** The right to use the AI: one writer at a time on this computer, so each sees what the last one wrote. */
    hold: () => {
      ready()
      const f = at('writing.lock'), token = take(f, DEAD)
      if (!token) return null
      const beat = setInterval(() => { try { if (text(f) === token) fs.utimesSync(f, new Date(), new Date()) } catch {} }, BEAT)
      beat.unref?.()
      return { mine: () => text(f) === token, free: () => { clearInterval(beat); try { drop(f, token) } catch {} } }
    }
  }
}
