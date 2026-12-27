import { isIP } from 'node:net'
import { computeRegionWeights, interleaveByRegion } from '../src/services/regionMix.js'
import { searchMemes } from '../src/services/memeSearch.js'
import { dedupeByDHash } from '../src/services/dhash.js'
import { scoreMemeCandidate, mmrRerank } from '../src/services/tasteProfile.js'

const MAX_AUDIO_BYTES = (process.env.VERCEL === '1' ? 4 : 6) * 1024 * 1024
const MAX_FX_ITEM_BYTES = 1.5 * 1024 * 1024
const CACHE_TTL_MS = 20 * 60 * 1000
const CATEGORY_REFRESH_COOLDOWN_MS = 30 * 1000
const OPENVERSE_COOLDOWN_MS = 60 * 1000
const RANKED_CACHE_TTL_MS = 60 * 1000
const RANKED_CACHE_MAX = 80
const AUDIO_CACHE_MAX_ENTRIES = process.env.VERCEL === '1' ? 24 : 260
const AUDIO_CACHE_MAX_BYTES = (process.env.VERCEL === '1' ? 8 : 48) * 1024 * 1024
const AUDIO_CACHE_TTL_MS = 30 * 60 * 1000
const UPSTREAM_TIMEOUT_MS = 6000
const MAX_FX_DURATION_SEC = 45

const ALLOWED_AUDIO_HOSTS = new Set([
  'cdn.freesound.org',
  'upload.wikimedia.org',
  'archive.org',
])

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'application/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
])

const AUDIO_EXT_RE = /\.(mp3|ogg|oga|wav|webm|m4a|aac)$/i
const SPAM_TITLE_RE = /\b(telegram\s*@|t\.me\/|onlyfans|crypto\s*airdrop|join\s+my\s+(server|channel|group)|dm\s+for\s+promo|link\s+in\s+bio)\b/i

const STRICT_CATEGORIES = new Set([
  'trending',
  'reaction',
  'comedy',
  'cartoon',
  'alerts',
  'gaming',
  'anime',
  'animals',
  'bollywood',
  'cricket',
])

/**
 * Free, key-free Sound FX sources mapped to categories, regions, and tags.
 * - Internet Archive collections return fast, direct MP3/OGG metadata.
 * - Wikimedia Commons returns open-licensed sound effect files.
 * - Openverse (source=freesound) enriches live categories with cooldown protection.
 */
const ARCHIVE_COLLECTIONS = [
  {
    id: 'slack_sfx',
    source: 'Internet Archive · Slack SFX',
    author: 'Slack Archive',
    category: 'alerts',
    region: 'global',
    language: 'en',
    tags: ['alerts', 'notification', 'ping', 'ui', 'reaction'],
    likes: 14106,
    maxItems: 24,
  },
  {
    id: 'HannaBarberaCartoonSoundFX',
    source: 'Internet Archive · Cartoon FX',
    author: 'Hanna-Barbera Archive',
    category: 'cartoon',
    region: 'global',
    language: 'en',
    tags: ['cartoon', 'comedy', 'funny', 'classic', 'reaction'],
    likes: 6879,
    maxItems: 70,
  },
  {
    id: 'Sound_Effects',
    source: 'Internet Archive · Classic SFX',
    author: 'Archive Sound FX',
    category: 'comedy',
    region: 'global',
    language: 'en',
    tags: ['comedy', 'reaction', 'meme', 'classic', 'sfx'],
    likes: 12161,
    maxItems: 50,
  },
  {
    id: 'WilliamDyerSoundEffectsLibrary',
    source: 'Internet Archive · SFX Library',
    author: 'William Dyer Archive',
    category: 'trending',
    region: 'global',
    language: 'en',
    tags: ['trending', 'sfx', 'reaction', 'sound'],
    likes: 5595,
    maxItems: 50,
  },
]

const WIKIMEDIA_CATEGORIES = [
  { title: 'Category:Audio_files_of_sound_effects', category: 'reaction', region: 'global', language: 'en', tags: ['reaction', 'sfx', 'wikimedia'] },
  { title: 'Category:Sound_effects', category: 'trending', region: 'global', language: 'en', tags: ['trending', 'sfx', 'wikimedia'] },
]

const OPENVERSE_QUERIES = {
  trending: { q: 'airhorn', region: 'global', language: 'en', tags: ['trending', 'meme', 'airhorn', 'reaction'] },
  reaction: { q: 'laugh track', region: 'global', language: 'en', tags: ['reaction', 'laugh', 'comedy'] },
  comedy: { q: 'cartoon boing', region: 'global', language: 'en', tags: ['comedy', 'cartoon', 'funny'] },
  gaming: { q: 'game sound effect', region: 'global', language: 'en', tags: ['gaming', 'sfx', 'level'] },
  anime: { q: 'anime sound effect', region: 'jp', language: 'ja', tags: ['anime', 'sfx', 'japanese'] },
  animals: { q: 'cat meow', region: 'global', language: 'en', tags: ['animals', 'cat', 'pets'] },
  alerts: { q: 'notification ding', region: 'global', language: 'en', tags: ['alerts', 'ping', 'notification'] },
  bollywood: { q: 'tabla', region: 'in', language: 'hi', tags: ['bollywood', 'hindi', 'desi', 'india'] },
  cricket: { q: 'stadium cheer', region: 'in', language: 'cricket', tags: ['cricket', 'sports', 'crowd'] },
  cartoon: { q: 'slide whistle', region: 'global', language: 'en', tags: ['cartoon', 'comedy', 'whistle'] },
}

const GENERIC_TITLES = new Set([
  'sound', 'sfx', 'audio', 'effect', 'clip', 'track', 'untitled', 'test', 'sample',
])

function inferCategoryFromTitle(title, fallbackCategory) {
  const s = String(title || '').toLowerCase()
  if (/\b(cat|dog|bark|meow|bird|duck|cow|rooster|wolf|lion|animal|frog|horse|pig|monkey|owl)\b/.test(s)) return 'animals'
  if (/\b(game|laser|level|coin|power\s*up|xp|hit|boom|explosion|blast|sword|gun|shot|arcade|8bit|beep)\b/.test(s)) return 'gaming'
  if (/\b(alert|ding|bell|chime|ping|knock|notify|pop|click|knock|ring|alarm|siren|whistle)\b/.test(s)) return 'alerts'
  if (/\b(laugh|giggle|applause|cheer|crowd|clap|snicker|cackle|chuckle|snort|fart|burp|scream)\b/.test(s)) return 'reaction'
  if (/\b(boing|bonk|klonk|zip|splat|squish|slip|crash|cartoon|skid|ricochet|twang|spring|horn)\b/.test(s)) return 'cartoon'
  if (/\b(anime|manga|kawaii|nani|kun|chan)\b/.test(s)) return 'anime'
  if (/\b(tabla|dhol|sitar|bollywood|desi|india|hindi)\b/.test(s)) return 'bollywood'
  if (/\b(cricket|stadium|bat|umpire|ipl)\b/.test(s)) return 'cricket'
  return fallbackCategory
}

function cleanFxTitle(rawName) {
  return String(rawName || '')
    .replace(/^File:/i, '')
    .replace(/\.(mp3|ogg|oga|wav|webm|m4a|aac)$/i, '')
    .replace(/^\d+[\s._-]+/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
}

function normalizeUrlKey(rawUrl) {
  const s = String(rawUrl || '').toLowerCase()
  const q = s.indexOf('?')
  return q > 0 ? s.slice(0, q) : s
}

function normalizeTitleKey(rawTitle) {
  const cleaned = String(rawTitle || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  if (cleaned.length < 6 || GENERIC_TITLES.has(cleaned.replace(/\s+/g, ''))) return ''
  return cleaned
}

function isSafeArchiveRedirectUrl(rawUrl) {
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
  if (host !== 'archive.org' && !host.endsWith('.archive.org')) return null
  if (!AUDIO_EXT_RE.test(parsed.pathname)) return null
  return parsed
}

function isSafeSoundFxUrl(rawUrl) {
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
  if (!ALLOWED_AUDIO_HOSTS.has(host)) return null
  if (!AUDIO_EXT_RE.test(parsed.pathname)) return null
  return parsed
}

function toAudioProxyUrl(rawUrl) {
  return '/api/sound-fx-audio?url=' + encodeURIComponent(rawUrl)
}

function parseArchiveDuration(raw) {
  if (raw === undefined || raw === null) return 0
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0
  const s = String(raw).trim()
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s)
  const parts = s.split(':').map(Number)
  if (parts.every(Number.isFinite)) {
    return parts.reduce((acc, n) => acc * 60 + n, 0)
  }
  return 0
}

function encodeArchiveFilePath(fileName) {
  if (typeof fileName !== 'string' || !fileName || fileName.startsWith('/') || fileName.includes('\\')) return null
  const segments = fileName.split('/')
  if (segments.some(seg => !seg || seg === '.' || seg === '..')) return null
  return segments.map(encodeURIComponent).join('/')
}

let soundCache = {
  items: [],
  version: 0,
  expiresAt: 0,
  hasExternal: false,
}
const categoryMeta = new Map()
const categoryRefreshPromises = new Map()
let refreshPromise = null
let lastOpenverseAt = 0
const rankedCache = new Map()
const resolvedArchiveUrls = new Map()
const RESOLVED_URL_TTL_MS = 6 * 60 * 60 * 1000
const audioCache = new Map()
const inflightAudio = new Map()
let audioCacheBytes = 0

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

function getAudioFromCache(key) {
  const entry = audioCache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    audioCacheBytes -= entry.buffer.byteLength
    audioCache.delete(key)
    return null
  }
  audioCache.delete(key)
  audioCache.set(key, entry)
  return entry
}

function setAudioCache(key, buffer, contentType) {
  if (buffer.byteLength > MAX_FX_ITEM_BYTES) return
  if (audioCache.has(key)) {
    audioCacheBytes -= audioCache.get(key).buffer.byteLength
    audioCache.delete(key)
  }
  audioCache.set(key, { buffer, contentType, expiresAt: Date.now() + AUDIO_CACHE_TTL_MS })
  audioCacheBytes += buffer.byteLength
  while (audioCache.size > AUDIO_CACHE_MAX_ENTRIES || audioCacheBytes > AUDIO_CACHE_MAX_BYTES) {
    const oldest = audioCache.keys().next().value
    if (oldest === undefined) break
    audioCacheBytes -= audioCache.get(oldest).buffer.byteLength
    audioCache.delete(oldest)
  }
}

async function fetchArchiveCollection(collection) {
  const data = await fetchJsonWithTimeout(`https://archive.org/metadata/${encodeURIComponent(collection.id)}/files`)
  const files = Array.isArray(data?.result) ? data.result : []
  const byStem = new Map()

  for (const file of files) {
    if (!file?.name || !AUDIO_EXT_RE.test(file.name)) continue
    const size = Number(file.size) || 0
    if (size < 1000 || size > MAX_FX_ITEM_BYTES) continue
    const duration = parseArchiveDuration(file.length)
    if (duration > 0 && (duration < 0.2 || duration > MAX_FX_DURATION_SEC)) continue
    const isMp3 = /\.mp3$/i.test(file.name)
    const stem = file.name.replace(AUDIO_EXT_RE, '').toLowerCase()
    const prev = byStem.get(stem)
    // Prefer MP3 over OGG/WAV for universal playback compatibility
    if (!prev || (isMp3 && !/\.mp3$/i.test(prev.name))) {
      byStem.set(stem, { ...file, duration })
    }
  }

  const out = []
  const now = Date.now()
  let idx = 0
  for (const file of byStem.values()) {
    if (out.length >= collection.maxItems) break
    const encodedPath = encodeArchiveFilePath(file.name)
    if (!encodedPath) continue
    const audioUrl = `https://archive.org/download/${encodeURIComponent(collection.id)}/${encodedPath}`
    const safe = isSafeSoundFxUrl(audioUrl)
    if (!safe) continue
    const title = cleanFxTitle(file.title || file.name)
    if (!title || SPAM_TITLE_RE.test(title)) continue
    const category = inferCategoryFromTitle(title, collection.category)
    const titleWords = title.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(w => w.length >= 3).slice(0, 6)
    const rawKey = `${collection.id}_${file.name}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(-28)
    out.push({
      id: `sfx_ia_${rawKey}`,
      title,
      category,
      mediaType: 'audio',
      region: collection.region,
      language: collection.language,
      source: collection.source,
      author: collection.author,
      audioUrl: safe.toString(),
      proxyUrl: toAudioProxyUrl(safe.toString()),
      format: file.name.split('.').pop()?.toLowerCase() || 'mp3',
      duration: Math.round((file.duration || 0) * 100) / 100,
      sizeBytes: Number(file.size) || 0,
      likes: Math.max(50, collection.likes - idx * 45),
      tags: [...new Set([...collection.tags, category, ...titleWords])],
      createdAtMs: now - (idx + 1) * 1_800_000,
    })
    idx++
  }
  return out
}

async function fetchWikimediaCategory(entry) {
  const membersData = await fetchJsonWithTimeout(
    `https://commons.wikimedia.org/w/api.php?action=query&list=categorymembers&cmtitle=${encodeURIComponent(entry.title)}&cmtype=file&cmlimit=40&format=json`
  )
  const titles = (membersData?.query?.categorymembers || [])
    .map(m => m?.title)
    .filter(t => typeof t === 'string' && /\.(mp3|ogg|oga|wav)$/i.test(t))
    .slice(0, 30)
  if (!titles.length) return []

  const infoData = await fetchJsonWithTimeout(
    `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(titles.join('|'))}&prop=imageinfo&iiprop=url|mime|size&format=json`
  )
  const pages = Object.values(infoData?.query?.pages || {})
  const out = []
  const now = Date.now()

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]
    const info = page?.imageinfo?.[0]
    if (!info?.url) continue
    const size = Number(info.size) || 0
    if (size < 1000 || size > MAX_FX_ITEM_BYTES) continue
    const duration = Number(info.duration) || 0
    if (duration > 0 && (duration < 0.2 || duration > MAX_FX_DURATION_SEC)) continue
    const cleanUrl = String(info.url).split('?')[0]
    const safe = isSafeSoundFxUrl(cleanUrl)
    if (!safe) continue
    const title = cleanFxTitle(page.title)
    if (!title || SPAM_TITLE_RE.test(title)) continue
    const category = inferCategoryFromTitle(title, entry.category)
    const titleWords = title.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(w => w.length >= 3).slice(0, 6)
    out.push({
      id: `sfx_wm_${String(page.pageid || i).replace(/[^a-zA-Z0-9_-]/g, '')}`,
      title,
      category,
      mediaType: 'audio',
      region: entry.region,
      language: entry.language,
      source: 'Wikimedia Commons',
      author: 'Wikimedia',
      audioUrl: safe.toString(),
      proxyUrl: toAudioProxyUrl(safe.toString()),
      format: cleanUrl.split('.').pop()?.toLowerCase() || 'ogg',
      duration: Math.round(duration * 100) / 100,
      sizeBytes: size,
      likes: 600 + (pages.length - i) * 20,
      tags: [...new Set([...entry.tags, category, ...titleWords])],
      createdAtMs: now - (i + 1) * 3_600_000,
    })
  }
  return out
}

async function fetchOpenverseCategory(category) {
  const cfg = OPENVERSE_QUERIES[category]
  if (!cfg) return []
  const now = Date.now()
  if (now - lastOpenverseAt < OPENVERSE_COOLDOWN_MS) return []
  lastOpenverseAt = now

  const data = await fetchJsonWithTimeout(
    `https://api.openverse.org/v1/audio/?q=${encodeURIComponent(cfg.q)}&page_size=20&source=freesound`
  )
  const results = Array.isArray(data?.results) ? data.results : []
  const out = []
  for (let i = 0; i < results.length; i++) {
    const raw = results[i]
    const safe = isSafeSoundFxUrl(raw?.url)
    if (!safe) continue
    const durationSec = (Number(raw.duration) || 0) / 1000
    if (durationSec > 0 && (durationSec < 0.2 || durationSec > MAX_FX_DURATION_SEC)) continue
    const title = cleanFxTitle(raw.title)
    if (!title || SPAM_TITLE_RE.test(title)) continue
    const rawTags = Array.isArray(raw.tags) ? raw.tags.map(t => String(t?.name || '').toLowerCase().trim()).filter(Boolean).slice(0, 6) : []
    out.push({
      id: `sfx_fs_${String(raw.id || i).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}`,
      title,
      category,
      mediaType: 'audio',
      region: cfg.region,
      language: cfg.language,
      source: 'Freesound (Openverse)',
      author: String(raw.creator || 'Freesound').slice(0, 40),
      audioUrl: safe.toString(),
      proxyUrl: toAudioProxyUrl(safe.toString()),
      format: String(raw.filetype || 'mp3').toLowerCase(),
      duration: Math.round(durationSec * 100) / 100,
      sizeBytes: 0,
      likes: 1500 + (results.length - i) * 35,
      tags: [...new Set([...cfg.tags, ...rawTags])],
      license: String(raw.license || '').slice(0, 24),
      createdAtMs: now - (i + 1) * 1_200_000,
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
    const urlKey = normalizeUrlKey(item.audioUrl)
    if (urlKey && seenUrls.has(urlKey)) return
    const titleKey = normalizeTitleKey(item.title)
    if (titleKey && seenTitles.has(titleKey)) return
    byId.set(item.id, item)
    if (urlKey) seenUrls.add(urlKey)
    if (titleKey) seenTitles.add(titleKey)
  }

  for (const item of freshItems) addIfUnique(item)
  for (const item of soundCache.items) addIfUnique(item)

  const capped = [...byId.values()].slice(0, 1500)
  const now = Date.now()
  if (categoryScope) categoryMeta.set(categoryScope, { fetchedAt: now })

  soundCache = {
    items: capped,
    version: soundCache.version + 1,
    expiresAt: now + CACHE_TTL_MS,
    hasExternal: capped.length > 0,
  }
  rankedCache.clear()
  return capped
}

let endlessRotateIdx = 0
async function refillEndlessPool(category) {
  if (STRICT_CATEGORIES.has(category)) {
    return refreshCategory(category, { force: true })
  }
  const cats = [...STRICT_CATEGORIES]
  const pick = cats[endlessRotateIdx % cats.length]
  endlessRotateIdx = (endlessRotateIdx + 1) % cats.length
  const fresh = await fetchOpenverseCategory(pick).catch(() => [])
  if (fresh.length > 0) return mergeItemsIntoCache(fresh, null)
  return soundCache.items
}

async function refreshCategory(category, { force = false } = {}) {
  if (!STRICT_CATEGORIES.has(category)) return soundCache.items
  const meta = categoryMeta.get(category)
  if (!force && meta && Date.now() - meta.fetchedAt < CATEGORY_REFRESH_COOLDOWN_MS) {
    return soundCache.items
  }
  if (categoryRefreshPromises.has(category)) return categoryRefreshPromises.get(category)

  const promise = (async () => {
    const tasks = [fetchOpenverseCategory(category).catch(() => [])]
    const matchingArchive = ARCHIVE_COLLECTIONS.filter(c => c.category === category)
    for (const col of matchingArchive) {
      tasks.push(fetchArchiveCollection(col).catch(() => []))
    }
    const matchingWiki = WIKIMEDIA_CATEGORIES.filter(w => w.category === category)
    for (const w of matchingWiki) {
      tasks.push(fetchWikimediaCategory(w).catch(() => []))
    }
    const fresh = (await Promise.all(tasks)).flat()
    if (fresh.length > 0) return mergeItemsIntoCache(fresh, category)
    categoryMeta.set(category, { fetchedAt: Date.now() })
    return soundCache.items
  })()

  categoryRefreshPromises.set(category, promise)
  try {
    return await promise
  } finally {
    categoryRefreshPromises.delete(category)
  }
}

async function refreshExternalSoundFx() {
  if (refreshPromise) return refreshPromise
  refreshPromise = (async () => {
    const settled = await Promise.allSettled([
      ...ARCHIVE_COLLECTIONS.map(col => fetchArchiveCollection(col)),
      ...WIKIMEDIA_CATEGORIES.map(entry => fetchWikimediaCategory(entry)),
      fetchOpenverseCategory('trending'),
    ])
    const fresh = []
    for (const res of settled) {
      if (res.status === 'fulfilled') fresh.push(...res.value)
    }
    if (fresh.length > 0) {
      mergeItemsIntoCache(fresh)
      if (process.env.VERCEL !== '1') {
        warmTopAudio(soundCache.items.slice(0, 24))
      }
    } else soundCache.expiresAt = Date.now() + CATEGORY_REFRESH_COOLDOWN_MS
    return soundCache.items
  })()
  try {
    return await refreshPromise
  } finally {
    refreshPromise = null
  }
}

export function warmSoundFxCache() {
  refreshExternalSoundFx().catch(() => {})
}

function countCategoryItems(items, category) {
  if (category === 'all') return items.length
  return items.filter(item => item.category === category).length
}

async function loadSoundFxForRequest(category, forceRefresh = false) {
  if (forceRefresh) {
    if (STRICT_CATEGORIES.has(category)) await refreshCategory(category, { force: true })
    else await refreshExternalSoundFx()
    return soundCache.items
  }

  const now = Date.now()
  if (!soundCache.items.length) {
    await refreshExternalSoundFx()
  }

  if (STRICT_CATEGORIES.has(category)) {
    const count = countCategoryItems(soundCache.items, category)
    const meta = categoryMeta.get(category)
    const isStale = !meta || now - meta.fetchedAt > CACHE_TTL_MS
    if (count === 0) {
      await refreshCategory(category, { force: true })
      return soundCache.items
    }
    if (count < 8 || isStale) refreshCategory(category).catch(() => {})
    return soundCache.items
  }

  if (now >= soundCache.expiresAt) {
    if (!soundCache.hasExternal) await refreshExternalSoundFx()
    else refreshExternalSoundFx().catch(() => {})
  }
  return soundCache.items
}

function dedupeByAudioUrl(items) {
  const seenUrls = new Set()
  const seenTitles = new Set()
  const out = []
  for (const item of items) {
    const urlKey = normalizeUrlKey(item.audioUrl)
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

export async function listSoundFx(req, res) {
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

    const all = await loadSoundFxForRequest(category, forceRefresh)
    const tasteSig = tasteParam.slice(0, 600)

    const cacheKey = `sfx_v${soundCache.version}|${category}|${q}|${mode}|${effectiveSeed}|${regions.join(',')}|${languages.join(',')}|${includeInternational ? 1 : 0}|${intlRatio}|${topics.join(',')}|${tasteSig}`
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
        ranked = dedupeByAudioUrl(searchRes.items)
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
        const deduped = dedupeByAudioUrl(dedupeByDHash(interleaved, 6))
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
    const nextRefill = !q && remaining === 0 && !cursorState.refill && pageItems.length > 0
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
      const lookahead = available.slice(nextOffset, nextOffset + 8)
      warmTopAudio([...pageItems, ...lookahead])
    }

    res.setHeader(
      'Cache-Control',
      forceRefresh || cursorState.refill || tasteSig || excludeSet.size > 0
        ? 'no-store'
        : soundCache.hasExternal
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
      warmed: soundCache.hasExternal,
    })
  } catch {
    res.status(502).json({ error: 'External sound FX feed is temporarily unavailable.' })
  }
}

function getResolvedArchiveUrl(url) {
  const entry = resolvedArchiveUrls.get(url)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    resolvedArchiveUrls.delete(url)
    return null
  }
  return entry.target
}

function setResolvedArchiveUrl(url, target) {
  if (resolvedArchiveUrls.size > 600) {
    const oldest = resolvedArchiveUrls.keys().next().value
    resolvedArchiveUrls.delete(oldest)
  }
  resolvedArchiveUrls.set(url, { target, expiresAt: Date.now() + RESOLVED_URL_TTL_MS })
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

async function fetchAudioUpstream(url) {
  const direct = getResolvedArchiveUrl(url)
  if (direct) {
    const fast = await fetch(direct, {
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers: { 'User-Agent': 'UniversalStickerExtractor/3.0 (https://github.com/s4sxam/universal-sticker-extractor)' },
    }).catch(() => null)
    if (fast && fast.ok && fast.body) return { upstream: fast }
    resolvedArchiveUrls.delete(url)
  }

  let upstream = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(8_000),
    headers: { 'User-Agent': 'UniversalStickerExtractor/3.0 (https://github.com/s4sxam/universal-sticker-extractor)' },
  })
  // Internet Archive /download/<id>/<file> performs a single 302 to *.archive.org.
  if (upstream.status >= 300 && upstream.status < 400) {
    const isArchiveSource = new URL(url).hostname.toLowerCase() === 'archive.org'
    const location = upstream.headers.get('location')
    await upstream.body?.cancel().catch(() => {})
    if (!isArchiveSource || !location) return { errorStatus: 502, message: 'Unexpected upstream redirect.' }
    const nextSafe = isSafeArchiveRedirectUrl(new URL(location, url).toString())
    if (!nextSafe) return { errorStatus: 400, message: 'Disallowed upstream redirect target.' }
    const target = nextSafe.toString()
    setResolvedArchiveUrl(url, target)
    upstream = await fetch(target, {
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers: { 'User-Agent': 'UniversalStickerExtractor/3.0 (https://github.com/s4sxam/universal-sticker-extractor)' },
    })
  }
  return { upstream }
}

async function fetchAndCacheAudio(cacheKey) {
  if (inflightAudio.has(cacheKey)) return inflightAudio.get(cacheKey)
  const promise = (async () => {
    const { upstream, errorStatus, message } = await fetchAudioUpstream(cacheKey)
    if (errorStatus) return { errorStatus, message }
    if (!upstream?.ok || !upstream.body) {
      return { errorStatus: 502, message: 'Upstream audio unavailable.' }
    }
    const rawMime = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!ALLOWED_AUDIO_MIMES.has(rawMime)) {
      await upstream.body.cancel().catch(() => {})
      return { errorStatus: 415, message: 'Unsupported audio content type.' }
    }
    const declaredLen = Number(upstream.headers.get('content-length')) || 0
    if (declaredLen > MAX_AUDIO_BYTES) {
      await upstream.body.cancel().catch(() => {})
      return { errorStatus: 413, message: 'Audio exceeds size limit.' }
    }

    const chunks = []
    let totalBytes = 0
    const reader = upstream.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        totalBytes += value.byteLength
        if (totalBytes > MAX_AUDIO_BYTES) {
          await reader.cancel().catch(() => {})
          return { errorStatus: 413, message: 'Audio exceeds size limit.' }
        }
        chunks.push(value)
      }
    }

    const buffer = Buffer.concat(chunks, totalBytes)
    const contentType = rawMime === 'audio/mp3' ? 'audio/mpeg' : rawMime === 'audio/x-wav' ? 'audio/wav' : rawMime
    setAudioCache(cacheKey, buffer, contentType)
    return { buffer, contentType }
  })()

  inflightAudio.set(cacheKey, promise)
  try {
    return await promise
  } finally {
    inflightAudio.delete(cacheKey)
  }
}

function warmTopAudio(items) {
  const queue = []
  const seen = new Set()
  for (const item of items) {
    const rawProxy = item?.proxyUrl
    if (!rawProxy || !rawProxy.startsWith('/api/sound-fx-audio?url=')) continue
    let target = ''
    try {
      target = decodeURIComponent(rawProxy.slice('/api/sound-fx-audio?url='.length))
    } catch {
      continue
    }
    const safe = isSafeSoundFxUrl(target)
    if (!safe) continue
    const key = safe.toString()
    if (seen.has(key) || audioCache.has(key) || inflightAudio.has(key)) continue
    seen.add(key)
    queue.push(key)
  }
  // Gentle concurrency (4 at a time) so upstream servers stay fast and unthrottled.
  const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length > 0) {
      const key = queue.shift()
      if (!key) break
      await fetchAndCacheAudio(key).catch(() => {})
    }
  })
  void Promise.all(workers)
}

function sendCachedAudio(req, res, cached) {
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

export async function proxySoundFxAudio(req, res) {
  if (!allowRead(req, res)) return
  const safeUrl = isSafeSoundFxUrl(getQueryParam(req, 'url'))
  if (!safeUrl) {
    res.status(400).send('Invalid or disallowed sound FX URL.')
    return
  }
  const cacheKey = safeUrl.toString()
  const cached = getAudioFromCache(cacheKey)
  if (cached) {
    sendCachedAudio(req, res, cached)
    return
  }
  try {
    const result = await fetchAndCacheAudio(cacheKey)
    if (result.errorStatus) {
      res.status(result.errorStatus).send(result.message)
      return
    }
    sendCachedAudio(req, res, result)
  } catch {
    res.status(502).send('Failed to fetch sound FX audio.')
  }
}
