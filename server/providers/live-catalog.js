import fs from 'node:fs'
import { digest, libraryHandler } from '../library/feed.js'
import { catalog as reviewedStaticCatalog } from '../library/catalog.js'
import { providers as legacyProviders, fetchProvider } from '../library/providers.js'
import { disabledList } from './http.js'
import { fetchImgflipMemes } from './imgflip.js'
import { fetchMemegenTemplates } from './memegen.js'
import { searchWikimediaCommons } from './wikimedia.js'
import { EXTRA_MEME_SUBREDDITS, fetchRandomMemeBatch } from './meme-api.js'

const TTL_MS = 15 * 60 * 1000
const REPLENISH_MS = 2 * 60 * 1000
const RETRY_MS = 45 * 1000
const MAX_REPLENISHED_ROWS = 3000
const MAX_CATALOG_ROWS = 6500
const MAX_SNAPSHOTS = 6
const MAX_HANDLERS = 24
const REPLENISH_BATCH_SUBS = 6

const LIVE_SOURCES = Object.freeze({
  sticker: { mode: 'rankable', reviewed: true },
  imgflip: { mode: 'rankable', reviewed: true },
  memegen: { mode: 'rankable', reviewed: true },
  wikimedia: { mode: 'rankable', reviewed: true },
  freesound: { mode: 'rankable', reviewed: true },
  banglameme: { mode: 'rankable', reviewed: true },
  soupup: { mode: 'rankable', reviewed: true },
  memeapi: { mode: 'rankable', reviewed: true },
  memedesh: { mode: 'rankable', reviewed: true },
  teluguadda: { mode: 'rankable', reviewed: true },
  myinstants: { mode: 'rankable', reviewed: true },
})

const PROVIDER_ID_BY_KEY = Object.freeze({
  bcat: 'banglameme',
  bnat: 'banglameme',
  bgl: 'banglameme',
  bsnd: 'banglameme',
  soupVideo: 'soupup',
  soupFx: 'soupup',
  cc0: 'soupup',
  funny: 'soupup',
  alerts: 'soupup',
  gamefx: 'soupup',
  whip: 'soupup',
  bangla: 'memedesh',
  bnt: 'memedesh',
  telposts: 'teluguadda',
  tamilmeme: 'memeapi',
  tamapi3: 'memeapi',
  telugumeme: 'memeapi',
  banglare: 'memeapi',
  hiimg: 'memeapi',
  bolly: 'memeapi',
  mlimg: 'memeapi',
  marimg: 'memeapi',
  memes: 'memeapi',
  crimg: 'memeapi',
  games: 'memeapi',
  cats: 'memeapi',
  anime: 'memeapi',
  wholesome: 'memeapi',
  coding: 'memeapi',
})

const LEGACY_MEME_API_SPECS = Object.freeze([
  { subreddit: 'TamilMeme', language: 'ta', region: 'in', category: 'trending' },
  { subreddit: 'TamilMemes', language: 'ta', region: 'in', category: 'trending' },
  { subreddit: 'Ni_Bondha', language: 'te', region: 'in', category: 'trending' },
  { subreddit: 'BengaliMemes', language: 'bn', region: 'in', category: 'trending' },
  { subreddit: 'IndianMeyMeys', language: 'hi', region: 'in', category: 'trending' },
  { subreddit: 'BollywoodMemes', language: 'hi', region: 'in', category: 'bollywood' },
  { subreddit: 'MalayalamMemes', language: 'ml', region: 'in', category: 'trending' },
  { subreddit: 'MarathiMemes', language: 'mr', region: 'in', category: 'trending' },
  { subreddit: 'memes', language: 'en', region: 'global', category: 'trending' },
  { subreddit: 'CricketShitpost', language: 'und', region: 'in', category: 'cricket' },
  { subreddit: 'gaming', language: 'en', region: 'global', category: 'gaming' },
  { subreddit: 'catmemes', language: 'en', region: 'global', category: 'animals' },
  { subreddit: 'Animemes', language: 'en', region: 'global', category: 'anime' },
  { subreddit: 'wholesomememes', language: 'en', region: 'global', category: 'wholesome' },
  { subreddit: 'ProgrammerHumor', language: 'en', region: 'global', category: 'coding' },
])

const ALL_REPLENISH_SUBS = Object.freeze([...LEGACY_MEME_API_SPECS, ...EXTRA_MEME_SUBREDDITS])
const DISALLOWED_HOST_RE = /(?:^|\.)(?:youtube\.com|youtu\.be|ytimg\.com|vimeo\.com|vimeocdn\.com)$/i

let myinstantsSeed = null
let coreRows = []
let coreLoadedAt = 0
let replenishedMap = new Map()
let lastReplenishAt = 0
let replenishOffset = 0
let retryAfter = 0
let inflight = null
let replenishInflight = null

const snapshots = new Map()
const handlers = new Map()
let latestVersion = ''

function isSafeHttpsUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length < 10 || rawUrl.length > 1000) return false
  try {
    const u = new URL(rawUrl)
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false
    if (DISALLOWED_HOST_RE.test(u.hostname.toLowerCase())) return false
    return true
  } catch {
    return false
  }
}

export function normalizeCatalogRow(row, providerId) {
  if (!row || typeof row !== 'object') return null
  const id = String(row.id || '').trim()
  if (!id || id.startsWith('pr-') || id.startsWith('yt-') || id.startsWith('vm-')) return null
  if (row.embed) return null
  const resolvedProvider = providerId || row.provider
  if (!resolvedProvider || !Object.hasOwn(LIVE_SOURCES, resolvedProvider)) return null
  const mediaType = row.mediaType
  if (!['image', 'video', 'audio'].includes(mediaType)) return null
  const primaryUrl = row[mediaType + 'Url']
  if (!isSafeHttpsUrl(primaryUrl)) return null
  const imageUrl = row.imageUrl && isSafeHttpsUrl(row.imageUrl) ? row.imageUrl : (mediaType === 'image' ? primaryUrl : undefined)
  const videoUrl = row.videoUrl && isSafeHttpsUrl(row.videoUrl) ? row.videoUrl : (mediaType === 'video' ? primaryUrl : undefined)
  const audioUrl = row.audioUrl && isSafeHttpsUrl(row.audioUrl) ? row.audioUrl : (mediaType === 'audio' ? primaryUrl : undefined)
  const postUrl = row.postUrl && isSafeHttpsUrl(row.postUrl) ? row.postUrl : undefined
  const preview = row.preview && isSafeHttpsUrl(row.preview) ? row.preview : undefined
  const language = String(row.language || 'en')
  const region = row.region || (language === 'en' ? 'global' : 'in')

  return {
    ...row,
    id,
    canonicalId: String(row.canonicalId || id),
    provider: resolvedProvider,
    creatorId: String(row.creatorId || `${resolvedProvider}:${String(row.source || 'catalog').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'default'}`),
    mediaType,
    language,
    region,
    ...(imageUrl ? { imageUrl } : {}),
    ...(videoUrl ? { videoUrl } : {}),
    ...(audioUrl ? { audioUrl } : {}),
    ...(postUrl ? { postUrl } : {}),
    ...(preview ? { preview } : {}),
    state: 'approved',
    visibility: 'public',
    sourceOnly: true,
    quality: Number.isFinite(Number(row.quality)) ? Number(row.quality) : 0.72,
    permissions: row.permissions || {
      index: true,
      preview: true,
      rank: true,
      play: mediaType !== 'image',
      shareLink: Boolean(postUrl),
      saveReference: false,
      download: false,
      remix: false,
      cache: false,
    },
  }
}

function loadMyinstantsSeed() {
  if (myinstantsSeed) return myinstantsSeed
  try {
    const raw = fs.readFileSync(new URL('../library/sounds.json', import.meta.url), 'utf8')
    const parsed = JSON.parse(raw)
    myinstantsSeed = Array.isArray(parsed)
      ? parsed.map((row) => normalizeCatalogRow(row, 'myinstants')).filter(Boolean)
      : []
  } catch {
    myinstantsSeed = []
  }
  return myinstantsSeed
}

export function buildSources(env = process.env) {
  const disabled = disabledList(env)
  const active = {}
  for (const [id, spec] of Object.entries(LIVE_SOURCES)) {
    if (!disabled.has(id)) active[id] = spec
  }
  return active
}

function rememberSnapshot(rows) {
  const version = digest(rows.map((x) => x.id)).slice(0, 16)
  snapshots.set(version, rows)
  while (snapshots.size > MAX_SNAPSHOTS) {
    snapshots.delete(snapshots.keys().next().value)
  }
  latestVersion = version
  return version
}

function mergeRows(baseRows, memeRows) {
  const seen = new Set()
  const merged = []
  for (const row of [...baseRows, ...memeRows]) {
    if (!row?.id || seen.has(row.id)) continue
    seen.add(row.id)
    merged.push(row)
    if (merged.length >= MAX_CATALOG_ROWS) break
  }
  return merged
}

function appendReplenished(rows) {
  let added = 0
  for (const row of rows) {
    const normalized = normalizeCatalogRow(row, 'memeapi')
    if (!normalized || replenishedMap.has(normalized.id)) continue
    replenishedMap.set(normalized.id, normalized)
    added += 1
  }
  while (replenishedMap.size > MAX_REPLENISHED_ROWS) {
    replenishedMap.delete(replenishedMap.keys().next().value)
  }
  return added
}

function countByMediaAndProvider(rows) {
  const media = { image: 0, video: 0, audio: 0 }
  const providers = {}
  for (const row of rows) {
    if (row?.mediaType && Object.hasOwn(media, row.mediaType)) media[row.mediaType] += 1
    if (row?.provider) providers[row.provider] = (providers[row.provider] || 0) + 1
  }
  return { total: rows.length, media, providers }
}

function readCursorVersion(req) {
  const raw = req.body?.cursor || req.query?.cursor
  if (typeof raw !== 'string' || !raw || raw.length > 500) return ''
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
    return typeof parsed?.catalog === 'string' ? parsed.catalog : ''
  } catch {
    return ''
  }
}

async function fetchCoreProviders(disabled) {
  const tasks = []

  if (!disabled.has('imgflip')) {
    tasks.push(fetchImgflipMemes().then((rows) => rows.map((r) => normalizeCatalogRow(r, 'imgflip'))).catch(() => []))
  }
  if (!disabled.has('memegen')) {
    tasks.push(fetchMemegenTemplates().then((rows) => rows.map((r) => normalizeCatalogRow(r, 'memegen'))).catch(() => []))
  }
  if (!disabled.has('wikimedia')) {
    tasks.push(searchWikimediaCommons({ query: 'cartoon', type: 'image', limit: 12 }).then((r) => r.items.map((x) => normalizeCatalogRow(x, 'wikimedia'))).catch(() => []))
    tasks.push(searchWikimediaCommons({ query: 'cricket', type: 'video', limit: 8 }).then((r) => r.items.map((x) => normalizeCatalogRow(x, 'wikimedia'))).catch(() => []))
    tasks.push(searchWikimediaCommons({ query: 'bell', type: 'audio', limit: 12 }).then((r) => r.items.map((x) => normalizeCatalogRow(x, 'wikimedia'))).catch(() => []))
  }

  for (const provider of legacyProviders) {
    const mappedProvider = Object.hasOwn(PROVIDER_ID_BY_KEY, provider.key) && PROVIDER_ID_BY_KEY[provider.key]
    if (!mappedProvider || mappedProvider === 'memeapi' || disabled.has(mappedProvider)) continue
    tasks.push(
      fetchProvider(provider, 7500)
        .then((rows) => rows.map((r) => normalizeCatalogRow(r, mappedProvider)))
        .catch(() => []),
    )
  }

  const results = await Promise.allSettled(tasks)
  const out = []
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      for (const item of r.value) {
        if (item) out.push(item)
      }
    }
  }
  return out
}

async function fetchMemeApiWave(specs, disabled) {
  if (disabled.has('memeapi')) return []
  const results = await Promise.allSettled(
    specs.map((spec) => fetchRandomMemeBatch({ ...spec, count: 30 })),
  )
  const out = []
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      out.push(...r.value)
    }
  }
  return out
}

async function replenishMemeApi(env = process.env) {
  if (replenishInflight) return replenishInflight
  const disabled = disabledList(env)
  if (disabled.has('memeapi')) return 0
  const batch = []
  for (let i = 0; i < REPLENISH_BATCH_SUBS; i += 1) {
    batch.push(ALL_REPLENISH_SUBS[(replenishOffset + i) % ALL_REPLENISH_SUBS.length])
  }
  replenishOffset = (replenishOffset + REPLENISH_BATCH_SUBS) % ALL_REPLENISH_SUBS.length

  replenishInflight = (async () => {
    const incoming = await fetchMemeApiWave(batch, disabled)
    lastReplenishAt = Date.now()
    const added = appendReplenished(incoming)
    if (added > 0 && coreRows.length > 0) {
      const merged = mergeRows(coreRows, [...replenishedMap.values()])
      rememberSnapshot(merged)
    }
    return added
  })()

  try {
    return await replenishInflight
  } finally {
    replenishInflight = null
  }
}

export async function getLiveCatalog({ force = false, env = process.env } = {}) {
  const now = Date.now()
  if (env.LIVE_CATALOG_MODE === 'off') {
    const rows = reviewedStaticCatalog
    const version = digest(rows).slice(0, 16)
    return { rows, version, sources: buildSources(env) }
  }

  const disabled = disabledList(env)
  const sources = buildSources(env)

  if (!force && coreLoadedAt && now - coreLoadedAt < TTL_MS && latestVersion && snapshots.has(latestVersion)) {
    if (now - lastReplenishAt >= REPLENISH_MS && !replenishInflight && !disabled.has('memeapi')) {
      void replenishMemeApi(env).catch(() => {})
    }
    return { rows: snapshots.get(latestVersion), version: latestVersion, sources }
  }

  if (!force && retryAfter > now && latestVersion && snapshots.has(latestVersion)) {
    return { rows: snapshots.get(latestVersion), version: latestVersion, sources }
  }

  if (inflight) return inflight

  inflight = (async () => {
    const seedAudio = disabled.has('myinstants') ? [] : loadMyinstantsSeed()
    const [coreFetched, memeFetched] = await Promise.all([
      fetchCoreProviders(disabled),
      fetchMemeApiWave(ALL_REPLENISH_SUBS, disabled),
    ])

    const seenCore = new Set()
    const nextCore = []
    for (const row of [...reviewedStaticCatalog, ...seedAudio, ...coreFetched]) {
      if (!row?.id || seenCore.has(row.id)) continue
      seenCore.add(row.id)
      nextCore.push(row)
    }

    appendReplenished(memeFetched)
    lastReplenishAt = Date.now()

    if (nextCore.length > reviewedStaticCatalog.length || replenishedMap.size > 0) {
      coreRows = nextCore
      coreLoadedAt = Date.now()
      retryAfter = 0
      const merged = mergeRows(coreRows, [...replenishedMap.values()])
      const version = rememberSnapshot(merged)
      return { rows: merged, version, sources }
    }

    retryAfter = Date.now() + RETRY_MS
    const fallback = mergeRows(reviewedStaticCatalog, seedAudio)
    const version = rememberSnapshot(fallback)
    return { rows: fallback, version, sources }
  })()

  try {
    return await inflight
  } finally {
    inflight = null
  }
}

export function getLiveCatalogStats() {
  const rows = latestVersion && snapshots.has(latestVersion) ? snapshots.get(latestVersion) : []
  return {
    loaded: coreLoadedAt > 0,
    version: latestVersion || null,
    replenishedPool: replenishedMap.size,
    ...countByMediaAndProvider(rows),
  }
}

export function createLiveLibraryHandler(type) {
  return async (req, res) => {
    const { rows: latestRows, version: currentVersion, sources } = await getLiveCatalog()
    const cursorVersion = readCursorVersion(req)
    const useVersion = cursorVersion && snapshots.has(cursorVersion) ? cursorVersion : currentVersion
    const rows = snapshots.get(useVersion) || latestRows
    const key = `${type}:${useVersion}:${Object.keys(sources).sort().join(',')}`
    let handler = handlers.get(key)
    if (!handler) {
      if (handlers.size >= MAX_HANDLERS) {
        handlers.delete(handlers.keys().next().value)
      }
      handler = libraryHandler(type, rows, sources, useVersion)
      handlers.set(key, handler)
    }
    return handler(req, res)
  }
}
