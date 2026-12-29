// The last line of a post: whose product it is, #BuildInPublic, and two or three subjects. It is put there here and not by the AI, so an
// account is never guessed: Orca's own is known, and any other is one the developer typed in the settings.
import { LIMIT, weigh } from './leak.mjs'

export const MAIN = '#BuildInPublic'
const ORCA = { name: 'Orca', at: '@orca_build', repo: 'stablyai/orca' } // looked up on Orca's own GitHub page
// The Chinese words: "is not"; and "plugin" and "extension", in both ways of writing.
const NOT = /(?:\bnot|n't|\bno longer|\bunlike|\binstead of|\balternatives? to|\u4e0d\u662f|\u4e26\u975e|\u5e76\u975e)[^.!?\u3002\uff01\uff1f]{0,30}$/i
const PLUGIN = [/\borca(?:['’]s)?[\s-]+(?:plugin|plug-in|extension|add-?on)\b/gi, /\b(?:plugin|plug-in|extension|add-?on)\s+(?:for|to|in|inside)\s+(?:the\s+)?orca\b(?!\s*(?:slicer|screen|security))/gi, /orca\s*(?:\u7528)?\u7684?\s*(?:\u5916\u639b|\u5916\u6302|\u63d2\u4ef6|\u64f4\u5145|\u6269\u5145|\u6269\u5c55)/gi]
/** Does a public description say in so many words that this is a plugin for Orca? Only mentioning Orca is not that. */
export const saysPlugin = text => { const s = String(text ?? '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>|[*_`]/g, ''); return PLUGIN.some(r => [...s.matchAll(r)].some(m => !NOT.test(s.slice(0, m.index)))) }

const TOPICS = 3, FEWEST = 2, ROOM = 2 * 13 // kept free for two subjects of an ordinary length
const AT = /^@\w{1,15}$/, SUBJECT = /^#?([\p{L}\p{N}_]{2,24})$/u

/** One line of the setting: "@account" for everything, or "Name @account" for the project of that name. null when it is neither. */
export const accountOf = line => { const m = /^(?:(.*\S)\s+)?(@\w+)$/.exec(String(line).trim()); return m && AT.test(m[2]) ? { name: m[1] ?? null, at: m[2] } : null }

const named = (text, name) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(text)
/** The accounts of the product a post is about, two at most, and Orca's own last: every post was made with it. `lines`: the ones the user typed.
 *  `aboutOrca`: a card that is about Orca, or a release of a plugin for it: then of the plugin's own accounts there is one. */
const withOrca = l => [...new Set([...l.map(a => a.at), ORCA.at])]
export const accounts = (thing, body, lines = [], aboutOrca = false) => {
  const mine = lines.map(accountOf).filter(Boolean), repo = thing.repo?.toLowerCase() ?? null
  const theirs = mine.filter(a => a.name && (repo ? [repo, repo.split('/')[1]].includes(a.name.toLowerCase()) : named(body, a.name)))
  if (repo && repo !== ORCA.repo && aboutOrca) return withOrca((theirs.length ? theirs : mine.filter(a => !a.name)).slice(0, 1))
  const orca = repo === ORCA.repo || !repo && aboutOrca && named(body, ORCA.name)
  return withOrca((theirs.length || orca ? theirs : mine.filter(a => !a.name)).slice(0, orca ? 1 : 2))
}
/** How long the words themselves may be, once everything below them has its place. `spare`: what has to stay free for the line that names the maker of a film's music. `topics`: the
 *  subjects, once they are known. Neither they nor that line give way: the words are written shorter. */
export const roomFor = (link, ats, spare = 0, topics = null) => LIMIT - (link ? 25 : 0) - 2 - ats.reduce((n, a) => n + a.length + 1, 0) - MAIN.length - (topics ? tagsOf(topics).slice(0, FEWEST).reduce((n, t) => n + weigh(t) + 2, 0) : ROOM) - spare

/** The subjects that can be tags, each once. */
export const tagsOf = topics => [...new Map((Array.isArray(topics) ? topics : []).map(t => SUBJECT.exec(String(t).trim())?.[1]).filter(t => t && t.toLowerCase() !== 'buildinpublic').map(t => [t.toLowerCase(), t])).values()].slice(0, TOPICS)
export const enough = topics => tagsOf(topics).length >= FEWEST
/** The whole post. The third subject is left out when it does not fit; the first two always stand there. */
export const finish = (body, { link = null, ats = [], topics = [], spare = 0 } = {}) => {
  const tags = tagsOf(topics)
  const make = l => [body.trim(), ...link ? [link] : [], [...ats, MAIN, ...l.map(t => `#${t}`)].join(' ')].join('\n\n')
  while (tags.length > FEWEST && weigh(make(tags)) > LIMIT - spare) tags.pop()
  return make(tags)
}
