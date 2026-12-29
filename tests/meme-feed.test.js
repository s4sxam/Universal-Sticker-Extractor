import { listMemes, listSoundFx, listVideoMemes } from './fixtures/legacy-feed.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { redditVideo } from '../server/video-memes.js'

async function feed(params = {}) {
  let response
  await listMemes(
    { method: 'POST', body: { category: 'videos', seed: 'same', ...params } },
    {
      setHeader() {},
      status(status) {
        assert.fail('Unexpected feed response ' + status)
      },
      json(data) {
        response = data
      },
    },
  )
  return response
}

test('real video links remain browseable when a provider fails and refresh excludes hidden posts', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Offline')
  })
  const { items, hasMore } = await feed({ refresh: true, language: 'bn' })
  assert.ok(hasMore)
  assert.ok(items.length >= 6)
  assert.ok(fetch.mock.callCount() <= 2)
  for (const item of items) {
    assert.equal(item.mediaType, 'video')
    assert.match(item.videoUrl, /^https:\/\/media\.banglameme\.com\/v\/[\w-]+\.mp4$/)
    assert.match(item.imageUrl, /^https:\/\/banglameme\.com\//)
    assert.equal(item.language, 'bn')
    assert.equal(item.sourceOnly, true)
  }
  const recentIds = items.map((m) => m.id)
  const refreshed = await feed({ refresh: true, language: 'bn', excludeIds: [recentIds[2]], recentIds })
  assert.ok(refreshed.items.every((i) => !recentIds.includes(i.id)))
})

test('seeded paging with growing exclusions preserves order and returns each clip once', async () => {
  process.env.LIBRARY_NETWORK = 'off'
  const params = { language: 'ta', mood: 'confused' }
  const first = await feed({ ...params, limit: 40 })
  const seen = []
  let cursor = ''
  do {
    const page = await feed({ ...params, limit: 2, cursor, excludeIds: seen })
    assert.ok(page.items.length > 0)
    seen.push(...page.items.map((m) => m.id))
    assert.equal(new Set(seen).size, seen.length)
    assert.ok(seen.length <= first.total)
    cursor = page.nextCursor
  } while (cursor)
  assert.deepEqual(
    seen,
    first.items.map((item) => item.id),
  )
  const main = await feed({ category: 'all' })
  assert.ok(main.items.some((m) => m.videoUrl))
  assert.ok(main.items.some((m) => !m.videoUrl))
})

test('taste promotes matching clips while keeping the same seed and language', async () => {
  process.env.LIBRARY_NETWORK = 'off'
  const angryCount = (data) => data.items.filter((i) => i.tags.includes('angry')).length
  const normal = await feed({ language: 'bn' })
  const preferred = await feed({ language: 'bn', taste: 'angry:6' })
  assert.ok(angryCount(preferred) > angryCount(normal))
})

test('live clips require safe media and thumbnails and exclude sensitive or removed posts', () => {
  const video = { duration: 8, fallback_url: 'https://v.redd.it/abc12/DASH_480.mp4?source=test' }
  const post = {
    id: 'a1',
    title: 'Morning routine',
    subreddit: 'memes',
    media: { reddit_video: video },
    thumbnail: 'https://b.thumbs.redditmedia.com/abc-12.jpg',
  }
  assert.equal(redditVideo(post).videoUrl, 'https://v.redd.it/abc12/DASH_480.mp4')
  for (const invalid of [
    { over_18: true },
    { spoiler: true },
    { removed_by_category: 'deleted' },
    { thumbnail: 'https://example.com/a.jpg' },
    { media: { reddit_video: { ...video, duration: 91 } } },
    { media: { reddit_video: { ...video, fallback_url: 'https://example.com/DASH_240.mp4' } } },
  ]) {
    assert.equal(redditVideo({ ...post, ...invalid }), null)
  }
})
