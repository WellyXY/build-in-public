// Reads Orca through its own CLI. Nothing here writes.
import { execFile } from 'node:child_process'
import path from 'node:path'

const APP_BIN = '/Applications/Orca.app/Contents/Resources/bin'
const INBOX_LIMIT = 5000
export class ReadError extends Error {}

// A bot's or worker's ORCA_* variables would scope every answer to that caller. Keep only the
// one that says which profile this Orca uses.
export const cleanEnv = (env = process.env) => ({
  ...Object.fromEntries(Object.entries(env).filter(([k]) => !k.startsWith('ORCA_') || k === 'ORCA_USER_DATA_PATH')),
  PATH: [env.PATH, APP_BIN].filter(Boolean).join(path.delimiter)
})

const run = (args, timeout, env) => new Promise((ok, no) => {
  execFile('orca', args, { env, timeout, killSignal: 'SIGKILL', maxBuffer: 1 << 28 }, (err, out, errText) => {
    if (err?.killed) return no(new Error('it took too long'))
    if (out) return ok(out)
    no(new Error(errText?.trim().split('\n')[0] || err?.message || 'no output'))
  })
})

export const reader = ({ exec = run, env = cleanEnv(), timeout = 10e3 } = {}) => {
  const call = async (what, pick, ...args) => {
    const fail = why => { throw new ReadError(`${what} (${why})`) }
    let r
    try { r = await exec([...args, '--environment', 'local', '--json'], timeout, env) } catch (e) { fail(e.message) }
    try { r = JSON.parse(r) } catch { fail('the answer is not JSON') }
    if (!r.ok) fail(r.error?.message ?? 'the command failed')
    if (pick && !Array.isArray(r.result?.[pick])) fail(`the answer has no ${pick}`)
    return r.result
  }
  const all = async (what, pick, ...args) => {
    const rows = []
    let cursor
    do {
      const r = await call(what, pick, ...args, '--limit', '100', ...(cursor ? ['--cursor', cursor] : []))
      rows.push(...r[pick])
      cursor = r.nextCursor ?? r.page?.nextCursor
    } while (cursor)
    return rows
  }
  /** Orca's whole answer, a refusal too, for whoever must tell them apart; null when there was none. */
  const ask = async (args, wait = timeout) => { try { return JSON.parse(await exec([...args, '--environment', 'local', '--json'], wait, env)) } catch { return null } }
  /** Whether this Orca has the command that says something in a chat, and never twice. */
  const able = async () => { try { return (await exec(['agent', 'send', '--help'], timeout, env)).includes('--retry-request') } catch { return false } }
  /** Whether this Orca can open a file in a plugin's own page. */
  const opens = async () => { try { return (await exec(['plugin', 'open', '--help'], timeout, env)).includes('--editor') } catch { return false } }
  return { call, all, ask, able, opens }
}

