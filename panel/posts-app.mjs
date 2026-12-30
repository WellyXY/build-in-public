// The drafts at work: the user's clicks, the user's typing, and the page over the board. What it all looks like is in posts.mjs.
// Kept in the panel's own state, so keep.mjs brings it back after another tab without knowing about it:
//   s.folds.posts            the page is open           s.folds['post:<id>']    that post is unfolded (one at most)
//   s.folds['post-set']      the settings are unfolded  s.drafts['post:<id>']   what the user typed in it: { text, error, sending }
//   s.drafts['post-set:<k>'] the same for a setting: language, words, allow
import { bytes, EVERY, nap, whole } from './look.mjs'
import { b64 } from './shots.mjs'
import { clipOf, editing, keyOf, pageOpen, plainError, postOf, postsPage, queue, REPLY, trackOf, weigh } from './posts.mjs'

const LISTS = ['words', 'allow', 'accounts', 'leaveWords', 'leaveCards'], RULE = { leaveWords: 'words', leaveCards: 'cards' }, setKey = k => `post-set:${k}`
const lines = s => [...new Set(s.split('\n').map(x => x.trim()).filter(Boolean))]

/** `s`: the panel's state. `ask(name, input)`: one request, never throws. `draw()`: redraws the panel, which calls `draw(board)` here. */
export const postsPanel = ({ s, ask, draw: redraw }) => {
  let root = null, list = null, board = null, choosing = false, from = null
  const busy = new Set(), html = new Map()
  const items = () => board?.posts?.items ?? [], find = id => items().find(t => t.id === id)
  const folds = () => s.folds ??= {}, drafts = () => s.drafts ??= {}
  const oops = (id, words) => { s.postOops = { ...s.postOops, [id]: words } }
  const now = k => k === 'hours' ? (h => h ? `${h.from}-${h.to}` : '')(board?.posts?.rules?.hours) : RULE[k] ? (board?.posts?.rules?.[RULE[k]] ?? []).join('\n') : LISTS.includes(k) ? (board?.posts?.[k] ?? []).join('\n') : board?.posts?.[k] ?? ''
  const isReply = x => x.dataset.field.startsWith('reply:'), draftKey = x => x.dataset.field.startsWith('post:') ? x.dataset.field : isReply(x) ? keyOf(x.dataset.id) : setKey(x.dataset.field)

  /* Drawing */
  const make = () => {
    root = Object.assign(document.createElement('dialog'), { id: 'posts', tabIndex: -1, autofocus: true })
    root.setAttribute('aria-label', 'Post drafts')
    root.innerHTML = '<div class="p-page"><header class="p-top-bar"><button class="p-back" data-post="close"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>All tasks</button><h1>Post drafts</h1></header><div id="posts-list"></div></div>'
    document.body.append(root)
    list = root.querySelector('#posts-list')
    root.addEventListener('close', () => { if (folds().posts) { folds().posts = false; redraw() } })
    // The board's own keys (Esc, /) are not for what lies under this page.
    root.addEventListener('keydown', ev => {
      ev.stopPropagation()
      if (ev.isComposing || ev.keyCode === 229) return
      if (ev.key === 'Escape' && ev.target.matches('textarea,input')) { ev.preventDefault(); root.focus() }
      if (ev.key === 'Enter' && ev.target.matches('input[data-field]')) { ev.preventDefault(); void put(ev.target.dataset.field) }
    })
    // A line under the top row once something has gone beneath it.
    root.addEventListener('scroll', () => root.classList.toggle('down', root.scrollTop > 0), { passive: true })
    root.addEventListener('compositionstart', () => { choosing = true })
    root.addEventListener('compositionend', () => { choosing = false; setTimeout(redraw) })
    root.addEventListener('input', ev => { const x = ev.target; if (x.dataset.field) typed(x) })
  }
  /** Pieces that did not change are not touched, so the box the user types in stays the same box. */
  const lay = blocks => {
    const had = document.activeElement, name = had?.dataset?.field, at = name && [had.selectionStart, had.selectionEnd], on = had !== root && root.contains(had) ? had.dataset : null
    const old = new Map([...list.children].map(x => [x.dataset.key, x]))
    for (const [k, x] of old) if (!blocks.some(b => b.key === k)) { x.remove(); html.delete(k) }
    let next = list.firstElementChild
    for (const { key, html: h } of blocks) {
      let x = old.get(key)
      if (!x) { x = document.createElement('div'); x.dataset.key = key }
      if (html.get(key) !== h) { x.innerHTML = h; html.set(key, h) }
      if (x === next) next = next.nextElementSibling; else list.insertBefore(x, next)
    }
    fill()
    if (had === document.activeElement || !on) return
    const same = name ? field(name) : on.post && [...root.querySelectorAll('[data-post]')].find(x => ['post', 'id', 'key', 'repo', 'word', 'bot'].every(k => x.dataset[k] === on[k]))
    ;(same || root).focus({ preventScroll: true })
    if (same && name) same.setSelectionRange(...at)
  }
  const field = k => [...root.querySelectorAll('[data-field]')].find(x => x.dataset.field === k)
  /** Puts the user's words, their count and what went wrong into the boxes. */
  const fill = () => {
    const limit = board?.posts?.limit ?? 280
    for (const x of root.querySelectorAll('[data-field]')) {
      if (isReply(x)) { const d = drafts()[draftKey(x)], text = d?.reply ?? find(x.dataset.id)?.reply ?? ''; if (x.value !== text) x.value = text; x.readOnly = !!d?.sending; continue }
      const d = drafts()[draftKey(x)], post = x.dataset.field.startsWith('post:'), text = d ? d.text : post ? '' : now(x.dataset.field), near = x.closest(post ? '.p-main' : '.p-set')
      if (x.value !== text) x.value = text
      x.readOnly = !!d?.sending
      near.querySelector(':scope>.p-no[role=alert]').textContent = d?.error ?? ''
      if (!post) { near.querySelector('.p-do').hidden = !d; continue }
      const n = weigh(text.trim()), over = n - limit, count = near.querySelector('.p-count'), save = near.querySelector('[data-post=save]')
      count.textContent = over > 0 ? `${n} / ${limit}, ${over} over` : `${n} / ${limit}`
      count.classList.toggle('over', over > 0)
      save.disabled = over > 0 || !n || !!d?.sending
    }
  }
  const typed = x => {
    const k = draftKey(x)
    if (k.startsWith('post-set:') && x.value === now(x.dataset.field)) delete drafts()[k]
    else { const d = drafts()[k], reply = isReply(x) ? x.value : d?.reply; drafts()[k] = { text: isReply(x) ? d?.text ?? find(x.dataset.id)?.post ?? '' : x.value, ...typeof reply === 'string' && { reply }, error: null, sending: false } }
    if (choosing) fill(); else redraw()
  }
  /** Called at the end of the panel's own draw, with the board it shows. */
  const draw = b => {
    board = b
    // Saved just before the user went to another tab: the worker has the words, so they are no draft any more.
    for (const t of items()) { const d = drafts()[keyOf(t.id)]; if (d && !d.sending && !editing(t, s) && d.text.trim() === (t.post ?? '') && (d.reply ?? '').trim() === (d.reply === undefined ? '' : t.reply ?? '')) delete drafts()[keyOf(t.id)] }
    void clip(); hush()
    if (!b || !pageOpen(b, s)) { if (root?.open) { root.close(); back() } return }
    if (!root) make()
    if (choosing && root.open) return
    lay(postsPage(b, s, Date.now()))
    if (!root.open) { root.showModal(); root.focus({ preventScroll: true }) }
  }
  const back = () => { if (document.activeElement && document.activeElement !== document.body || !from) return; [...document.querySelectorAll('[data-post]')].find(x => x.dataset.post === from.post && x.dataset.id === from.id && x.offsetWidth)?.focus({ preventScroll: true }) }

  /* Asking */
  /** One thing at a time for each post. What the worker says is shown at once; when it sends no list, the screen stays as it is. */
  const send = async (id, name, input) => {
    if (busy.has(id)) return null
    busy.add(id); if (s.postOops) delete s.postOops[id]
    const r = await ask(name, input)
    busy.delete(id)
    if (r.posts) for (const b of [s.board, s.seen, board]) if (b) b.posts = r.posts
    return r
  }
  const tell = async (id, name, input) => { const r = await send(id, name, input); if (r && !r.ok) oops(id, plainError(r.error)); if (r) redraw(); return r }
  /** Saves what is in a box: the user's words leave it only when the worker has them. */
  const store = async (k, id, name, input) => {
    const d = drafts()[k]
    if (!d || d.sending) return
    d.sending = true; d.error = null; redraw()
    const r = await send(id, name, input) ?? { ok: false, error: 'busy' }
    d.sending = false
    if (r.ok) { if (drafts()[k] === d) delete drafts()[k] } else d.error = `${plainError(r.error)}${name === 'post.edit' ? ' Your words are still here.' : ''}`
    redraw()
  }
  const put = k => { const d = drafts()[setKey(k)]; return d && store(setKey(k), setKey(k), 'post.set', { [k]: LISTS.includes(k) ? lines(d.text) : d.text.trim() }) }

  const only = id => { for (const k of Object.keys(folds())) if (k.startsWith('post:')) delete s.folds[k]; if (id != null) s.folds[keyOf(id)] = true }
  const show = id => { folds().posts = true; only(id); redraw(); root.scrollTop = 0; if (id != null) [...list.querySelectorAll('.pi.on')].at(-1)?.scrollIntoView({ block: 'nearest' }) }
  const edit = id => {
    drafts()[keyOf(id)] ??= { text: find(id)?.post ?? '', error: null, sending: false }
    if (folds().posts) { only(id); redraw() } else show(id)
    const x = field(keyOf(id)); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length) }
  }
  /** The task is read once more first: it may be one to leave out by now. Orca asks the user before it opens X, and wants that within moments of the click; only "yes, opened" is passed on. */
  const open = async id => {
    if (busy.has(id) || !(await tell(id, 'post.check', { id }))?.ok) return
    const link = find(id)?.link
    if (!link || busy.has(id)) return
    busy.add(id); if (s.postOops) delete s.postOops[id]
    let r = null, bad = null
    try { r = await orca.shell.openExternal(link) } catch (e) { bad = e }
    busy.delete(id)
    if (r?.opened === true) await tell(id, 'post.opened', { id })
    else { if (bad) oops(id, /needs a click/i.test(bad.message ?? '') ? 'Reading the task took too long. Press Open X once more.' : `Couldn't open X: ${bad.message ?? bad}`); redraw() }
  }
  // Kept only while the page is open: keep.mjs saves only what it names, and these are not among it.
  const covers = new Map()
  s.covers = {}
  const cover = async t => {
    const k = `${t.id} ${t.media.at}`
    if (covers.has(k)) { if (covers.get(k)) s.covers[t.id] = covers.get(k); return }
    covers.set(k, null); delete s.covers[t.id]
    const r = await ask('post.media', { id: t.id })
    if (r.ok) { covers.set(k, `data:${r.type};base64,${r.data}`); s.covers[t.id] = covers.get(k); redraw() }
  }
  /* The films the user sees: read from the worker part by part, one at a time, and let go when the user goes on. The key names the post, the film and its music. */
  let reading = false
  s.clips = {}
  const open1 = () => [...new Set([postOf(board, s.open ?? null), ...folds().posts ? items().filter(t => folds()[keyOf(t.id)]) : []])].filter(t => t?.media?.state === 'ready' && ['ready', 'opened', 'sent'].includes(t.state))
  const wantsNow = () => open1().filter(t => t.media.kind === 'video').map(t => ({ t, track: trackOf(t, s), key: clipOf(t, trackOf(t, s)) }))
  const read = async ({ t, track, key }) => {
    const l = []; let from = 0, type = ''
    do {
      let r = await ask('post.part', { id: t.id, track, from })
      for (let k = 0; k < 4 && !r.ok && /rate|too many/i.test(r.error ?? ''); k++) { await nap(2e3); r = await ask('post.part', { id: t.id, track, from }) }
      if (!r.ok) return { bad: true }
      l.push(bytes(r.data)); type = r.type; from = r.next
      if (from !== null) { await nap(EVERY); if (!wantsNow().some(x => x.key === key)) return null } // the user went on
    } while (from !== null)
    const blob = new Blob(l, { type })
    return type === 'video/mp4' && whole(new Uint8Array(await blob.arrayBuffer()), type) ? { url: URL.createObjectURL(blob) } : { bad: true }
  }
  const clip = async () => {
    for (const t of open1()) if (t.media.cover) void cover(t)
    const on = new Set(open1().flatMap(t => (t.media.tracks?.length ? t.media.tracks : [{ id: null }]).map(x => clipOf(t, x.id))))
    for (const [k, x] of Object.entries(s.clips)) if (!on.has(k)) { delete s.clips[k]; if (s.started === k) s.started = null; if (x.url) setTimeout(() => URL.revokeObjectURL(x.url), 1e3) }
    if (reading) return
    reading = true
    try { for (let x; (x = wantsNow().find(x => !s.clips[x.key]));) { const got = await read(x); if (got) { s.clips[x.key] = got; redraw(); if (s.started === x.key) start(x.key) } } } finally { reading = false }
  }
  const seen = key => [...document.querySelectorAll('.p-vid')].filter(x => x.dataset.clip === key && x.getClientRects().length && (root?.open ? root.contains(x) : true)).at(-1)?.querySelector('video')
  /** Plays it where the user pressed. */
  const start = key => { const v = seen(key); if (v) { v.focus({ preventScroll: true }); v.play().catch(() => {}) } }
  const play = t => { s.started = clipOf(t, trackOf(t, s)); redraw(); start(s.started) }
  /** Nothing plays on where the user cannot see it. */
  const hush = () => { const hid = root?.open || document.getElementById('info')?.inert; if (hid) for (const v of document.querySelectorAll('#info .p-vid video')) if (!v.paused) v.pause() }
  document.addEventListener('play', ev => { for (const v of document.querySelectorAll('.p-vid video')) if (v !== ev.target && !v.paused) v.pause() }, true)
  const file = async id => { const r = await ask('post.file', { id }); if (s.postOops) delete s.postOops[id]; if (!r.ok) oops(id, plainError(r.error)); redraw() }
  const allow = async (id, word) => {
    const r = await tell(id, 'post.set', { allow: [...new Set([...board.posts.allow ?? [], word])] }), t = find(id)
    // Saving the same words again has them checked again. With the user's own half-typed ones that is the user's to press.
    if (r?.ok && t?.state === 'blocked' && !drafts()[keyOf(id)]) await tell(id, 'post.edit', { id, text: t.post })
  }
  const clipboard = value => {
    const x = (root?.open ? root : document.body).appendChild(Object.assign(document.createElement('textarea'), { value }))
    x.select() // the frame may not use navigator.clipboard
    const done = document.execCommand('copy'); x.remove()
    return done
  }
  const copy = (id, t) => { t.textContent = clipboard(drafts()[keyOf(id)]?.text ?? '') ? 'Copied' : "Couldn't copy. Select the text yourself" }

  /** A film of the user's own, in parts that Orca lets through, and slowly enough that it does not refuse them. */
  const OWN = 44e3, BIG = 5e7
  const take = async (id, f) => {
    if (s.taking[id] !== undefined || Object.keys(s.taking).length) return
    const of = Math.ceil(f.size / OWN); let r = f.size > BIG ? { ok: false, error: 'film_big' } : { ok: false, error: 'film' }
    if (s.postOops) delete s.postOops[id]
    if (f.size <= BIG) for (let at = 0; at < of; at++) {
      const n = Math.floor(at / of * 100); if (s.taking[id] !== n) { s.taking[id] = n; redraw() }
      const data = await b64(f.slice(at * OWN, (at + 1) * OWN)), was = Date.now()
      for (let k = 0; ; k++) { r = await ask('post.own', { id, at, of, data }); if (r.ok || !/rate|too many/i.test(r.error ?? '') || k > 5) break; await nap(2e3) }
      if (!r.ok) break
      await nap(Math.max(0, EVERY - (Date.now() - was)))
    }
    delete s.taking[id]
    if (r.posts) for (const b of [s.board, s.seen, board]) if (b) b.posts = r.posts
    if (!r.ok) oops(id, plainError(r.error)); redraw()
  }
  s.taking = {}
  document.addEventListener('change', ev => { const x = ev.target, f = x.files?.[0]; if (x.dataset?.own && f) { void take(x.dataset.own, f).catch(e => { delete s.taking[x.dataset.own]; oops(x.dataset.own, plainError(e.message)); redraw() }); x.value = '' } })
  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-post]')
    if (!t) return
    const { post: act, id, key } = t.dataset
    if (!root?.open) from = { post: act, id }
    if (act === 'open' && find(id)?.media?.state === 'ready') { s.steps = s.steps === id && find(id).state !== 'opened' ? null : id; if (find(id).state === 'opened') void open(id); redraw(); [...document.querySelectorAll('.p-steps')].filter(x => x.getClientRects().length).at(-1)?.scrollIntoView({ block: 'nearest' }) }
    else if (act === 'open' || act === 'openx') void open(id)
    else if (act === 'copyreply' && REPLY.includes(find(id)?.state)) t.textContent = clipboard(find(id)?.reply ?? '') ? 'Copied' : "Couldn't copy. Select the text yourself"
    else if (act === 'show') show(id)
    else if (act === 'list') { show(queue(board)[0]?.id); root.scrollTop = 0 } // the switch is up there
    else if (act === 'close') { folds().posts = false; redraw() }
    else if (act === 'toggle') { const on = folds()[keyOf(id)]; only(on ? null : id); redraw() }
    else if (act === 'settings') { folds()['post-set'] = !folds()['post-set']; redraw(); if (folds()['post-set']) t.isConnected ? t.scrollIntoView({ block: 'start' }) : root.querySelector('[data-post=settings]').scrollIntoView({ block: 'start' }) }
    else if (act === 'edit') edit(id)
    else if (act === 'save') { const d = drafts()[keyOf(id)]; if (d) void store(keyOf(id), id, 'post.edit', { id, text: d.text, ...typeof d.reply === 'string' && { reply: d.reply } }) }
    else if (act === 'forget') { delete drafts()[keyOf(id)]; redraw() }
    else if (act === 'file') void file(id)
    else if (act === 'play') { const x = find(id); if (x) play(x) }
    else if (act === 'hear') { s.heard = { ...s.heard, [id]: t.dataset.track }; const x = find(id); if (x) play(x) }
    else if (act === 'remake') void tell(id, 'post.film', { id })
    else if (act === 'pick') void tell(id, 'post.pick', { id, track: t.dataset.track })
    else if (act === 'media') void tell('set', 'post.set', { media: board.posts.media === false })
    else if (act === 'copy') copy(id, t)
    else if (act === 'allow') void allow(id, t.dataset.word)
    else if (act === 'retry') void tell('', 'post.again', {})
    else if (['sent', 'drop', 'back', 'again', 'leave', 'take'].includes(act)) void tell(id, `post.${act}`, { id })
    else if (act === 'on') void tell('', 'post.set', { on: board.posts.on === false })
    else if (act === 'anew') void tell('', 'post.anew', {})
    else if (act === 'leaving') { folds()['post-set'] = true; redraw(); root.querySelector('#p-leave')?.scrollIntoView({ block: 'start' }) }
    else if (act === 'bot') void tell('set', 'post.set', { bot: t.dataset.bot, write: t.getAttribute('aria-checked') !== 'true' })
    else if (act === 'watch') void tell('set', 'post.set', { repo: t.dataset.repo, watch: t.getAttribute('aria-checked') !== 'true' })
    else if (act === 'put') void put(key)
    else if (act === 'unput') { delete drafts()[setKey(key)]; redraw() }
  })
  return { draw }
}
