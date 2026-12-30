// Where new things come from: cards that were finished, and stable releases of the user's own GitHub
// repositories. Everything here only reads: `orca … list/show`, `git remote`, and GitHub with GET.
import { execFile } from 'node:child_process'
import { fields, STAGES } from '../fields.mjs'
import { envFor, find } from './ask.mjs'
import { saysPlugin } from './tail.mjs'

const SLACK = 6e5
const cut = (s, n) => { s = String(s ?? '').trim(); return s.length > n ? s.slice(0, n) + ' […]' : s }
const CANDIDATE = /(?:^|[-_.\d])(?:rc|alpha|beta|pre|preview|nightly|canary|dev|insiders?)(?:$|[-_.\d])/i

// The one product every card can mention without saying what it is.
const ORCA = 'WHAT ORCA IS: a computer app where one person runs many AI helpers (agents, bots) side by side and gives them work.'

export const itemId = n => `card:${n}:done`

/** Reads what changed on the cards since last time and says which were finished. `was`: { stages, cardsAt, since }. */
export const cardNews = async (o, was, now) => {
  const { bots } = await o.call('bots', 'bots', 'bot', 'list'), stages = {}, news = []
  for (const b of bots) {
    let cursor
    // Newest change first, so one page is enough unless a lot happened.
    do {
      const r = await o.call('items', 'items', 'bot', 'item', 'list', '--bot', b.id, '--all', '--limit', '100', ...(cursor ? ['--cursor', cursor] : []))
      for (const i of r.items) {
        const f = fields(i.description), at = f?.stage ? STAGES.indexOf(f.stage) : null, had = was.stages?.[i.number]
        const base = { kind: 'card', n: i.number, project: `bot:${b.id}`, title: cut(i.title, 200), found: now }
        if (at !== null) stages[i.number] = at
        const done = i.status === 'done' && (i.closedAt ?? i.updatedAt) > was.since
        // Only the whole card counts. One that is being checked, or waits for somebody else, is not finished.
        const last = i.status !== 'canceled' && at === STAGES.length - 1 && had !== undefined && at > had
        if (done || last) news.push({ ...base, id: itemId(i.number), at: done ? i.closedAt ?? i.updatedAt : i.updatedAt })
      }
      cursor = r.nextCursor ?? r.page?.nextCursor
      if (was.cardsAt && r.items.length && r.items.at(-1).updatedAt < was.cardsAt - SLACK) break
    } while (cursor)
  }
  return { news, stages, bots: bots.map(b => ({ id: b.id, name: b.name ?? b.id })) }
}

const FAKE = /\b(?:demo|sample|seeded|dummy|fake|mock|example|made[- ]up|fictional|invented)\b|\u793a\u7bc4|\u793a\u8303|\u5047\u8cc7\u6599|\u5047\u6570\u636e|\u865b\u69cb|\u865a\u6784|\u7bc4\u4f8b|\u8303\u4f8b|(?:\u7de8|\u7f16)(?:\u7684|\u9020)/i, SHOWS = /\b(?:data|people|persons?|names?|numbers?|faces?|accounts?|pictures?|screenshots?|images?)\b|\u8cc7\u6599|\u6570\u636e|\u4eba|\u540d|\u6578\u5b57|\u6570\u5b57|\u5716|\u56fe|\u756b\u9762|\u753b\u9762/i
const UNSAID = /\b(?:not?|never|without|isn't|aren't|instead of)\b[^,;]{0,25}(?:demo|sample|seeded|dummy|fake|mock|example|made|fictional|invented)|(?:\u4e0d\u662f|\u6c92\u6709|\u6ca1\u6709|\u975e)/i
/** Do the notes say that what the pictures show is made up? It changes the line below the film, and nothing about what is covered. */
export const demoOf = text => String(text ?? '').split(/[.!?\u3002\uff01\uff1f\n]/).some(s => FAKE.test(s) && SHOWS.test(s) && !UNSAID.test(s))

const PAGE = /\b(?:demo|sample|seeded|dummy|fake|mock|made[- ]up|fictional|invented) data\b|\b(?:people|names|numbers|accounts|data)\b[^,;]{0,30}\b(?:is|are) (?:all )?(?:made up|fictional|invented|fake)\b|(?:\u793a\u7bc4|\u793a\u8303|\u7bc4\u4f8b|\u8303\u4f8b|\u865b\u69cb|\u865a\u6784|\u5047)\u7684?(?:\u8cc7\u6599|\u6570\u636e)/i
/** The same for the part of a public page a picture stands in. A page speaks of many things, so only the plainest words count, and no box of a form that is ticked every time. */
export const demoPage = text => String(text ?? '').split(/[.!?\u3002\uff01\uff1f\n]/).some(s => !/^\s*[-*] \[[ x]\]/i.test(s) && PAGE.test(s) && !UNSAID.test(s))

/** What the AI may read about a card. */
export const cardStory = async (o, thing) => {
  const r = await o.call('item', 'events', 'bot', 'item', 'show', String(thing.n)), i = r.item ?? {}
  const said = r.events.map(e => e.data?.text ?? e.data?.comment).filter(Boolean).slice(-8)
  const reports = (i.links ?? []).filter(l => l.report?.body).slice(-3)
  const pulls = [...new Map([...[i.description, i.closeNote, ...said].join('\n').matchAll(/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/gi)].map(m => [`${m[1]}#${m[2]}`.toLowerCase(), { repo: m[1], ref: Number(m[2]) }])).values()]
  return {
    // What the card says was made, by name and address; a change's own page is not a product.
    made: (fields(i.description)?.made ?? []).filter(x => !x.old && !/^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:pull|issues|commit|compare)\//i.test(x.url)),
    demo: demoOf([i.description, i.closeNote, ...said].join('\n')),
    pulls, orca: /\borca\b/i.test(`${i.title} ${i.description}`),
    hasPost: (fields(i.description)?.posts ?? []).some(p => p.file),
    text: [
      'KIND: CARD', /\borca\b/i.test(`${i.title} ${i.description}`) ? ORCA : '', `COMPLETED: ${thing.stage === undefined ? 'the whole card' : `stage ${thing.stage} of ${STAGES.length} (${STAGES[thing.stage - 1]}); the card goes on`}`,
      `TITLE: ${cut(i.title, 300)}`, `NOTES:\n${cut(i.description, 7000)}`, i.doneMeans ? `DONE MEANS:\n${cut(i.doneMeans, 1500)}` : '', i.closeNote ? `CLOSING NOTE:\n${cut(i.closeNote, 2000)}` : '',
      ...said.map(s => `COMMENT:\n${cut(s, 1200)}`), ...reports.map(l => `REPORT:\n${cut(l.report.body, 1500)}`)
    ].filter(Boolean).join('\n\n')
  }
}

const run = (bin, args, timeout = 15e3) => new Promise((ok, no) => execFile(bin, args, { env: envFor(), timeout, killSignal: 'SIGKILL', maxBuffer: 1 << 26 }, (e, out) => e ? no(e) : ok(out)))
/** GitHub, reading only: with the user's `gh` when it is there and signed in, otherwise as anybody. */
export const github = ({ exec = run, get = fetch, where = find } = {}) => ({
  read: async p => {
    const gh = where('gh')
    if (gh) try { return JSON.parse(await exec(gh, ['api', '--method', 'GET', p])) } catch {}
    const r = await get(`https://api.github.com/${p}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'orca-plugin' }, signal: AbortSignal.timeout(15e3) })
    if (!r.ok) throw new Error(`GitHub ${r.status}`)
    return r.json()
  },
  remote: async dir => { const git = where('git'); try { return git ? (await exec(git, ['-C', dir, 'remote', 'get-url', 'origin'])).trim() : null } catch { return null } }
})
export const slug = url => /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(url ?? '')?.[1] ?? null

/** The last part of a remote's address: what the project is called. */
export const nameOf = url => /([^/:\\]+?)(?:\.git)?\/?$/.exec(url ?? '')?.[1] ?? null
/** The GitHub repositories open in Orca, each with whether it is the user's own and whether it is private, and
 *  the names of those kept elsewhere, which nobody is asked about and so count as private. `known`: last time's answer. */
export const repoList = async (o, hub, known = []) => {
  const { repos } = await o.call('repos', 'repos', 'repo', 'list'), out = new Map(), names = new Set()
  for (const r of repos) {
    const url = r.path && await hub.remote(r.path), repo = slug(url)
    if (url && !repo) names.add(nameOf(url))
    if (!repo || out.has(repo.toLowerCase())) continue
    let own = r.gitUsername ? repo.split('/')[0].toLowerCase() === r.gitUsername.toLowerCase() : false, priv = null
    try { const g = await hub.read(`repos/${repo}`); own = g.permissions ? !!g.permissions.push : own; priv = !!g.private } catch { const k = known.find(k => k.repo === repo); if (k) ({ own, private: priv } = k) }
    out.set(repo.toLowerCase(), { repo, own, private: priv })
  }
  return { repos: [...out.values()], names: [...names].filter(Boolean) }
}

export const stable = r => !r.draft && !r.prerelease && !CANDIDATE.test(r.tag_name ?? '')
export const releaseNews = async (hub, repo, since, now) => (await hub.read(`repos/${repo}/releases?per_page=10`))
  .filter(r => stable(r) && Date.parse(r.published_at) > since)
  .map(r => ({ id: `release:${repo.toLowerCase()}:${r.tag_name}`, kind: 'release', project: `repo:${repo.toLowerCase()}`, repo, tag: r.tag_name, title: cut(`${repo.split('/')[1]} ${r.name || r.tag_name}`, 200), at: Date.parse(r.published_at), found: now }))

/** A plugin for this Orca: its public description or front page says so, and it has the file every plugin of Orca has. Other products are
 *  called Orca too, and those have plugins as well; whatever cannot be read is a no. */
export const orcaPlugin = async (hub, repo, about) => {
  const read = async p => { try { return await hub.read(`repos/${repo}/${p}`) } catch { return null } }
  const says = saysPlugin(about) || saysPlugin(Buffer.from((await read('readme'))?.content ?? '', 'base64').toString('utf8'))
  return says && (await read('contents/orca-plugin.json'))?.type === 'file'
}

/** What a product's own public page says of it: its name, which is the first heading, and the words, without pictures, tables and commands. null when it cannot be read. */
export const frontPage = async (hub, repo) => {
  try {
    const raw = Buffer.from((await hub.read(`repos/${repo}/readme`)).content, 'base64').toString('utf8').replace(/<!--[\s\S]*?-->/g, ''), name = /^#\s+(.+)$/m.exec(raw)?.[1].replace(/[*_`]|<[^>]*>/g, '').trim() ?? null
    const text = cut(raw.replace(/```[\s\S]*?```/g, '').replace(/!\[[^\]]*\]\([^)]*\)|<[^>]*>/g, '').replace(/^\s*\|.*$/gm, '').replace(/\n{3,}/g, '\n\n'), 4500)
    return text ? { name: name && [...name].length <= 40 ? name : null, text } : null
  } catch { return null }
}

/** `own`: the repository is the user's. Somebody else's plugin is not told as the user's, so nobody is named for it. */
export const releaseStory = async (hub, thing, priv, own = false) => {
  const r = await hub.read(`repos/${thing.repo}/releases/tags/${encodeURIComponent(thing.tag)}`)
  let about = ''
  try { about = (await hub.read(`repos/${thing.repo}`)).description ?? '' } catch {}
  const orca = own && priv === false && await orcaPlugin(hub, thing.repo, about)
  return { hasPost: false, orca, text: ['KIND: RELEASE', orca ? `${ORCA} This product is a plugin for it.` : '', `PRODUCT: ${thing.repo.split('/')[1]}${about ? `: ${cut(about, 300)}` : ''}`, `SOURCE CODE: ${priv ? 'private' : 'public'}`, `VERSION: ${thing.tag}`, `NOTES:\n${cut(r.body, 24000)}`].filter(Boolean).join('\n\n') }
}
/** Release notes are often one line per change, only its name. The change's own page says what it does. */
/** `repo`: where the changes are, when a card says so. */
export const pages = async (hub, thing, refs, repo = thing.repo) => {
  if (!repo) return ''
  const l = await Promise.all(refs.map(async n => { try { const p = await hub.read(`repos/${repo}/issues/${n}`); if (p.repository_url && !p.repository_url.toLowerCase().endsWith(`/${repo.toLowerCase()}`)) throw new Error('moved to another repository'); return `PAGE OF #${n}:\n${cut(p.title, 300)}${thing.repo ? '' : p.pull_request?.merged_at ? '\n(Accepted into the project. That alone does not mean it is in a released version.)' : p.pull_request ? '\n(Not accepted into the project yet.)' : ''}\n${cut(plain(p.body), 4000) || '(empty)'}` } catch { return `PAGE OF #${n}:\n(could not be read)` } }))
  return l.map(p => `\n\n${p}`).join('')
}
/** What a pull request's form asks for, but nobody filled in, is not about the change. */
const plain = s => String(s ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*- \[[ x]\].*$/gim, '').replace(/\n{3,}/g, '\n\n')
