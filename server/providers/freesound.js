import { cleanText, isValidHttpsHost, readBoundedJson, USER_AGENT } from './http.js'

const SEARCH_URL = 'https://freesound.org/apiv2/search/'
const CC0_RE = /^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/

export function normalizeFreesoundRow(row) {
  const nativeId = String(row?.id || '')
  if (!/^[0-9]{1,20}$/.test(nativeId)) return null
  const preview = row?.previews?.['preview-hq-mp3'] || row?.previews?.['preview-lq-mp3'] || ''
  if (!isValidHttpsHost(preview, 'cdn.freesound.org')) return null
  if (!new URL(preview).pathname.startsWith('/previews/')) return null
  if (!isValidHttpsHost(row?.url || '', 'freesound.org')) return null
  if (!CC0_RE.test(String(row?.license || ''))) return null
  const duration = Number(row?.duration)
  if (!(duration >= 0.2 && duration <= 8)) return null
  const title = cleanText(row?.name, 140)
  const author = cleanText(row?.username, 70)
  if (!title || !author) return null
  const tags = Array.isArray(row?.tags)
    ? row.tags.map((t) => cleanText(t, 32).toLowerCase()).filter(Boolean).slice(0, 8)
    : []
  return {
    id: `freesound-${nativeId}`,
    canonicalId: `freesound-${nativeId}`,
    nativeId,
    provider: 'freesound',
    mediaType: 'audio',
    title,
    author,
    source: `Freesound · ${author}`,
    creatorId: `freesound-${author.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    license: row.license,
    audioUrl: preview,
    postUrl: row.url,
    duration: Math.round(duration * 100) / 100,
    format: 'mp3',
    tags,
    category: 'reaction',
    language: 'und',
    region: 'global',
    state: 'approved',
    visibility: 'public',
    sourceOnly: true,
    quality: 0.78,
    permissions: {
      index: true,
      preview: true,
      rank: true,
      play: true,
      shareLink: true,
      saveReference: false,
      download: false,
      remix: false,
      cache: false,
    },
  }
}

export async function searchFreesound({
  query = 'crowd gasp',
  page = 1,
  pageSize = 20,
  env = process.env,
  request = fetch,
  timeoutMs = 8000,
} = {}) {
  const token = String(env.FREESOUND_API_KEY || '').trim()
  if (!token) return { configured: false, items: [], hasMore: false, page: 1 }
  const q = cleanText(query, 100) || 'crowd gasp'
  const safePage = Math.max(1, Math.min(20, Math.trunc(Number(page) || 1)))
  const safeSize = Math.max(1, Math.min(30, Math.trunc(Number(pageSize) || 20)))

  const url = new URL(SEARCH_URL)
  url.search = new URLSearchParams({
    query: q,
    filter: 'duration:[0.2 TO 8] license:"Creative Commons 0"',
    fields: 'id,name,username,license,url,duration,previews,tags',
    page: String(safePage),
    page_size: String(safeSize),
  }).toString()

  const response = await request(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Accept: 'application/json',
      Authorization: `Token ${token}`,
      'User-Agent': USER_AGENT,
    },
  })
  if (!response.ok) throw new Error(`Freesound HTTP ${response.status}`)
  const data = await readBoundedJson(response)
  const results = Array.isArray(data?.results) ? data.results : []
  const items = results.map(normalizeFreesoundRow).filter(Boolean)
  return {
    configured: true,
    items,
    page: safePage,
    count: Number(data?.count) || items.length,
    hasMore: Boolean(data?.next),
  }
}
