// Asks the user's own Claude Code one question and gives back the JSON it answered. It runs in an empty
// folder with no tools, no saved session and none of the user's settings, servers or CLAUDE.md files,
// nor any that somebody left in a folder above.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { cleanEnv } from '../read.mjs'

const PATIENCE = 24e4
// Named by family, so the newest of each is used. Never the account's own default: that may be the dearest one.
// The cheapest sees everything; only a post that is really written reaches the others. Measured on real
// releases and on 48 invented leaks: `haiku` let one in twenty through now and then, `opus` none. The words are written by `opus` too: what
// `haiku` wrote read like an advert, and `sonnet` as the editor made good lines dull.
export const MODELS = { judge: 'haiku', write: 'opus', edit: 'opus', guard: 'opus', direct: 'opus', eye: 'opus', reader: 'sonnet', keys: 'opus', critic: 'opus', blind: 'sonnet' }
/** The AI cannot be used right now. `why`: missing | signed_out | offline | limit | error. It says nothing about the post. */
export class EngineError extends Error { constructor(why, detail = '') { super(detail || why); this.why = why } }

/** Where people's command line tools are. An app started from the Dock gets almost none of these in PATH. */
export const places = (env = process.env, home = os.homedir()) => {
  const nvm = path.join(home, '.nvm/versions/node')
  let nodes = []
  try { nodes = fs.readdirSync(nvm).map(v => path.join(nvm, v, 'bin')).reverse() } catch {}
  return [...new Set([...(env.PATH ?? '').split(path.delimiter), ...['.local/bin', '.claude/local', '.bun/bin', '.volta/bin', '.npm-global/bin'].map(d => path.join(home, d)), '/opt/homebrew/bin', '/usr/local/bin', ...nodes].filter(Boolean))]
}
export const find = (name, dirs = places()) => {
  for (const d of dirs) for (const end of process.platform === 'win32' ? ['.exe'] : ['']) {
    const f = path.join(d, name + end)
    try { fs.accessSync(f, fs.constants.X_OK); if (fs.statSync(f).isFile()) return f } catch {}
  }
  return null
}
export const envFor = (dirs = places()) => {
  // A question must not set off an update of the user's Claude Code.
  const env = { ...cleanEnv({ ...process.env, PATH: dirs.join(path.delimiter) }), DISABLE_AUTOUPDATER: '1' }
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k]
  return env
}

const json = s => { const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b < a) throw new Error('the AI did not answer in JSON'); return JSON.parse(s.slice(a, b + 1)) }
const reason = s => /log ?in|sign ?in|authenticat|unauthor|api key|credential|401/i.test(s) ? 'signed_out' : /unable to connect|connection error|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed/i.test(s) ? 'offline' : /limit|quota|credit|billing|overloaded|429|529/i.test(s) ? 'limit' : 'error'

/** Does the AI's address answer at all? Told apart from an answer that merely took too long. Any reply will do, a
 *  refusal too; a mere connection will not, because VPN and proxy apps accept those with no network behind them. */
export const online = async (to = process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com', wait = 8e3) => {
  try { await fetch(to, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(wait) }); return true } catch { return false }
}

/** `used` hears what each question cost, for whoever measures. */
export const asker = ({ dirs = places, run = execFile, patience = PATIENCE, reach = online, used = () => {} } = {}) => ({
  able: () => find('claude', dirs()) !== null,
  /** `pictures`: [{ type, data }], shown to it after the words, each under its number. */
  ask: (system, material, model, pictures = []) => new Promise((ok, no) => {
    const list = dirs(), bin = find('claude', list)
    if (!bin) return no(new EngineError('missing'))
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'post-'))
    const done = f => x => { fs.rmSync(cwd, { recursive: true, force: true }); f(x) }
    const child = run(bin, ['-p', ...model ? ['--model', model] : [], '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', ...pictures.length ? ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'] : ['--output-format', 'json'], '--system-prompt', system], { cwd, env: envFor([path.dirname(bin), ...list]), timeout: patience, killSignal: 'SIGKILL', maxBuffer: 1 << 24 }, async (err, out, errText) => {
      let r = null
      try { r = pictures.length ? out.trim().split('\n').map(l => JSON.parse(l)).findLast(x => x.type === 'result') : JSON.parse(out) } catch {}
      if (r) used(r)
      if (r?.is_error || !r || typeof r.result !== 'string') { const s = String(r?.result ?? (errText || err?.message) ?? ''); return done(no)(new EngineError(err?.killed ? await reach() ? 'error' : 'offline' : reason(s), s.trim().slice(0, 200))) }
      try { done(ok)(json(r.result)) } catch (e) { done(no)(e) }
    })
    child.stdin?.on('error', () => {})
    child.stdin?.end(pictures.length ? JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: material }, ...pictures.flatMap((p, i) => [{ type: 'text', text: `PICTURE ${i + 1}:` }, { type: 'image', source: { type: 'base64', media_type: p.type, data: p.data.toString('base64') } }])] } }) + '\n' : material)
  })
})
