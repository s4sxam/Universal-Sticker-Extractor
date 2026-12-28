import { fetchPopularMemesApi, fetchVideoMemesApi, fetchSoundFxApi } from './feedRequest.js'
import { loadTasteProfile, serializeTasteWeights, combinedWeights, diversifyFeed } from './tasteProfile.js'

const endpoints = {
  mixed: fetchPopularMemesApi,
  image: fetchPopularMemesApi,
  video: fetchVideoMemesApi,
  audio: fetchSoundFxApi,
}
const snapshots = new Map()
const pending = new Map()
const prefix = 'sticker-feed-v2:'
const sessionIndex = prefix + 'index'
const maxAge = 30 * 60000
const freshAge = 90000
const mediaId = (item) => item.audioUrl || item.videoUrl || item.imageUrl || item.id

export function networkPlan(
  connection = globalThis.navigator?.connection,
  height = globalThis.innerHeight || 800,
) {
  const saver = Boolean(connection?.saveData)
  const slow =
    saver ||
    /^(slow-2g|2g|3g)$/.test(connection?.effectiveType) ||
    (connection?.rtt || 0) > 300 ||
    (connection?.downlink > 0 && connection.downlink < 1.8)
  return {
    initial: saver ? 8 : slow ? 12 : 20,
    margin: saver ? 120 : Math.round(Math.min(1800, Math.max(640, height * (slow ? 1.35 : 1)))),
    posters: saver ? 0 : slow ? 2 : 4,
  }
}

export function feedKey({
  media = 'mixed',
  language = '',
  mood = '',
  category = 'all',
  query = '',
  mode = 'auto',
  prefs,
}) {
  return JSON.stringify({
    media,
    language,
    mood,
    category,
    q: query.trim(),
    mode,
    regions: prefs.regions,
    langs: prefs.languages,
    topics: prefs.topics,
    includeInternational: prefs.includeInternational,
    intlRatio: prefs.intlRatio,
  })
}

export const isFresh = (snapshot) => Boolean(snapshot && Date.now() - snapshot.savedAt < freshAge)

function keep(snapshot) {
  snapshots.delete(snapshot.key)
  snapshots.set(snapshot.key, snapshot)
  if (snapshots.size > 8) snapshots.delete(snapshots.keys().next().value)
}

export function readFeed(key) {
  const memory = snapshots.get(key)
  if (memory && Date.now() - memory.savedAt < maxAge) return memory
  snapshots.delete(key)
  if (JSON.parse(key).q) return null
  try {
    const row = JSON.parse(sessionStorage.getItem(prefix + key))
    if (
      row?.key !== key ||
      !Array.isArray(row.items) ||
      !row.items.length ||
      !row.rank ||
      !Number.isFinite(row.savedAt) ||
      Date.now() - row.savedAt >= maxAge
    )
      return null
    keep(row)
    return row
  } catch {
    return null
  }
}

function rememberFirst(snapshot) {
  if (!snapshot.items.length) return
  keep(snapshot)
  // Only the first page of non-search feeds survives a reload in this tab.
  if (JSON.parse(snapshot.key).q) return
  try {
    const keys = JSON.parse(sessionStorage.getItem(sessionIndex) || '[]').filter((k) => k !== snapshot.key)
    keys.push(snapshot.key)
    while (keys.length > 6) sessionStorage.removeItem(prefix + keys.shift())
    sessionStorage.setItem(sessionIndex, JSON.stringify(keys))
    sessionStorage.setItem(prefix + snapshot.key, JSON.stringify(snapshot))
  } catch {
    /* Storage is optional. */
  }
}

export function clearFeedCache() {
  for (const job of pending.values()) job.controller.abort()
  pending.clear()
  snapshots.clear()
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(prefix)) sessionStorage.removeItem(key)
  } catch {
    /* Storage is optional. */
  }
}

function initialRank(refreshFrom) {
  const profile = loadTasteProfile()
  return {
    seed: refreshFrom ? String(Date.now()) : String(Math.floor(Date.now() / 300000)),
    taste: serializeTasteWeights(profile),
    excludeIds: profile.hiddenIds.slice(-300),
    seenIds: profile.seenIds.slice(-80),
    recentIds: refreshFrom?.items.slice(0, 40).map((item) => item.id) || [],
  }
}

export function mergePage(existing, items) {
  const ids = new Set(existing.map((i) => i.id))
  const urls = new Set(existing.map(mediaId))
  const fresh = []
  for (const item of items) {
    const url = mediaId(item)
    if (ids.has(item.id) || urls.has(url)) continue
    ids.add(item.id)
    urls.add(url)
    fresh.push(item)
  }
  return fresh
}

async function fetchPage(key, rank, signal, previous, refresh = false) {
  const params = JSON.parse(key)
  const { media } = params
  const initial = networkPlan().initial
  const limit = previous ? (media === 'audio' ? 24 : 20) : media === 'audio' ? initial + 4 : initial
  let cursor = previous?.nextCursor || ''
  const existing = previous?.items || []
  let data, fresh
  // A serverless cold start can have a slightly different catalogue. Look past
  // duplicate pages without looping forever if the upstream cursor stalls.
  for (let attempt = 0; attempt < 3; attempt++) {
    data = await endpoints[media]({ ...params, ...rank, refresh, limit, cursor, compact: true }, signal)
    if (signal.aborted) throw signal.reason
    fresh = mergePage(existing, data.items)
    if (fresh.length || !data.nextCursor || cursor === data.nextCursor) break
    cursor = data.nextCursor
  }
  if (previous && !params.q && fresh.length) {
    const profile = loadTasteProfile()
    fresh = diversifyFeed(fresh, {
      previous: existing,
      seed: rank.seed,
      seen: new Set(profile.seenIds),
      weights: combinedWeights(profile),
    })
  }
  return {
    key,
    rank,
    items: existing.concat(fresh),
    savedAt: previous?.savedAt || Date.now(),
    nextCursor: fresh.length && data.hasMore ? data.nextCursor : null,
    detectedMode: data.detectedMode,
    counts: data.categoryCounts,
    moodCounts: data.moodCounts,
    total: data.totalEstimate,
  }
}

// A route preload and React (including StrictMode's remount) share one request.
// Abort after the last subscriber has gone, allowing a same-tick handoff.
export function firstPage(key, signal, refreshFrom = null) {
  if (signal?.aborted) return Promise.reject(signal.reason)
  let job = pending.get(key)
  if (refreshFrom && job) {
    job.controller.abort()
    job = null
  }
  if (!job || job.controller.signal.aborted) {
    const controller = new AbortController()
    job = { controller, users: 0 }
    pending.set(key, job)
    job.promise = fetchPage(key, initialRank(refreshFrom), controller.signal, null, Boolean(refreshFrom))
      .then((result) => {
        if (!controller.signal.aborted) rememberFirst(result)
        return result
      })
      .finally(() => {
        if (pending.get(key) === job) pending.delete(key)
      })
  }
  job.users++
  let done = false
  const release = () => {
    if (done) return
    done = true
    signal?.removeEventListener('abort', release)
    job.users--
    queueMicrotask(() => {
      if (!job.users && pending.get(key) === job) job.controller.abort()
    })
  }
  signal?.addEventListener('abort', release, { once: true })
  return job.promise.finally(release)
}

export async function nextPage(previous, signal) {
  const next = await fetchPage(previous.key, previous.rank, signal, previous)
  if (!signal.aborted && next.items.length <= 120 && snapshots.get(next.key)?.savedAt === previous.savedAt)
    keep(next)
  return next
}
