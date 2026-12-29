import { cleanText, isValidHttpsHost, readBoundedJson, stripQuery, USER_AGENT } from './http.js'

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php'
const REUSABLE_LICENSE_RE = /^(?:CC0(?:\s+1\.0)?|Public domain|PD\b|CC BY(?:-SA)?\s+[1-4](?:\.\d)?)/i

function detectMediaType(mime = '') {
  const m = mime.toLowerCase()
  if (m.startsWith('image/') && !m.includes('svg')) return 'image'
  if (m.startsWith('video/')) return 'video'
  if (m.startsWith('audio/')) return 'audio'
  if (m === 'application/ogg') return 'audio'
  return ''
}

function cleanFileTitle(rawTitle) {
  return cleanText(
    String(rawTitle || '')
      .replace(/^File:/i, '')
      .replace(/\.(?:jpe?g|png|webp|gif|webm|ogv|ogg|oga|wav|mp3|m4a|flac)$/i, '')
      .replace(/[_-]+/g, ' '),
    140,
  )
}

export function normalizeCommonsPage(page, preferredType = '') {
  const ii = page?.imageinfo?.[0]
  if (!page?.pageid || !ii?.url) return null
  const mime = String(ii.mime || '').toLowerCase()
  let mediaType = detectMediaType(mime)
  if (mime === 'application/ogg' && /\.(ogv|webm)$/i.test(String(page.title || ''))) mediaType = 'video'
  if (!mediaType) return null
  if (preferredType && mediaType !== preferredType) return null

  const license = cleanText(ii.extmetadata?.LicenseShortName?.value || '', 60)
  if (!REUSABLE_LICENSE_RE.test(license)) return null

  const size = Number(ii.size) || 0
  if (mediaType === 'audio' && size > 6 * 1024 * 1024) return null
  if (mediaType === 'video' && size > 18 * 1024 * 1024) return null
  if (mediaType === 'image' && size > 12 * 1024 * 1024) return null

  const rawFileUrl = stripQuery(ii.url)
  if (!isValidHttpsHost(rawFileUrl, 'upload.wikimedia.org')) return null

  const thumbUrl = ii.thumburl ? stripQuery(ii.thumburl) : ''
  const safeThumb = thumbUrl && (isValidHttpsHost(thumbUrl, 'upload.wikimedia.org') || isValidHttpsHost(thumbUrl, 'thumb.wikimedia.org'))
    ? thumbUrl
    : ''

  const author = cleanText(ii.extmetadata?.Artist?.value || 'Wikimedia Contributor', 70) || 'Wikimedia Contributor'
  const title = cleanFileTitle(page.title)
  if (!title) return null
  const nativeId = String(page.pageid)
  const sourceUrl = `https://commons.wikimedia.org/?curid=${encodeURIComponent(nativeId)}`
  const description = cleanText(ii.extmetadata?.ImageDescription?.value || '', 180)
  const duration = Number(ii.duration) > 0 ? Math.round(Number(ii.duration) * 10) / 10 : undefined

  const base = {
    id: `wm-${nativeId}`,
    canonicalId: `wm-${nativeId}`,
    nativeId,
    provider: 'wikimedia',
    mediaType,
    title,
    source: `Wikimedia · ${author}`,
    author,
    license,
    postUrl: sourceUrl,
    creatorId: `wikimedia-${author.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
    language: 'und',
    region: 'global',
    category: mediaType === 'audio' ? 'reaction' : mediaType === 'video' ? 'reactions' : 'templates',
    tags: ['wikimedia', mediaType === 'audio' ? 'sfx' : mediaType, /^CC0|Public domain/i.test(license) ? 'cc0' : 'cc-by'],
    aliases: description ? [description] : undefined,
    state: 'approved',
    visibility: 'public',
    sourceOnly: true,
    quality: 0.7,
    permissions: {
      index: true,
      preview: true,
      rank: true,
      play: mediaType !== 'image',
      shareLink: true,
      saveReference: false,
      download: false,
      remix: false,
      cache: false,
    },
  }

  if (mediaType === 'audio') {
    return { ...base, audioUrl: rawFileUrl, format: rawFileUrl.split('.').pop()?.toLowerCase() || 'ogg', ...(duration ? { duration } : {}) }
  }
  if (mediaType === 'video') {
    return { ...base, videoUrl: rawFileUrl, imageUrl: safeThumb || '', width: Number(ii.width) || 0, height: Number(ii.height) || 0, ...(duration ? { duration } : {}) }
  }
  return { ...base, imageUrl: safeThumb || rawFileUrl, width: Number(ii.width) || 0, height: Number(ii.height) || 0 }
}

export async function searchWikimediaCommons({
  query = '',
  type = 'image',
  limit = 16,
  offset = 0,
  request = fetch,
  timeoutMs = 8000,
} = {}) {
  const safeType = ['image', 'video', 'audio'].includes(type) ? type : 'image'
  const q = cleanText(query, 100)
  const fileFilter = safeType === 'audio' ? 'filetype:audio' : safeType === 'video' ? 'filetype:video' : 'filetype:bitmap'
  const srsearch = q ? `${q} ${fileFilter}` : (safeType === 'audio' ? 'applause OR bell' : safeType === 'video' ? 'cat OR dog' : 'cartoon OR comic')
  const url = new URL(COMMONS_API)
  url.search = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: srsearch,
    gsrlimit: String(Math.max(1, Math.min(30, limit))),
    gsroffset: String(Math.max(0, Math.trunc(offset))),
    prop: 'imageinfo',
    iiprop: 'url|mime|size|extmetadata',
    iiurlwidth: '640',
    format: 'json',
  }).toString()

  const response = await request(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
  })
  if (!response.ok) throw new Error(`Wikimedia Commons HTTP ${response.status}`)
  const data = await readBoundedJson(response)
  const pages = Object.values(data?.query?.pages || {})
  const items = pages
    .map((p) => normalizeCommonsPage(p, safeType))
    .filter(Boolean)
  const nextOffset = data?.continue?.gsroffset ?? null
  return { items, nextOffset, hasMore: nextOffset !== null }
}
