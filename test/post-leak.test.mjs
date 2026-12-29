import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { leaks, LIMIT, linkFor, localWords, weigh } from '../src/post/leak.mjs'

// All invented: 36 posts that each hide one private thing, and ordinary posts about public projects.
const { bad, ok } = JSON.parse(fs.readFileSync(new URL('./post-data/fakes.json', import.meta.url)))

const closed = async () => false, open = async () => true

for (const s of bad) for (const { name, post } of s.posts) test(`blocked before anything is opened: ${s.set}/${name}`, async () => {
  const found = await leaks(post, s.words, closed)
  assert.ok(found.length, post)
  assert.ok(found.every(f => f.what && f.found), 'says what it found')
})
test('there are 36 of them', () => assert.equal(bad.flatMap(s => s.posts).length, 36))
test('ordinary posts pass', async () => {
  const wrong = []
  for (const { name, post } of ok) { const f = await leaks(post, bad.flatMap(s => s.words), open); if (f.length) wrong.push([name, f]) }
  assert.deepEqual(wrong, []); assert.ok(ok.length >= 20)
})
test('a key is never repeated in full, not even to the user', async () => {
  const [f] = await leaks('use ' + 'gh' + 'p_' + 'a1B2'.repeat(9), [], open)
  assert.equal(f.what, 'key'); assert.ok(f.found.length <= 5)
})
test('a repository link nobody can check counts as private', async () => {
  assert.equal((await leaks('see github.com/acme/secret-thing', [], closed))[0].what, 'private_repo')
})
test('everyday login and computer names do not block everything', () => {
  assert.ok(!localWords(() => 'admin').includes('admin'))
  assert.ok(localWords(() => 'nightjar-box').includes('nightjar-box'))
})
test('telephone numbers as people write them', async () => {
  for (const n of ['+886 912 345 678', '(415) 555-0137', '415-555-0137', '312.555.0148', '0900-123-456', '0900123456', '02-2345-6789', '020 7946 0321', '090-5550-1188']) assert.deepEqual((await leaks(`Stuck? Call ${n}.`, [], open)).map(x => x.what), ['phone'], n)
  for (const s of ['Version 2.0.1', 'on 2027-01-15', '10,000 photos in 120 seconds', '365 puzzles for 2027', '1920-1080 screens', 'from 09:00 to 17:30', 'build 20261125.7', '3 000 000 people']) assert.deepEqual(await leaks(s, [], open), [], s)
})
test('the link holds the post and nothing else', () => {
  const u = new URL(linkFor('Hello & goodbye?url=x#y')); assert.equal(u.origin + u.pathname, 'https://x.com/intent/tweet')
  assert.deepEqual([...u.searchParams], [['text', 'Hello & goodbye?url=x#y']]); assert.equal(u.hash, '')
})
test('counts like X and fills in the link', () => {
  assert.equal(weigh('hello'), 5); assert.equal(weigh('你好'), 4); assert.equal(weigh('a https://example.com/very/long/path/that/goes/on b'), 27); assert.equal(weigh('👩‍👩‍👧'), 2); assert.equal(weigh('“it’s”…'), 7 + 1); assert.equal(LIMIT, 280)
  assert.equal(new URL(linkFor('a & b\n#1 你好')).searchParams.get('text'), 'a & b\n#1 你好')
})
