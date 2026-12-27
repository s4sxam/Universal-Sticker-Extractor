import dns from 'node:dns/promises'
import { isIP } from 'node:net'

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024 // 20 MiB
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024 // 30 MiB
export const MAX_HTML_BYTES = 512 * 1024 // 512 KiB for OpenGraph scan
export const MAX_REDIRECTS = 3
export const FETCH_TIMEOUT_MS = 12_000
export const CONNECT_TIMEOUT_MS = 5_000

const RATE_WINDOW_MS = 60_000
const RATE_MAX_PER_IP = 20
const rateBuckets = new Map()

function cleanRateBuckets(now) {
  if (rateBuckets.size < 200) return
  for (const [key, entry] of rateBuckets) {
    if (now > entry.resetAt) rateBuckets.delete(key)
  }
}

export function checkRateLimit(ip, now = Date.now()) {
  cleanRateBuckets(now)
  const key = String(ip || 'unknown').slice(0, 64)
  let entry = rateBuckets.get(key)
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + RATE_WINDOW_MS }
    rateBuckets.set(key, entry)
  }
  entry.count += 1
  return entry.count <= RATE_MAX_PER_IP
}

/**
 * Return true if an IPv4 or IPv6 literal is loopback, private, link-local,
 * carrier-grade NAT, documentation, multicast, unspecified, or IPv4-mapped private.
 */
export function isPrivateOrBlockedIp(rawIp) {
  if (typeof rawIp !== 'string') return true
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '')
  const family = isIP(ip)
  if (family === 0) return true

  if (family === 4) {
    const parts = ip.split('.').map(Number)
    if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) return true
    const [a, b, c] = parts
    if (a === 0) return true // 0.0.0.0/8
    if (a === 10) return true // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 CGNAT
    if (a === 127) return true // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
    if (a === 192 && b === 0 && c === 0) return true // 192.0.0.0/24
    if (a === 192 && b === 0 && c === 2) return true // TEST-NET-1
    if (a === 192 && b === 168) return true // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true // benchmarking
    if (a === 198 && b === 51 && c === 100) return true // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true // TEST-NET-3
    if (a >= 224) return true // multicast & reserved
    return false
  }

  // IPv6
  if (ip === '::' || ip === '::1') return true
  if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true // fe80::/10 link-local
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true // fc00::/7 ULA
  if (ip.startsWith('ff')) return true // multicast
  if (ip.startsWith('::ffff:')) {
    const tail = ip.slice(7)
    if (isIP(tail) === 4) return isPrivateOrBlockedIp(tail)
    // Hex-encoded IPv4-mapped form e.g. ::ffff:7f00:1
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail)
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16)
      const lo = parseInt(hexMatch[2], 16)
      return isPrivateOrBlockedIp(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`)
    }
    return true
  }
  return false
}

export function validateExternalUrlSyntax(rawUrl) {
  if (typeof rawUrl !== 'string') return { ok: false, error: 'Enter a valid https:// meme URL.' }
  const trimmed = rawUrl.trim()
  if (trimmed.length < 10 || trimmed.length > 2000) {
    return { ok: false, error: 'Enter a valid https:// meme URL.' }
  }
  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: 'Enter a valid https:// meme URL.' }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http:// and https:// URLs are supported.' }
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs with embedded credentials are blocked.' }
  }
  const host = parsed.hostname.toLowerCase()
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, error: 'Local or private network URLs are not allowed.' }
  }
  if (isIP(host.replace(/^\[|\]$/g, '')) !== 0 && isPrivateOrBlockedIp(host)) {
    return { ok: false, error: 'Local or private network IP addresses are not allowed.' }
  }
  if (parsed.port && !['80', '443', ''].includes(parsed.port)) {
    return { ok: false, error: 'Custom network ports are not allowed.' }
  }
  return { ok: true, url: parsed }
}

async function assertHostResolvesPublic(urlObj, resolver = dns.lookup) {
  const host = urlObj.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (isIP(host) !== 0) {
    if (isPrivateOrBlockedIp(host)) {
      throw Object.assign(new Error('Blocked private IP address.'), { status: 400 })
    }
    return
  }
  let records
  try {
    records = await Promise.race([
      resolver(host, { all: true, verbatim: true }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), CONNECT_TIMEOUT_MS)),
    ])
  } catch {
    throw Object.assign(new Error('Could not resolve that host name.'), { status: 400 })
  }
  if (!Array.isArray(records) || !records.length) {
    throw Object.assign(new Error('Host name could not be resolved.'), { status: 400 })
  }
  for (const rec of records) {
    if (isPrivateOrBlockedIp(rec.address)) {
      throw Object.assign(new Error('That URL points to a private or blocked address.'), { status: 400 })
    }
  }
}

/**
 * Inspect leading magic bytes to verify genuine image or short video media.
 */
export function sniffMediaType(bytes) {
  if (!bytes || bytes.length < 12) return null
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
      bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A) {
    let width = 0
    let height = 0
    if (bytes.length >= 24) {
      width = (bytes[16] << 24 | bytes[17] << 16 | bytes[18] << 8 | bytes[19]) >>> 0
      height = (bytes[20] << 24 | bytes[21] << 16 | bytes[22] << 8 | bytes[23]) >>> 0
    }
    return { mime: 'image/png', format: 'png', animated: false, isVideo: false, width, height }
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
    return { mime: 'image/jpeg', format: 'jpg', animated: false, isVideo: false, width: 0, height: 0 }
  }
  // GIF: GIF87a / GIF89a
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
      (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) {
    const width = bytes[6] | (bytes[7] << 8)
    const height = bytes[8] | (bytes[9] << 8)
    return { mime: 'image/gif', format: 'gif', animated: true, isVideo: false, width, height }
  }
  // WebP: RIFF....WEBP
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    let animated = false
    if (bytes.length >= 21 && bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38 && bytes[15] === 0x58) {
      animated = (bytes[20] & 0x02) !== 0
    }
    return { mime: 'image/webp', format: 'webp', animated, isVideo: false, width: 0, height: 0 }
  }
  // ISO BMFF (AVIF / MP4 / MOV)
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase()
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      return { mime: 'image/avif', format: 'avif', animated: brand === 'avis', isVideo: false, width: 0, height: 0 }
    }
    if (brand === 'qt  ') {
      return { mime: 'video/quicktime', format: 'mov', animated: true, isVideo: true, width: 0, height: 0 }
    }
    if (['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'm4v '].includes(brand)) {
      return { mime: 'video/mp4', format: 'mp4', animated: true, isVideo: true, width: 0, height: 0 }
    }
  }
  // WebM: 1A 45 DF A3
  if (bytes[0] === 0x1A && bytes[1] === 0x45 && bytes[2] === 0xDF && bytes[3] === 0xA3) {
    return { mime: 'video/webm', format: 'webm', animated: true, isVideo: true, width: 0, height: 0 }
  }
  return null
}

function extractMetaImage(html, baseUrl) {
  const patterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:image:secure_url|og:image|twitter:image|twitter:image:src)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image:secure_url|og:image|twitter:image|twitter:image:src)["']/i,
  ]
  for (const re of patterns) {
    const match = re.exec(html)
    if (match?.[1]) {
      try {
        const raw = match[1].replace(/&amp;/g, '&').trim()
        return new URL(raw, baseUrl).toString()
      } catch { /* continue */ }
    }
  }
  return null
}

async function readBoundedBytes(body, maxBytes) {
  const reader = body.getReader()
  const chunks = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        throw Object.assign(new Error('File exceeds the maximum allowed size.'), { status: 413 })
      }
      chunks.push(value)
    }
  }
  return Buffer.concat(chunks, total)
}

async function fetchWithSafeRedirects(initialUrl, { accept, fetchImpl = fetch, dnsResolver = dns.lookup, timeoutMs = FETCH_TIMEOUT_MS }) {
  let current = initialUrl
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const syntax = validateExternalUrlSyntax(current)
    if (!syntax.ok) {
      throw Object.assign(new Error(syntax.error), { status: 400 })
    }
    await assertHostResolvesPublic(syntax.url, dnsResolver)
    let res
    try {
      res = await fetchImpl(syntax.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Accept: accept || 'image/avif,image/webp,image/png,image/jpeg,image/gif,video/mp4,video/webm,text/html;q=0.7',
          'User-Agent': 'UniversalStickerExtractor/3.0',
        },
      })
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw Object.assign(new Error('The remote server took too long to respond.'), { status: 504 })
      }
      throw Object.assign(new Error('Could not reach that URL. Save the file locally and drop it into Studio.'), { status: 502 })
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location')
      await res.body?.cancel?.().catch(() => {})
      if (!location) {
        throw Object.assign(new Error('Invalid redirect from remote host.'), { status: 502 })
      }
      try {
        current = new URL(location, syntax.url).toString()
      } catch {
        throw Object.assign(new Error('Invalid redirect target URL.'), { status: 400 })
      }
      continue
    }

    return { res, finalUrl: syntax.url.toString() }
  }
  throw Object.assign(new Error('Too many redirects while fetching that URL.'), { status: 400 })
}

function tier2Rewrite(urlStr) {
  try {
    const u = new URL(urlStr)
    const host = u.hostname.toLowerCase()
    // Imgflip meme page: https://imgflip.com/i/abc123
    if ((host === 'imgflip.com' || host === 'www.imgflip.com') && u.pathname.startsWith('/i/')) {
      const id = u.pathname.split('/')[2]?.replace(/[^a-zA-Z0-9_-]/g, '')
      if (id) return `https://i.imgflip.com/${id}.jpg`
    }
    // Memegen link without extension stays valid direct image URL
    if (host === 'api.memegen.link' || host === 'memegen.link') {
      return urlStr
    }
    return null
  } catch {
    return null
  }
}

export async function resolveAndFetchMeme(rawUrl, options = {}) {
  const syntax = validateExternalUrlSyntax(rawUrl)
  if (!syntax.ok) {
    throw Object.assign(new Error(syntax.error), { status: 400 })
  }

  const candidateUrl = tier2Rewrite(syntax.url.toString()) || syntax.url.toString()
  let sourceTier = candidateUrl !== syntax.url.toString() ? 'platform' : 'direct'

  const { res, finalUrl } = await fetchWithSafeRedirects(candidateUrl, options)
  if (res.status === 403 || res.status === 401) {
    await res.body?.cancel?.().catch(() => {})
    throw Object.assign(new Error('That site blocked direct downloading. Save the image locally and drop it into Studio.'), { status: 403 })
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel?.().catch(() => {})
    throw Object.assign(new Error(`Remote server returned HTTP ${res.status}.`), { status: res.status === 404 ? 404 : 502 })
  }

  const contentType = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  const declaredLen = Number(res.headers.get('content-length')) || 0

  // If HTML page, perform Tier 3 OpenGraph extraction (bounded read)
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
    if (declaredLen > MAX_HTML_BYTES * 4) {
      await res.body.cancel().catch(() => {})
      throw Object.assign(new Error('No meme image could be extracted from that page.'), { status: 422 })
    }
    const htmlBuf = await readBoundedBytes(res.body, MAX_HTML_BYTES)
    const html = htmlBuf.toString('utf8')
    const ogUrl = extractMetaImage(html, finalUrl)
    if (!ogUrl) {
      throw Object.assign(new Error('No meme image found on that page. Try pasting a direct image link.'), { status: 422 })
    }
    const imgAttempt = await fetchWithSafeRedirects(ogUrl, {
      ...options,
      accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
    })
    if (!imgAttempt.res.ok || !imgAttempt.res.body) {
      await imgAttempt.res.body?.cancel?.().catch(() => {})
      throw Object.assign(new Error('Found a preview image on that page, but could not download it.'), { status: 502 })
    }
    const imgBuf = await readBoundedBytes(imgAttempt.res.body, MAX_IMAGE_BYTES)
    const meta = sniffMediaType(imgBuf)
    if (!meta || meta.isVideo) {
      throw Object.assign(new Error('The detected page image is not a supported format.'), { status: 415 })
    }
    return {
      buffer: imgBuf,
      ...meta,
      sourceUrl: imgAttempt.finalUrl,
      sourceTier: 'opengraph',
      size: imgBuf.byteLength,
    }
  }

  const isVideoHeader = contentType.startsWith('video/')
  const cap = isVideoHeader ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
  if (declaredLen > cap) {
    await res.body.cancel().catch(() => {})
    throw Object.assign(new Error('File exceeds the maximum allowed size.'), { status: 413 })
  }

  const buffer = await readBoundedBytes(res.body, cap)
  const meta = sniffMediaType(buffer)
  if (!meta) {
    throw Object.assign(new Error('That URL did not return a supported image or video (PNG, JPG, WebP, GIF, AVIF, MP4, WebM, MOV).'), { status: 415 })
  }
  if (meta.width > 4096 || meta.height > 4096) {
    throw Object.assign(new Error('Image dimensions exceed 4096 × 4096 px.'), { status: 413 })
  }

  return {
    buffer,
    ...meta,
    sourceUrl: finalUrl,
    sourceTier,
    size: buffer.byteLength,
  }
}

export async function handleFetchMeme(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    res.status(405).json({ error: 'Use POST with { "url": "https://..." }.' })
    return
  }

  const clientIp = req.ip || req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown'
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many URL fetches. Please wait a minute and try again.' })
    return
  }

  const rawUrl = req.body?.url
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    res.status(400).json({ error: 'Enter a valid https:// meme URL.' })
    return
  }

  try {
    const result = await resolveAndFetchMeme(rawUrl)
    res.setHeader('Content-Type', result.mime)
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Meme-Width', String(result.width || 0))
    res.setHeader('X-Meme-Height', String(result.height || 0))
    res.setHeader('X-Meme-Format', result.format)
    res.setHeader('X-Meme-Source', result.sourceTier)
    res.setHeader('X-Meme-Animated', result.animated ? '1' : '0')
    res.setHeader('X-Meme-Size', String(result.size))
    res.setHeader('Access-Control-Expose-Headers', 'X-Meme-Width, X-Meme-Height, X-Meme-Format, X-Meme-Source, X-Meme-Animated, X-Meme-Size')
    res.status(200).send(result.buffer)
  } catch (err) {
    const status = Number.isInteger(err?.status) ? err.status : 502
    res.status(status).json({ error: err?.message || 'Could not fetch meme from that URL.' })
  }
}
