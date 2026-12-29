import { allowLegacyFile } from './library/policy.js'
import { createLiveLibraryHandler } from './providers/live-catalog.js'
import { parseByteRange, sanitizeRangeHeader } from './library/range.js'

export const listVideoMemes = createLiveLibraryHandler('video')

import { isIP } from 'node:net'
const MAX_VIDEO_BYTES = (process.env.VERCEL === '1' ? 12 : 24) * 1024 * 1024
const CACHE_ITEM_MAX_BYTES = 4 * 1024 * 1024
const VIDEO_CACHE_MAX_ENTRIES = process.env.VERCEL === '1' ? 16 : 240
const VIDEO_CACHE_MAX_BYTES = (process.env.VERCEL === '1' ? 8 : 80) * 1024 * 1024
const VIDEO_CACHE_TTL_MS = 30 * 60 * 1000
const PROXY_TIMEOUT_MS = 15_000
const ALLOWED_VIDEO_HOSTS = new Set([
  'v.redd.it',
  'sfx.soupup.ai',
  'media.banglameme.com',
  'indianmemetemplates.com',
  'koreus.tv',
  'videos.danksquad.org',
])

const ALLOWED_THUMB_HOSTS = new Set([
  'a.thumbs.redditmedia.com',
  'b.thumbs.redditmedia.com',
  'preview.redd.it',
  'external-preview.redd.it',
  'koreus.tv',
  'videos.danksquad.org',
])

const ALLOWED_PROXY_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
])

function resolveSafeContentType(rawMime, parsedUrl, kind) {
  if (ALLOWED_PROXY_MIMES.has(rawMime) && rawMime.startsWith(kind + "/")) {
    return rawMime === 'image/jpg' ? 'image/jpeg' : rawMime
  }
  if (kind === 'video' && rawMime === 'application/octet-stream') {
    if (/\.mp4$/i.test(parsedUrl.pathname)) return 'video/mp4'
    if (/\.webm$/i.test(parsedUrl.pathname)) return 'video/webm'
  }
  return null
}

const MP4_EXT_RE = /\.(mp4|webm)$/i
const THUMB_EXT_RE = /\.(jpe?g|png|webp)$/i
function isSafeAllowedUrl(rawUrl, allowlist) {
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
  if (!allowlist.has(host)) return null
  if (host === "sfx.soupup.ai" && !/^\/video\/indian-memes\/[\w.-]+\.mp4$/.test(parsed.pathname)) return null
  if (host === 'indianmemetemplates.com' && !/^\/wp-content\/uploads\/(sivaji-leaving|Chi-Chi-Wow-Nice)\.mp4$/.test(parsed.pathname)) return null
  if (host === "media.banglameme.com" && !/^\/v\/[\w-]+\.mp4$/.test(parsed.pathname)) return null
  return parsed
}

function isSafeProxyTarget(rawUrl) {
  const parsed = isSafeAllowedUrl(rawUrl, ALLOWED_VIDEO_HOSTS)
  if (parsed && (MP4_EXT_RE.test(parsed.pathname) || /\/DASH_\d+$/i.test(parsed.pathname))) {
    return { parsed, kind: 'video' }
  }
  const thumbParsed = isSafeAllowedUrl(rawUrl, ALLOWED_THUMB_HOSTS)
  if (thumbParsed && THUMB_EXT_RE.test(thumbParsed.pathname)) {
    return { parsed: thumbParsed, kind: 'image' }
  }
  return null
}

const mediaCache = new Map()
let mediaCacheBytes = 0

function getMediaFromCache(key) {
  const entry = mediaCache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    mediaCacheBytes -= entry.buffer.byteLength
    mediaCache.delete(key)
    return null
  }
  mediaCache.delete(key)
  mediaCache.set(key, entry)
  return entry
}

function setMediaCache(key, buffer, contentType) {
  if (buffer.byteLength > CACHE_ITEM_MAX_BYTES) return
  if (mediaCache.has(key)) {
    mediaCacheBytes -= mediaCache.get(key).buffer.byteLength
    mediaCache.delete(key)
  }
  mediaCache.set(key, { buffer, contentType, expiresAt: Date.now() + VIDEO_CACHE_TTL_MS })
  mediaCacheBytes += buffer.byteLength
  while (mediaCache.size > VIDEO_CACHE_MAX_ENTRIES || mediaCacheBytes > VIDEO_CACHE_MAX_BYTES) {
    const oldest = mediaCache.keys().next().value
    if (oldest === undefined) break
    mediaCacheBytes -= mediaCache.get(oldest).buffer.byteLength
    mediaCache.delete(oldest)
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

function sendCachedAsset(req, res, cached) {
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

export async function proxyMemeVideo(req, res) {
  if (!allowRead(req, res)) return
  if (!allowLegacyFile()) return res.status(400).send('Media unavailable. Use a current catalog item.')
  const checked = isSafeProxyTarget(getQueryParam(req, 'url'))
  if (!checked) {
    res.status(400).send('Invalid or disallowed meme video URL.')
    return
  }
  const cacheKey = checked.parsed.toString()
  const cached = getMediaFromCache(cacheKey)
  if (cached) {
    sendCachedAsset(req, res, cached)
    return
  }

  const upstreamHeaders = { 'User-Agent': 'UniversalStickerExtractor/3.0' }
  const rangeToForward = sanitizeRangeHeader(req.headers?.range)
  if (req.headers?.range && !rangeToForward) return res.status(416).end()
  if (rangeToForward) upstreamHeaders.Range = rangeToForward

  try {
    const upstream = await fetch(cacheKey, {
      redirect: 'error',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
      headers: upstreamHeaders,
    })
    if ((upstream.status !== 200 && upstream.status !== 206) || !upstream.body) {
      await upstream.body?.cancel().catch(() => {})
      res.status(upstream.status === 416 ? 416 : 502).send('Upstream media unavailable.')
      return
    }
    const rawMime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    const contentType = resolveSafeContentType(rawMime, checked.parsed, checked.kind)
    if (!contentType) {
      await upstream.body.cancel().catch(() => {})
      res.status(415).send('Unsupported media content type.')
      return
    }
    const declaredLen = Number(upstream.headers.get('content-length')) || 0
    if (declaredLen > MAX_VIDEO_BYTES) {
      await upstream.body.cancel().catch(() => {})
      res.status(413).send('Media exceeds size limit.')
      return
    }

    res.status(upstream.status)
    res.setHeader('Content-Type', contentType)
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    const contentRange = upstream.headers.get('content-range')
    if (upstream.status === 206 && contentRange) res.setHeader('Content-Range', contentRange)
    if (declaredLen > 0) res.setHeader('Content-Length', String(declaredLen))

    if (req.method === 'HEAD') {
      await upstream.body.cancel().catch(() => {})
      res.end()
      return
    }

    const reader = upstream.body.getReader()
    const canCache = upstream.status === 200 && (!declaredLen || declaredLen <= CACHE_ITEM_MAX_BYTES)
    const cacheChunks = canCache ? [] : null
    let cacheBytes = 0
    let aborted = false
    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true
        reader.cancel().catch(() => {})
      }
    })

    let totalBytes = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done || aborted) break
      if (!value) continue
      totalBytes += value.byteLength
      if (totalBytes > MAX_VIDEO_BYTES) {
        await reader.cancel().catch(() => {})
        res.destroy()
        return
      }
      if (cacheChunks) {
        cacheBytes += value.byteLength
        if (cacheBytes <= CACHE_ITEM_MAX_BYTES) cacheChunks.push(value)
        else cacheChunks.length = 0
      }
      if (!res.write(value)) {
        await new Promise(resolve => {
          const done = () => { res.off('drain', done); res.off('close', done); resolve() }
          res.once('drain', done); res.once('close', done)
        })
      }
    }
    res.end()

    if (!aborted && cacheChunks && cacheChunks.length > 0 && cacheBytes <= CACHE_ITEM_MAX_BYTES && totalBytes === cacheBytes) {
      setMediaCache(cacheKey, Buffer.concat(cacheChunks, cacheBytes), contentType)
    }
  } catch {
    if (!res.headersSent) res.status(502).send('Failed to fetch meme video.')
    else res.end()
  }
}
