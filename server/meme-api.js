import { isIP } from 'node:net'
import { CURATED_MEME_CATALOG } from './meme-catalog.js'
import { computeRegionWeights, interleaveByRegion } from '../src/services/regionMix.js'
import { searchMemes } from '../src/services/memeSearch.js'
import { dedupeByDHash } from '../src/services/dhash.js'
import { scoreMemeCandidate, mmrRerank } from '../src/services/tasteProfile.js'

const MAX_IMAGE_BYTES = (process.env.VERCEL === '1' ? 4 : 8) * 1024 * 1024
const CACHE_TTL_MS = 10 * 60 * 1000
const CATEGORY_REFRESH_COOLDOWN_MS = 15 * 1000
const RANKED_CACHE_TTL_MS = 60 * 1000
const RANKED_CACHE_MAX = 80
const IMAGE_CACHE_MAX_ENTRIES = process.env.VERCEL === '1' ? 24 : 180
const IMAGE_CACHE_MAX_BYTES = (process.env.VERCEL === '1' ? 8 : 40) * 1024 * 1024
const IMAGE_CACHE_TTL_MS = 30 * 60 * 1000
const UPSTREAM_TIMEOUT_MS = 4500

const ALLOWED_IMAGE_HOSTS = new Set([
  'i.imgflip.com',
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
const SPAM_TITLE_RE = /\b(telegram\s*@|t\.me\/|onlyfans|crypto\s*airdrop|join\s+my\s+(server|channel|group)|dm\s+for\s+promo|link\s+in\s+bio)\b/i

const STRICT_CATEGORIES = new Set([
  'trending',
  'templates',
  'bollywood',
  'cricket',
  'anime',
  'coding',
  'wholesome',
])

/**
 * Multi-subreddit live meme feed registry mapped strictly to real categories.
 * Every source is free, requires no API key, filters NSFW/spoiler posts, and
 * serves images exclusively from allowlisted HTTPS CDN hosts via /api/meme-image.
 */
const REDDIT_CATEGORY_FEEDS = {
  trending: [
    { sub: 'memes', count: 40, region: 'global', language: 'en', tags: ['trending', 'meme'] },
    { sub: 'dankmemes', count: 40, region: 'global', language: 'en', tags: ['trending', 'dank'] },
    { sub: 'me_irl', count: 35, region: 'global', language: 'en', tags: ['trending', 'relatable'] },
    { sub: 'meirl', count: 35, region: 'global', language: 'en', tags: ['trending', 'relatable'] },
    { sub: 'FunnyMemes', count: 30, region: 'global', language: 'en', tags: ['trending', 'funny'] },
    { sub: 'antimeme', count: 35, region: 'global', language: 'en', tags: ['trending', 'antimeme'] },
    { sub: 'starterpacks', count: 40, region: 'global', language: 'en', tags: ['trending', 'starterpack'] },
    { sub: 'memes_of_the_dank', count: 30, region: 'global', language: 'en', tags: ['trending', 'dank'] },
    { sub: 'AdviceAnimals', count: 25, region: 'global', language: 'en', tags: ['trending', 'classic'] },
    { sub: 'terriblefacebookmemes', count: 25, region: 'global', language: 'en', tags: ['trending', 'funny'] },
  ],
  bollywood: [
    { sub: 'BollywoodMemes', count: 40, region: 'in', language: 'hi', tags: ['bollywood', 'hindi', 'desi'] },
    { sub: 'TMKOC', count: 35, region: 'in', language: 'hi', tags: ['bollywood', 'tmkoc', 'hindi', 'desi'] },
    { sub: 'desimemes', count: 35, region: 'in', language: 'hi', tags: ['bollywood', 'desi', 'hindi'] },
    { sub: 'IndianMeyMeys', count: 35, region: 'in', language: 'hi', tags: ['bollywood', 'indian', 'desi'] },
    { sub: 'indiameme', count: 30, region: 'in', language: 'hi', tags: ['bollywood', 'indian', 'desi'] },
    { sub: 'pj_explained', count: 30, region: 'in', language: 'hi', tags: ['bollywood', 'movies', 'desi'] },
    { sub: 'BollywoodRealism', count: 25, region: 'in', language: 'hi', tags: ['bollywood', 'movies'] },
    { sub: 'SaimanSays', count: 25, region: 'in', language: 'hi', tags: ['bollywood', 'indian', 'desi'] },
  ],
  cricket: [
    { sub: 'CricketShitpost', count: 40, region: 'in', language: 'cricket', tags: ['cricket', 'ipl', 'sports'] },
    { sub: 'ipl', count: 35, region: 'in', language: 'cricket', tags: ['cricket', 'ipl'] },
    { sub: 'RCB', count: 25, region: 'in', language: 'cricket', tags: ['cricket', 'ipl', 'rcb'] },
    { sub: 'csk', count: 25, region: 'in', language: 'cricket', tags: ['cricket', 'ipl', 'csk'] },
    { sub: 'MumbaiIndians', count: 25, region: 'in', language: 'cricket', tags: ['cricket', 'ipl', 'mi'] },
    { sub: 'KolkataKnightRiders', count: 20, region: 'in', language: 'cricket', tags: ['cricket', 'ipl', 'kkr'] },
    { sub: 'SunrisersHyderabad', count: 20, region: 'in', language: 'cricket', tags: ['cricket', 'ipl', 'srh'] },
    { sub: 'CricketBuddies', count: 20, region: 'in', language: 'cricket', tags: ['cricket', 'sports'] },
    { sub: 'CricketAus', count: 20, region: 'in', language: 'cricket', tags: ['cricket', 'sports'] },
    { sub: 'cricketmemes', count: 20, region: 'in', language: 'cricket', tags: ['cricket', 'sports'] },
  ],
  anime: [
    { sub: 'Animemes', count: 40, region: 'jp', language: 'ja', tags: ['anime', 'manga'] },
    { sub: 'animememes', count: 40, region: 'jp', language: 'ja', tags: ['anime', 'weeb'] },
    { sub: 'goodanimemes', count: 40, region: 'jp', language: 'ja', tags: ['anime', 'weeb'] },
    { sub: 'MemePiece', count: 35, region: 'jp', language: 'ja', tags: ['anime', 'onepiece'] },
    { sub: 'anime_irl', count: 35, region: 'jp', language: 'ja', tags: ['anime', 'relatable'] },
    { sub: 'Jujutsufolk', count: 30, region: 'jp', language: 'ja', tags: ['anime', 'jjk'] },
    { sub: 'ShitPostCrusaders', count: 30, region: 'jp', language: 'ja', tags: ['anime', 'jojo'] },
    { sub: 'animenocontext', count: 30, region: 'jp', language: 'ja', tags: ['anime', 'manga'] },
    { sub: 'NarutoMemes', count: 25, region: 'jp', language: 'ja', tags: ['anime', 'naruto'] },
  ],
  coding: [
    { sub: 'ProgrammerHumor', count: 40, region: 'global', language: 'en', tags: ['coding', 'programming', 'dev'] },
    { sub: 'programmingmemes', count: 40, region: 'global', language: 'en', tags: ['coding', 'programming'] },
    { sub: 'codingmemes', count: 40, region: 'global', language: 'en', tags: ['coding', 'dev'] },
    { sub: 'techhumor', count: 40, region: 'global', language: 'en', tags: ['coding', 'tech'] },
    { sub: 'linuxmemes', count: 40, region: 'global', language: 'en', tags: ['coding', 'linux'] },
  ],
  wholesome: [
    { sub: 'wholesomememes', count: 40, region: 'global', language: 'en', tags: ['wholesome', 'positive'] },
    { sub: 'wholesomegreentext', count: 40, region: 'global', language: 'en', tags: ['wholesome', 'story'] },
    { sub: 'Catmemes', count: 35, region: 'global', language: 'en', tags: ['wholesome', 'cat', 'pets'] },
    { sub: 'animalmemes', count: 35, region: 'global', language: 'en', tags: ['wholesome', 'animals'] },
    { sub: 'MEOW_IRL', count: 25, region: 'global', language: 'en', tags: ['wholesome', 'cat'] },
  ],
  templates: [
    { sub: 'MemeTemplatesOfficial', count: 30, region: 'global', language: 'en', tags: ['templates', 'blank'] },
  ],
}

const GENERIC_TITLES = new Set([
  'meirl', 'me_irl', 'anime_irl', 'animeirl', 'meow_irl', 'title', 'meme', 'real', 'true', 'relatable', 'mood',
])

function normalizeUrlKey(rawUrl) {
  const s = String(rawUrl || '').toLowerCase()
  const q = s.indexOf('?')
  return q > 0 ? s.slice(0, q) : s
}

function normalizeTitleKey(rawTitle) {
  const cleaned = String(rawTitle || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (cleaned.length < 14 || GENERIC_TITLES.has(cleaned.replace(/\s+/g, ''))) return ''
  return cleaned
}

function enrichCurated() {
  const now = Date.now()
  return CURATED_MEME_CATALOG
    .filter(entry => !entry.unverifiedMedia)
    .map(entry => ({
      ...entry,
      proxyUrl: toProxyUrl(entry.imageUrl),
      aspectRatio: entry.width && entry.height ? Number((entry.width / entry.height).toFixed(3)) : 1,
      createdAtMs: now - 36 * 3_600_000,
    }))
}

let memeCache = {
  items: [],
  version: 0,
  expiresAt: 0,
  hasExternal: false,
}
const categoryMeta = new Map()
const categoryRefreshPromises = new Map()
let refreshPromise = null
const rankedCache = new Map()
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
  return parsed
}

function isLikelyImageUrl(parsed) {
  if (parsed.hostname === 'api.memegen.link' || parsed.hostname === 'i.imgflip.com') return true
  return IMAGE_EXT_RE.test(parsed.pathname)
}

function toProxyUrl(rawUrl) {
  return '/api/meme-image?url=' + encodeURIComponent(rawUrl)
}

function redditFeedPreview(imageUrl, previews) {
  if (!Array.isArray(previews) || !previews.length) return undefined
  const valid = []
  for (const url of previews) {
    const parsed = isSafeMemeImageUrl(url)
    if (parsed && parsed.hostname === 'preview.redd.it') {
      valid.push({ raw: url, width: Number(parsed.searchParams.get('width')) || 0 })
    }
  }
  if (!valid.length) return undefined
  // Prefer crisp 640px WebP thumbnails (typically 10x smaller than raw i.redd.it PNGs)
  const preferred =
    valid.find(v => v.width === 640) ||
    valid.find(v => v.width >= 480 && v.width <= 960) ||
    valid[valid.length - 1]
  return toProxyUrl(preferred.raw)
}

async function fetchJsonWithTimeout(url, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: 'application/json', 'User-Agent': 'UniversalStickerExtractor/3.0' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

function getRankedFromCache(key) {
  const entry = rankedCache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    rankedCache.delete(key)
    return null
  }
  rankedCache.delete(key)
  rankedCache.set(key, entry)
  return entry.value
}

function setRankedCache(key, value) {
  if (rankedCache.has(key)) rankedCache.delete(key)
  rankedCache.set(key, { value, expiresAt: Date.now() + RANKED_CACHE_TTL_MS })
  while (rankedCache.size > RANKED_CACHE_MAX) {
    const oldest = rankedCache.keys().next().value
    rankedCache.delete(oldest)
  }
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

function mapRedditPost(raw, category, feed, idx) {
  if (!raw || raw.nsfw || raw.spoiler || raw.stickied) return null
  const safe = isSafeMemeImageUrl(raw.url)
  if (!safe || !isLikelyImageUrl(safe)) return null
  const title = String(raw.title || '').trim().slice(0, 110)
  if (!title || SPAM_TITLE_RE.test(title)) return null
  const subName = String(raw.subreddit || feed.sub).trim()
  const rawKey = String(raw.postLink || safe.pathname).replace(/[^a-zA-Z0-9_-]/g, '').slice(-22)
  return {
    id: `${category.slice(0, 4)}_${subName.toLowerCase().slice(0, 6)}_${rawKey}`,
    title,
    category,
    region: feed.region,
    language: feed.language,
    source: 'r/' + subName,
    author: String(raw.author || subName).slice(0, 40),
    imageUrl: safe.toString(),
    proxyUrl: toProxyUrl(safe.toString()),
    previewProxyUrl: redditFeedPreview(safe, raw.preview),
    width: 0,
    height: 0,
    aspectRatio: 1,
    likes: Math.max(0, Number(raw.ups) || 0),
    tags: [...feed.tags],
    createdAtMs: Date.now() - (idx + 1) * 900_000,
  }
}

async function fetchRedditCategory(category) {
  const feeds = REDDIT_CATEGORY_FEEDS[category] || []
  if (!feeds.length) return []
  const settled = await Promise.allSettled(
    feeds.map(feed =>
      fetchJsonWithTimeout(`https://meme-api.com/gimme/${encodeURIComponent(feed.sub)}/${feed.count}`)
        .then(data => ({ feed, memes: Array.isArray(data?.memes) ? data.memes : [] }))
    )
  )
  const out = []
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue
    const { feed, memes } = res.value
    for (let i = 0; i < memes.length; i++) {
      const item = mapRedditPost(memes[i], category, feed, i)
      if (item) out.push(item)
    }
  }
  return out
}

async function fetchTemplateApis() {
  const [imgflipRes, memegenRes] = await Promise.allSettled([
    fetchJsonWithTimeout('https://api.imgflip.com/get_memes'),
    fetchJsonWithTimeout('https://api.memegen.link/templates/'),
  ])
  const out = []

  if (imgflipRes.status === 'fulfilled') {
    const list = imgflipRes.value?.data?.memes || []
    for (const raw of list.slice(0, 100)) {
      const safe = isSafeMemeImageUrl(raw.url)
      if (!safe) continue
      const w = Number(raw.width) || 0
      const h = Number(raw.height) || 0
      const title = String(raw.name || 'Meme template').trim().slice(0, 90)
      out.push({
        id: 'imgf_' + String(raw.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24),
        title,
        category: 'templates',
        region: 'global',
        language: 'en',
        source: 'Imgflip Top 100',
        author: 'Imgflip Classics',
        imageUrl: safe.toString(),
        proxyUrl: toProxyUrl(safe.toString()),
        width: w,
        height: h,
        aspectRatio: w && h ? Number((w / h).toFixed(3)) : 1,
        likes: Math.max(100, Number(raw.captions) || 0),
        tags: ['templates', 'classic'],
        createdAtMs: Date.now() - 48 * 3_600_000,
      })
    }
  }

  if (memegenRes.status === 'fulfilled' && Array.isArray(memegenRes.value)) {
    for (const raw of memegenRes.value.slice(0, 90)) {
      const safe = isSafeMemeImageUrl(raw.blank)
      if (!safe) continue
      const title = String(raw.name || 'Template').trim().slice(0, 90)
      out.push({
        id: 'mgen_' + String(raw.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24),
        title,
        category: 'templates',
        region: 'global',
        language: 'en',
        source: 'Memegen Library',
        author: 'Memegen',
        imageUrl: safe.toString(),
        proxyUrl: toProxyUrl(safe.toString()),
        width: 0,
        height: 0,
        aspectRatio: 1,
        likes: 400,
        tags: ['templates', 'blank'],
        createdAtMs: Date.now() - 60 * 3_600_000,
      })
    }
  }

  return out
}

function mergeItemsIntoCache(freshItems, categoryScope = null) {
  const base = memeCache.items.length ? memeCache.items : enrichCurated()
  const byId = new Map()
  const seenUrls = new Set()
  const seenTitles = new Set()

  const addIfUnique = (item) => {
    if (!item || byId.has(item.id)) return
    const urlKey = normalizeUrlKey(item.imageUrl)
    if (urlKey && seenUrls.has(urlKey)) return
    const titleKey = normalizeTitleKey(item.title)
    if (titleKey && seenTitles.has(titleKey)) return
    byId.set(item.id, item)
    if (urlKey) seenUrls.add(urlKey)
    if (titleKey) seenTitles.add(titleKey)
  }

  // Keep existing curated & previously loaded items, plus append brand-new uniques
  for (const item of freshItems) addIfUnique(item)
  for (const item of base) addIfUnique(item)

  const merged = [...byId.values()]
  // Generous cap so scrolling sessions never evict unseen memes prematurely
  const capped = merged.length > 2200 ? merged.slice(0, 2200) : merged

  const now = Date.now()
  if (categoryScope) {
    categoryMeta.set(categoryScope, { fetchedAt: now })
  }

  const hasExternal = capped.some(i => !String(i.id || '').startsWith('tpl_'))
  memeCache = {
    items: capped,
    version: memeCache.version + 1,
    expiresAt: now + CACHE_TTL_MS,
    hasExternal,
  }
  rankedCache.clear()
  return capped
}

let endlessRotateIdx = 0
async function refillEndlessPool(category) {
  if (STRICT_CATEGORIES.has(category)) {
    return refreshCategoryMemes(category, { force: true })
  }
  // For 'all', pull fresh randomized batches from 2 rotated live categories at a time
  const liveCats = ['trending', 'bollywood', 'cricket', 'anime', 'coding', 'wholesome']
  const picks = [
    liveCats[endlessRotateIdx % liveCats.length],
    liveCats[(endlessRotateIdx + 1) % liveCats.length],
  ]
  endlessRotateIdx = (endlessRotateIdx + 2) % liveCats.length
  const results = await Promise.all(picks.map(cat => fetchRedditCategory(cat)))
  const fresh = results.flat()
  if (fresh.length > 0) {
    return mergeItemsIntoCache(fresh, null)
  }
  return memeCache.items
}

async function refreshCategoryMemes(category, { force = false } = {}) {
  if (!STRICT_CATEGORIES.has(category)) return memeCache.items
  const meta = categoryMeta.get(category)
  if (!force && meta && Date.now() - meta.fetchedAt < CATEGORY_REFRESH_COOLDOWN_MS) {
    return memeCache.items
  }
  if (categoryRefreshPromises.has(category)) {
    return categoryRefreshPromises.get(category)
  }

  const promise = (async () => {
    const tasks = [fetchRedditCategory(category)]
    if (category === 'templates') tasks.push(fetchTemplateApis())
    const results = await Promise.all(tasks)
    const fresh = results.flat()
    if (fresh.length > 0) {
      return mergeItemsIntoCache(fresh, category)
    }
    categoryMeta.set(category, { fetchedAt: Date.now() })
    return memeCache.items
  })()

  categoryRefreshPromises.set(category, promise)
  try {
    return await promise
  } finally {
    categoryRefreshPromises.delete(category)
  }
}

async function refreshExternalMemes() {
  if (refreshPromise) return refreshPromise
  refreshPromise = (async () => {
    const categories = [...STRICT_CATEGORIES]
    const [templateApiItems, ...redditBatches] = await Promise.all([
      fetchTemplateApis(),
      ...categories.map(cat => fetchRedditCategory(cat)),
    ])

    const collected = [...enrichCurated()]
    const seenIds = new Set(collected.map(i => i.id))
    const seenUrls = new Set(collected.map(i => String(i.imageUrl || '').toLowerCase()))

    const pushItem = (item) => {
      if (!item || seenIds.has(item.id)) return
      const urlKey = String(item.imageUrl || '').toLowerCase()
      if (urlKey && seenUrls.has(urlKey)) return
      seenIds.add(item.id)
      if (urlKey) seenUrls.add(urlKey)
      collected.push(item)
    }

    // Interleave fresh reddit batches & templates so every category is rich
    for (const batch of redditBatches) {
      for (const item of batch) pushItem(item)
    }
    for (const item of templateApiItems) {
      pushItem(item)
    }

    const now = Date.now()
    for (const cat of categories) {
      categoryMeta.set(cat, { fetchedAt: now })
    }

    const hasExternal = collected.some(i => !String(i.id || '').startsWith('tpl_'))
    memeCache = {
      items: collected,
      version: memeCache.version + 1,
      expiresAt: now + CACHE_TTL_MS,
      hasExternal,
    }
    rankedCache.clear()
    return memeCache.items
  })()
  try {
    return await refreshPromise
  } finally {
    refreshPromise = null
  }
}

export function warmMemeCache() {
  if (!memeCache.items.length) {
    memeCache = {
      items: enrichCurated(),
      version: 0,
      expiresAt: 0,
      hasExternal: false,
    }
  }
  refreshExternalMemes().catch(() => {})
}

function countCategoryItems(items, category) {
  if (category === 'all') return items.length
  return items.filter(item => item.category === category).length
}

async function loadMemesForRequest(category, forceRefresh = false) {
  if (!memeCache.items.length) {
    memeCache = {
      items: enrichCurated(),
      version: 0,
      expiresAt: 0,
      hasExternal: false,
    }
  }

  if (forceRefresh) {
    if (STRICT_CATEGORIES.has(category)) {
      await refreshCategoryMemes(category, { force: true })
    } else {
      await refreshExternalMemes()
    }
    return memeCache.items
  }

  const now = Date.now()
  if (STRICT_CATEGORIES.has(category)) {
    const count = countCategoryItems(memeCache.items, category)
    const meta = categoryMeta.get(category)
    const isStale = !meta || now - meta.fetchedAt > CACHE_TTL_MS
    if (count === 0) {
      // Nothing cached yet for this category: wait once for real live memes
      await refreshCategoryMemes(category, { force: true })
      return memeCache.items
    }
    if (count < 12 || isStale) {
      // Serve cached items immediately and top up in the background
      refreshCategoryMemes(category).catch(() => {})
    }
    return memeCache.items
  }

  if (now >= memeCache.expiresAt) {
    if (!memeCache.hasExternal) {
      refreshExternalMemes().catch(() => {})
    } else {
      refreshExternalMemes().catch(() => {})
    }
  }
  return memeCache.items
}

function dedupeByImageUrl(items) {
  const seenUrls = new Set()
  const seenTitles = new Set()
  const out = []
  for (const item of items) {
    const urlKey = normalizeUrlKey(item.imageUrl)
    if (urlKey && seenUrls.has(urlKey)) continue
    const titleKey = normalizeTitleKey(item.title)
    if (titleKey && seenTitles.has(titleKey)) continue
    if (urlKey) seenUrls.add(urlKey)
    if (titleKey) seenTitles.add(titleKey)
    out.push(item)
  }
  return out
}

function allowReadOrFeed(req, res) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'POST') return true
  res.setHeader('Allow', 'GET, HEAD, POST')
  res.status(405).end()
  return false
}

function allowRead(req, res) {
  if (req.method === 'GET' || req.method === 'HEAD') return true
  res.setHeader('Allow', 'GET, HEAD')
  res.status(405).end()
  return false
}

function getParam(req, key) {
  if (req.body && typeof req.body === 'object' && typeof req.body[key] === 'string') return req.body[key]
  if (req.query && typeof req.query[key] === 'string') return req.query[key]
  try {
    return new URL(req.url || '/', 'http://localhost').searchParams.get(key) || ''
  } catch {
    return ''
  }
}

function getQueryParam(req, key) {
  if (req.query && typeof req.query[key] === 'string') return req.query[key]
  try {
    return new URL(req.url || '/', 'http://localhost').searchParams.get(key) || ''
  } catch {
    return ''
  }
}

function bucketKeyForItem(item) {
  if (item.region === 'in') return `in-${item.language || 'hi'}`
  return item.region || 'global'
}

function parseTasteParam(raw) {
  const weights = {}
  if (!raw || typeof raw !== 'string') return { weights }
  const pairs = raw.slice(0, 600).split(',')
  for (let i = 0; i < pairs.length && i < 24; i++) {
    const idx = pairs[i].indexOf(':')
    if (idx <= 0) continue
    let key = ''
    try {
      key = decodeURIComponent(pairs[i].slice(0, idx)).toLowerCase().trim().slice(0, 32)
    } catch {
      continue
    }
    const val = Number(pairs[i].slice(idx + 1))
    if (key && Number.isFinite(val)) {
      weights[key] = Math.max(-10, Math.min(20, val))
    }
  }
  return { weights }
}

function parseExcludeIds(req) {
  const set = new Set()
  const bodyArr = Array.isArray(req.body?.excludeIds) ? req.body.excludeIds : null
  if (bodyArr) {
    for (const raw of bodyArr) {
      if (typeof raw === 'string' && raw.length > 0 && raw.length <= 80) set.add(raw)
      if (set.size >= 2500) break
    }
    return set
  }
  const raw = getParam(req, 'exclude')
  if (!raw) return set
  for (const part of raw.slice(0, 20000).split(',')) {
    const id = part.trim()
    if (id && id.length <= 80) set.add(id)
    if (set.size >= 2000) break
  }
  return set
}

/**
 * Prevent long streaks from the exact same subreddit/source, just like Reels avoids creator fatigue.
 */
function spreadBySource(items, maxRun = 2) {
  if (items.length <= maxRun + 1) return items
  const remaining = items.slice()
  const out = []
  let lastSource = ''
  let run = 0
  while (remaining.length > 0) {
    let pickIdx = 0
    if (run >= maxRun) {
      const altIdx = remaining.findIndex(item => item.source !== lastSource)
      if (altIdx !== -1) pickIdx = altIdx
    }
    const [picked] = remaining.splice(pickIdx, 1)
    if (picked.source === lastSource) run++
    else {
      lastSource = picked.source
      run = 1
    }
    out.push(picked)
  }
  return out
}

function decodeCursor(raw) {
  if (!raw || typeof raw !== 'string') return { offset: 0, cycle: 0, refill: false, seed: '' }
  try {
    const decoded = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
    return {
      offset: Math.max(0, Number(decoded?.offset) || 0),
      cycle: Math.max(0, Number(decoded?.cycle) || 0),
      refill: Boolean(decoded?.refill),
      seed: typeof decoded?.seed === 'string' ? decoded.seed.slice(0, 48) : '',
    }
  } catch {
    return { offset: 0, cycle: 0, refill: false, seed: '' }
  }
}

function encodeCursor(offset, seed, cycle = 0, refill = false) {
  return Buffer.from(JSON.stringify({ offset, seed, cycle, refill }), 'utf8').toString('base64url')
}

export async function listMemes(req, res) {
  if (!allowReadOrFeed(req, res)) return
  try {
    const rawCat = getParam(req, 'category')
    const category = rawCat ? rawCat.toLowerCase() : 'all'
    const q = getParam(req, 'q').trim().slice(0, 120)
    const rawMode = getParam(req, 'mode')
    const mode = ['auto', 'name', 'describe'].includes(rawMode) ? rawMode : 'auto'
    const forceRefresh = getParam(req, 'refresh') === '1' || req.body?.refresh === true
    const rawLimit = Number(getParam(req, 'limit') || req.body?.limit) || 20
    const limit = Math.max(1, Math.min(40, rawLimit))
    const baseSeed = getParam(req, 'seed').slice(0, 48) || new Date().toISOString().slice(0, 10)
    const regionsParam = getParam(req, 'regions')
    const langsParam = getParam(req, 'langs')
    const intlParam = getParam(req, 'intl')
    const intlRatioParam = getParam(req, 'intlRatio')
    const tasteParam = getParam(req, 'taste')
    const taste = parseTasteParam(tasteParam)
    const excludeSet = parseExcludeIds(req)

    const regions = regionsParam ? regionsParam.split(',').map(s => s.trim()).filter(Boolean) : ['in', 'global']
    const languages = langsParam ? langsParam.split(',').map(s => s.trim()).filter(Boolean) : ['hi', 'en']
    const includeInternational = intlParam !== '0'
    const intlRatio = intlRatioParam !== '' && Number.isFinite(Number(intlRatioParam))
      ? Math.max(0, Math.min(1, Number(intlRatioParam)))
      : 0.35

    const cursorState = decodeCursor(getParam(req, 'cursor'))
    let offset = cursorState.offset
    let cycle = cursorState.cycle
    const effectiveSeed = cycle > 0 ? `${baseSeed}_c${cycle}` : (cursorState.seed || baseSeed)

    // Endless browse mode: auto-pull fresh live memes before hitting the end of the pool
    if (!q && cursorState.refill) {
      await refillEndlessPool(category).catch(() => {})
    }

    const all = await loadMemesForRequest(category, forceRefresh)
    const tasteSig = tasteParam.slice(0, 120)

    const cacheKey = `v${memeCache.version}|${category}|${q}|${mode}|${effectiveSeed}|${regions.join(',')}|${languages.join(',')}|${includeInternational ? 1 : 0}|${intlRatio}|${tasteSig}`
    let cached = forceRefresh ? null : getRankedFromCache(cacheKey)
    let detectedMode = cached?.detectedMode ?? (mode === 'auto' ? 'name' : mode)
    let ranked = cached?.ranked

    if (!ranked) {
      let pool
      if (category === 'all') {
        pool = all
      } else if (STRICT_CATEGORIES.has(category)) {
        pool = all.filter(item => item.category === category)
      } else {
        pool = all.filter(item => item.category === category || (item.tags || []).includes(category))
      }

      if (q) {
        const searchRes = searchMemes(pool, q, { mode, regions, languages })
        ranked = dedupeByImageUrl(searchRes.items)
        detectedMode = searchRes.detectedMode
      } else {
        const prefs = { regions, languages, includeInternational, intlRatio, topics: [] }
        const scored = pool.map(item => ({
          ...item,
          _score: scoreMemeCandidate(item, { prefs, taste, seed: effectiveSeed }),
        }))

        const buckets = {}
        for (const item of scored) {
          const key = bucketKeyForItem(item)
          if (!buckets[key]) buckets[key] = []
          buckets[key].push(item)
        }
        const hasTaste = Object.keys(taste.weights || {}).length > 0
        for (const key of Object.keys(buckets)) {
          buckets[key] = mmrRerank(buckets[key], hasTaste ? 0.88 : 0.76)
        }

        const weights = computeRegionWeights({ regions, languages, includeInternational, intlRatio })
        const isStrictCat = STRICT_CATEGORIES.has(category)
        for (const key of Object.keys(buckets)) {
          if (!weights[key] && (isStrictCat || key !== 'global' || includeInternational)) {
            weights[key] = isStrictCat ? 0.25 : key === 'global' ? 0.12 : 0.04
          }
        }

        const interleaved = interleaveByRegion(buckets, weights, Math.max(pool.length, 400), 2)
        const deduped = dedupeByImageUrl(dedupeByDHash(interleaved, 6))
        ranked = spreadBySource(deduped, 2).map(({ _score, ...rest }) => rest)
      }

      setRankedCache(cacheKey, { ranked, detectedMode })
    }

    // Strict unseen filtering: NEVER repeat seen memes while unseen memes remain
    let available = !q && excludeSet.size > 0
      ? ranked.filter(item => !excludeSet.has(item.id))
      : ranked

    let pageItems
    let nextOffset
    let nextCycle = cycle
    let nextRefill = false
    let hasMore
    let recycled = false

    if (!q && excludeSet.size > 0 && available.length === 0 && ranked.length > 0) {
      // Truly exhausted the entire pool: attempt one live upstream refill right now
      await refillEndlessPool(category).catch(() => {})
      const freshPool = category === 'all'
        ? memeCache.items
        : STRICT_CATEGORIES.has(category)
          ? memeCache.items.filter(item => item.category === category)
          : memeCache.items.filter(item => item.category === category || (item.tags || []).includes(category))
      const brandNew = dedupeByImageUrl(freshPool.filter(item => !excludeSet.has(item.id)))
      if (brandNew.length > 0) {
        pageItems = brandNew.slice(0, limit)
        nextOffset = 0
        nextRefill = brandNew.length <= limit * 2
        hasMore = true
      } else {
        // Truly exhausted even after refill: signal recycled so client resets its seen cycle cleanly
        recycled = true
        nextCycle = cycle + 1
        offset = 0
        // Reverse/shuffle order so recycled items don't replay page 1 identically
        pageItems = ranked.slice().reverse().slice(0, limit)
        nextOffset = pageItems.length
        nextRefill = true
        hasMore = true
      }
    } else if (!q) {
      const sliceSource = excludeSet.size > 0 ? available : ranked
      const sliceStart = excludeSet.size > 0 ? 0 : offset
      pageItems = sliceSource.slice(sliceStart, sliceStart + limit)
      nextOffset = sliceStart + pageItems.length
      // Trigger live upstream refill ahead of running out — never pad with already-seen memes!
      const remaining = sliceSource.length - nextOffset
      if (remaining <= limit * 2) {
        nextCycle = cycle + 1
        nextRefill = true
      }
      hasMore = ranked.length > 0
    } else {
      pageItems = ranked.slice(offset, offset + limit)
      nextOffset = offset + pageItems.length
      hasMore = nextOffset < ranked.length
    }

    const mixSummary = {}
    for (const item of pageItems) {
      const k = bucketKeyForItem(item)
      mixSummary[k] = (mixSummary[k] || 0) + 1
    }

    const categoryCounts = {}
    for (const cat of STRICT_CATEGORIES) {
      categoryCounts[cat] = 0
    }
    for (const item of all) {
      if (categoryCounts[item.category] !== undefined) {
        categoryCounts[item.category]++
      }
    }

    if (offset === 0 && pageItems.length > 0 && process.env.VERCEL !== '1') {
      warmTopPreviews(pageItems.slice(0, 6))
    }

    res.setHeader(
      'Cache-Control',
      forceRefresh || cursorState.refill || tasteSig || excludeSet.size > 0
        ? 'no-store'
        : memeCache.hasExternal
          ? 'public, max-age=120, stale-while-revalidate=300'
          : 'public, max-age=10'
    )
    res.json({
      items: pageItems,
      total: ranked.length,
      unseenRemaining: !q ? Math.max(0, available.length - pageItems.length) : Math.max(0, ranked.length - nextOffset),
      totalEstimate: ranked.length,
      hasMore,
      recycled,
      nextCursor: hasMore ? encodeCursor(nextOffset, baseSeed, nextCycle, nextRefill) : null,
      mixSummary,
      categoryCounts,
      detectedMode,
      cycle: nextCycle,
      warmed: memeCache.hasExternal,
    })
  } catch {
    res.status(502).json({ error: 'External meme feed is temporarily unavailable.' })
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

function warmTopPreviews(items) {
  for (const item of items) {
    const rawProxy = item?.previewProxyUrl || item?.proxyUrl
    if (!rawProxy || !rawProxy.startsWith('/api/meme-image?url=')) continue
    let target = ''
    try {
      target = decodeURIComponent(rawProxy.slice('/api/meme-image?url='.length))
    } catch {
      continue
    }
    const safe = isSafeMemeImageUrl(target)
    if (!safe) continue
    const key = safe.toString()
    if (imageCache.has(key) || inflightImages.has(key)) continue
    fetchAndCacheImage(key).catch(() => {})
  }
}

export async function proxyMemeImage(req, res) {
  if (!allowRead(req, res)) return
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
