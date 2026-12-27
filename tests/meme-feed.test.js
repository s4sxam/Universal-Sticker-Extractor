import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { listMemes } from '../server/meme-api.js'
import { redditVideo, videoMemes } from '../server/video-memes.js'

async function feed(params = {}) {
  let response
  await listMemes({ method: 'POST', body: { category: 'videos', seed: 'same', ...params } }, {
    setHeader() {},
    status(status) { assert.fail('Unexpected feed response ' + status) },
    json(data) { response = data },
  })
  return response
}

test('videos stay playable and refresh without repeating the first post when upstream is offline', async t => {
  const vercel = process.env.VERCEL
  process.env.VERCEL = '1'
  t.after(() => {
    if (vercel === undefined) delete process.env.VERCEL
    else process.env.VERCEL = vercel
  })
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Offline') })
  const { items, hasMore } = await feed()
  assert.equal(hasMore, false)
  assert.ok(items.length >= 6)
  assert.equal(items.length, videoMemes.length)
  for (const item of items) {
    assert.equal(item.mediaType, 'video')
    const mp4 = await readFile(new URL('../public' + item.videoUrl, import.meta.url))
    const poster = await readFile(new URL('../public' + item.proxyUrl, import.meta.url))
    assert.equal(mp4.toString('ascii', 4, 8), 'ftyp')
    assert.equal(poster.toString('ascii', 8, 12), 'WEBP')
  }

  const recentIds = items.map(m => m.id)
  const hidden = [recentIds[2]]
  const refreshed = await feed({ refresh: true, excludeIds: hidden, recentIds })
  assert.notEqual(refreshed.items[0].id, items[0].id)
  assert.deepEqual(refreshed.items.map(m => m.id).sort(), recentIds.filter(id => !hidden.includes(id)).sort())
  const fresh = await feed({ refresh: true, recentIds: recentIds.slice(0, -1) })
  assert.equal(fresh.items[0].id, recentIds.at(-1))

  const seen = []
  let cursor = ''
  do {
    const page = await feed({ limit: 2, cursor, excludeIds: seen })
    assert.ok(page.items.length > 0)
    seen.push(...page.items.map(m => m.id))
    assert.equal(new Set(seen).size, seen.length)
    assert.ok(seen.length <= items.length)
    cursor = page.nextCursor
  } while (cursor)
  assert.deepEqual(seen, recentIds)
  const main = await feed({ category: 'all' })
  assert.ok(main.items.some(m => m.videoUrl))
  assert.ok(main.items.some(m => !m.videoUrl))
  const gaming = await feed({ taste: 'friends:0,gaming:6' })
  const finance = await feed({ taste: 'friends:0,finance:6' })
  assert.equal(gaming.items[0].id, 'clip_squad')
  assert.equal(finance.items[0].id, 'clip_payday')
  // Compare the same seeds so exploration noise cannot masquerade as topic affinity.
  let changes = 0
  for (let i = 0; i < 12; i++) {
    const seed = String(i)
    const base = await feed({ seed })
    const preferred = await feed({ seed, topics: 'finance,salary' })
    const rank = data => data.items.findIndex(m => m.id === 'clip_payday')
    assert.ok(rank(preferred) <= rank(base))
    changes += Number(rank(preferred) < rank(base))
  }
  assert.ok(changes > 0)
})

test('live clips require safe media and thumbnails and exclude sensitive or removed posts', () => {
  const video = { duration: 8, fallback_url: 'https://v.redd.it/abc12/DASH_480.mp4?source=test' }
  const post = {
    id: 'a1', title: 'Morning routine', subreddit: 'memes',
    media: { reddit_video: video }, thumbnail: 'https://b.thumbs.redditmedia.com/abc-12.jpg',
  }
  assert.equal(redditVideo(post).videoUrl, 'https://v.redd.it/abc12/DASH_480.mp4')
  for (const invalid of [{ over_18: true }, { spoiler: true }, { removed_by_category: 'deleted' },
    { thumbnail: 'https://example.com/a.jpg' }, { media: { reddit_video: { ...video, duration: 91 } } },
    { media: { reddit_video: { ...video, fallback_url: 'https://example.com/DASH_240.mp4' } } }]) {
    assert.equal(redditVideo({ ...post, ...invalid }), null)
  }
})
