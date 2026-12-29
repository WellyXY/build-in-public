// The first of two checks before a post may be opened in X: fixed patterns, and words the user listed.
// It only blocks. The second check is an AI that reads the post cold (prompts.mjs, `guard`).
import { execFileSync } from 'node:child_process'
import os from 'node:os'

const L = '[\\p{L}\\p{N}_]'
const RULES = [
  ['private_key', /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['key', /\b(?:sk-[\w-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|xox[abeprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|glpat-[\w-]{16,}|[rsp]k_(?:live|test)_\w{10,}|npm_\w{30,}|hf_\w{20,})/],
  ['key', /\beyJ[\w-]{8,}\.[\w-]{8,}|\bBearer\s+[\w.~+/-]{12,}/],
  ['password', /\b[\w-]*(?:api[_-]?key|secret|token|passwo?r?d|passwd)[\w-]*\s*[=:]\s*['"]?[^\s'"]{6,}/i],
  ['password', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/],
  ['email', new RegExp(`[\\p{L}\\p{N}_.+-]+(?:@|\\s?(?:\\[at\\]|\\(at\\))\\s?)${L}[\\p{L}\\p{N}_-]*(?:(?:\\.|\\s?(?:\\[dot\\]|\\(dot\\))\\s?)[\\p{L}\\p{N}_-]+)+`, 'iu')],
  ['path', new RegExp(`(?<![\\w/.:])(?:~|/(?:Users|home|root|var|private|tmp|etc|opt|Volumes|mnt))/[\\p{L}\\p{N}_.@-]+|\\b[A-Za-z]:\\\\[^\\s]+|\\\\\\\\[\\w.-]+\\\\\\w+`, 'u')],
  ['device', /\b[\w-]+\.(?:local|lan|internal|corp|intranet|ts\.net)\b|\b(?:desktop|laptop)-(?=[a-z]*\d)[a-z0-9]{5,}\b|\b\w+-(?:macbook|mbp|mba|imac|mac-?mini|mac-?studio)\b|\b(?:macbook|mbp|mba|imac|mac-?mini|mac-?studio)-(?!(?:pro|air|m\d)\b)\w+|\b\w+['’]s (?:macbook|imac|mac mini|mac studio)\b/i],
  ['local_address', /\b(?:localhost:\d+|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)(?::\d+)?\b/],
  ['phone', /(?<![\w.,$])\+\d{1,3}[\s-]?\(?\d{1,4}\)?(?:[\s-]?\d{2,4}){2,4}(?!\w)/],
  ['phone', /(?<![\w.,$/-])(?:\(0?\d{2,4}\)[\s-]?\d{3,4}[\s-]?\d{4}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|0\d{1,3}[\s-]\d{3,4}[\s-]\d{3,4}|09\d{8})(?![\w-])/]
]
const REPO = /(?<![\w.])(?:www\.)?(?:github|gitlab|bitbucket)\.(?:com|org)[/:]([\w.-]+\/[\w.-]+)/gi
// Too common to stand for a listed name by themselves.
const COMMON = new Set('project logistics dental group studio studios labs company clinic health media digital design consulting services solutions systems software global partners agency foods foundation fitness school bank capital energy north south first smart cloud green'.split(' '))
const PLAIN = /^(?:mac|macbook|macbookpro|macbookair|macmini|macstudio|imac|localhost|admin|administrator|user|root|ubuntu|apple|runner|home|desktop|laptop|guest|owner|test)\d*$/
const secret = new Set(['key', 'private_key', 'password', 'code'])

const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\s_\-.]+/g, '')
const odds = s => { const n = {}; for (const c of s) n[c] = (n[c] ?? 0) + 1; return -Object.values(n).reduce((a, k) => a + k / s.length * Math.log2(k / s.length), 0) }
const decoded = s => { try { return decodeURIComponent(s) } catch { return s } }
const plain = s => [...s.normalize('NFKC')].filter(c => !/\p{Cf}/u.test(c)).join('') // zero-width characters hide words
const found = (what, s) => ({ what, found: secret.has(what) ? `${[...s].slice(0, 4).join('')}…` : [...s].slice(0, 80).join('') })

/** The words of this computer nobody should read: its name, the login, the git address. Compared here, never shown or sent. */
export const localWords = (run = (c, a) => execFileSync(c, a, { encoding: 'utf8', timeout: 5e3, stdio: ['ignore', 'pipe', 'ignore'] })) => {
  const say = (...a) => { try { return run(a[0], a.slice(1)).trim() } catch { return '' } }
  let user = ''
  try { user = os.userInfo().username } catch {}
  return [...new Set([os.hostname().replace(/\.(local|lan|home)$/i, ''), process.platform === 'darwin' ? say('scutil', '--get', 'ComputerName') : '', user, say('git', 'config', '--global', 'user.email')])].filter(w => w.length >= 4 && !PLAIN.test(norm(w)))
}

/** Is this repository open to somebody who is not signed in? No answer counts as no. */
export const isPublic = async (repo, get = fetch) => { try { return (await get(`https://github.com/${repo}`, { method: 'HEAD', signal: AbortSignal.timeout(10e3) })).ok } catch { return false } }

// Where people keep work for themselves and their team: such a page may open for one who has the address, and is still not a product's page.
const WORKPLACE = /(?:^|\.)(?:docs\.google|drive\.google|notion|figma|slack|feishu|larksuite|larkoffice|dropbox|airtable|linear|atlassian|trello|asana|claude|chatgpt|sharepoint|onedrive)\.[a-z]+$/i
const INSIDE = /^[\d.]+$|^\[|^[^.]+$|\.(?:local|lan|internal|corp|intranet|home|test|localhost|ts\.net)$/i, SIGN_IN = /(?:^|[/.])(?:log-?in|sign-?in|sso|auth|accounts?)(?:[/.]|$)/i, SECRET = /token|key|secret|sig|auth|pass|pwd|code/i
/** May this address stand under a post? Only one that a stranger can open, step by step, without a sign-in. No answer counts as no. */
export const isOpen = async (url, get = fetch) => {
  try {
    for (let i = 0; i < 4; i++) {
      const u = new URL(url)
      if (u.protocol !== 'https:' || u.port || u.username || u.password || INSIDE.test(u.hostname) || WORKPLACE.test(u.hostname) || SIGN_IN.test(u.hostname + u.pathname) || [...u.searchParams.keys()].some(k => SECRET.test(k))) return false
      const r = await get(u.href, { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(10e3) })
      void r.body?.cancel?.().catch(() => {})
      if (r.status < 300 || r.status >= 400) return r.ok
      url = new URL(r.headers.get('location') ?? '', u).href
    }
  } catch {}
  return false
}

/** What is wrong with a post, as [{ what, found }]; empty when nothing is. `words`: names that must not appear. */
export const leaks = async (post, words = [], open = isPublic) => {
  const out = [], views = [...new Set([plain(post), plain(decoded(post))])]
  const list = words.flatMap(w => [w, ...w.trim().includes(' ') ? w.split(/\s+/).filter(x => x.length >= 5 && !COMMON.has(x.toLowerCase())) : []]).map(w => w.trim()).filter(Boolean)
  for (const v of views) {
    for (const [what, rx] of RULES) { const m = rx.exec(v); if (m) out.push(found(what, m[0])) }
    for (const [, repo] of v.matchAll(REPO)) if (!await open(repo.replace(/[.]+$/, '').replace(/\.git$/, ''))) out.push(found('private_repo', repo))
    const bare = v.replace(/https?:\/\/\S+/g, '')
    for (const [w] of bare.matchAll(/[A-Za-z0-9_+/=-]{24,}/g)) if (/\d/.test(w) && /[A-Za-z]/.test(w) && odds(w) > 3.6) out.push(found('code', w))
    for (const [w] of bare.matchAll(/\S{10,}/g)) if ([/[a-z]/, /[A-Z]/, /\d/, /[!@#$%^&*]/].every(r => r.test(w))) out.push(found('password', w))
    const flat = norm(v), low = v.toLowerCase()
    for (const w of list) {
      const k = norm(w), whole = () => { const i = low.indexOf(w.toLowerCase()); return i >= 0 && new RegExp(`(?<!${L})${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${L})`, 'u').test(low) }
      if (k && (k.length >= 6 || /[^\x00-\x7f]/.test(k) ? flat.includes(k) : whole())) out.push(found('word', w))
    }
  }
  return out.filter((x, i) => out.findIndex(y => y.what === x.what && y.found === x.found) === i)
}

/** Length as X counts it: Chinese, Japanese, Korean and emoji are two, a link is 23. */
export const weigh = s => {
  const links = s.match(/https?:\/\/\S+/g) ?? [], rest = s.normalize('NFC').replace(/https?:\/\/\S+/g, '')
  let n = links.length * 23
  for (const { segment: g } of new Intl.Segmenter().segment(rest)) n += /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g) && !/^[\x00-\xff]$/.test(g) ? 2 : [...g].reduce((a, c) => { const x = c.codePointAt(0); return a + (x <= 4351 || x >= 8192 && x <= 8205 || x >= 8208 && x <= 8223 || x >= 8242 && x <= 8247 ? 1 : 2) }, 0)
  return n
}
export const LIMIT = 280
/** X's own page with the words filled in. Only a person can press Post there. */
export const linkFor = post => `https://x.com/intent/tweet?text=${encodeURIComponent(post)}`
