import { isIP } from 'node:net'

const MAX_IMAGE_BYTES = (process.env.VERCEL === '1' ? 4 : 8) * 1024 * 1024
const CACHE_TTL_MS = 5 * 60 * 1000

const ALLOWED_IMAGE_HOSTS = new Set([
  'i.imgflip.com',
  'i.redd.it',
  'preview.redd.it',
  'external-preview.redd.it',
  'api.memegen.link',
  'b.thumbs.redditmedia.com',
  'a.thumbs.redditmedia.com',
])

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
])

let memeCache = {
  items: [],
  expiresAt: 0,
}

function isSafeMemeImageUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length < 10 || rawUrl.length > 1000) return null
  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') return null
  if (parsed.username || parsed.password || parsed.port) return null
  const host = parsed.hostname.toLowerCase()
  if (isIP(host) !== 0) return null
  if (!ALLOWED_IMAGE_HOSTS.has(host)) return null
  return parsed
}

function toProxyUrl(rawUrl) {
  return '/api/meme-image?url=' + encodeURIComponent(rawUrl)
}

function redditGifPreview(imageUrl, previews) {
  if (!imageUrl.pathname.toLowerCase().endsWith('.gif') || !Array.isArray(previews)) return
  const preview = previews.findLast(url => isSafeMemeImageUrl(url)?.hostname === 'preview.redd.it')
  if (preview) return toProxyUrl(preview)
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json', 'User-Agent': 'UniversalStickerExtractor/2.0' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

async function loadExternalMemes() {
  if (memeCache.items.length > 0 && Date.now() < memeCache.expiresAt) {
    return memeCache.items
  }

  const [imgflipRes, trendingRes, wholesomeRes, memegenRes] = await Promise.allSettled([
    fetchJsonWithTimeout('https://api.imgflip.com/get_memes'),
    fetchJsonWithTimeout('https://meme-api.com/gimme/memes/24'),
    fetchJsonWithTimeout('https://meme-api.com/gimme/wholesomememes/16'),
    fetchJsonWithTimeout('https://api.memegen.link/templates/'),
  ])

  const collected = []
  const seenUrls = new Set()

  const pushItem = (item) => {
    if (!item || seenUrls.has(item.imageUrl)) return
    seenUrls.add(item.imageUrl)
    collected.push(item)
  }

  if (trendingRes.status === 'fulfilled') {
    const data = trendingRes.value
    for (const raw of data?.memes || []) {
      if (raw.nsfw || raw.spoiler) continue
      const safe = isSafeMemeImageUrl(raw.url)
      if (!safe) continue
      const title = String(raw.title || 'Trending meme').trim().slice(0, 90)
      pushItem({
        id: 'rdt_' + String(raw.postLink || safe.pathname).replace(/[^a-zA-Z0-9_-]/g, '').slice(-20),
        title,
        category: 'trending',
        source: 'Reddit r/' + String(raw.subreddit || 'memes'),
        author: String(raw.author || 'reddit_creator').slice(0, 40),
        imageUrl: safe.toString(),
        proxyUrl: toProxyUrl(safe.toString()),
        previewProxyUrl: redditGifPreview(safe, raw.preview),
        width: 0,
        height: 0,
        likes: Math.max(0, Number(raw.ups) || 0),
      })
    }
  }

  if (wholesomeRes.status === 'fulfilled') {
    const data = wholesomeRes.value
    for (const raw of data?.memes || []) {
      if (raw.nsfw || raw.spoiler) continue
      const safe = isSafeMemeImageUrl(raw.url)
      if (!safe) continue
      const title = String(raw.title || 'Wholesome meme').trim().slice(0, 90)
      pushItem({
        id: 'whl_' + String(raw.postLink || safe.pathname).replace(/[^a-zA-Z0-9_-]/g, '').slice(-20),
        title,
        category: 'wholesome',
        source: 'Reddit r/' + String(raw.subreddit || 'wholesomememes'),
        author: String(raw.author || 'wholesome_creator').slice(0, 40),
        imageUrl: safe.toString(),
        proxyUrl: toProxyUrl(safe.toString()),
        previewProxyUrl: redditGifPreview(safe, raw.preview),
        width: 0,
        height: 0,
        likes: Math.max(0, Number(raw.ups) || 0),
      })
    }
  }

  if (imgflipRes.status === 'fulfilled') {
    const data = imgflipRes.value
    const list = data?.data?.memes || []
    for (const raw of list.slice(0, 48)) {
      const safe = isSafeMemeImageUrl(raw.url)
      if (!safe) continue
      const title = String(raw.name || 'Meme template').trim().slice(0, 90)
      pushItem({
        id: 'imgf_' + String(raw.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24),
        title,
        category: 'templates',
        source: 'Imgflip Top 100',
        author: 'Imgflip Classics',
        imageUrl: safe.toString(),
        proxyUrl: toProxyUrl(safe.toString()),
        width: Number(raw.width) || 0,
        height: Number(raw.height) || 0,
        likes: Math.max(100, Number(raw.captions) || 0),
      })
    }
  }

  if (memegenRes.status === 'fulfilled' && Array.isArray(memegenRes.value)) {
    for (const raw of memegenRes.value.slice(0, 40)) {
      const safe = isSafeMemeImageUrl(raw.blank)
      if (!safe) continue
      const title = String(raw.name || 'Template').trim().slice(0, 90)
      pushItem({
        id: 'mgen_' + String(raw.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24),
        title,
        category: 'templates',
        source: 'Memegen Library',
        author: 'Memegen',
        imageUrl: safe.toString(),
        proxyUrl: toProxyUrl(safe.toString()),
        width: 0,
        height: 0,
        likes: 0,
      })
    }
  }

  if (collected.length > 0) {
    memeCache = {
      items: collected,
      expiresAt: Date.now() + CACHE_TTL_MS,
    }
  }
  return memeCache.items
}

function allowRead(req, res) {
  if (req.method === 'GET' || req.method === 'HEAD') return true
  res.setHeader('Allow', 'GET, HEAD')
  res.status(405).end()
  return false
}

function getQueryParam(req, key) {
  if (req.query && typeof req.query[key] === 'string') return req.query[key]
  try {
    return new URL(req.url || '/', 'http://localhost').searchParams.get(key) || ''
  } catch {
    return ''
  }
}

export async function listMemes(req, res) {
  if (!allowRead(req, res)) return
  try {
    const rawCat = getQueryParam(req, 'category')
    const category = rawCat ? rawCat.toLowerCase() : 'all'
    const q = getQueryParam(req, 'q').trim().toLowerCase().slice(0, 80)
    const all = await loadExternalMemes()
    const filtered = all.filter(item => {
      if (category !== 'all' && item.category !== category) return false
      if (q && !item.title.toLowerCase().includes(q) && !item.source.toLowerCase().includes(q) && !item.author.toLowerCase().includes(q)) {
        return false
      }
      return true
    })
    res.setHeader('Cache-Control', 'public, max-age=120')
    res.json({ items: filtered.slice(0, 60), total: filtered.length })
  } catch {
    res.status(502).json({ error: 'External meme feed is temporarily unavailable.' })
  }
}

export async function proxyMemeImage(req, res) {
  if (!allowRead(req, res)) return
  const safeUrl = isSafeMemeImageUrl(getQueryParam(req, 'url'))
  if (!safeUrl) {
    res.status(400).send('Invalid or disallowed meme image URL.')
    return
  }
  try {
    const upstream = await fetch(safeUrl.toString(), {
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      headers: { 'User-Agent': 'UniversalStickerExtractor/2.0' },
    })
    if (!upstream.ok || !upstream.body) {
      res.status(502).send('Upstream image unavailable.')
      return
    }
    const rawMime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!ALLOWED_MIME_TYPES.has(rawMime)) {
      await upstream.body.cancel().catch(() => {})
      res.status(415).send('Unsupported image content type.')
      return
    }
    const declaredLen = Number(upstream.headers.get('content-length')) || 0
    if (declaredLen > MAX_IMAGE_BYTES) {
      await upstream.body.cancel().catch(() => {})
      res.status(413).send('Image exceeds size limit.')
      return
    }

    const chunks = []
    let totalBytes = 0
    const reader = upstream.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        totalBytes += value.byteLength
        if (totalBytes > MAX_IMAGE_BYTES) {
          await reader.cancel().catch(() => {})
          res.status(413).send('Image exceeds size limit.')
          return
        }
        chunks.push(value)
      }
    }

    const buffer = Buffer.concat(chunks, totalBytes)
    res.setHeader('Content-Type', rawMime === 'image/jpg' ? 'image/jpeg' : rawMime)
    res.setHeader('Cache-Control', 'public, max-age=3600')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.send(buffer)
  } catch {
    res.status(502).send('Failed to fetch meme image.')
  }
}
