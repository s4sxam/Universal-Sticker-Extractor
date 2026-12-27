import { isIP } from 'node:net'
import { videoMemes, redditVideo } from './video-memes.js'
import { computeRegionWeights, interleaveByRegion } from '../src/services/regionMix.js'
import { searchMemes } from '../src/services/memeSearch.js'
import { dedupeByDHash } from '../src/services/dhash.js'
import { scoreMemeCandidate, mmrRerank } from '../src/services/tasteProfile.js'

const MAX_VIDEO_BYTES = (process.env.VERCEL === '1' ? 12 : 32) * 1024 * 1024
const CACHE_ITEM_MAX_BYTES = 4 * 1024 * 1024
const CACHE_TTL_MS = 10 * 60 * 1000
const CATEGORY_REFRESH_COOLDOWN_MS = 15 * 1000
const RANKED_CACHE_TTL_MS = 60 * 1000
const RANKED_CACHE_MAX = 80
const VIDEO_CACHE_MAX_ENTRIES = process.env.VERCEL === '1' ? 12 : 120
const VIDEO_CACHE_MAX_BYTES = (process.env.VERCEL === '1' ? 8 : 48) * 1024 * 1024
const VIDEO_CACHE_TTL_MS = 30 * 60 * 1000
const UPSTREAM_TIMEOUT_MS = 5000
const PROXY_TIMEOUT_MS = 15_000

const ALLOWED_VIDEO_HOSTS = new Set([
  'v.redd.it',
  'i.redd.it',
])

const ALLOWED_THUMB_HOSTS = new Set([
  'a.thumbs.redditmedia.com',
  'b.thumbs.redditmedia.com',
  'preview.redd.it',
  'external-preview.redd.it',
  'i.redd.it',
])

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'image/gif',
])

const VIDEO_EXT_RE = /\.(mp4|webm|gif)$/i
const GIF_EXT_RE = /\.gif$/i
const SPAM_TITLE_RE = /\b(telegram\s*@|t\.me\/|onlyfans|crypto\s*airdrop|join\s+my\s+(server|channel|group)|dm\s+for\s+promo|link\s+in\s+bio)\b/i

const STRICT_CATEGORIES = new Set([
  'trending',
  'gaming',
  'animals',
  'reactions',
  'bollywood',
  'cricket',
  'anime',
  'coding',
  'wholesome',
])

const REDDIT_VIDEO_FEEDS = {
  trending: [
    { sub: 'memes', count: 35, region: 'global', language: 'en', tags: ['trending', 'video', 'meme'] },
    { sub: 'funny', count: 30, region: 'global', language: 'en', tags: ['trending', 'video', 'funny'] },
    { sub: 'gif', count: 35, region: 'global', language: 'en', tags: ['trending', 'gif', 'reaction'] },
    { sub: 'perfectloops', count: 25, region: 'global', language: 'en', tags: ['trending', 'gif', 'loop'] },
  ],
  reactions: [
    { sub: 'reactiongifs', count: 40, region: 'global', language: 'en', tags: ['reactions', 'gif', 'reaction'] },
    { sub: 'HighQualityGifs', count: 25, region: 'global', language: 'en', tags: ['reactions', 'gif', 'funny'] },
  ],
  gaming: [
    { sub: 'gamingmemes', count: 35, region: 'global', language: 'en', tags: ['gaming', 'video', 'friends'] },
    { sub: 'gaming', count: 30, region: 'global', language: 'en', tags: ['gaming', 'video'] },
    { sub: 'GamePhysics', count: 25, region: 'global', language: 'en', tags: ['gaming', 'video', 'funny'] },
  ],
  animals: [
    { sub: 'catgifs', count: 35, region: 'global', language: 'en', tags: ['animals', 'cat', 'pets', 'gif'] },
    { sub: 'StartledCats', count: 30, region: 'global', language: 'en', tags: ['animals', 'cat', 'pets', 'video'] },
    { sub: 'AnimalsBeingDerps', count: 30, region: 'global', language: 'en', tags: ['animals', 'pets', 'funny'] },
  ],
  bollywood: [
    { sub: 'BollywoodMemes', count: 35, region: 'in', language: 'hi', tags: ['bollywood', 'hindi', 'desi', 'video'] },
    { sub: 'desimemes', count: 35, region: 'in', language: 'hi', tags: ['bollywood', 'desi', 'hindi', 'video'] },
    { sub: 'IndianMeyMeys', count: 30, region: 'in', language: 'hi', tags: ['bollywood', 'indian', 'desi'] },
  ],
  cricket: [
    { sub: 'CricketShitpost', count: 35, region: 'in', language: 'cricket', tags: ['cricket', 'ipl', 'sports', 'video'] },
    { sub: 'cricketmemes', count: 25, region: 'in', language: 'cricket', tags: ['cricket', 'sports'] },
  ],
  anime: [
    { sub: 'Animemes', count: 35, region: 'jp', language: 'ja', tags: ['anime', 'manga', 'video'] },
    { sub: 'AnimeFunny', count: 30, region: 'jp', language: 'ja', tags: ['anime', 'funny', 'gif'] },
    { sub: 'animegifs', count: 35, region: 'jp', language: 'ja', tags: ['anime', 'gif', 'reaction'] },
  ],
  coding: [
    { sub: 'ProgrammerHumor', count: 35, region: 'global', language: 'en', tags: ['coding', 'programming', 'dev'] },
    { sub: 'codingmemes', count: 30, region: 'global', language: 'en', tags: ['coding', 'dev'] },
  ],
  wholesome: [
    { sub: 'wholesomegifs', count: 35, region: 'global', language: 'en', tags: ['wholesome', 'positive', 'gif'] },
    { sub: 'MadeMeSmile', count: 25, region: 'global', language: 'en', tags: ['wholesome', 'happy'] },
  ],
}

const GENERIC_TITLES = new Set([
  'meirl', 'me_irl', 'anime_irl', 'animeirl', 'title', 'meme', 'real', 'true', 'relatable', 'mood', 'gif', 'video',
])

const LOCAL_VIDEO_CATEGORY_MAP = {
  clip_deploy: 'coding',
  clip_exam: 'trending',
  clip_battery: 'reactions',
  clip_payday: 'trending',
  clip_wifi: 'coding',
  clip_squad: 'gaming',
}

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

function isSafeAllowedUrl(rawUrl, allowlist) {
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
  if (!allowlist.has(host)) return null
  return parsed
}

function isSafeVideoUrl(rawUrl) {
  const parsed = isSafeAllowedUrl(rawUrl, ALLOWED_VIDEO_HOSTS)
  if (!parsed) return null
  if (!VIDEO_EXT_RE.test(parsed.pathname) && !/\/DASH_\d+$/i.test(parsed.pathname)) return null
  return parsed
}

function toVideoProxyUrl(rawUrl) {
  return '/api/meme-video?url=' + encodeURIComponent(rawUrl)
}

function toImageProxyUrl(rawUrl) {
  return '/api/meme-image?url=' + encodeURIComponent(rawUrl)
}

function enrichCurated() {
  const now = Date.now()
  return videoMemes.map((entry, idx) => ({
    ...entry,
    category: LOCAL_VIDEO_CATEGORY_MAP[entry.id] || 'trending',
    proxyVideoUrl: entry.videoUrl,
    likes: 1200 + (videoMemes.length - idx) * 180,
    createdAtMs: now - (idx + 1) * 3_600_000,
  }))
}

let videoCache = {
  items: [],
  version: 0,
  expiresAt: 0,
  hasExternal: false,
}
const categoryMeta = new Map()
const categoryRefreshPromises = new Map()
let refreshPromise = null
const rankedCache = new Map()
const mediaCache = new Map()
const inflightMedia = new Map()
let mediaCacheBytes = 0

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

function getMediaFromCache(key) {
  const entry = mediaCache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    mediaCacheBytes -= entry.buffer.byteLength
    mediaCache.delete(key)
    return null
  }
  mediaCache.delete(key)
  mediaCache.set(key, entry)
  return entry
}

function setMediaCache(key, buffer, contentType) {
  if (buffer.byteLength > CACHE_ITEM_MAX_BYTES) return
  if (mediaCache.has(key)) {
    mediaCacheBytes -= mediaCache.get(key).buffer.byteLength
    mediaCache.delete(key)
  }
  mediaCache.set(key, { buffer, contentType, expiresAt: Date.now() + VIDEO_CACHE_TTL_MS })
  mediaCacheBytes += buffer.byteLength
  while (mediaCache.size > VIDEO_CACHE_MAX_ENTRIES || mediaCacheBytes > VIDEO_CACHE_MAX_BYTES) {
    const oldest = mediaCache.keys().next().value
    if (oldest === undefined) break
    mediaCacheBytes -= mediaCache.get(oldest).buffer.byteLength
    mediaCache.delete(oldest)
  }
}

function pickPreviewProxy(previews) {
  if (!Array.isArray(previews) || !previews.length) return undefined
  const valid = []
  for (const url of previews) {
    const parsed = isSafeAllowedUrl(url, ALLOWED_THUMB_HOSTS)
    if (parsed && parsed.hostname === 'preview.redd.it') {
      valid.push({ raw: url, width: Number(parsed.searchParams.get('width')) || 0 })
    }
  }
  if (!valid.length) return undefined
  const preferred =
    valid.find(v => v.width === 640) ||
    valid.find(v => v.width >= 480 && v.width <= 960) ||
    valid[valid.length - 1]
  return toImageProxyUrl(preferred.raw)
}

function mapMemeApiGifPost(raw, category, feed, idx) {
  if (!raw || raw.nsfw || raw.spoiler || raw.stickied) return null
  const safe = isSafeVideoUrl(raw.url)
  if (!safe || !GIF_EXT_RE.test(safe.pathname)) return null
  const title = String(raw.title || '').trim().slice(0, 110)
  if (!title || SPAM_TITLE_RE.test(title)) return null
  const subName = String(raw.subreddit || feed.sub).trim()
  const rawKey = String(raw.postLink || safe.pathname).replace(/[^a-zA-Z0-9_-]/g, '').slice(-22)
  const videoUrl = safe.toString()
  const previewProxyUrl = pickPreviewProxy(raw.preview)
  return {
    id: `vgif_${category.slice(0, 4)}_${subName.toLowerCase().slice(0, 6)}_${rawKey}`,
    title,
    category,
    mediaType: 'gif',
    region: feed.region,
    language: feed.language,
    source: 'r/' + subName,
    author: String(raw.author || subName).slice(0, 40),
    imageUrl: videoUrl,
    proxyUrl: previewProxyUrl || toVideoProxyUrl(videoUrl),
    previewProxyUrl,
    videoUrl,
    proxyVideoUrl: toVideoProxyUrl(videoUrl),
    width: 0,
    height: 0,
    aspectRatio: 1,
    duration: 0,
    likes: Math.max(0, Number(raw.ups) || 0),
    tags: [...feed.tags],
    createdAtMs: Date.now() - (idx + 1) * 900_000,
  }
}

function mapRedditVideoPost(raw, category, feed) {
  const mapped = redditVideo(raw)
  if (!mapped || SPAM_TITLE_RE.test(mapped.title)) return null
  const safeVideo = isSafeVideoUrl(mapped.videoUrl)
  if (!safeVideo) return null
  const safeThumb = isSafeAllowedUrl(mapped.imageUrl, ALLOWED_THUMB_HOSTS)
  return {
    ...mapped,
    id: `vmp4_${category.slice(0, 4)}_${String(raw.id || '').slice(0, 16)}`,
    category,
    region: feed.region,
    language: feed.language,
    tags: [...new Set([...feed.tags, ...mapped.tags])],
    proxyUrl: safeThumb ? toImageProxyUrl(safeThumb.toString()) : mapped.proxyUrl,
    proxyVideoUrl: toVideoProxyUrl(safeVideo.toString()),
  }
}

async function fetchVideoCategory(category, sample = false) {
  const sources = REDDIT_VIDEO_FEEDS[category] || []
  const feeds = sample ? sources.slice(0, 2) : sources
  if (!feeds.length) return []

  const tasks = []
  // 1) Animated GIF/loop posts via meme-api.com (no auth, resilient)
  for (const feed of feeds) {
    tasks.push(
      fetchJsonWithTimeout(`https://meme-api.com/gimme/${encodeURIComponent(feed.sub)}/${feed.count}`)
        .then(data => ({ kind: 'gif', feed, items: Array.isArray(data?.memes) ? data.memes : [] }))
    )
  }
  // 2) Native v.redd.it video posts via Reddit hot.json (skipped gracefully if blocked)
  const subList = feeds.map(f => encodeURIComponent(f.sub)).join('+')
  tasks.push(
    fetchJsonWithTimeout(`https://www.reddit.com/r/${subList}/hot.json?limit=60&raw_json=1`)
      .then(data => ({ kind: 'mp4', feed: feeds[0], items: data?.data?.children || [] }))
  )

  const settled = await Promise.allSettled(tasks)
  const out = []
  for (const res of settled) {
    if (res.status !== 'fulfilled') continue
    const { kind, feed, items } = res.value
    if (kind === 'gif') {
      for (let i = 0; i < items.length; i++) {
        const mapped = mapMemeApiGifPost(items[i], category, feed, i)
        if (mapped) out.push(mapped)
      }
    } else {
      for (const entry of items) {
        const data = entry?.data
        const matchedFeed = feeds.find(f => f.sub.toLowerCase() === String(data?.subreddit || '').toLowerCase()) || feed
        const mapped = mapRedditVideoPost(data, category, matchedFeed)
        if (mapped) out.push(mapped)
      }
    }
  }
  return out
}

function mergeItemsIntoCache(freshItems, categoryScope = null) {
  const base = videoCache.items.length ? videoCache.items : enrichCurated()
  const byId = new Map()
  const seenUrls = new Set()
  const seenTitles = new Set()

  const addIfUnique = item => {
    if (!item || byId.has(item.id)) return
    const urlKey = normalizeUrlKey(item.videoUrl || item.imageUrl)
    if (urlKey && seenUrls.has(urlKey)) return
    const titleKey = normalizeTitleKey(item.title)
    if (titleKey && seenTitles.has(titleKey)) return
    byId.set(item.id, item)
    if (urlKey) seenUrls.add(urlKey)
    if (titleKey) seenTitles.add(titleKey)
  }

  for (const item of freshItems) addIfUnique(item)
  for (const item of base) addIfUnique(item)

  const capped = [...byId.values()].slice(0, 1800)
  for (const clip of enrichCurated()) {
    if (!capped.some(item => item.id === clip.id)) capped.push(clip)
  }

  const now = Date.now()
  if (categoryScope) categoryMeta.set(categoryScope, { fetchedAt: now })

  const hasExternal = capped.some(item => item.source.startsWith('r/'))
  videoCache = {
    items: capped,
    version: videoCache.version + 1,
    expiresAt: now + CACHE_TTL_MS,
    hasExternal,
  }
  rankedCache.clear()
  return capped
}

let endlessRotateIdx = 0
async function refillEndlessPool(category) {
  if (STRICT_CATEGORIES.has(category)) {
    return refreshCategory(category, { force: true })
  }
  const liveCats = [...STRICT_CATEGORIES]
  const picks = [
    liveCats[endlessRotateIdx % liveCats.length],
    liveCats[(endlessRotateIdx + 1) % liveCats.length],
  ]
  endlessRotateIdx = (endlessRotateIdx + 2) % liveCats.length
  const results = await Promise.all(picks.map(cat => fetchVideoCategory(cat)))
  const fresh = results.flat()
  if (fresh.length > 0) return mergeItemsIntoCache(fresh, null)
  return videoCache.items
}

async function refreshCategory(category, { force = false } = {}) {
  if (!STRICT_CATEGORIES.has(category)) return videoCache.items
  const meta = categoryMeta.get(category)
  if (!force && meta && Date.now() - meta.fetchedAt < CATEGORY_REFRESH_COOLDOWN_MS) {
    return videoCache.items
  }
  if (categoryRefreshPromises.has(category)) return categoryRefreshPromises.get(category)

  const promise = (async () => {
    const fresh = await fetchVideoCategory(category)
    if (fresh.length > 0) return mergeItemsIntoCache(fresh, category)
    categoryMeta.set(category, { fetchedAt: Date.now() })
    return videoCache.items
  })()

  categoryRefreshPromises.set(category, promise)
  try {
    return await promise
  } finally {
    categoryRefreshPromises.delete(category)
  }
}

async function refreshExternalVideos() {
  if (refreshPromise) return refreshPromise
  refreshPromise = (async () => {
    const categories = [...STRICT_CATEGORIES]
    const batches = await Promise.all(categories.map(cat => fetchVideoCategory(cat, true)))
    const fresh = batches.flat()
    if (fresh.length) mergeItemsIntoCache(fresh)
    else videoCache.expiresAt = Date.now() + CATEGORY_REFRESH_COOLDOWN_MS
    return videoCache.items
  })()
  try {
    return await refreshPromise
  } finally {
    refreshPromise = null
  }
}

export function warmVideoMemeCache() {
  if (!videoCache.items.length) {
    videoCache = { items: enrichCurated(), version: 0, expiresAt: 0, hasExternal: false }
  }
  refreshExternalVideos().catch(() => {})
}

function countCategoryItems(items, category) {
  if (category === 'all') return items.length
  return items.filter(item => item.category === category).length
}

async function loadVideosForRequest(category, forceRefresh = false) {
  if (!videoCache.items.length) {
    videoCache = { items: enrichCurated(), version: 0, expiresAt: 0, hasExternal: false }
  }

  if (forceRefresh) {
    if (STRICT_CATEGORIES.has(category)) await refreshCategory(category, { force: true })
    else await refreshExternalVideos()
    return videoCache.items
  }

  const now = Date.now()
  if (STRICT_CATEGORIES.has(category)) {
    const count = countCategoryItems(videoCache.items, category)
    const meta = categoryMeta.get(category)
    const isStale = !meta || now - meta.fetchedAt > CACHE_TTL_MS
    if (count === 0) {
      await refreshCategory(category, { force: true })
      return videoCache.items
    }
    if (count < 12 || isStale) refreshCategory(category).catch(() => {})
    return videoCache.items
  }

  if (now >= videoCache.expiresAt) {
    if (!videoCache.hasExternal) await refreshExternalVideos()
    else refreshExternalVideos().catch(() => {})
  }
  return videoCache.items
}

function dedupeByMediaUrl(items) {
  const seenUrls = new Set()
  const seenTitles = new Set()
  const out = []
  for (const item of items) {
    const urlKey = normalizeUrlKey(item.videoUrl || item.imageUrl)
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
    if (key && Number.isFinite(val)) weights[key] = Math.max(-10, Math.min(20, val))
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

export async function listVideoMemes(req, res) {
  if (!allowReadOrFeed(req, res)) return
  try {
    const rawCat = getParam(req, 'category')
    const category = rawCat ? rawCat.toLowerCase() : 'all'
    const q = getParam(req, 'q').trim().slice(0, 120)
    const rawMode = getParam(req, 'mode')
    const mode = ['auto', 'name', 'describe'].includes(rawMode) ? rawMode : 'auto'
    const forceRefresh = getParam(req, 'refresh') === '1' || req.body?.refresh === true
    const rawLimit = Number(getParam(req, 'limit') || req.body?.limit) || 20
    const limit = Math.max(1, Math.min(40, Math.floor(rawLimit)))
    const baseSeed = getParam(req, 'seed').slice(0, 48) || new Date().toISOString().slice(0, 10)
    const regionsParam = getParam(req, 'regions')
    const langsParam = getParam(req, 'langs')
    const intlParam = getParam(req, 'intl')
    const intlRatioParam = getParam(req, 'intlRatio')
    const tasteParam = getParam(req, 'taste')
    const topics = getParam(req, 'topics').slice(0, 240).split(',').filter(Boolean)
    const taste = parseTasteParam(tasteParam)
    const excludeSet = parseExcludeIds(req)

    const regions = regionsParam ? regionsParam.split(',').map(s => s.trim()).filter(Boolean) : ['in', 'global']
    const languages = langsParam ? langsParam.split(',').map(s => s.trim()).filter(Boolean) : ['hi', 'en']
    const includeInternational = intlParam !== '0'
    const intlRatio = intlRatioParam !== '' && Number.isFinite(Number(intlRatioParam))
      ? Math.max(0, Math.min(1, Number(intlRatioParam)))
      : 0.35

    const cursorState = decodeCursor(getParam(req, 'cursor'))
    const offset = cursorState.offset
    const effectiveSeed = cursorState.seed || baseSeed

    if (!q && cursorState.refill) {
      await refillEndlessPool(category).catch(() => {})
    }

    const all = await loadVideosForRequest(category, forceRefresh)
    const tasteSig = tasteParam.slice(0, 600)

    const cacheKey = `vid_v${videoCache.version}|${category}|${q}|${mode}|${effectiveSeed}|${regions.join(',')}|${languages.join(',')}|${includeInternational ? 1 : 0}|${intlRatio}|${topics.join(',')}|${tasteSig}`
    const cached = forceRefresh ? null : getRankedFromCache(cacheKey)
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
        ranked = dedupeByMediaUrl(searchRes.items)
        detectedMode = searchRes.detectedMode
      } else {
        const prefs = { regions, languages, includeInternational, intlRatio, topics }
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
        if (STRICT_CATEGORIES.has(category)) {
          for (const key of Object.keys(buckets)) weights[key] ||= 0.25
        }

        const interleaved = interleaveByRegion(buckets, weights, Math.max(pool.length, 400), 2)
        const deduped = dedupeByMediaUrl(dedupeByDHash(interleaved, 6))
        ranked = spreadBySource(deduped, 2).map(({ _score, ...rest }) => rest)
      }

      setRankedCache(cacheKey, { ranked, detectedMode })
    }

    let available = ranked.filter(item => !excludeSet.has(item.id))
    const recentIds = req.body?.recentIds
    if (forceRefresh && !q && !offset && Array.isArray(recentIds) && recentIds.length) {
      const recent = new Set(recentIds.slice(0, 40))
      available = [...available.filter(item => !recent.has(item.id)), ...available.filter(item => recent.has(item.id))]
      if (available.length > 1 && available[0].id === recentIds[0]) available.push(available.shift())
    }
    const start = excludeSet.size ? 0 : offset
    const pageItems = available.slice(start, start + limit)
    const nextOffset = start + pageItems.length
    const remaining = Math.max(0, available.length - nextOffset)
    const nextRefill = !q && remaining === 0 && !cursorState.refill && pageItems.length === limit
    const hasMore = remaining > 0 || nextRefill

    const mixSummary = {}
    for (const item of pageItems) {
      const k = bucketKeyForItem(item)
      mixSummary[k] = (mixSummary[k] || 0) + 1
    }

    const categoryCounts = {}
    for (const cat of STRICT_CATEGORIES) categoryCounts[cat] = 0
    for (const item of all) {
      if (categoryCounts[item.category] !== undefined) categoryCounts[item.category]++
    }

    if (offset === 0 && pageItems.length > 0 && process.env.VERCEL !== '1') {
      warmTopMedia(pageItems.slice(0, 6))
    }

    res.setHeader(
      'Cache-Control',
      forceRefresh || cursorState.refill || tasteSig || excludeSet.size > 0
        ? 'no-store'
        : videoCache.hasExternal
          ? 'public, max-age=120, stale-while-revalidate=300'
          : 'public, max-age=10'
    )
    res.json({
      items: pageItems,
      total: ranked.length,
      unseenRemaining: remaining,
      totalEstimate: ranked.length,
      hasMore,
      nextCursor: hasMore ? encodeCursor(nextOffset, effectiveSeed, 0, nextRefill) : null,
      mixSummary,
      categoryCounts,
      detectedMode,
      warmed: videoCache.hasExternal,
    })
  } catch {
    res.status(502).json({ error: 'External video meme feed is temporarily unavailable.' })
  }
}

function parseByteRange(headerValue, totalLength) {
  if (typeof headerValue !== 'string') return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(headerValue.trim())
  if (!match) return { invalid: true }
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return { invalid: true }

  let start
  let end
  if (rawStart === '') {
    const suffix = Number(rawEnd)
    if (!Number.isFinite(suffix) || suffix <= 0) return { invalid: true }
    start = Math.max(0, totalLength - suffix)
    end = totalLength - 1
  } else {
    start = Number(rawStart)
    end = rawEnd === '' ? totalLength - 1 : Number(rawEnd)
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalLength || end < start) {
    return { invalid: true }
  }
  return { start, end: Math.min(end, totalLength - 1) }
}

function sanitizeRangeHeader(headerValue) {
  if (typeof headerValue !== 'string') return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(headerValue.trim())
  if (!match || (match[1] === '' && match[2] === '')) return null
  return `bytes=${match[1]}-${match[2]}`
}

async function fetchAndCacheVideo(cacheKey) {
  if (inflightMedia.has(cacheKey)) return inflightMedia.get(cacheKey)
  const promise = (async () => {
    const upstream = await fetch(cacheKey, {
      redirect: 'error',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
      headers: { 'User-Agent': 'UniversalStickerExtractor/3.0' },
    })
    if (!upstream.ok || !upstream.body) {
      return { errorStatus: 502, message: 'Upstream video unavailable.' }
    }
    const rawMime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!ALLOWED_VIDEO_MIMES.has(rawMime)) {
      await upstream.body.cancel().catch(() => {})
      return { errorStatus: 415, message: 'Unsupported video content type.' }
    }
    const declaredLen = Number(upstream.headers.get('content-length')) || 0
    if (declaredLen > CACHE_ITEM_MAX_BYTES) {
      await upstream.body.cancel().catch(() => {})
      return { errorStatus: 0, message: 'Too large to pre-warm.' }
    }

    const chunks = []
    let totalBytes = 0
    const reader = upstream.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        totalBytes += value.byteLength
        if (totalBytes > CACHE_ITEM_MAX_BYTES) {
          await reader.cancel().catch(() => {})
          return { errorStatus: 0, message: 'Too large to pre-warm.' }
        }
        chunks.push(value)
      }
    }

    const buffer = Buffer.concat(chunks, totalBytes)
    setMediaCache(cacheKey, buffer, rawMime)
    return { buffer, contentType: rawMime }
  })()

  inflightMedia.set(cacheKey, promise)
  try {
    return await promise
  } finally {
    inflightMedia.delete(cacheKey)
  }
}

function warmTopMedia(items) {
  for (const item of items) {
    const rawProxy = item?.proxyVideoUrl
    if (!rawProxy || !rawProxy.startsWith('/api/meme-video?url=')) continue
    let target = ''
    try {
      target = decodeURIComponent(rawProxy.slice('/api/meme-video?url='.length))
    } catch {
      continue
    }
    const safe = isSafeVideoUrl(target)
    if (!safe) continue
    const key = safe.toString()
    if (mediaCache.has(key) || inflightMedia.has(key)) continue
    fetchAndCacheVideo(key).catch(() => {})
  }
}

function sendCachedVideo(req, res, cached) {
  const total = cached.buffer.byteLength
  res.setHeader('Content-Type', cached.contentType)
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Cache-Control', 'public, max-age=86400, immutable')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')

  const rangeHeader = req.headers?.range
  if (rangeHeader) {
    const range = parseByteRange(rangeHeader, total)
    if (!range || range.invalid) {
      res.setHeader('Content-Range', `bytes */${total}`)
      res.status(416).end()
      return
    }
    const slice = cached.buffer.subarray(range.start, range.end + 1)
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${total}`)
    res.setHeader('Content-Length', String(slice.byteLength))
    res.status(206)
    res.send(req.method === 'HEAD' ? undefined : slice)
    return
  }

  res.setHeader('Content-Length', String(total))
  res.send(req.method === 'HEAD' ? undefined : cached.buffer)
}

export async function proxyMemeVideo(req, res) {
  if (!allowRead(req, res)) return
  const safeUrl = isSafeVideoUrl(getQueryParam(req, 'url'))
  if (!safeUrl) {
    res.status(400).send('Invalid or disallowed meme video URL.')
    return
  }
  const cacheKey = safeUrl.toString()
  const cached = getMediaFromCache(cacheKey)
  if (cached) {
    sendCachedVideo(req, res, cached)
    return
  }

  const upstreamHeaders = { 'User-Agent': 'UniversalStickerExtractor/3.0' }
  const rangeToForward = sanitizeRangeHeader(req.headers?.range)
  if (rangeToForward) upstreamHeaders.Range = rangeToForward

  try {
    const upstream = await fetch(cacheKey, {
      redirect: 'error',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
      headers: upstreamHeaders,
    })
    if ((upstream.status !== 200 && upstream.status !== 206) || !upstream.body) {
      await upstream.body?.cancel().catch(() => {})
      res.status(upstream.status === 416 ? 416 : 502).send('Upstream video unavailable.')
      return
    }
    const rawMime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!ALLOWED_VIDEO_MIMES.has(rawMime)) {
      await upstream.body.cancel().catch(() => {})
      res.status(415).send('Unsupported video content type.')
      return
    }
    const declaredLen = Number(upstream.headers.get('content-length')) || 0
    if (declaredLen > MAX_VIDEO_BYTES) {
      await upstream.body.cancel().catch(() => {})
      res.status(413).send('Video exceeds size limit.')
      return
    }

    // Stream straight through so playback starts on the very first chunk.
    res.status(upstream.status)
    res.setHeader('Content-Type', rawMime)
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    const contentRange = upstream.headers.get('content-range')
    if (upstream.status === 206 && contentRange) res.setHeader('Content-Range', contentRange)
    if (declaredLen > 0) res.setHeader('Content-Length', String(declaredLen))

    if (req.method === 'HEAD') {
      await upstream.body.cancel().catch(() => {})
      res.end()
      return
    }

    const reader = upstream.body.getReader()
    const canCache = upstream.status === 200 && (!declaredLen || declaredLen <= CACHE_ITEM_MAX_BYTES)
    const cacheChunks = canCache ? [] : null
    let cacheBytes = 0
    let aborted = false
    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true
        reader.cancel().catch(() => {})
      }
    })

    let totalBytes = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done || aborted) break
      if (!value) continue
      totalBytes += value.byteLength
      if (totalBytes > MAX_VIDEO_BYTES) {
        await reader.cancel().catch(() => {})
        break
      }
      if (cacheChunks) {
        cacheBytes += value.byteLength
        if (cacheBytes <= CACHE_ITEM_MAX_BYTES) cacheChunks.push(value)
        else cacheChunks.length = 0
      }
      if (!res.write(value)) {
        await new Promise(resolve => res.once('drain', resolve))
      }
    }
    res.end()

    if (!aborted && cacheChunks && cacheChunks.length > 0 && cacheBytes <= CACHE_ITEM_MAX_BYTES && totalBytes === cacheBytes) {
      setMediaCache(cacheKey, Buffer.concat(cacheChunks, cacheBytes), rawMime)
    }
  } catch {
    if (!res.headersSent) res.status(502).send('Failed to fetch meme video.')
    else res.end()
  }
}
