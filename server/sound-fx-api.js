import { allowLegacyFile } from './library/policy.js'
import { createLiveLibraryHandler } from './providers/live-catalog.js'
import { parseByteRange } from './library/range.js'

export const listSoundFx = createLiveLibraryHandler('audio')

import { isIP } from 'node:net'
const MAX_AUDIO_BYTES = (process.env.VERCEL === '1' ? 4 : 6) * 1024 * 1024
const MAX_FX_ITEM_BYTES = 1.5 * 1024 * 1024
const AUDIO_CACHE_MAX_ENTRIES = process.env.VERCEL === '1' ? 24 : 260
const AUDIO_CACHE_MAX_BYTES = (process.env.VERCEL === '1' ? 8 : 48) * 1024 * 1024
const AUDIO_CACHE_TTL_MS = 30 * 60 * 1000
const ALLOWED_AUDIO_HOSTS = new Set([
  'cdn.freesound.org',
  'www.myinstants.com',
  'sfx.soupup.ai',
  'media.banglameme.com',
  'upload.wikimedia.org',
  'archive.org',
])

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'application/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
])

const AUDIO_EXT_RE = /\.(mp3|ogg|oga|wav|webm|m4a|aac)$/i
function isSafeArchiveRedirectUrl(rawUrl) {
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
  if (host !== 'archive.org' && !host.endsWith('.archive.org')) return null
  if (!AUDIO_EXT_RE.test(parsed.pathname)) return null
  return parsed
}

function isSafeSoundFxUrl(rawUrl) {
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
  if (!ALLOWED_AUDIO_HOSTS.has(host)) return null
  if (host === "www.myinstants.com" && !/^\/media\/sounds\/[\w.-]+\.mp3$/.test(parsed.pathname)) return null
  if (host === "sfx.soupup.ai" && !/^\/audio\/(indian-sfx|wyzowl|memes|remotion)\/[\w./-]+\.(wav|mp3)$/.test(parsed.pathname)) return null
  if (host === "media.banglameme.com" && !/^\/sounds\/(bm\/)?[\w.-]+\.mp3$/.test(parsed.pathname)) return null
  if (!AUDIO_EXT_RE.test(parsed.pathname)) return null
  return parsed
}

const resolvedArchiveUrls = new Map()
const RESOLVED_URL_TTL_MS = 6 * 60 * 60 * 1000
const audioCache = new Map()
const inflightAudio = new Map()
let audioCacheBytes = 0

function getAudioFromCache(key) {
  const entry = audioCache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    audioCacheBytes -= entry.buffer.byteLength
    audioCache.delete(key)
    return null
  }
  audioCache.delete(key)
  audioCache.set(key, entry)
  return entry
}

function setAudioCache(key, buffer, contentType) {
  if (buffer.byteLength > MAX_FX_ITEM_BYTES) return
  if (audioCache.has(key)) {
    audioCacheBytes -= audioCache.get(key).buffer.byteLength
    audioCache.delete(key)
  }
  audioCache.set(key, { buffer, contentType, expiresAt: Date.now() + AUDIO_CACHE_TTL_MS })
  audioCacheBytes += buffer.byteLength
  while (audioCache.size > AUDIO_CACHE_MAX_ENTRIES || audioCacheBytes > AUDIO_CACHE_MAX_BYTES) {
    const oldest = audioCache.keys().next().value
    if (oldest === undefined) break
    audioCacheBytes -= audioCache.get(oldest).buffer.byteLength
    audioCache.delete(oldest)
  }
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

function getResolvedArchiveUrl(url) {
  const entry = resolvedArchiveUrls.get(url)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    resolvedArchiveUrls.delete(url)
    return null
  }
  return entry.target
}

function setResolvedArchiveUrl(url, target) {
  if (resolvedArchiveUrls.size > 600) {
    const oldest = resolvedArchiveUrls.keys().next().value
    resolvedArchiveUrls.delete(oldest)
  }
  resolvedArchiveUrls.set(url, { target, expiresAt: Date.now() + RESOLVED_URL_TTL_MS })
}

async function fetchAudioUpstream(url) {
  const direct = getResolvedArchiveUrl(url)
  if (direct) {
    const fast = await fetch(direct, {
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers: { 'User-Agent': 'UniversalStickerExtractor/3.0 (https://github.com/s4sxam/universal-sticker-extractor)' },
    }).catch(() => null)
    if (fast && fast.ok && fast.body) return { upstream: fast }
    resolvedArchiveUrls.delete(url)
  }

  let upstream = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(8_000),
    headers: { 'User-Agent': 'UniversalStickerExtractor/3.0 (https://github.com/s4sxam/universal-sticker-extractor)' },
  })
  // Internet Archive /download/<id>/<file> performs a single 302 to *.archive.org.
  if (upstream.status >= 300 && upstream.status < 400) {
    const isArchiveSource = new URL(url).hostname.toLowerCase() === 'archive.org'
    const location = upstream.headers.get('location')
    await upstream.body?.cancel().catch(() => {})
    if (!isArchiveSource || !location) return { errorStatus: 502, message: 'Unexpected upstream redirect.' }
    const nextSafe = isSafeArchiveRedirectUrl(new URL(location, url).toString())
    if (!nextSafe) return { errorStatus: 400, message: 'Disallowed upstream redirect target.' }
    const target = nextSafe.toString()
    setResolvedArchiveUrl(url, target)
    upstream = await fetch(target, {
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers: { 'User-Agent': 'UniversalStickerExtractor/3.0 (https://github.com/s4sxam/universal-sticker-extractor)' },
    })
  }
  return { upstream }
}

async function fetchAndCacheAudio(cacheKey) {
  if (inflightAudio.has(cacheKey)) return inflightAudio.get(cacheKey)
  const promise = (async () => {
    const { upstream, errorStatus, message } = await fetchAudioUpstream(cacheKey)
    if (errorStatus) return { errorStatus, message }
    if (!upstream?.ok || !upstream.body) {
      return { errorStatus: 502, message: 'Upstream audio unavailable.' }
    }
    const rawMime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!ALLOWED_AUDIO_MIMES.has(rawMime)) {
      await upstream.body.cancel().catch(() => {})
      return { errorStatus: 415, message: 'Unsupported audio content type.' }
    }
    const declaredLen = Number(upstream.headers.get('content-length')) || 0
    if (declaredLen > MAX_AUDIO_BYTES) {
      await upstream.body.cancel().catch(() => {})
      return { errorStatus: 413, message: 'Audio exceeds size limit.' }
    }

    const chunks = []
    let totalBytes = 0
    const reader = upstream.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        totalBytes += value.byteLength
        if (totalBytes > MAX_AUDIO_BYTES) {
          await reader.cancel().catch(() => {})
          return { errorStatus: 413, message: 'Audio exceeds size limit.' }
        }
        chunks.push(value)
      }
    }

    const buffer = Buffer.concat(chunks, totalBytes)
    const contentType = rawMime === 'audio/mp3' ? 'audio/mpeg' : rawMime === 'audio/x-wav' ? 'audio/wav' : rawMime
    setAudioCache(cacheKey, buffer, contentType)
    return { buffer, contentType }
  })()

  inflightAudio.set(cacheKey, promise)
  try {
    return await promise
  } finally {
    inflightAudio.delete(cacheKey)
  }
}

function sendCachedAudio(req, res, cached) {
  const total = cached.buffer.byteLength
  res.setHeader('Content-Type', cached.contentType)
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Cache-Control', 'public, max-age=86400, immutable')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')

  const rangeHeader = req.headers?.range
  if (rangeHeader) {
    const range = parseByteRange(rangeHeader, total)
    if (!range || range.invalid) {
      res.setHeader('Content-Range', `bytes */${total}`)
      res.status(416).end()
      return
    }
    const slice = cached.buffer.subarray(range.start, range.end + 1)
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${total}`)
    res.setHeader('Content-Length', String(slice.byteLength))
    res.status(206)
    res.end(req.method === 'HEAD' ? undefined : slice)
    return
  }

  res.setHeader('Content-Length', String(total))
  res.end(req.method === 'HEAD' ? undefined : cached.buffer)
}

export async function proxySoundFxAudio(req, res) {
  if (!allowRead(req, res)) return
  if (!allowLegacyFile()) return res.status(400).send('Media unavailable. Use a current catalog item.')
  const safeUrl = isSafeSoundFxUrl(getQueryParam(req, 'url'))
  if (!safeUrl) {
    res.status(400).send('Invalid or disallowed sound FX URL.')
    return
  }
  const cacheKey = safeUrl.toString()
  const cached = getAudioFromCache(cacheKey)
  if (cached) {
    sendCachedAudio(req, res, cached)
    return
  }
  try {
    const result = await fetchAndCacheAudio(cacheKey)
    if (result.errorStatus) {
      res.status(result.errorStatus).send(result.message)
      return
    }
    sendCachedAudio(req, res, result)
  } catch {
    res.status(502).send('Failed to fetch sound FX audio.')
  }
}
