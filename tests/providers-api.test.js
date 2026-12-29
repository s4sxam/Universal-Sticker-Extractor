import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { normalizeImgflipMeme, searchImgflipMemes } from '../server/providers/imgflip.js'
import { normalizeMemegenTemplate } from '../server/providers/memegen.js'
import { normalizeCommonsPage } from '../server/providers/wikimedia.js'
import { normalizeFreesoundRow, searchFreesound } from '../server/providers/freesound.js'
import { verifyStreamWebhookSignature } from '../server/providers/cloudflare-stream.js'
import { fetchRandomMemeBatch, normalizeMemeApiPost } from '../server/providers/meme-api.js'
import { buildSources, normalizeCatalogRow } from '../server/providers/live-catalog.js'
import { giphySearch } from '../src/services/giphy.js'
import { publish } from '../server/library/catalog.js'
import { asset } from '../server/feed/asset.js'

test('Imgflip normalizer builds sourceUrl and rejects unsafe hosts', () => {
  const row = normalizeImgflipMeme({
    id: '181913649',
    name: 'Drake Hotline Bling',
    url: 'https://i.imgflip.com/30b1gx.jpg',
    width: 1200,
    height: 1200,
  })
  assert.equal(row.provider, 'imgflip')
  assert.equal(row.id, 'imgflip-181913649')
  assert.equal(row.postUrl, 'https://imgflip.com/memetemplate/181913649/drake-hotline-bling')
  assert.equal(normalizeImgflipMeme({ id: '1', name: 'Bad', url: 'https://evil.example/a.jpg' }), null)
})

test('Imgflip search uses IMGFLIP_API_KEY Bearer auth when present', async () => {
  const res = await searchImgflipMemes('cat', {
    env: { IMGFLIP_API_KEY: 'test-key' },
    request: async (url, init) => {
      assert.equal(url, 'https://api.imgflip.com/search_memes')
      assert.equal(init.method, 'POST')
      assert.equal(init.headers.Authorization, 'Bearer test-key')
      return Response.json({ data: { memes: [{ id: '10', name: 'Happy Cat', url: 'https://i.imgflip.com/cat.jpg' }] } })
    },
  })
  assert.equal(res.mode, 'api_search')
  assert.equal(res.items.length, 1)
})

test('Memegen normalizer and catalog publish accept real /images/{id}.jpg blank URLs', () => {
  const prevNet = process.env.LIBRARY_NETWORK
  const prevApp = process.env.FEED_APPROVED_PROVIDERS
  process.env.LIBRARY_NETWORK = 'on'
  process.env.FEED_APPROVED_PROVIDERS = 'memegen'
  try {
    const row = normalizeMemegenTemplate({
      id: '3hd',
      name: 'Three-Headed Dragon',
      blank: 'https://api.memegen.link/images/3hd.jpg',
      keywords: ['King Ghidorah'],
    })
    assert.equal(row.id, 'memegen-3hd')
    assert.equal(row.postUrl, 'https://api.memegen.link/templates/3hd')
    const published = publish({
      provider: 'memegen',
      nativeId: '3hd',
      title: 'Three-Headed Dragon',
      author: 'memegen',
      license: 'template',
      preview: 'https://api.memegen.link/images/3hd.jpg',
      sourceUrl: 'https://api.memegen.link/templates/3hd',
      review: {
        status: 'approved',
        proofRef: 'test',
        reviewer: 'test',
        reviewedAt: new Date(Date.now() - 1000).toISOString(),
        safe: true, index: true, preview: true, rank: true, shareLink: true,
      },
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    })
    assert.ok(published)
    assert.equal(published.imageUrl, 'https://api.memegen.link/images/3hd.jpg')
  } finally {
    if (prevNet === undefined) delete process.env.LIBRARY_NETWORK
    else process.env.LIBRARY_NETWORK = prevNet
    if (prevApp === undefined) delete process.env.FEED_APPROVED_PROVIDERS
    else process.env.FEED_APPROVED_PROVIDERS = prevApp
  }
})

test('Wikimedia Commons normalizer enforces license and strips tracking queries', () => {
  const ok = normalizeCommonsPage({
    pageid: 12345,
    title: 'File:Applause-2.ogg',
    imageinfo: [{
      url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Applause-2.ogg?utm_source=test',
      mime: 'application/ogg',
      size: 120000,
      extmetadata: {
        LicenseShortName: { value: 'CC BY 3.0' },
        Artist: { value: '<a href="https://example.com">Alice</a>' },
      },
    }],
  }, 'audio')
  assert.equal(ok.mediaType, 'audio')
  assert.equal(ok.audioUrl, 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Applause-2.ogg')
  assert.equal(ok.author, 'Alice')

  const badLicense = normalizeCommonsPage({
    pageid: 99,
    title: 'File:Unknown.jpg',
    imageinfo: [{
      url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Unknown.jpg',
      mime: 'image/jpeg',
      size: 1000,
      extmetadata: { LicenseShortName: { value: 'All rights reserved' } },
    }],
  })
  assert.equal(badLicense, null)
})

test('Freesound adapter fails cleanly when API key is missing', async () => {
  const fs = await searchFreesound({ env: {} })
  assert.equal(fs.configured, false)
  assert.deepEqual(fs.items, [])

  const fsRow = normalizeFreesoundRow({
    id: 42123,
    name: 'Crowd gasp',
    username: 'tester',
    license: 'https://creativecommons.org/publicdomain/zero/1.0/',
    duration: 1.5,
    url: 'https://freesound.org/people/tester/sounds/42123/',
    previews: { 'preview-hq-mp3': 'https://cdn.freesound.org/previews/42/42123_123-hq.mp3' },
  })
  assert.equal(fsRow.id, 'freesound-42123')
})

test('GIPHY client preserves provider order and validates hosts', async () => {
  const res = await giphySearch({
    key: 'giphy-test',
    kind: 'stickers',
    query: 'wow',
  }, async (url, init) => {
    assert.equal(url.origin, 'https://api.giphy.com')
    assert.equal(url.pathname, '/v1/stickers/search')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.credentials, 'omit')
    return Response.json({
      data: [
        { id: 'id2', title: 'Second', url: 'https://giphy.com/gifs/id2', images: { fixed_width: { webp: 'https://media1.giphy.com/media/id2/200w.webp' } } },
        { id: 'id1', title: 'First', url: 'https://giphy.com/gifs/id1', images: { fixed_width: { webp: 'https://media2.giphy.com/media/id1/200w.webp' } } },
      ],
      pagination: { offset: 0, total_count: 10 },
    })
  })
  assert.deepEqual(res.rows.map((x) => x.id), ['id2', 'id1'])
  assert.equal(res.more, true)
})

test('Cloudflare Stream webhook HMAC verification and removed AI asset returns 404', async () => {
  const raw = JSON.stringify({ uid: 'abc', status: { state: 'ready' } })
  const secret = 'webhook-secret'
  const ts = '1700000000'
  const sig = createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex')
  assert.equal(verifyStreamWebhookSignature(raw, `time=${ts},sig1=${sig}`, secret), true)
  assert.equal(verifyStreamWebhookSignature(raw, `time=${ts},sig1=${'0'.repeat(64)}`, secret), false)

  let status = 200
  await asset({ method: 'GET', query: { id: 'pr-image-0', action: 'preview' } }, {
    setHeader() {},
    status(s) { status = s; return this },
    end() {},
  })
  assert.equal(status, 404)
})

test('meme-api normalizer enforces SFW, subreddit match, and Reddit host', async () => {
  const ok = normalizeMemeApiPost({
    subreddit: 'memes',
    title: 'Funny Monday cat 😂',
    url: 'https://i.redd.it/abc123.png',
    postLink: 'https://redd.it/xyz99',
    author: 'tester',
    ups: 420,
    nsfw: false,
    spoiler: false,
    preview: ['https://preview.redd.it/abc123.png?width=640&crop=smart&auto=webp'],
  }, { subreddit: 'memes', language: 'en', region: 'global', category: 'trending' })
  assert.equal(ok.provider, 'memeapi')
  assert.equal(ok.id, 'sub-xyz99')
  assert.equal(ok.mood, 'laughing')
  assert.equal(ok.permissions.preview, true)
  assert.equal(ok.permissions.play, false)
  assert.equal(ok.permissions.download, false)

  assert.equal(normalizeMemeApiPost({
    subreddit: 'memes',
    title: 'NSFW post',
    url: 'https://i.redd.it/abc123.png',
    postLink: 'https://redd.it/xyz99',
    nsfw: true,
    spoiler: false,
  }, { subreddit: 'memes' }), null)

  assert.equal(normalizeMemeApiPost({
    subreddit: 'memes',
    title: 'Bad host',
    url: 'https://evil.example/abc123.png',
    postLink: 'https://redd.it/xyz99',
    nsfw: false,
    spoiler: false,
  }, { subreddit: 'memes' }), null)

  await assert.rejects(() => fetchRandomMemeBatch({ subreddit: '../etc/passwd' }), /Invalid subreddit/)
})

test('live-catalog normalizer blocks AI/YouTube/embed items and honors kill switch', () => {
  const validVideo = normalizeCatalogRow({
    id: 'bm-123',
    title: 'Reaction clip',
    mediaType: 'video',
    language: 'bn',
    videoUrl: 'https://media.banglameme.com/v/123.mp4',
    imageUrl: 'https://banglameme.com/c/123/og.jpg',
    postUrl: 'https://banglameme.com/c/123/',
    source: 'Bangla Meme',
  }, 'banglameme')
  assert.equal(validVideo.provider, 'banglameme')
  assert.equal(validVideo.canonicalId, 'bm-123')
  assert.equal(validVideo.region, 'in')
  assert.equal(validVideo.permissions.play, true)
  assert.equal(validVideo.permissions.download, false)

  assert.equal(normalizeCatalogRow({ id: 'pr-image-0', mediaType: 'image', imageUrl: 'https://example.com/a.png' }, 'imgflip'), null)
  assert.equal(normalizeCatalogRow({ id: 'yt-abc12345678', mediaType: 'video', videoUrl: 'https://www.youtube.com/watch?v=abc12345678' }, 'banglameme'), null)
  assert.equal(normalizeCatalogRow({ id: 'vm-123', mediaType: 'video', embed: 'vimeo', videoUrl: 'https://vimeo.com/123' }, 'banglameme'), null)
  assert.equal(normalizeCatalogRow({ id: 'ok-1', mediaType: 'image', imageUrl: 'http://i.redd.it/a.png' }, 'memeapi'), null)

  const sources = buildSources({ FEED_DISABLED_PROVIDERS: 'banglameme,soupup' })
  assert.equal(Object.hasOwn(sources, 'banglameme'), false)
  assert.equal(Object.hasOwn(sources, 'soupup'), false)
  assert.equal(Object.hasOwn(sources, 'memeapi'), true)
  assert.equal(Object.hasOwn(sources, 'myinstants'), true)
  assert.equal(Object.hasOwn(sources, 'youtube'), false)
  assert.equal(Object.hasOwn(sources, 'original'), false)
})
