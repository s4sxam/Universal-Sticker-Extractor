import { allowLegacyFile } from './library/policy.js'
import { createLiveLibraryHandler } from './providers/live-catalog.js'

export const listMemes = createLiveLibraryHandler('mixed')

import { isIP } from 'node:net'
const MAX_IMAGE_BYTES = (process.env.VERCEL === '1' ? 4 : 8) * 1024 * 1024
const IMAGE_CACHE_MAX_ENTRIES = process.env.VERCEL === '1' ? 24 : 180
const IMAGE_CACHE_MAX_BYTES = (process.env.VERCEL === '1' ? 8 : 40) * 1024 * 1024
const IMAGE_CACHE_TTL_MS = 30 * 60 * 1000
const ALLOWED_IMAGE_HOSTS = new Set([
  'i.imgflip.com',
  'memedesh.com',
  'indianmemetemplates.com',
  'images.teluguadda.co.in',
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

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif)$/i
const imageCache = new Map()
const inflightImages = new Map()
let imageCacheBytes = 0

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
  if (host === 'indianmemetemplates.com' && !/^\/wp-content\/uploads\/[\w-]+\.(webp|jpg)$/.test(parsed.pathname)) return null
  if (host === "memedesh.com" && !/^\/assets\/[a-f0-9]+\.jpg$/.test(parsed.pathname)) return null
  if (host === "images.teluguadda.co.in" && !parsed.pathname.startsWith("/wp-content/uploads/")) return null
  if (!isLikelyImageUrl(parsed)) return null
  return parsed
}

function isLikelyImageUrl(parsed) {
  if (parsed.hostname === 'api.memegen.link' || parsed.hostname === 'i.imgflip.com') return true
  return IMAGE_EXT_RE.test(parsed.pathname)
}

function getImageFromCache(key) {
  const entry = imageCache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    imageCacheBytes -= entry.buffer.byteLength
    imageCache.delete(key)
    return null
  }
  imageCache.delete(key)
  imageCache.set(key, entry)
  return entry
}

function setImageCache(key, buffer, contentType) {
  if (buffer.byteLength > 2 * 1024 * 1024) return
  if (imageCache.has(key)) {
    imageCacheBytes -= imageCache.get(key).buffer.byteLength
    imageCache.delete(key)
  }
  imageCache.set(key, { buffer, contentType, expiresAt: Date.now() + IMAGE_CACHE_TTL_MS })
  imageCacheBytes += buffer.byteLength
  while (imageCache.size > IMAGE_CACHE_MAX_ENTRIES || imageCacheBytes > IMAGE_CACHE_MAX_BYTES) {
    const oldest = imageCache.keys().next().value
    if (oldest === undefined) break
    imageCacheBytes -= imageCache.get(oldest).buffer.byteLength
    imageCache.delete(oldest)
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

async function fetchAndCacheImage(cacheKey) {
  if (inflightImages.has(cacheKey)) return inflightImages.get(cacheKey)
  const promise = (async () => {
    const upstream = await fetch(cacheKey, {
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers: { 'User-Agent': 'UniversalStickerExtractor/3.0' },
    })
    if (!upstream.ok || !upstream.body) {
      return { errorStatus: 502, message: 'Upstream image unavailable.' }
    }
    const rawMime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!ALLOWED_MIME_TYPES.has(rawMime)) {
      await upstream.body.cancel().catch(() => {})
      return { errorStatus: 415, message: 'Unsupported image content type.' }
    }
    const declaredLen = Number(upstream.headers.get('content-length')) || 0
    if (declaredLen > MAX_IMAGE_BYTES) {
      await upstream.body.cancel().catch(() => {})
      return { errorStatus: 413, message: 'Image exceeds size limit.' }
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
          return { errorStatus: 413, message: 'Image exceeds size limit.' }
        }
        chunks.push(value)
      }
    }

    const buffer = Buffer.concat(chunks, totalBytes)
    const contentType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime
    setImageCache(cacheKey, buffer, contentType)
    return { buffer, contentType }
  })()

  inflightImages.set(cacheKey, promise)
  try {
    return await promise
  } finally {
    inflightImages.delete(cacheKey)
  }
}

export async function proxyMemeImage(req, res) {
  if (!allowRead(req, res)) return
  if (!allowLegacyFile()) return res.status(400).send('Media unavailable. Use a current catalog item.')
  const safeUrl = isSafeMemeImageUrl(getQueryParam(req, 'url'))
  if (!safeUrl) {
    res.status(400).send('Invalid or disallowed meme image URL.')
    return
  }
  const cacheKey = safeUrl.toString()
  const cached = getImageFromCache(cacheKey)
  if (cached) {
    res.setHeader('Content-Type', cached.contentType)
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.send(cached.buffer)
    return
  }
  try {
    const result = await fetchAndCacheImage(cacheKey)
    if (result.errorStatus) {
      res.status(result.errorStatus).send(result.message)
      return
    }
    res.setHeader('Content-Type', result.contentType)
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.send(result.buffer)
  } catch {
    res.status(502).send('Failed to fetch meme image.')
  }
}
