import { listMemes, listSoundFx, listVideoMemes } from './fixtures/legacy-feed.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { proxyMemeImage } from '../server/meme-api.js'
import { proxyMemeVideo } from '../server/video-meme-api.js'
import { proxySoundFxAudio } from '../server/sound-fx-api.js'
import { providers, fetchProvider } from '../server/library/providers.js'
import { parseByteRange, sanitizeRangeHeader } from '../server/library/range.js'
import { LANGUAGES } from '../src/data/library.js'
import { normalizeQuery } from '../src/services/memeSearch.js'

process.env.LIBRARY_NETWORK = 'off'

async function request(handler, params = {}, method = 'GET') {
  let status = 200,
    data
  const headers = {}
  const req = { method, headers: {}, [method === 'POST' ? 'body' : 'query']: params }
  const res = {
    setHeader(k, v) {
      headers[k] = v
    },
    status(n) {
      status = n
      return this
    },
    end() {},
    send(value) {
      data = value
    },
    json(value) {
      data = value
    },
  }
  await handler(req, res)
  return { status, data, headers }
}

test('every advertised language has real image, video and sound URLs in the starter index', async () => {
  for (const [language, [, native]] of Object.entries(LANGUAGES)) {
    for (const [handler, media, key] of [
      [listMemes, 'image', 'imageUrl'],
      [listVideoMemes, 'video', 'videoUrl'],
      [listSoundFx, 'audio', 'audioUrl'],
    ]) {
      const { status, data } = await request(handler, { language: native, media, limit: 40 })
      assert.equal(status, 200)
      assert.ok(data.items.length, language + ' ' + media)
      const urls = new Set()
      for (const item of data.items) {
        assert.equal(item.language, language)
        assert.equal(item.mediaType, media)
        assert.match(item[key], /^https:\/\//)
        assert.ok(item.source)
        assert.equal(urls.has(item[key]), false)
        urls.add(item[key])
        if (item.embed) {
          assert.ok(item.sourceOnly)
          assert.equal(item.proxyVideoUrl, undefined)
          assert.match(item.videoUrl, /^https:\/\/(www\.youtube\.com\/watch|vimeo\.com\/\d+)/)
        }
      }
    }
  }
})

test('regional language and mood filters are strict and counts reflect the media tab', async () => {
  for (const params of [
    { language: 'bn', mood: 'হাসি', expected: 'laughing' },
    { language: 'ta', mood: 'என்ன', expected: 'confused' },
    { language: 'te', mood: 'షాక్', expected: 'shocked' },
  ]) {
    const { data } = await request(listVideoMemes, { ...params, limit: 40 }, 'POST')
    assert.ok(data.items.length)
    assert.ok(data.items.every((i) => i.mood === params.expected && i.language === params.language))
    assert.equal(data.total, data.moodCounts[params.expected])
    assert.ok(Object.keys(data.moodCounts).length > 1)
  }
  for (const params of [{ language: 'invalid' }, { mood: 'unknown' }, { language: 'constructor' }]) {
    assert.equal((await request(listMemes, params)).status, 400)
  }
  assert.equal((await request(listMemes, {}, 'DELETE')).status, 405)
})

test('search preserves native vowels, finds exact dialogue and handles alternate scripts', async () => {
  assert.notEqual(normalizeQuery('কি'), normalizeQuery('ক'))
  for (const [handler, language, q] of [
    [listVideoMemes, 'bn', 'শাট আপ'],
    [listSoundFx, 'ta', 'என்னடா'],
    [listSoundFx, 'te', 'పెద్ద స్కెచ్'],
  ]) {
    const { data, headers } = await request(handler, { language, q })
    assert.ok(data.items.length)
    const first = data.items[0]
    assert.ok([first.title, ...(first.aliases || [])].includes(q))
    assert.equal(first.language, language)
    assert.match(headers['Cache-Control'], /no-store/)
  }
  const { data } = await request(listMemes, { q: 'தமிழ்' })
  assert.ok(data.items.length && data.items.every((i) => i.language === 'ta'))
})

test('India and international selectors and region preferences keep the requested scope', async () => {
  for (const handler of [listMemes, listVideoMemes, listSoundFx]) {
    for (const params of [
      { language: 'in' },
      { regions: 'in', intl: '0' },
      { language: 'global' },
      { regions: 'global' },
    ]) {
      const { data } = await request(handler, params)
      assert.ok(data.items.length)
      assert.ok(data.items.every((i) => (i.region === 'in') === ((params.language || params.regions) === 'in')))
    }
  }
})

test('GET and POST cursors continue past a fixed hide list without reshuffling', async () => {
  const params = { language: 'bn', seed: 'fixed', limit: 7 }
  const first = (await request(listVideoMemes, params)).data.items
  const hidden = first[1].id
  for (const method of ['GET', 'POST']) {
    let cursor = ''
    const seen = new Set()
    for (let page = 0; page < 3; page++) {
      const { data } = await request(
        listVideoMemes,
        { ...params, cursor, exclude: hidden, excludeIds: method === 'POST' ? [hidden] : undefined },
        method,
      )
      assert.ok(data.hasMore)
      for (const item of data.items) {
        assert.notEqual(item.id, hidden)
        assert.equal(seen.has(item.id), false)
        seen.add(item.id)
      }
      cursor = data.nextCursor
    }
    assert.equal(seen.size, 21)
  }
})

test('regional provider parsers reject unsafe or unrelated media and tolerate empty data', () => {
  const parse = (key, value) => providers.find((p) => p.key === key).parse(JSON.stringify(value))
  const clip = { id: '001', dur: 1.2, q: 'শাট আপ', cat: 'angry' }
  const rows = parse('bcat', [
    clip,
    { ...clip, id: '../../bad' },
    { ...clip, dur: 90 },
    { ...clip, nsfw: true },
    { ...clip, q: 'not Bengali' },
  ])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].videoUrl, 'https://media.banglameme.com/v/001.mp4')
  const post = {
    nsfw: false,
    subreddit: 'TamilMemes',
    title: 'Title',
    url: 'https://i.redd.it/id.jpg',
    postLink: 'https://redd.it/id',
  }
  assert.equal(
    parse('tamapi3', {
      memes: [
        post,
        { ...post, nsfw: true },
        { ...post, subreddit: 'elsewhere' },
        { ...post, url: 'https://example.org/a.jpg' },
      ],
    }).length,
    1,
  )
  assert.deepEqual(parse('telposts', []), [])
})

test('bad provider responses cannot replace the last successful feed', async (t) => {
  const provider = providers.find((p) => p.key === 'bcat')
  t.mock.method(globalThis, 'fetch', async () => new Response('[]'))
  await assert.rejects(fetchProvider(provider), /No matching/)
  const { data } = await request(listVideoMemes, { language: 'bn' })
  assert.ok(data.items.length)
})

test('concurrent browsing shares a background lookup without blocking or preloading media', async (t) => {
  const urls = []
  let finish
  const upstream = new Promise((resolve) => {
    finish = resolve
  })
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(String(url))
    await upstream
    return new Response('', { status: 503 })
  })
  process.env.LIBRARY_NETWORK = 'on'
  try {
    const pages = await Promise.all([1, 2, 3].map(() => request(listSoundFx, { language: 'bn', limit: 2 })))
    assert.equal(urls.length, 0)
    assert.ok(pages.every((page) => page.data.items.length === 2))
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(urls, ['https://banglameme.com/sounds/'])
    await request(listSoundFx, { language: 'bn', cursor: pages[0].data.nextCursor })
    assert.equal(urls.length, 1)
  } finally {
    process.env.LIBRARY_NETWORK = 'off'
    finish()
    await new Promise((resolve) => setImmediate(resolve))
  }
  const fallback = await request(listSoundFx, { language: 'bn' })
  assert.ok(fallback.data.items.length)
})

test('media proxies reject off-list targets, unsupported paths, and embedded players without fetching', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Unexpected request')
  })
  for (const [handler, url] of [
    [proxyMemeImage, 'https://memedesh.com/other/file.jpg'],
    [proxyMemeVideo, 'https://www.youtube.com/watch?v=example'],
    [proxyMemeVideo, 'https://media.banglameme.com/unknown/file.mp4'],
    [proxyMemeVideo, 'https://indianmemetemplates.com/wp-content/uploads/other.mp4'],
    [proxySoundFxAudio, 'https://www.myinstants.com/other/file.mp3'],
    [proxySoundFxAudio, 'https://media.banglameme.com.example.org/sounds/file.mp3'],
  ])
    assert.equal((await request(handler, { url })).status, 400)
  assert.equal(fetch.mock.callCount(), 0)
})

test('byte ranges support seeking, suffixes and invalid ranges', () => {
  assert.deepEqual(parseByteRange('bytes=0-1', 10), { start: 0, end: 1 })
  assert.deepEqual(parseByteRange('bytes=-4', 10), { start: 6, end: 9 })
  assert.deepEqual(parseByteRange('bytes=3-', 10), { start: 3, end: 9 })
  assert.deepEqual(parseByteRange('bytes=30-', 10), { invalid: true })
  assert.equal(sanitizeRangeHeader('bytes=0-1,4-5'), null)
  assert.equal(sanitizeRangeHeader('bytes=8-'), 'bytes=8-')
})
