import { isIP } from 'node:net'

const ONE_MIB = 1024 * 1024
export const MAX_STICKER = ONE_MIB
export const MAX_PACK = 64 * ONE_MIB
export const MAX_UPDATE = 64 * 1024

export function noStore(res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
}

export function end(res, status) {
  if (res.destroyed || res.writableEnded) return
  res.statusCode = status
  if (status === 429) res.setHeader('Retry-After', '60')
  res.end()
}

export function clientIp(req, env) {
  // Honor a forwarding header only when the deployment controls it.
  const forwarded = env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] :
    env.TRUST_PROXY === '1' ? req.headers['x-real-ip'] : null
  return typeof forwarded === 'string' && isIP(forwarded) ? forwarded : req.socket?.remoteAddress || 'unknown'
}

// Bounded, per-process windows. Larger installations should also limit at the edge.
export function limiter(count, windowMs = 60_000, maxKeys = 4096) {
  const windows = new Map()
  return (key, now = Date.now()) => {
    for (const [id, entry] of windows) {
      if (entry.expires > now) break
      windows.delete(id)
    }
    if (!windows.has(key)) {
      if (windows.size >= maxKeys) return false
      windows.set(key, { expires: now + windowMs, remaining: count })
    }
    const entry = windows.get(key)
    if (!entry.remaining) return false
    entry.remaining--
    return true
  }
}

export async function boundedBytes(stream, limit) {
  let total = 0
  const chunks = []
  for await (const chunk of stream) {
    total += chunk.byteLength
    if (total > limit) throw new RangeError('Size limit exceeded')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, total)
}

export function telegramClient(request) {
  return {
    timeoutSeconds: 9,
    // grammY uses a signal polyfill. Node fetch requires its own AbortSignal.
    async fetch(url, { signal, ...options }) {
      const controller = new AbortController()
      const abort = () => controller.abort()
      if (signal?.aborted) abort()
      signal?.addEventListener('abort', abort, { once: true })
      try {
        return await request(url, { ...options, signal: controller.signal, duplex: 'half', redirect: 'error' })
      } finally {
        signal?.removeEventListener('abort', abort)
      }
    },
  }
}

export function stickerFormat(data, sticker) {
  if (sticker.is_video) {
    if (data.readUInt32BE(0) === 0x1a45dfa3) return 'webm'
  } else if (sticker.is_animated) {
    if (data.readUInt16BE(0) === 0x1f8b) return 'tgs'
  } else {
    if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'webp'
    if (data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png'
  }
  throw new Error('Invalid sticker data')
}

export async function downloadSticker(api, sticker, token, request, signal) {
  if (typeof sticker.file_id !== 'string' || !sticker.file_id || sticker.file_id.length > 512) {
    throw new Error('Invalid file ID')
  }
  if (sticker.file_size > MAX_STICKER) throw new RangeError('Size limit exceeded')
  const file = await api.getFile(sticker.file_id, signal)
  if (file.file_size > MAX_STICKER) throw new RangeError('Size limit exceeded')
  const path = file.file_path
  if (typeof path !== 'string' || path.length > 512 || path.split('/').some(s => !/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(s))) {
    throw new Error('Invalid Telegram file path')
  }
  const result = await request('https://api.telegram.org/file/bot' + token + '/' + path, {
    redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  })
  if (!result.ok || !result.body) throw new Error('Telegram file unavailable')
  if (Number(result.headers.get('content-length')) > MAX_STICKER) {
    await result.body.cancel()
    throw new RangeError('Size limit exceeded')
  }
  const data = await boundedBytes(result.body, MAX_STICKER)
  const ext = stickerFormat(data, sticker)
  return { data, ext }
}
