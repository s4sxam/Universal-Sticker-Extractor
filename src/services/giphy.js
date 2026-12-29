const ALLOWED_GIPHY_HOSTS = new Set([
  'media.giphy.com',
  'media0.giphy.com',
  'media1.giphy.com',
  'media2.giphy.com',
  'media3.giphy.com',
  'media4.giphy.com',
  'i.giphy.com',
])
const KINDS = new Set(['gifs', 'stickers'])

function normalizeGiphyItem(item) {
  if (!item?.id || !/^[a-zA-Z0-9_-]+$/.test(String(item.id))) return null
  const candidates = [
    item.images?.fixed_width,
    item.images?.downsized_medium,
    item.images?.fixed_height,
    item.images?.original,
  ]
  for (const img of candidates) {
    const raw = img?.webp || img?.url
    if (!raw) continue
    try {
      const parsed = new URL(raw)
      if (parsed.protocol !== 'https:' || !ALLOWED_GIPHY_HOSTS.has(parsed.host)) continue
      return {
        id: String(item.id),
        title: String(item.title || 'GIPHY').slice(0, 120),
        url: raw,
        postUrl: item.url && item.url.startsWith('https://giphy.com/') ? item.url : 'https://giphy.com/',
      }
    } catch { /* skip malformed URL */ }
  }
  return null
}

export async function giphySearch({
  key,
  kind = 'gifs',
  query = '',
  offset = 0,
  limit = 20,
  rating = 'pg-13',
  signal,
}, request = fetch) {
  if (!key || !/^[a-zA-Z0-9_-]+$/.test(key)) throw new Error('GIPHY key unavailable')
  const safeKind = KINDS.has(kind) ? kind : 'gifs'
  const q = String(query || '').trim().slice(0, 100)
  const endpoint = q ? 'search' : 'trending'
  const url = new URL(`https://api.giphy.com/v1/${safeKind}/${endpoint}`)
  const params = {
    api_key: key,
    limit: String(Math.max(1, Math.min(25, limit))),
    offset: String(Math.max(0, Math.trunc(offset))),
    rating,
  }
  if (q) params.q = q
  url.search = new URLSearchParams(params).toString()

  // Client-originated request preserving provider ordering with no local caching/proxying.
  const response = await request(url, {
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal,
  })
  if (!response.ok) throw new Error(`GIPHY HTTP ${response.status}`)
  const payload = await response.json()
  if (!Array.isArray(payload?.data)) throw new Error('Invalid GIPHY response')
  const rows = payload.data.map(normalizeGiphyItem).filter(Boolean)
  const pagination = payload.pagination || {}
  const nextOffset = (Number(pagination.offset) || offset) + rows.length
  const total = Number(pagination.total_count) || 0
  return {
    rows,
    offset,
    nextOffset,
    more: rows.length > 0 && nextOffset < total,
    kind: safeKind,
    query: q,
  }
}
