export const USER_AGENT =
  'UniversalStickerExtractor/3.0 (https://github.com/s4sxam/universal-sticker-extractor)'

export async function readBoundedJson(response, maxBytes = 2 * 1024 * 1024) {
  const ct = String(response.headers.get('content-type') || '').toLowerCase()
  if (!ct.includes('application/json')) throw new Error('Expected JSON response')
  const declared = Number(response.headers.get('content-length')) || 0
  if (declared > maxBytes) throw new Error('Response exceeds size limit')
  if (!response.body) throw new Error('Empty response body')
  const chunks = []
  let total = 0
  for await (const chunk of response.body) {
    total += chunk.byteLength
    if (total > maxBytes) throw new Error('Response exceeds size limit')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks, total).toString('utf8'))
}

export function cleanText(value, maxLen = 150) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|quot|#39|#x27|#8211|#8217|lt|gt|nbsp);/gi, (m) => ({
      '&amp;': '&',
      '&quot;': '"',
      '&#8211;': '–',
      '&#8217;': "'",
      '&lt;': '<',
      '&gt;': '>',
      '&nbsp;': ' ',
    }[m.toLowerCase()] || "'"))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

export function disabledList(env = process.env) {
  return new Set(
    String(env.FEED_DISABLED_PROVIDERS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  )
}

export function isValidHttpsHost(rawUrl, allowedHost) {
  try {
    const u = new URL(rawUrl)
    return u.protocol === 'https:' && u.host === allowedHost && !u.username && !u.password && !u.hash
  } catch {
    return false
  }
}

export function stripQuery(rawUrl) {
  try {
    const u = new URL(rawUrl)
    u.search = ''
    u.hash = ''
    return u.href
  } catch {
    return ''
  }
}
