import { cleanText, isValidHttpsHost, readBoundedJson, USER_AGENT } from './http.js'

const GET_MEMES_URL = 'https://api.imgflip.com/get_memes'
const SEARCH_MEMES_URL = 'https://api.imgflip.com/search_memes'

const slugify = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

export function normalizeImgflipMeme(row) {
  if (!row?.id || !/^[a-zA-Z0-9_-]{1,54}$/.test(String(row.id))) return null
  const title = cleanText(row.name, 140)
  const imageUrl = String(row.url || '')
  if (!title || !isValidHttpsHost(imageUrl, 'i.imgflip.com')) return null
  const nativeId = String(row.id)
  const slug = slugify(title)
  const postUrl = `https://imgflip.com/memetemplate/${nativeId}${slug ? '/' + slug : ''}`
  return {
    id: `imgflip-${nativeId}`,
    canonicalId: `imgflip-${nativeId}`,
    nativeId,
    provider: 'imgflip',
    mediaType: 'image',
    title,
    source: 'Imgflip',
    creatorId: 'imgflip-templates',
    imageUrl,
    postUrl,
    width: Math.max(0, Number(row.width) || 0),
    height: Math.max(0, Number(row.height) || 0),
    language: 'en',
    region: 'global',
    category: 'templates',
    tags: ['templates', 'classic'],
    state: 'approved',
    visibility: 'public',
    sourceOnly: true,
    quality: 0.78,
    permissions: {
      index: true,
      preview: true,
      rank: true,
      play: false,
      shareLink: true,
      saveReference: false,
      download: false,
      remix: false,
      cache: false,
    },
  }
}

export async function fetchImgflipMemes({ request = fetch, timeoutMs = 8000 } = {}) {
  const response = await request(GET_MEMES_URL, {
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
  })
  if (!response.ok) throw new Error(`Imgflip HTTP ${response.status}`)
  const data = await readBoundedJson(response)
  const list = data?.data?.memes
  if (!Array.isArray(list)) throw new Error('Invalid Imgflip payload')
  return list.map(normalizeImgflipMeme).filter(Boolean)
}

export async function searchImgflipMemes(query, { env = process.env, request = fetch, timeoutMs = 8000 } = {}) {
  const q = cleanText(query, 100)
  if (!q) return { items: await fetchImgflipMemes({ request, timeoutMs }), mode: 'popular' }
  const apiKey = String(env.IMGFLIP_API_KEY || '').trim()
  if (apiKey) {
    const body = new URLSearchParams({ query: q })
    const response = await request(SEARCH_MEMES_URL, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Bearer ${apiKey}`,
        'User-Agent': USER_AGENT,
      },
      body: body.toString(),
    })
    if (!response.ok) throw new Error(`Imgflip search HTTP ${response.status}`)
    const data = await readBoundedJson(response)
    const list = data?.data?.memes
    if (!Array.isArray(list)) throw new Error('Invalid Imgflip search payload')
    return { items: list.map(normalizeImgflipMeme).filter(Boolean), mode: 'api_search' }
  }
  const needle = q.toLowerCase()
  const popular = await fetchImgflipMemes({ request, timeoutMs })
  return {
    items: popular.filter((item) => item.title.toLowerCase().includes(needle)),
    mode: 'popular_filter',
  }
}
