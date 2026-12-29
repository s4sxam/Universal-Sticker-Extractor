import { cleanText, isValidHttpsHost, readBoundedJson, USER_AGENT } from './http.js'

const TEMPLATES_URL = 'https://api.memegen.link/templates/'

export function normalizeMemegenTemplate(row) {
  if (!row?.id || !/^[a-zA-Z0-9_-]{1,54}$/.test(String(row.id))) return null
  const nativeId = String(row.id)
  const title = cleanText(row.name, 140)
  const imageUrl = String(row.blank || '')
  if (!title || !isValidHttpsHost(imageUrl, 'api.memegen.link')) return null
  const pathname = new URL(imageUrl).pathname
  const validBlank = new RegExp(`^/images/${nativeId}(?:/|\\.(?:png|jpe?g|webp|gif)$)`, 'i')
  if (!validBlank.test(pathname)) return null
  const keywords = Array.isArray(row.keywords)
    ? row.keywords.map((k) => cleanText(k, 32).toLowerCase()).filter(Boolean).slice(0, 5)
    : []
  const tags = [...new Set(['templates', 'classic', ...keywords])].slice(0, 8)
  return {
    id: `memegen-${nativeId}`,
    canonicalId: `memegen-${nativeId}`,
    nativeId,
    provider: 'memegen',
    mediaType: 'image',
    title,
    source: 'Memegen',
    creatorId: 'memegen-templates',
    imageUrl,
    postUrl: `https://api.memegen.link/templates/${nativeId}`,
    aliases: keywords,
    language: 'en',
    region: 'global',
    category: 'templates',
    tags,
    state: 'approved',
    visibility: 'public',
    sourceOnly: true,
    quality: 0.74,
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

export async function fetchMemegenTemplates({ request = fetch, timeoutMs = 8000 } = {}) {
  const response = await request(TEMPLATES_URL, {
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
  })
  if (!response.ok) throw new Error(`Memegen HTTP ${response.status}`)
  const data = await readBoundedJson(response)
  if (!Array.isArray(data)) throw new Error('Invalid Memegen payload')
  return data.map(normalizeMemegenTemplate).filter(Boolean)
}
