// Runs in Orca's plugin worker. It looks for finished things, has drafts written, and answers the page. It cannot post anything.
import os from 'node:os'
import path from 'node:path'
import { posts } from './post/index.mjs'
import { postStore } from './post/keep.mjs'
import { reader } from './read.mjs'

// The same folder the Task Cards plugin uses. With both installed there is one list of drafts, one writer at a time, one daily
// limit and one switch, so nothing is ever written twice. A folder of its own would mean two posts about the same thing.
const DIR = path.join(os.homedir(), '.orca-task-cards')
const MOST = 65536
let stop = () => {}

export default function activate(orca) {
  const store = postStore(path.join(DIR, 'auto-posts')), changed = () => orca.panels.post('board.changed', { at: Date.now() })
  // On a computer where no drafts were ever written, nothing is read and no AI is asked until the switch is turned on.
  try { const m = store.memo.get(); if (!m.since && m.settings?.on === undefined) store.memo.set(m => ({ settings: { ...m.settings, on: false } })) } catch (e) { orca.log(`posts: ${e.message}`) }
  const p = posts({ o: reader(), dir: DIR, store, changed, log: s => orca.log(s) })
  p.start()
  orca.events.on('agent.status.changed', () => p.poke())
  stop = () => p.stop()
  orca.panels.handle('board.get', () => ({ posts: p.list() }))
  for (const k of ['leave', 'take', 'anew', 'check', 'opened', 'sent', 'pick', 'film', 'own', 'drop', 'back', 'again', 'edit', 'set']) orca.panels.handle(`post.${k}`, input => p[k](input ?? {}))
  orca.panels.handle('post.media', input => p.media(input ?? {}))
  orca.panels.handle('post.part', input => p.part(input ?? {}))
  orca.panels.handle('post.file', async ({ id, watch, track } = {}) => { const f = p.fileOf(id, 'file', track ?? null); if (!f) return { ok: false, error: 'gone' }; const { showFile } = await import('./open.mjs'); return showFile(f, watch === true) })
  // Orca throws the page away when another tab is opened. What was typed is held here, in memory only.
  let kept = null
  orca.panels.handle('view.get', () => ({ ok: true, view: kept && JSON.parse(kept) }))
  orca.panels.handle('view.save', ({ view } = {}) => { const s = JSON.stringify(view ?? null); if (s.length > MOST) return { ok: false, error: 'too much to keep' }; kept = s; return { ok: true } })
}

export const deactivate = () => stop()
