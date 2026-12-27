import { isIP } from 'node:net'
import { redditVideo } from './video-memes.js'
import { computeRegionWeights, interleaveByRegion } from '../src/services/regionMix.js'
import { searchMemes } from '../src/services/memeSearch.js'
import { dedupeByDHash } from '../src/services/dhash.js'
import { scoreMemeCandidate, mmrRerank } from '../src/services/tasteProfile.js'

const MAX_VIDEO_BYTES = (process.env.VERCEL === '1' ? 12 : 24) * 1024 * 1024
const MAX_CLIP_FILE_BYTES = 12 * 1024 * 1024
const CACHE_ITEM_MAX_BYTES = 4 * 1024 * 1024
const CACHE_TTL_MS = 15 * 60 * 1000
const CATEGORY_REFRESH_COOLDOWN_MS = 20 * 1000
const RANKED_CACHE_TTL_MS = 60 * 1000
const RANKED_CACHE_MAX = 80
const VIDEO_CACHE_MAX_ENTRIES = process.env.VERCEL === '1' ? 16 : 240
const VIDEO_CACHE_MAX_BYTES = (process.env.VERCEL === '1' ? 8 : 80) * 1024 * 1024
const VIDEO_CACHE_TTL_MS = 30 * 60 * 1000
const UPSTREAM_TIMEOUT_MS = 5000
const PROXY_TIMEOUT_MS = 15_000
const MAX_CLIP_DURATION_SEC = 60

// Exact static allowlist of verified MP4/thumbnail hosts (zero wildcards).
const ALLOWED_VIDEO_HOSTS = new Set([
  'v.redd.it',
  'koreus.tv',
  'videos.danksquad.org',
])

const ALLOWED_THUMB_HOSTS = new Set([
  'a.thumbs.redditmedia.com',
  'b.thumbs.redditmedia.com',
  'preview.redd.it',
  'external-preview.redd.it',
  'koreus.tv',
  'videos.danksquad.org',
])

const ALLOWED_PROXY_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
])

function resolveSafeContentType(rawMime, parsedUrl, kind) {
  if (ALLOWED_PROXY_MIMES.has(rawMime)) {
    return rawMime === 'image/jpg' ? 'image/jpeg' : rawMime
  }
  if (kind === 'video' && rawMime === 'application/octet-stream') {
    if (/\.mp4$/i.test(parsedUrl.pathname)) return 'video/mp4'
    if (/\.webm$/i.test(parsedUrl.pathname)) return 'video/webm'
  }
  return null
}

const MP4_EXT_RE = /\.(mp4|webm)$/i
const THUMB_EXT_RE = /\.(jpe?g|png|webp)$/i
const SPAM_TITLE_RE = /\b(telegram\s*@|t\.me\/|onlyfans|crypto\s*airdrop|join\s+my\s+(server|channel|group)|dm\s+for\s+promo|link\s+in\s+bio)\b/i

const STRICT_CATEGORIES = new Set([
  'trending',
  'funny',
  'reactions',
  'gaming',
  'animals',
  'anime',
  'coding',
  'wholesome',
])

/**
 * Verified, free, no-API-key MP4 video clip sources (NO GIFs, NO prototype clips).
 * - PeerTube instances return real fragmented MP4s (240p-480p preferred for instant start).
 * - Reddit hot.json adds native v.redd.it MP4s when reachable from the host IP.
 */
const PEERTUBE_FEEDS = [
  {
    host: 'koreus.tv',
    label: 'koreus.tv',
    sorts: ['-trending', '-views'],
    defaultCategory: 'funny',
    region: 'global',
    language: 'en',
    tags: ['video', 'viral', 'funny', 'clip'],
    perPage: 30,
  },
  {
    host: 'videos.danksquad.org',
    label: 'danksquad.org',
    sorts: ['-likes', '-views'],
    defaultCategory: 'trending',
    region: 'global',
    language: 'en',
    tags: ['video', 'meme', 'clip', 'reaction'],
    perPage: 30,
  },
]

const REDDIT_VIDEO_SUBS = {
  trending: 'memes+funny',
  funny: 'funny+Unexpected',
  reactions: 'reactionvideos+youseeingthisshit',
  gaming: 'gaming+GamePhysics',
  animals: 'StartledCats+AnimalsBeingDerps',
  anime: 'anime+Animemes',
  coding: 'ProgrammerHumor',
  wholesome: 'MadeMeSmile+aww',
}

const GENERIC_TITLES = new Set([
  'video', 'clip', 'meme', 'test', 'untitled', 'movie', 'short', 'real', 'true',
])

function inferVideoCategory(title, fallback) {
  const s = String(title || '').toLowerCase()
  if (/\b(cat|cats|chat|dog|dogs|chien|puppy|kitten|bird|bear|duck|monkey|animal|pet)\b/.test(s)) return 'animals'
  if (/\b(game|gaming|minecraft|fortnite|gta|csgo|fps|steam|switch|xbox|ps5|speedrun|boss|server|homelab)\b/.test(s)) return 'gaming'
  if (/\b(anime|manga|touhou|hololive|vtuber|naruto|goku|jojo|higurashi|waifu|kawaii|nipah|japanese)\b/.test(s)) return 'anime'
  if (/\b(code|coding|dev|linux|python|bug|deploy|git|programmer|tech|ai|robot|server|computer)\b/.test(s)) return 'coding'
  if (/\b(smile|wholesome|cute|hug|rescue|baby|happy|love|friendship|kind)\b/.test(s)) return 'wholesome'
  if (/\b(react|reaction|wtf|omg|face|when|maybe|noooo|wait)\b/.test(s)) return 'reactions'
  if (/\b(fail|funny|prank|joke|laugh|lol|drôle|meme|shitpost|ballin|parody)\b/.test(s)) return 'funny'
  return fallback
}

function normalizeUrlKey(rawUrl) {
  const s = String(rawUrl || '').toLowerCase()
  const q = s.indexOf('?')
  return q > 0 ? s.slice(0, q) : s
}

function normalizeTitleKey(rawTitle) {
  const cleaned = String(rawTitle || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (cleaned.length < 10 || GENERIC_TITLES.has(cleaned.replace(/\s+/g, ''))) return ''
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

function isSafeProxyTarget(rawUrl) {
  const parsed = isSafeAllowedUrl(rawUrl, ALLOWED_VIDEO_HOSTS)
  if (parsed && (MP4_EXT_RE.test(parsed.pathname) || /\/DASH_\d+$/i.test(parsed.pathname))) {
    return { parsed, kind: 'video' }
  }
  const thumbParsed = isSafeAllowedUrl(rawUrl, ALLOWED_THUMB_HOSTS)
  if (thumbParsed && THUMB_EXT_RE.test(thumbParsed.pathname)) {
    return { parsed: thumbParsed, kind: 'image' }
  }
  return null
}

function toVideoProxyUrl(rawUrl) {
  return '/api/meme-video?url=' + encodeURIComponent(rawUrl)
}

function pickBestMp4File(videoDetail, host) {
  const allFiles = [
    ...(Array.isArray(videoDetail?.files) ? videoDetail.files : []),
    ...(Array.isArray(videoDetail?.streamingPlaylists)
      ? videoDetail.streamingPlaylists.flatMap(p => (Array.isArray(p?.files) ? p.files : []))
      : []),
  ]
  const candidates = []
  for (const f of allFiles) {
    const rawUrl = f?.fileUrl
    if (!rawUrl || !MP4_EXT_RE.test(rawUrl.split('?')[0])) continue
    const safe = isSafeAllowedUrl(rawUrl, ALLOWED_VIDEO_HOSTS)
    if (!safe || safe.hostname.toLowerCase() !== host) continue
    const size = Number(f.size) || 0
    if (size > MAX_CLIP_FILE_BYTES) continue
    const res = Number(f?.resolution?.id) || 0
    candidates.push({ url: safe.toString(), size, res })
  }
  if (!candidates.length) return null
  // Prefer compact 360p / 480p / 240p fragmented MP4s so playback starts instantaneously.
  const rank = c => {
    if (c.res === 360) return 0
    if (c.res === 480) return 1
    if (c.res === 240) return 2
    if (c.res > 0 && c.res <= 720) return 3
    return 4
  }
  candidates.sort((a, b) => rank(a) - rank(b) || (a.size || 99999999) - (b.size || 99999999))
  return candidates[0]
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

async function fetchPeerTubeFeed(feed, { sort, start = 0, limitDetails = 10, search = '' } = {}) {
  const params = new URLSearchParams({
    isLocal: 'true',
    count: String(feed.perPage),
    start: String(start),
    sort: sort || feed.sorts[0],
    nsfw: 'false',
  })
  if (search) params.set('search', search)
  const listData = await fetchJsonWithTimeout(`https://${feed.host}/api/v1/videos?${params.toString()}`)
  const shorts = (Array.isArray(listData?.data) ? listData.data : [])
    .filter(v => v && !v.nsfw && !v.isLive && v.uuid && v.duration >= 2 && v.duration <= MAX_CLIP_DURATION_SEC)
    .filter(v => !SPAM_TITLE_RE.test(String(v.name || '')))
    .slice(0, limitDetails)

  // Resolve compact MP4 URLs in parallel (capped concurrency per feed call)
  const resolved = await Promise.allSettled(
    shorts.map(async v => {
      const detail = await fetchJsonWithTimeout(`https://${feed.host}/api/v1/videos/${encodeURIComponent(v.uuid)}`, 4500)
      const mp4 = pickBestMp4File(detail, feed.host)
      if (!mp4) return null
      const title = String(v.name || 'Video meme').trim().slice(0, 110)
      if (!title || SPAM_TITLE_RE.test(title)) return null
      const thumbRaw = v.thumbnailPath ? `https://${feed.host}${v.thumbnailPath}` : ''
      const safeThumb = isSafeAllowedUrl(thumbRaw, ALLOWED_THUMB_HOSTS)
      const category = inferVideoCategory(title, feed.defaultCategory)
      const titleWords = title.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(w => w.length >= 3).slice(0, 6)
      const publishedMs = Date.parse(v.publishedAt || v.createdAt || '')
      return {
        id: `pt_${feed.host.replace(/[^a-z0-9]/g, '').slice(0, 8)}_${String(v.uuid).replace(/-/g, '').slice(0, 16)}`,
        title,
        category,
        mediaType: 'video',
        region: feed.region,
        language: v.language?.id || feed.language,
        source: feed.label,
        author: String(v.account?.displayName || v.account?.name || feed.label).slice(0, 40),
        imageUrl: safeThumb ? safeThumb.toString() : '',
        proxyUrl: safeThumb ? toVideoProxyUrl(safeThumb.toString()) : '',
        previewProxyUrl: safeThumb ? toVideoProxyUrl(safeThumb.toString()) : '',
        videoUrl: mp4.url,
        proxyVideoUrl: toVideoProxyUrl(mp4.url),
        postUrl: `https://${feed.host}/videos/watch/${encodeURIComponent(v.uuid)}`,
        width: mp4.res ? Math.round(mp4.res * 16 / 9) : 640,
        height: mp4.res || 360,
        aspectRatio: 16 / 9,
        resolution: mp4.res || 0,
        sizeBytes: mp4.size || 0,
        duration: Math.round(Number(v.duration) || 0),
        likes: Math.max(0, (Number(v.likes) || 0) * 10 + (Number(v.views) || 0)),
        tags: [...new Set([...feed.tags, category, ...titleWords])],
        createdAtMs: Number.isFinite(publishedMs) ? publishedMs : Date.now() - 86_400_000,
      }
    })
  )

  return resolved
    .filter(r => r.status === 'fulfilled' && r.value)
    .map(r => r.value)
}

async function fetchRedditVideoCategory(category) {
  const subs = REDDIT_VIDEO_SUBS[category] || 'memes+funny'
  const data = await fetchJsonWithTimeout(`https://www.reddit.com/r/${subs}/hot.json?limit=50&raw_json=1`, 4000).catch(() => null)
  const children = data?.data?.children || []
  const out = []
  for (const entry of children) {
    const mapped = redditVideo(entry?.data)
    if (!mapped || SPAM_TITLE_RE.test(mapped.title)) continue
    const safeVideo = isSafeAllowedUrl(mapped.videoUrl, ALLOWED_VIDEO_HOSTS)
    if (!safeVideo) continue
    out.push({
      ...mapped,
      id: `vmp4_${category.slice(0, 4)}_${String(entry.data.id || '').slice(0, 16)}`,
      category,
      proxyVideoUrl: toVideoProxyUrl(safeVideo.toString()),
    })
  }
  return out
}

function mergeItemsIntoCache(freshItems, categoryScope = null) {
  const byId = new Map()
  const seenUrls = new Set()
  const seenTitles = new Set()

  const addIfUnique = item => {
    if (!item || byId.has(item.id)) return
    const urlKey = normalizeUrlKey(item.videoUrl)
    if (urlKey && seenUrls.has(urlKey)) return
    const titleKey = normalizeTitleKey(item.title)
    if (titleKey && seenTitles.has(titleKey)) return
    byId.set(item.id, item)
    if (urlKey) seenUrls.add(urlKey)
    if (titleKey) seenTitles.add(titleKey)
  }

  for (const item of freshItems) addIfUnique(item)
  for (const item of videoCache.items) addIfUnique(item)

  const capped = [...byId.values()].slice(0, 800)
  const now = Date.now()
  if (categoryScope) categoryMeta.set(categoryScope, { fetchedAt: now })

  videoCache = {
    items: capped,
    version: videoCache.version + 1,
    expiresAt: now + CACHE_TTL_MS,
    hasExternal: capped.length > 0,
  }
  rankedCache.clear()
  return capped
}

let endlessPageOffset = 0
let endlessEmptyStreak = 0
let refillPromise = null
const MAX_ENDLESS_EMPTY_STREAK = 3

async function refillEndlessPool() {
  if (endlessEmptyStreak >= MAX_ENDLESS_EMPTY_STREAK) return videoCache.items
  if (refillPromise) return refillPromise
  refillPromise = (async () => {
    const beforeCount = videoCache.items.length
    endlessPageOffset += 30
    const sortIdx = endlessPageOffset % 60 === 0 ? 0 : 1
    const settled = await Promise.allSettled([
      ...PEERTUBE_FEEDS.map(feed => fetchPeerTubeFeed(feed, { sort: feed.sorts[sortIdx], start: endlessPageOffset, limitDetails: 14 })),
    ])
    const fresh = settled.filter(r => r.status === 'fulfilled').flatMap(r => r.value)
    if (fresh.length > 0) {
      mergeItemsIntoCache(fresh, null)
    }
    const added = videoCache.items.length - beforeCount
    if (added > 0) endlessEmptyStreak = 0
    else endlessEmptyStreak++
    return videoCache.items
  })()
  try {
    return await refillPromise
  } finally {
    refillPromise = null
  }
}

async function refreshCategory(category, { force = false } = {}) {
  if (!STRICT_CATEGORIES.has(category)) return videoCache.items
  const meta = categoryMeta.get(category)
  if (!force && meta && Date.now() - meta.fetchedAt < CATEGORY_REFRESH_COOLDOWN_MS) {
    return videoCache.items
  }
  if (categoryRefreshPromises.has(category)) return categoryRefreshPromises.get(category)

  const promise = (async () => {
    const [redditItems, ...peerBatches] = await Promise.all([
      fetchRedditVideoCategory(category),
      ...PEERTUBE_FEEDS.map(feed => fetchPeerTubeFeed(feed, { search: category === 'trending' ? '' : category, limitDetails: 8 }).catch(() => [])),
    ])
    const fresh = [...redditItems, ...peerBatches.flat()]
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
    const settled = await Promise.allSettled([
      ...PEERTUBE_FEEDS.map(feed => fetchPeerTubeFeed(feed, { sort: feed.sorts[0], start: 0, limitDetails: 14 })),
      ...PEERTUBE_FEEDS.map(feed => fetchPeerTubeFeed(feed, { sort: feed.sorts[1], start: 0, limitDetails: 10 })),
      fetchRedditVideoCategory('trending'),
    ])
    const fresh = settled.filter(r => r.status === 'fulfilled').flatMap(r => r.value)
    if (fresh.length > 0) {
      endlessEmptyStreak = 0
      mergeItemsIntoCache(fresh)
      // Pre-warm first 12 thumbnails and first 6 compact MP4 clips immediately on boot.
      if (process.env.VERCEL !== '1') {
        warmTopMedia(videoCache.items.slice(0, 12), { warmVideos: 6 })
      }
    } else {
      videoCache.expiresAt = Date.now() + CATEGORY_REFRESH_COOLDOWN_MS
    }
    return videoCache.items
  })()
  try {
    return await refreshPromise
  } finally {
    refreshPromise = null
  }
}

export function warmVideoMemeCache() {
  refreshExternalVideos().catch(() => {})
}

function countCategoryItems(items, category) {
  if (category === 'all') return items.length
  return items.filter(item => item.category === category).length
}

async function loadVideosForRequest(category, forceRefresh = false) {
  if (forceRefresh) {
    if (STRICT_CATEGORIES.has(category)) await refreshCategory(category, { force: true })
    else await refreshExternalVideos()
    return videoCache.items
  }

  if (!videoCache.items.length) {
    await refreshExternalVideos()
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
    if (count < 6 || isStale) refreshCategory(category).catch(() => {})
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
    const urlKey = normalizeUrlKey(item.videoUrl)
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
      await refillEndlessPool().catch(() => {})
    }

    const all = await loadVideosForRequest(category, forceRefresh)
    const tasteSig = tasteParam.slice(0, 600)

    const cacheKey = `vidmp4_v${videoCache.version}|${category}|${q}|${mode}|${effectiveSeed}|${regions.join(',')}|${languages.join(',')}|${includeInternational ? 1 : 0}|${intlRatio}|${topics.join(',')}|${tasteSig}`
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
        for (const key of Object.keys(buckets)) weights[key] ||= 0.25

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
    const canRefill = !q && endlessEmptyStreak < MAX_ENDLESS_EMPTY_STREAK
    // Proactively refill in the background before the user hits the end of the pool.
    if (canRefill && remaining <= 24 && !cursorState.refill) {
      refillEndlessPool().catch(() => {})
    }
    const nextRefill = canRefill && remaining === 0 && !cursorState.refill && pageItems.length > 0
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

    if (pageItems.length > 0 && process.env.VERCEL !== '1') {
      warmTopMedia(pageItems, { warmVideos: 4 })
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

async function fetchAndCacheAsset(cacheKey, maxBytes = CACHE_ITEM_MAX_BYTES) {
  if (inflightMedia.has(cacheKey)) return inflightMedia.get(cacheKey)
  const promise = (async () => {
    const upstream = await fetch(cacheKey, {
      redirect: 'error',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
      headers: { 'User-Agent': 'UniversalStickerExtractor/3.0' },
    })
    if (!upstream.ok || !upstream.body) return null
    const rawMime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    const contentType = resolveSafeContentType(rawMime, new URL(cacheKey), MP4_EXT_RE.test(cacheKey.split('?')[0]) || /\/DASH_\d+$/i.test(cacheKey.split('?')[0]) ? 'video' : 'image')
    if (!contentType) {
      await upstream.body.cancel().catch(() => {})
      return null
    }
    const declaredLen = Number(upstream.headers.get('content-length')) || 0
    if (declaredLen > maxBytes) {
      await upstream.body.cancel().catch(() => {})
      return null
    }
    const chunks = []
    let totalBytes = 0
    const reader = upstream.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        totalBytes += value.byteLength
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {})
          return null
        }
        chunks.push(value)
      }
    }
    const buffer = Buffer.concat(chunks, totalBytes)
    setMediaCache(cacheKey, buffer, contentType)
    return { buffer, contentType }
  })()

  inflightMedia.set(cacheKey, promise)
  try {
    return await promise
  } finally {
    inflightMedia.delete(cacheKey)
  }
}

function enqueueWarmProxyUrl(rawProxy, maxBytes, queue, seen) {
  if (!rawProxy || !rawProxy.startsWith('/api/meme-video?url=')) return
  let target = ''
  try {
    target = decodeURIComponent(rawProxy.slice('/api/meme-video?url='.length))
  } catch {
    return
  }
  const checked = isSafeProxyTarget(target)
  if (!checked) return
  const key = checked.parsed.toString()
  if (seen.has(key) || mediaCache.has(key) || inflightMedia.has(key)) return
  seen.add(key)
  queue.push({ key, maxBytes })
}

function warmTopMedia(items, { warmVideos = 4 } = {}) {
  const queue = []
  const seen = new Set()
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    enqueueWarmProxyUrl(item?.previewProxyUrl, 512 * 1024, queue, seen)
    if (i < warmVideos) enqueueWarmProxyUrl(item?.proxyVideoUrl, CACHE_ITEM_MAX_BYTES, queue, seen)
  }
  const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length > 0) {
      const task = queue.shift()
      if (!task) break
      await fetchAndCacheAsset(task.key, task.maxBytes).catch(() => {})
    }
  })
  void Promise.all(workers)
}

function sendCachedAsset(req, res, cached) {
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
  const checked = isSafeProxyTarget(getQueryParam(req, 'url'))
  if (!checked) {
    res.status(400).send('Invalid or disallowed meme video URL.')
    return
  }
  const cacheKey = checked.parsed.toString()
  const cached = getMediaFromCache(cacheKey)
  if (cached) {
    sendCachedAsset(req, res, cached)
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
      res.status(upstream.status === 416 ? 416 : 502).send('Upstream media unavailable.')
      return
    }
    const rawMime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    const contentType = resolveSafeContentType(rawMime, checked.parsed, checked.kind)
    if (!contentType) {
      await upstream.body.cancel().catch(() => {})
      res.status(415).send('Unsupported media content type.')
      return
    }
    const declaredLen = Number(upstream.headers.get('content-length')) || 0
    if (declaredLen > MAX_VIDEO_BYTES) {
      await upstream.body.cancel().catch(() => {})
      res.status(413).send('Media exceeds size limit.')
      return
    }

    res.status(upstream.status)
    res.setHeader('Content-Type', contentType)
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
      setMediaCache(cacheKey, Buffer.concat(cacheChunks, cacheBytes), contentType)
    }
  } catch {
    if (!res.headersSent) res.status(502).send('Failed to fetch meme video.')
    else res.end()
  }
}
