// Drafts of posts, data in and HTML out; no DOM here. The plugin only writes drafts, and no word on the screen may
// say otherwise: the user opens X, the user presses Post there, the user comes back and says so.
// The drafts are an AI's words and the titles come from outside: every one goes through e().
const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const cut = (s, max) => { s = String(s ?? ''); return s.length > max ? [...s.slice(0, max * 2)].slice(0, max).join('') + '…' : s }
const day = ms => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()}` }
const when = (ms, now) => { const d = new Date(ms); return !Number.isFinite(ms) ? '' : d.toDateString() === new Date(now).toDateString() ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : day(ms) }

/** Length as X counts it, the same as `weigh` in src/post/leak.mjs, which the panel cannot load: Chinese and emoji are two, a link is 23. */
export const weigh = s => {
  const links = s.match(/https?:\/\/\S+/g) ?? [], rest = s.normalize('NFC').replace(/https?:\/\/\S+/g, '')
  let n = links.length * 23
  for (const { segment: g } of new Intl.Segmenter().segment(rest)) n += /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g) && !/^[\x00-\xff]$/.test(g) ? 2 : [...g].reduce((a, c) => { const x = c.codePointAt(0); return a + (x <= 4351 || x >= 8192 && x <= 8205 || x >= 8208 && x <= 8223 || x >= 8242 && x <= 8247 ? 1 : 2) }, 0)
  return n
}

/* What each state says, and its buttons: [what is done, label, look] */
const STATES = {
  ready: ['Draft ready', [['open', 'Open X', 'main'], ['edit', 'Edit'], ['sent', 'Already posted'], ['again', 'Write it again'], ['drop', "Don't post"]]],
  opened: ['Did you post it on X?', [['sent', 'Yes, posted', 'main'], ['open', 'Open X again'], ['drop', "Don't post"]]],
  blocked: ['Held back', [['edit', 'Edit', 'main'], ['again', 'Ask AI to rewrite'], ['drop', "Don't post"]]],
  checking: ['Checking your changes', []],
  failed: ["Couldn't write it in 3 tries", [['again', 'Try again', 'main'], ['drop', "Don't post"]]],
  pending: ['Up next', [['leave', 'Don’t write this']]], writing: ['Writing', [['leave', 'Don’t write this']]],
  sent: ['Posted', [['back', 'Not posted yet']]],
  maybe: ['Could go either way', [['again', 'Write it', 'main'], ['drop', "Don't post"]]],
  dropped: ['You chose not to post', [['back', 'Bring back']]],
  skip: ['Checked, not written', []], excluded: ['Not written', []]
}
const EDITABLE = ['ready', 'opened', 'blocked']
export const REPLY = ['ready', 'opened', 'sent'] // only what passed the checks can be copied from here
const SKIPPED = { small: 'Not big enough', same: 'Already in another post', newer: 'The same task has newer progress', has_post: 'This task already has a finished post', old: 'Too long ago' }
const KINDS = { left_out: 'A word on your list of what is never written about', private_key: 'Secret key', key: 'Secret key', code: 'Secret key', password: 'Password', email: 'Email address', path: 'Path on this computer', device: 'Computer name', local_address: 'Internal address', phone: 'Phone number', private_repo: 'Private project', private: 'The AI thinks this is private' }
const ENGINE = { rules: 'Nothing is written, and nothing goes to Claude: the list of what to leave out can’t be read.', hours: 'Outside the hours you set, nothing goes to Claude.', missing: 'Claude Code is not on this computer, so no drafts are written. It starts by itself once you install it and sign in.', signed_out: 'Claude Code is not signed in. Sign in, then press “Try again”.', limit: 'Claude has reached its usage limit. It tries again in half an hour.', offline: "Can't reach Claude. It tries again by itself in half an hour, and no draft is lost.", today: "Today's share is used up. It goes on by itself tomorrow." }
// The worker may learn to say more than this panel knows: then a plain sentence, never its code.
const known = (map, k) => Object.hasOwn(map, k) ? map[k] : null
const ERRORS = { rules: 'Not saved: the list of what to leave out can’t be read. See the top of this page.', left_out: 'This one is on your list of what is never written about.', unread: 'Its task couldn’t be read just now, so X was not opened. Try again in a moment.', leave_word: 'Use up to 80 letters on each line, and not only dots or dashes.', leave_card: 'One task number per line, such as #12.', hours: 'Write a time from and to, at least an hour apart, such as 09:30-23:30.', too_long: 'Over 280. Make it shorter to save it.', reply_long: 'The reply is over 280. Make it shorter to save it.', film: 'That is not a video X can take. Use an MP4 file.', film_big: 'The video is over 50 MB. Make it smaller first.', empty: 'There is nothing to save yet.', account: 'An account looks like @name, with the project before it if you have several: Karakeep @karakeep_app.', music: 'There is no such file. Copy its whole path: in Finder, select the file and press Option-Command-C.', gone: 'The file is no longer there.', show: "Couldn't open it. The file is still there.", language: 'It does not know that name. Use up to 40 letters, such as English.', state: 'This one just changed. The latest is below.', unknown: 'This one is gone. It may have been cleared.', disk: "Couldn't save on this computer. There may be no room left on it. Try again in a moment." }
export const plainError = code => known(ERRORS, code) ?? `The plugin did not answer. Try again in a moment. (${code || 'no reason given'})`

const items = b => Array.isArray(b?.posts?.items) ? b.posts.items : []
/** The worker writes drafts, though there may be none yet. */
export const has = b => Array.isArray(b?.posts?.items) || !!b?.posts?.error
export const waiting = b => items(b).filter(t => t.where === 'you')
/** How many drafts wait for the user: goes into the number of "Needs you". */
export const postsWaiting = b => waiting(b).length
export const keyOf = id => `post:${id}`
const draftOf = (s, id) => s.drafts?.[keyOf(id)]
export const editing = (t, s) => EDITABLE.includes(t.state) && !!draftOf(s, t.id)
/** Words the user typed that are not what the worker has. */
export const unsaved = (t, s) => { const d = draftOf(s, t.id); return !!d && (d.text.trim() !== (t.post ?? '') || typeof d.reply === 'string' && d.reply.trim() !== (t.reply ?? '')) }
/** Drafts of the user's whose post is gone. */
const homeless = (b, s) => Object.keys(s.drafts ?? {}).filter(k => k.startsWith('post:') && s.drafts[k].text.trim() && !items(b).some(t => keyOf(t.id) === k)).map(k => k.slice(5))
export const pageOpen = (b, s) => !!s.folds?.posts && (has(b) || homeless(b, s).length > 0)

const btn = (act, label, id, look = '', more = '') => `<button class="pb${look ? ` ${look}` : ''}" data-post="${act}" data-id="${e(id)}"${more}>${label}</button>`
// While the steps to X are there, theirs is the only Open X.
const stepping = (t, s) => t.state === 'ready' && t.media?.state === 'ready' && s.steps === t.id
const buttons = (t, s) => STATES[t.state]?.[1].filter(([act]) => act !== 'open' || t.link && !stepping(t, s)).map(([act, label, look]) => btn(act, label, t.id, look, act === 'back' && t.state === 'sent' ? ' title="Back to “Did you post it on X?”"' : '')).join('') ?? ''
const row = (html, count = '') => html || count ? `<div class="p-do">${html}${count}</div>` : ''
const word = t => t.state === 'maybe' && known(SKIPPED, t.why) ? 'Not worth a post now' : STATES[t.state]?.[0] ?? 'Unknown state'
const about = (t, b) => { const c = t.kind === 'card' && b.cards?.find(c => c.n === t.n); return `${t.n ? `#${Number(t.n)} ` : ''}${e(cut((c && (c.short ?? c.name)) || t.title, 120))}` }
const later = t => t.later ? `<p class="p-m">You already posted twice this week. Better on ${day(t.later)}.</p>` : ''
const oops = (t, s) => s.postOops?.[t.id] ? `<p class="p-no" role="alert">${e(s.postOops[t.id])}</p>` : ''

/* What held it back */
const HARD = 100 // as many questions to the AI in a day as the worker allows, the user's own edits with them
const low = x => String(x).toLowerCase()
const listed = (p, w) => (p.words ?? []).some(x => low(x) === low(w) || low(x).split(/\s+/).includes(low(w)))
const kind = (x, p) => x.what === 'word' ? listed(p, x.found) ? 'A word on your list' : 'The name of this computer or a private project' : known(KINDS, x.what) ?? 'Something not to make public'
const held = (t, p) => `<ul class="p-held"><li>It has:</li>${(t.blocked ?? []).map(x => {
  if (x.what === 'left_out') return `<li><span>${KINDS.left_out}</span> <b>“${e(cut(x.found, 80))}”</b></li>`
  if (x.what === 'not_checked') return `<li><span>The check did not finish</span><small>${p.today?.asked >= HARD ? 'Too many checks today. Try again tomorrow' : "The AI can't be used now. Press Save again in a moment"}</small></li>`
  const ok = x.what === 'word' && (p.allow ?? []).some(a => low(a) === low(x.found))
  const help = x.what !== 'word' || !x.found ? '' : listed(p, x.found) ? '<small>To allow it, take it off the list in Settings below</small>' : ok ? '<small>You allowed it. If it is still held after saving again, it is the name of this computer and has to be changed</small>'
    : btn('allow', 'It is a product name, allow it', t.id, 'text', ` data-word="${e(x.found)}"`)
  return `<li><span>${kind(x, p)}</span>${x.found ? ` <b>“${e(cut(x.found, 80))}”</b>` : ''}${help}</li>`
}).join('')}</ul>`
/** The text with the words that held it back marked. Of a secret only the beginning is sent, so all of that word is marked. */
const marked = (text, blocked = []) => {
  const all = low(text), same = all.length === text.length, spots = []
  for (const { found } of blocked) {
    const part = String(found ?? '').endsWith('…'), w = low(part ? found.slice(0, -1) : found ?? '')
    if (!w || !same) continue
    for (let i = all.indexOf(w); i >= 0; i = all.indexOf(w, i + w.length)) spots.push([i, i + w.length + (part ? /^\S*/.exec(text.slice(i + w.length))[0].length : 0)])
  }
  let out = '', at = 0
  for (const [a, z] of spots.sort((x, y) => x[0] - y[0] || y[1] - x[1])) if (a >= at) { out += `${e(text.slice(at, a))}<mark>${e(text.slice(a, z))}</mark>`; at = z }
  return out + e(text.slice(at))
}

/** A film was wanted and there is none: a picture at most stands in for it. */
const noFilm = m => !!m && !m.own && !m.again && m.why !== 'off' && (m.state === 'none' || m.state === 'ready' && m.kind === 'picture')
/** On the board's line: is a film still coming, or there already, and where the user gets it. '' when there is nothing to fetch. */
const filmLine = t => {
  const m = t.media, what = m?.kind === 'picture' ? 'Picture' : 'Video'
  if (!m || !['ready', 'opened'].includes(t.state) || m.why === 'off') return ''
  if (noFilm(m)) return `${m.why === 'older' ? 'No video yet' : 'The video was not made'}${m.state === 'ready' ? ', there is only a picture' : ''}. Press View to see why`
  if (!['waiting', 'making', 'ready'].includes(m.state)) return ''
  return m.state === 'ready' ? `${what} ready. Press View to get it` : m.state === 'making' ? 'Video still being made. Get it here under View' : m.why === 'today' || m.why === 'tries' ? 'Video comes tomorrow, here under View' : ['paused', 'engine', 'hours'].includes(m.why) ? 'Video on hold. It will be here under View' : 'Video comes next, here under View'
}

/* In "Needs you", after what the user must decide */
const SHOWN = 3, ORDER = ['ready', 'opened', 'blocked', 'failed', 'checking', 'maybe']
/** What the user can post now, then the others kind by kind; the newest of a kind first. */
export const queue = b => waiting(b).sort((x, y) => ORDER.indexOf(x.state) - ORDER.indexOf(y.state) || y.at - x.at)
/** The drafts that wait for the user, a line for each up to three and a button that says how many more, or '' when none does: what became of it, which task, and one button. Only one with
 *  a link, no film to fetch and nothing unsaved goes to X from here; for all else the user has to read first. `b` is the board as the worker sent it. */
export const postCards = (b, s) => {
  const l = queue(b)
  if (!l.length) return ''
  const all = !!s.folds?.drafts, line = t => { const mine = EDITABLE.includes(t.state) && unsaved(t, s), what = about(t, b), film = filmLine(t); return `<div class="pc ${e(t.state)}" data-id="${e(t.id)}"><button class="pc-go" data-post="show" data-id="${e(t.id)}" title="${what}"><b>${mine ? 'Your changes are not saved' : word(t)}</b><span>${what}</span>${film ? `<small>${film}</small>` : ''}</button>${t.state === 'ready' && t.link && !mine && !film ? btn('open', 'Open X', t.id, 'main') : btn('show', 'View', t.id, 'main')}${oops(t, s)}</div>` }
  return `<section class="pcs" data-drafts="${l.length}" aria-label="Post drafts"><button class="pcs-n" data-post="list" title="See all posts">${l.length} post ${l.length === 1 ? 'draft' : 'drafts'}</button>${(all ? l : l.slice(0, SHOWN)).map(line).join('')}${l.length > SHOWN ? `<button class="unfold" data-fold="drafts" data-on="${all ? '' : 1}" aria-expanded="${all}">${all ? 'Show fewer' : `Show ${l.length - SHOWN} more`}</button>` : ''}</section>`
}
/** The quiet way in, or '' when the worker knows nothing of posts. `near`: the one for a narrow page, where the last column is far below. */
export const postsEntry = (b, near) => has(b) ? `<button class="p-entry${near ? ' near' : ''}" data-post="list" title="Post drafts"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.8 2.7l2.5 2.5L5.8 12.7l-3.1.6.6-3.1z"/></svg><span>${b.posts.error ? "Couldn't load posts" : b.posts.on === false ? 'Post drafts (off)' : 'Post drafts'}</span></button>` : ''

/* The page */
// Turned off, the worker finishes the one it is writing and starts no other.
const HOLD = 'On hold'
const kv = (label, v) => v ? `<dt>${label}</dt><dd>${e(v)}</dd>` : ''
const why = t => t.state === 'skip' || t.state === 'maybe' && known(SKIPPED, t.why) ? [SKIPPED[t.why] ?? '', t.why === 'small' || !SKIPPED[t.why] ? t.reason : ''].filter(Boolean).join(': ') : t.reason ?? ''
const kept = (id, s) => { const d = draftOf(s, id); return `<div class="p-kept"><p class="p-m">What you typed is still here. It was not saved:</p><div class="p-text">${e(d.text)}</div>${d.error ? `<p class="p-no" role="alert">${e(d.error)}</p>` : ''}${row(btn('copy', 'Copy', id, 'main') + btn('forget', 'Discard', id))}</div>` }
// The box is filled in, and counted, by posts-app.mjs: what stands around the user's words must not depend on them, or typing would redraw the box.
const box = (t, limit) => `<textarea class="p-text" data-field="${e(keyOf(t.id))}" data-id="${e(t.id)}" aria-label="Post" rows="6"></textarea><p class="p-count" aria-live="polite"></p><label class="p-m" for="pr-${e(t.id)}">First reply under your post, such as who made the music. Leave it empty if there is none.</label><textarea class="p-text" id="pr-${e(t.id)}" data-field="reply:${e(t.id)}" data-id="${e(t.id)}" rows="2"></textarea><p class="p-no" role="alert"></p>${row(btn('save', 'Save', t.id, 'main') + btn('forget', 'Cancel', t.id))}`
// X's link takes words only, so the user has to add the file themselves: that is said where the button to X is, not after the user has gone there.
const NO_FILM = { older: 'No video yet: this draft was written before drafts came with one.', other: 'No video for these words: the earlier one was made for other words, so it is not shown.', invented: 'No video: the only pictures found show made-up data. If they show the real product, say on that page or in the task that it is example data.', broke: 'No video: a part of it did not come out, so it was stopped. Nothing old or half done was used in its place.', grey: 'No picture: so much of it had to be covered that nothing useful was left.', no_picture: 'No picture: no public screenshot of this was found.', none_fit: 'No picture: none of the public screenshots shows this change.', stopped: 'No picture: making the video was interrupted too many times. The words are not affected.', held: 'No picture: the screenshots may show something private or another company’s logo, so none was used.', failed: "No picture: it didn't work in 2 tries. The words are not affected.", off: 'No picture: videos are turned off in Settings.' }
const ONLY = { weak: 'A picture and no video: the video was corrected and still did not pass the last check.', no_name: 'A picture and no video: the post does not name the product.', grey: 'A picture and no video: too much of the others had to be covered.', no_browser: 'A picture and no video: this computer has no Chrome Headless Shell.', no_ffmpeg: 'A picture and no video: this computer has no ffmpeg.', no_scenes: 'A picture and no video: there was too little to show.', film_failed: "A picture: the video didn't work." }
const STEP = { pictures: 'Looking for real pictures', reference: 'Measuring the example film', plan: 'Planning the scenes', check: 'Checking the pictures for anything private', keys: 'Checking five still pictures first', film: 'Making the first version', critic: 'Somebody who has not read the post is watching it' }
const MOOD = { bright: 'Bright', cinematic: 'Cinematic', relaxed: 'Relaxed' }
/** What the user should know about how it was made: only what this panel knows how to say. */
const NOTE = {
  invented: n => `${n.n === 1 ? 'One picture was' : `${Number(n.n)} pictures were`} left out: made-up data. Nothing was put in instead.`,
  headless: () => 'A picture of a list with no rows on it was left out.',
  less_music: () => 'One kind of music is missing: that version did not come out.',
  music: () => 'Your music file could not be used, so the video has no sound. See Settings.',
  no_list: () => 'The full list is not in it: its picture could not be used.',
  alike: () => 'Two scenes in it look much alike. Watch it once before you post it.',
  ref: n => `Your example was measured first: ${n.text}.`,
  ref_closed: () => 'Your example film could not be opened. Attach the file itself to the task, with “reference” in its name.'
}
const told = m => [m.people ? `It shows ${m.people === 1 ? 'the public account of 1 real person' : `public accounts of ${Number(m.people)} real people`}.` : '', ...(m.notes ?? []).map(n => known(NOTE, n?.what)?.(n) ?? '')].filter(Boolean).map(x => `<p class="p-m">${e(x)}</p>`).join('')
const issues = (m, title = noFilm(m) ? 'What was wrong with the video' : 'Still wrong with it') => m.issues?.length ? `<div class="p-iss"><b>${title}</b><ul>${m.issues.map(x => `<li>${e(x.what)}</li>`).join('')}</ul></div>` : ''
/** Which film of a post is on: its kind of music is part of the name, and so is when it was made, so one never stands in for another. */
export const trackOf = (t, s) => { const l = t.media?.tracks ?? [], at = s.heard?.[t.id]; return (l.find(x => x.id === at) ?? l.find(x => x.id === t.media.pick) ?? l[0])?.id ?? null }
export const clipOf = (t, track) => `${t.id} ${t.media.at} ${track ?? ''}`
const clock = ms => `${Math.floor(ms / 6e4)}:${String(Math.round(ms / 1000) % 60).padStart(2, '0')}`
/** The film itself, played right here. It starts only when the user presses, and has the browser's own controls from then on. */
const player = (t, s) => {
  const m = t.media, track = trackOf(t, s), key = clipOf(t, track), clip = s.clips?.[key], cover = s.covers?.[t.id], on = s.started === key, still = cover ? `<img src="${e(cover)}" alt="">` : '', long = m.tracks?.find(x => x.id === track)?.ms ?? m.ms
  const inside = clip?.bad ? `${still}<p>The video can't be played here. Press Show file.</p>` : !clip?.url ? `${still}<p role="status">Loading video…</p>`
    : `<video src="${e(clip.url)}"${cover ? ` poster="${e(cover)}"` : ''} preload="metadata" playsinline disablepictureinpicture disableremoteplayback controlslist="nodownload noremoteplayback"${on ? ' controls' : ''} aria-label="The video of this post"></video>${on ? '' : `<button class="p-play" data-post="play" data-id="${e(t.id)}" aria-label="Play the video"><i><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.2 3.2v9.6L13 8z"/></svg></i>${long ? `<span>${clock(long)}</span>` : ''}</button>`}`
  return `<div class="p-vid" data-clip="${e(key)}">${inside}</div>`
}
const progress = (m, gone) => `<p class="p-m">${m.state === 'making' ? `Making a video from screenshots. It takes 10 to 30 minutes.${m.step && known(STEP, m.step.split(' ')[0]) ? ` Now: ${STEP[m.step.split(' ')[0]]}.` : ''}` : m.why === 'today' ? "Today's videos are used up. This one is made tomorrow, or post without it." : m.why === 'tries' ? 'It was tried 3 times today without a good video. The next try is tomorrow, or post without it.' : m.why === 'hours' ? 'The video waits for the hours you set in Settings.' : m.why === 'paused' ? 'The video waits: “Write drafts automatically” is off.' : m.why === 'engine' ? "The video waits: Claude can't be used now. It goes on by itself." : 'A video comes next.'} ${m.has ? 'Until it is good, the one here stays.' : gone ? 'It will be here, also after you opened X. To post with it, wait before you press Post there.' : 'It will be here. The words are ready now.'}</p>`
/** One more try, whenever none is on its way. */
const more = (t, label) => t.media.can ? `<div class="p-again">${btn('remake', label, t.id)}<p class="p-m">${t.media.full ? "Today's 2 videos are used up, so it would be made tomorrow." : t.media.tired ? 'It was tried 3 times today, so the next try is tomorrow.' : 'Uses your Claude plan. Two videos a day at most. A try that gives no video is not counted.'}</p></div>` : ''
/** A film of the user's own instead: it goes from the user's disk to the worker, and nowhere else. */
const yours = (t, s) => { const n = s.taking?.[t.id]; return n === undefined ? `<label class="pb p-file">Use my own video<input type="file" accept="video/mp4,.mp4" data-own="${e(t.id)}"></label>` : `<p class="p-m" role="status">Taking in your video: ${Number(n)}%</p>` }
/** The words as they go to X, with whatever goes below them as a reply of its own. */
const said = (t, p) => `${t.post ? `<div class="p-text">${marked(t.post, t.blocked)}${t.credit ? `\n\n<span class="p-cred">${e(t.credit)}</span>` : ''}</div>${t.length > p.limit ? `<p class="p-no">${t.credit ? 'With the line for the music it' : 'It'} is ${Number(t.length - p.limit)} too long. Press Edit and shorten the words${t.credit ? ', or pick other music' : ''}.</p>` : ''}${t.unnamed ? `<p class="p-m">It does not name the product. Press Edit to write “${e(t.unnamed)}” in it.</p>` : ''}${t.advert ? `<p class="p-m">“${e(t.advert)}” still sounds like an advert, also after it was written again. Press Edit to say it your way.</p>` : ''}` : t.story ? `<div class="p-text">${e(t.story)}</div>` : ''}${t.post && t.reply ? `<div class="p-reply"><b>Then a reply under your own post</b><div class="p-text">${marked(t.reply, t.blocked)}</div>${REPLY.includes(t.state) ? btn('copyreply', 'Copy the reply', t.id) : ''}</div>` : ''}${t.state === 'ready' && t.why === 'error' ? '<p class="p-m">It could not be written again. This is the earlier one.</p>' : ''}`
/** X's link takes words and nothing else. What the user has to do by hand is said when the user presses Open X, and stays until the user says that it is posted. */
const steps = (t, s) => {
  const m = t.media, film = m.kind === 'video', what = film ? 'video' : 'picture', gone = t.state === 'opened', none = film && m.tracks?.length && !m.pick
  if (!gone && s.steps !== t.id) return ''
  if (none) return `<div class="p-steps"><b>Pick the music first</b><p class="p-m">The post has to name who made it, so the words change with the music.</p>${gone ? '' : row(btn('openx', 'Open X without the video', t.id))}</div>`
  return `<div class="p-steps"><b>X can't take the ${what} from here. You add it in ${t.reply ? 'three' : 'two'} steps</b><ol><li>Press Show file. Finder opens with <span>${e(m.name)}</span> marked.${row(btn('file', 'Show file', t.id))}</li><li>${gone ? 'In the post you opened on X' : 'Press Open X. The words are filled in there'}${gone ? ', drag' : '. Drag'} the file into the box you write in. Wait until it is uploaded, look at it once more, and then press Post.${gone ? '' : row(btn('openx', 'Open X', t.id, 'main'))}</li>${t.reply ? '<li>Copy the reply above and post it under your own post.</li>' : ''}</ol></div>`
}
const lost = m => `${known(NO_FILM, m.why) ?? known(ONLY, m.why) ?? 'It did not work.'}${m.detail ? ` ${m.detail}` : ''}`
const media = (t, s) => {
  const m = t.media, gone = t.state === 'opened'
  // Posted: what went with it can still be looked at, and nothing about it is changed any more.
  if (m?.state === 'ready' && t.state === 'sent') return `<div class="p-film">${m.kind === 'video' ? player(t, s) : s.covers?.[t.id] ? `<img src="${e(s.covers[t.id])}" alt="The picture of this post">` : ''}</div>`
  if (!m || !['ready', 'opened'].includes(t.state)) return ''
  if (m.state === 'waiting' || m.state === 'making') return `${m.old ? '<p class="p-m">You changed the words, so the earlier video no longer fits and is not shown.</p>' : ''}${progress(m, gone)}`
  // Said first, above the picture, with the way to try again right there: a picture alone would look as if nothing else had been wanted.
  // After one more try it is the reason of that one.
  const last = m.redo ? { ...m, ...m.redo } : m
  const none = noFilm(m) && m.why !== 'older' ? `<div class="p-nov" role="status"><b>The video was not made</b><p class="p-m">${e(lost(last))}${m.redo ? ' The earlier picture stays.' : ''}</p>${issues(last)}${more(t, 'Try the video again')}</div>` : ''
  if (m.state !== 'ready') return none ? `${none}${told(m)}${row(yours(t, s))}` : `<p class="p-m">${e(lost(m))}</p>${issues(m)}${told(m)}${more(t, m.why === 'older' ? 'Make a video' : 'Try the video again')}${row(yours(t, s))}`
  const film = m.kind === 'video', what = film ? 'video' : 'picture', cover = s.covers?.[t.id], music = film && m.tracks?.length ? m.tracks : null, mine = music?.find(x => x.id === m.pick), now = trackOf(t, s), it = music?.find(x => x.id === now)
  const pick = music ? `<div class="p-music"><b>Pick the music</b><p class="p-m">AI can't hear. Listen to each one yourself.</p><div class="p-moods" role="group" aria-label="Music">${music.map(x => `<button data-post="hear" data-id="${e(t.id)}" data-track="${e(x.id)}" aria-pressed="${x.id === now}">${known(MOOD, x.mood) ?? 'Music'}${x.id === m.pick ? ' ✓' : ''}</button>`).join('')}</div><p class="p-m">${e(it.title)} by ${e(it.by)}, ${e(it.license)}</p><div class="p-do">${it.id === m.pick ? '<em>You picked this one</em>' : btn('pick', 'Use this music', t.id, 'main', ` data-track="${e(it.id)}"`)}</div></div>` : ''
  const how = steps(t, s)
  const again = m.again ? progress({ ...m.again, has: true }, gone) : m.redo && !none ? `<p class="p-m">The new try did not work, so the earlier video stays. ${e(lost(m.redo))}</p>${issues(m.redo, 'What was wrong with the new try')}` : ''
  // While a new one is made, what was wrong with the earlier one is not news any more. A video that stays until tomorrow keeps it: it can still be posted.
  const quiet = !!m.again && (!film || !m.again.why)
  return `<div class="p-film">${none}${film ? player(t, s) : cover ? `<img src="${e(cover)}" alt="The picture for this post">` : ''}${again}${none || quiet ? '' : issues(m)}${pick}${how}${!none && !quiet && known(ONLY, m.why) ? `<p class="p-m">${ONLY[m.why]}</p>` : ''}${told(m)}${m.own ? '<p class="p-m">This is your own video. Nobody checked it for private things.</p>' : ''}${none ? '' : more(t, film ? 'Make another video' : 'Try the video again')}${row(yours(t, s))}</div>`
}
const body = (t, b, s) => {
  const edit = editing(t, s), p = b.posts, d = draftOf(s, t.id), says = why(t)
  const words = edit ? box(t, p.limit) : said(t, p)
  const side = `<dl>${kv('What it solves', t.problem)}${kv('Who it is for', t.people)}${kv('What you can do now', t.now)}${says ? `<dt>${t.state === 'skip' ? 'Why it was not written' : "The AI's reason"}</dt><dd>${e(says)}</dd>` : ''}${t.also?.length ? `<dt>Could also be posts</dt>${t.also.map(x => `<dd>${e(x)}</dd>`).join('')}` : ''}</dl>`
  return `<div class="p-body"><div class="p-main">${t.state === 'blocked' ? held(t, p) : ''}${words}${edit ? '' : media(t, s)}${later(t)}${oops(t, s)}${edit ? '' : row(buttons(t, s), t.post ? `<p class="p-n">${Number(t.length)} / ${Number(p.limit)}</p>` : '')}${!edit && d && unsaved(t, s) && d.text.trim() ? kept(t.id, s) : ''}</div><div class="p-side">${side}</div></div>`
}
/** The post of an open card, right in it: every word, the film to play, and what the user can do. '' when there is none. Only the post of that very card.
 *  One the user put away is a line there with the way back, unless the card has another. */
export const postOf = (b, n) => { const l = items(b).filter(t => t.kind === 'card' && t.n === n && !['skip', 'excluded'].includes(t.state)); return l.find(t => t.state !== 'dropped') ?? l[0] ?? null }
export const cardPost = (b, n, s) => {
  const t = postOf(b, n)
  if (!t) return ''
  if (t.state === 'dropped') return `<section class="p-card pi dropped" aria-label="Post for this task"><div class="pi-go"><b>${word(t)}</b><span class="pi-what">Post for X</span></div><div class="p-main">${oops(t, s)}${row(buttons(t, s))}</div></section>`
  const p = b.posts, mine = EDITABLE.includes(t.state) && unsaved(t, s), says = t.state === 'pending' && p.on === false ? HOLD : word(t)
  const words = said(t, p)
  return `<section class="p-card pi ${e(t.state)}" aria-label="Post for this task"><div class="pi-go"><b>${says}</b><span class="pi-what">Post for X</span></div><div class="p-main">${t.state === 'blocked' ? held(t, p) : ''}${words}${mine ? '<p class="p-m">Your changes are not saved. Press Edit to go on.</p>' : ''}${media(t, s)}${later(t)}${oops(t, s)}${row(buttons(t, s), t.post ? `<p class="p-n">${Number(t.length)} / ${Number(p.limit)}</p>` : '')}</div></section>`
}
// `under`: the heading it stands below. What that says already is not said again.
const entry = (t, b, s, now, under) => { const on = !!s.folds?.[keyOf(t.id)], says = t.state === 'pending' && waits(b) || (t.state === 'checking' && b.posts.rules?.open === false ? 'Saved. Checked when your hours begin' : word(t)), at = t.state === 'excluded' ? t.byYou ? btn('take', 'Undo', t.id) : '' : ['pending', 'writing'].includes(t.state) && b.posts.engine?.why !== 'rules' ? btn('leave', 'Don’t write this', t.id) : ''
  if (at || t.state === 'excluded') return `<article class="pi p-line ${e(t.state)}"><div class="pi-go"><span class="pi-what">${about(t, b)}</span><time>${when(t.at, now)}</time><small>${t.state === 'excluded' ? leftOut(t) : says}</small></div>${at}${oops(t, s)}</article>`
  return `<article class="pi ${e(t.state)}${on ? ' on' : ''}"><button class="pi-go" data-post="toggle" data-id="${e(t.id)}" aria-expanded="${on}">${says === under ? '' : `<b>${says}</b>`}<span class="pi-what">${about(t, b)}</span><time>${when(t.sentAt ?? t.at, now)}</time>${!on && ['ready', 'opened'].includes(t.state) && noFilm(t.media) && t.media.why !== 'older' ? '<small>The video was not made</small>' : ''}</button>${on ? body(t, b, s) : ''}</article>` }

/** Why one of the queue does not begin; '' when it may. */
const waits = b => b.posts.on === false || b.posts.engine?.why === 'rules' ? HOLD : b.posts.engine?.why === 'hours' ? `Waits until ${e(b.posts.rules?.hours?.from ?? '')}` : ''
const PLACE = { title: 'in the title', notes: 'in the notes', comment: 'in a comment', report: 'in an agent’s report', history: 'in what the task said before', draft: 'in the draft', pages: 'in the notes or a page they lead to' }
/** Which rule holds it back. */
const leftOut = ({ rule: r }) => r?.by === 'card' ? 'You chose this one' : r?.by === 'bot' ? `Your list has its bot: ${e(cut(r.what, 60))}` : r?.by === 'word' ? `Your list has “${e(cut(r.what, 60))}”, found ${known(PLACE, r.where) ?? 'in it'}` : r?.by === 'with' ? `It also tells ${e(cut(r.what, 60))}, which is left out` : 'It couldn’t be read, so it wasn’t sent. It is tried again by itself'
const flip = (act, on, label, more = '') => `<button class="p-flip" role="switch" aria-checked="${!!on}" data-post="${act}"${more}><span>${label}</span><i aria-hidden="true"></i></button>`
const field = (key, label, note, many) => `<div class="p-set"><label for="pf-${key}">${label}</label><p class="p-m">${note}</p>${many ? `<textarea id="pf-${key}" data-field="${key}" rows="2" spellcheck="false"></textarea>` : `<input id="pf-${key}" data-field="${key}" maxlength="${key === 'music' ? 1000 : 60}" spellcheck="false">`}<p class="p-no" role="alert"></p><div class="p-do" hidden><button class="pb main" data-post="put" data-key="${key}">Save</button><button class="pb" data-post="unput" data-key="${key}">Cancel</button></div></div>`
/** What is never written about, and when. */
const leave = p => { const r = p.rules; return !r ? '' : `<div class="p-set" id="p-leave"><h3>What is never written about</h3><p class="p-m">Checked on this computer before anything goes to Claude. Nothing of these tasks is sent: no title, notes, comments, reports or pictures.</p></div>${field('leaveWords', 'Tasks with these words', 'One per line, such as a client’s name. A task is left out when a word stands in its title, notes, comments or an agent’s report, also inside a longer word. Capitals and full-width letters make no difference. It also holds for releases. A word that stands only inside a picture is not noticed.', true)}<div class="p-set"><h3>Tasks of these bots</h3><p class="p-m">${r.known?.length ? 'On: its finished tasks may get a draft. A new bot starts on.' : 'Your bots are listed here a few seconds after you turn on “Write drafts automatically”.'}</p>${(r.known ?? []).map(x => flip('bot', !x.out, e(x.name), ` data-bot="${e(x.id)}"`)).join('')}${r.strangers?.length ? `<p class="p-no">No bot is called ${r.strangers.map(x => `“${e(x)}”`).join(', ')}, so that line leaves nothing out.</p>` : ''}</div>${field('leaveCards', 'Single tasks', 'One task number per line, such as #12. “Don’t write this” on a task puts it here.', true)}${field('hours', 'Hours it may work', 'Such as 09:30-23:30, by this computer’s clock. Outside them nothing goes to Claude and no video is made; it goes on by itself when they begin. No new draft begins in the last 15 minutes, no new video in the last 40. Empty: at any time.')}` }
const settings = (b, s) => {
  const p = b.posts ?? {}, on = !!s.folds?.['post-set'], bad = s.postOops?.set
  return `<section class="p-sets"><button class="p-entry" data-post="settings" aria-expanded="${on}">Settings</button>${on ? `<div class="p-pane">${bad ? `<p class="p-no" role="alert">${e(bad)}</p>` : ''}${field('language', 'Post language', 'The language drafts are written in.')}${flip('media', p.media, 'Make a video for each post')}<p class="p-m">For screenshots it opens public pages: the product’s address in the task, and its releases and changes on GitHub. It asks your own Claude Code, so drafts and videos use up some of your Claude plan: about 13 questions for a video, two videos a day at most, and three tries for one post.</p><p class="p-m">Want it like a film you know? Attach that film to the task, with “reference” in its file name.</p>${field('music', 'Music for your videos', 'Videos have no sound unless you name a music file of your own: its whole path on this computer. In Finder, select it and press Option-Command-C to copy that. It counts for videos made from now on. Use only music you may use, and name its maker in the post if its license asks for that.')}${field('accounts', 'Your project’s account on X', 'Put on the last line of each post. One per line: @name, or Project @name if you have several. Empty: only Orca’s own is there, which is on every post.', true)}${field('words', 'Words that must not appear', 'One per line, such as a client’s name. A draft with one is held back.', true)}${field('allow', 'Names that may appear', 'One per line. Private projects whose names may be written go here.', true)}
${leave(p)}
${p.repos?.length ? `<div class="p-set"><h3>Projects to watch</h3><p class="p-m">When one has a new release, it checks whether that is worth a post.</p>${p.repos.map(r => flip('watch', r.watch, e(r.repo), ` data-repo="${e(r.repo)}"`)).join('')}</div>` : ''}</div>` : ''}</section>`
}
/** The whole page, as pieces that are each redrawn only when they change: [{ key, html }]. */
export const postsPage = (b, s, now) => {
  const p = b.posts ?? {}, l = items(b), group = (key, label, where) => { const g = l.filter(t => t.where === where); return g.length ? [{ key: `h ${key}`, html: `<h2>${label} <span>${g.length}</span></h2>` }, ...g.map(t => ({ key: `i ${t.id}`, html: entry(t, b, s, now, label) }))] : [] }
  const r = p.rules, stuck = p.engine?.why === 'rules'
  const top = p.error ? `<div class="p-note"><p>Couldn't load posts</p><small>${e(p.error)}</small></div>` : p.engine?.ok === false && p.on !== false && !stuck ? `<div class="p-note"><p>${known(ENGINE, p.engine.why) ?? "Can't write drafts now. Try again later."}${p.engine.why === 'hours' ? ` It goes on by itself at ${e(r?.hours?.from ?? '')}.` : ''}</p>${p.engine.why === 'signed_out' ? row(btn('retry', 'Try again', '', 'main')) : ''}</div>` : ''
  const broken = stuck && !p.error ? `<div class="p-note" role="alert"><p>${ENGINE.rules}</p><small>${e(r?.file ?? '')}: ${e(r?.detail ?? '')}.</small><p class="p-m">Put the file right, or start with a new list. Then your words, bots and hours are gone from it, tasks already left out stay left out, and nothing is written until you turn the switch on again. The old file is kept beside the new one.</p>${row(btn('anew', 'Start a new list', ''))}</div>` : ''
  const chosen = r ? r.words.length + r.bots.length + r.cards.length : 0, choose = btn('leaving', chosen ? 'Change what is left out' : 'Choose what is left out', '', 'text')
  const reads = p.error || stuck || !r ? '' : p.on === false ? `<div class="p-note"><p>What it reads when you turn it on</p><p class="p-m">Every task your Orca bots finish from then on, in all your projects: title, notes, comments, agents’ reports and attached pictures. Also new releases of the GitHub projects you watch. It sends them to Claude, through your own Claude Code, which decides whether they are worth a post.</p><p class="p-m">Do you have work that must not go there, such as a client’s? Leave it out first, by word, bot or task. Tasks that are left out are never sent.</p>${row(choose)}</div>` : `<p class="p-m">Finished tasks go to your own Claude Code, except what you leave out. ${choose}</p>`
  const lost = homeless(b, s), none = !l.length && !lost.length && !p.error, off = p.on === false
  const turn = p.error ? '' : `<div class="p-turn">${flip('on', !off, 'Write drafts automatically')}${off && !none ? '<p class="p-m">No new drafts. The ones already written stay</p>' : ''}</div>${s.postOops?.[''] ? `<p class="p-no" role="alert">${e(s.postOops[''])}</p>` : ''}`
  return [{ key: 'top', html: `<div class="p-top"><p class="p-m">This plugin only writes drafts. Posting is always up to you, on X.</p>${turn}${broken}${top}${reads}</div>` },
    ...none ? [{ key: 'none', html: `<p class="p-none">No drafts yet.${off ? '' : ' Only a big update gets one: a finished task, or a new release of a project you watch.'}</p>` }] : [],
    ...lost.map(id => ({ key: `l ${id}`, html: `<article class="pi on"><p class="p-gone">This one is gone</p>${kept(id, s)}</article>` })),
    ...group('you', 'Needs you', 'you'), ...group('busy', off || waits(b) ? 'Not written yet' : 'Writing', 'busy'), ...group('done', 'Posted', 'done'), ...group('more', 'Put away', 'more'), ...group('out', 'Left out', 'out'), ...!p.error ? [{ key: 'set', html: settings(b, s) }] : []]
}
