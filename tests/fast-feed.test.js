import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  feedKey,
  readFeed,
  firstPage,
  nextPage,
  clearFeedCache,
  mergePage,
  networkPlan,
} from '../src/services/feedLoader.js'
import {
  combinedWeights,
  updateTasteProfile,
  interestFeatures,
  interestScore,
  diversifyFeed,
  createEmptyTasteProfile,
} from '../src/services/tasteProfile.js'
import { libraryHandler } from '../server/library/feed.js'
import { fixture } from './fixtures/feed.js'
const listVideoMemes=libraryHandler('video',fixture(140),{fixture:{mode:'rankable',reviewed:true}})

process.env.LIBRARY_NETWORK = 'off'
const key = feedKey({ media: 'video', language: 'bn', prefs: {} })
const controller = () => new AbortController()
async function serve(url, options = {}) {
  const req = { method: options.method || 'GET', url, body: options.body ? JSON.parse(options.body) : undefined }
  let payload
  await listVideoMemes(req, {
    setHeader() {},
    json(v) {
      payload = v
    },
  })
  return Response.json(payload)
}

test('a slow or metered network uses a smaller first page and less speculative loading', () => {
  const fast = networkPlan({ effectiveType: '4g', rtt: 50 }, 800)
  const slow = networkPlan({ effectiveType: '3g', rtt: 350 }, 800)
  const save = networkPlan({ saveData: true }, 800)
  assert.ok(slow.initial < fast.initial)
  assert.ok(slow.margin > fast.margin)
  assert.ok(save.initial < slow.initial)
  assert.equal(save.posters, 0)
})

test('a preload and a remount reuse one lookup even when the initial subscriber aborts', async (t) => {
  clearFeedCache()
  const fetch = t.mock.method(globalThis, 'fetch', serve)
  const initial = controller()
  const p = firstPage(key, initial.signal)
  initial.abort()
  const q = firstPage(key, controller().signal)
  const [a, b] = await Promise.all([p, q])
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(a, b)
  assert.equal(readFeed(key), b)
  assert.equal(b.items[0].proxyVideoUrl,b.items[0].videoUrl)
  assert.equal(readFeed(feedKey({ media: 'video', language: 'ta', prefs: {} })), null)
  clearFeedCache()
  assert.equal(readFeed(key), null)
})

test('last subscriber cancellation stops an obsolete request without poisoning the cache', async (t) => {
  clearFeedCache()
  const c = controller()
  t.mock.method(
    globalThis,
    'fetch',
    async (url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
  )
  const page = firstPage(key, c.signal)
  c.abort()
  await assert.rejects(page, { name: 'AbortError' })
  assert.equal(readFeed(key), null)
})

test('paging and explicit refresh keep ids stable without sending every previously displayed id', async (t) => {
  clearFeedCache()
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    requests.push(JSON.parse(opts.body || '{}'))
    return serve(url, opts)
  })
  const page = await firstPage(key, controller().signal)
  const refreshed = await firstPage(key, controller().signal, page)
  assert.ok(refreshed.items.every((i) => !page.items.some((p) => p.id === i.id)))
  let result = refreshed
  for (let i = 0; i < 4; i++) result = await nextPage(result, controller().signal)
  assert.equal(new Set(result.items.map((i) => i.id)).size, result.items.length)
  assert.deepEqual(result.items.slice(0, refreshed.items.length), refreshed.items)
  assert.ok(
    requests.slice(1).every((body) => body.excludeIds.length === 0 && body.recentIds.length === page.items.length),
  )
})

test('a compact clip counter excludes hidden results and stays stable across pages', async () => {
  const cards = async (excludeIds, cursor) => {
    const body = JSON.stringify({ view: 'cards', language: 'bn', seed: 'counter', limit: 7, excludeIds, cursor })
    return (await serve('/api/video-memes', { method: 'POST', body })).json()
  }
  const all = await cards([])
  const hidden = [all.items[1].id, all.items[3].id]
  const first = await cards(hidden)
  const second = await cards(hidden, first.nextCursor)
  assert.equal(first.totalEstimate, all.totalEstimate - hidden.length)
  assert.equal(first.totalEstimate, second.totalEstimate)
  assert.ok([...first.items, ...second.items].every((item) => !hidden.includes(item.id)))
})

test('page merges reject repeated ids and repeated media even within the new page', () => {
  const a = { id: '1', videoUrl: 'a' },
    b = { id: '2', videoUrl: 'b' }
  assert.deepEqual(mergePage([a], [{ ...a, id: '3' }, { ...a, videoUrl: 'c' }, b, b]), [b])
})

test('an exact search is not stored across tab reloads', async (t) => {
  clearFeedCache()
  const session = new Map()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      setItem: (k, v) => session.set(k, v),
      getItem: (k) => session.get(k) || null,
      removeItem: (k) => session.delete(k),
    },
  })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'sessionStorage', old)
    else delete globalThis.sessionStorage
  })
  t.mock.method(globalThis, 'fetch', serve)
  const queryKey = feedKey({ media: 'video', language: 'bn', prefs: {}, query: 'শাট আপ' })
  await firstPage(queryKey, controller().signal)
  assert.equal(session.size, 0)
  await firstPage(key, controller().signal)
  assert.equal(session.size, 0)
  const { readFeed: reload } = await import('../src/services/feedLoader.js?reload')
  assert.equal(reload(key), null)
  assert.equal(reload(queryKey), null)
})

test('interests adapt to the session, fade over time and diversify the unseen batch', () => {
  const recent = {
    language: 'ta',
    source: 'Film',
    author: 'Actor',
    mediaType: 'video',
    mood: 'happy',
    tags: ['acting'],
  }
  const different = {
    language: 'bn',
    source: 'Show',
    author: 'Comic',
    mediaType: 'video',
    mood: 'sad',
    tags: ['dramatic'],
  }
  const start = 1700000000000
  const profile = updateTasteProfile(createEmptyTasteProfile(start), interestFeatures(recent), 2.8, start)
  const immediate = combinedWeights(profile, start)
  assert.ok(interestScore(recent, immediate) > interestScore(different, immediate))
  assert.ok(interestScore(recent, immediate) > interestScore(recent, combinedWeights(profile, start + 86400000)))
  const candidates = [
    { ...different, id: 'a' },
    { ...recent, id: 'b' },
    { ...recent, id: 'c' },
  ]
  const ranked = diversifyFeed(candidates, { weights: immediate })
  assert.equal(ranked[0].id, 'b')
  assert.equal(ranked[1].id, 'a')
  assert.equal(diversifyFeed(candidates, { weights: immediate, seen: new Set(['b', 'c']) })[0].id, 'a')
  assert.equal(candidates[0].id, 'a')
})
