import { hammingDistance } from './dhash.js'

export const TASTE_STORAGE_KEY = 'sticker-taste-profile'

export const TASTE_DELTAS = Object.freeze({
  dismiss: -2.0,
  fastSkip: -0.05,
  dwell: 0.3,
  impression: 0.06,
  skipClip: -0.6,
  complete: 1.25,
  replay: 0.65,
  save: 2.4,
  like: 1.5,
  download: 2.2,
  remix: 3.0,
  share: 2.8,
})

export function createEmptyTasteProfile(now = Date.now()) {
  return { weights: {}, session: {}, seenIds: [], hiddenIds: [], updatedAt: now }
}

const clamp = (n, low, high) => Math.max(low, Math.min(high, n))
const normalized = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize()
    .trim()
    .slice(0, 40)
const generalTags = new Set([
  'meme',
  'memes',
  'templates',
  'trending',
  'reaction',
  'reactions',
  'dialogue',
  'comedy',
])

// Feature names are shared by the browser and server. Never send raw titles, queries
// or account names as learned features.
export function interestFeatures(item) {
  const tags = [...new Set((item.tags || []).map(normalized).filter((tag) => tag && !generalTags.has(tag)))].slice(
    0,
    6,
  )
  const meta = [
    ['lang', item.language],
    ['mood', item.mood],
    ['type', item.mediaType],
    ['src', item.source],
    ['topic', item.category],
  ]
  for (const [prefix, value] of meta) if (value) tags.push(prefix + '.' + normalized(value).slice(0, 32))
  return tags
}

function decayWeights(base, tags, delta, factor) {
  const next = Object.create(null)
  for (const [key, v] of Object.entries(base || {})) {
    const n = Number(v) * factor
    if (Number.isFinite(n) && Math.abs(n) >= 0.02) next[key] = n
  }
  for (const tag of new Set(tags.map(normalized))) {
    if (!tag) continue
    next[tag] = clamp((next[tag] || 0) + delta, -10, 20)
  }
  if (Object.keys(next).length <= 128) return next
  return Object.fromEntries(
    Object.entries(next)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .slice(0, 128),
  )
}

// The long-term profile halves in 14 days. Recent interests fade in 45 minutes.
export function updateTasteProfile(profile, memeTags = [], actionDelta = 0, now = Date.now()) {
  const base = profile || createEmptyTasteProfile(now)
  const elapsed = Math.max(0, now - (base.updatedAt ?? now))
  return {
    weights: decayWeights(base.weights, memeTags, actionDelta, 0.5 ** (elapsed / (14 * 86400000))),
    session: decayWeights(base.session, memeTags, actionDelta, 0.5 ** (elapsed / 2700000)),
    seenIds: Array.isArray(base.seenIds) ? base.seenIds.slice(-80) : [],
    hiddenIds: Array.isArray(base.hiddenIds) ? base.hiddenIds.slice(-300) : [],
    updatedAt: now,
  }
}

export function addHiddenMemeId(profile, memeId, now = Date.now()) {
  const base = profile || createEmptyTasteProfile(now)
  const set = new Set(Array.isArray(base.hiddenIds) ? base.hiddenIds : [])
  if (memeId) set.add(String(memeId))
  return {
    ...base,
    hiddenIds: [...set].slice(-300),
    updatedAt: now,
  }
}

export function loadTasteProfile() {
  if (typeof localStorage === 'undefined') return createEmptyTasteProfile()
  try {
    const raw = localStorage.getItem(TASTE_STORAGE_KEY)
    if (!raw) return createEmptyTasteProfile()
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return createEmptyTasteProfile()
    return {
      session: parsed.session && typeof parsed.session === 'object' ? parsed.session : {},
      seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds.slice(-80) : [],
      weights: parsed.weights && typeof parsed.weights === 'object' ? parsed.weights : {},
      hiddenIds: Array.isArray(parsed.hiddenIds) ? parsed.hiddenIds : [],
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    }
  } catch {
    return createEmptyTasteProfile()
  }
}

export function saveTasteProfile(profile) {
  if (typeof localStorage === 'undefined') return profile
  try {
    localStorage.setItem(TASTE_STORAGE_KEY, JSON.stringify(profile))
  } catch {
    /* Private browsing */
  }
  return profile
}

export function resetTasteProfile() {
  const empty = createEmptyTasteProfile()
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(TASTE_STORAGE_KEY)
    } catch {
      /* ignore */
    }
  }
  return empty
}

export function recordTasteEvent(item, actionDelta, dismissId = null) {
  if (!item) return
  const features = Array.isArray(item) ? item : interestFeatures(item)
  let profile = updateTasteProfile(loadTasteProfile(), features, actionDelta)
  const id = item.memeId || item.id
  if (id) profile.seenIds = [...profile.seenIds.filter((old) => old !== id), id].slice(-80)
  if (dismissId) profile = addHiddenMemeId(profile, dismissId)
  return saveTasteProfile(profile)
}

export function combinedWeights(profile, now = Date.now()) {
  const { weights, session } = updateTasteProfile(profile, [], 0, now)
  const mixed = Object.create(null)
  for (const key of new Set([...Object.keys(weights), ...Object.keys(session)])) {
    mixed[key] = clamp((weights[key] || 0) * 0.7 + (session[key] || 0) * 0.8, -10, 20)
  }
  return mixed
}

export function serializeTasteWeights(profile, maxTags = 28) {
  return Object.entries(combinedWeights(profile))
    .filter(([k, v]) => k && Math.abs(v) >= 0.15)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, maxTags)
    .map(([k, v]) => encodeURIComponent(k.toWellFormed?.() || k) + ':' + v.toFixed(2))
    .join(',')
    .slice(0, 1500)
}

export function interestScore(item, weights = {}) {
  const features = interestFeatures(item)
  let sum = 0
  for (const tag of features) {
    const weight = Number(weights[tag]) || 0
    const strength =
      tag.startsWith('type.') || tag.startsWith('topic.')
        ? 0.28
        : tag.startsWith('src.')
          ? 0.52
          : tag.startsWith('lang.')
            ? 0.7
            : 1
    sum += strength * Math.tanh(weight / 5)
  }
  return 0.38 * Math.tanh(sum * 0.8)
}

function deterministicJitter(seed, id) {
  const str = `${seed}:${id}`
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 1000) / 1000
}

/**
 * Hybrid meme ranking score combining region affinity, topic affinity,
 * smoothed engagement, freshness decay, asset quality, and exploration jitter.
 */
export function scoreMemeCandidate(
  meme,
  {
    prefs = {},
    taste = {},
    maxEngagement = 50000,
    seed = 'default',
    now = Date.now(),
    halfLifeHours = 24 * 30,
  } = {},
) {
  const regions = prefs.regions || ['global']
  const langs = prefs.languages || ['en']
  const includeIntl = prefs.includeInternational !== false

  // Region affinity R(m, u)
  let rScore = 0.15
  if (regions.includes(meme.region) && langs.includes(meme.language)) {
    rScore = meme.region === regions[0] ? 1.0 : 0.85
  } else if (regions.includes(meme.region) || langs.includes(meme.language)) {
    rScore = 0.75
  } else if (meme.region === 'global' && includeIntl) {
    rScore = 0.55
  }

  const tags = Array.isArray(meme.tags) ? meme.tags : []
  const hits = tags.filter((tag) => prefs.topics?.includes(tag)).length
  const tScore = Math.min(1, 0.3 + hits * 0.35)
  const tasteBias = interestScore(meme, taste.weights)
  const alreadySeen = taste.seen?.has(meme.id) ? 0.65 : 0

  // Smoothed engagement E(m)
  const L = Math.max(0, Number(meme.likes) || 0)
  const D = Math.max(0, Number(meme.downloads) || 0)
  const X = Math.max(0, Number(meme.remixes) || 0)
  const eScore = Math.min(1, Math.log1p(2 * L + 3 * D + 5 * X) / Math.log1p(Math.max(100, maxEngagement)))

  // Freshness decay F(m)
  const ageHours = meme.createdAtMs ? Math.max(0, (now - meme.createdAtMs) / 3_600_000) : 72
  const lambda = Math.LN2 / Math.max(1, halfLifeHours)
  const fScore = Math.exp(-lambda * ageHours)

  // Asset quality Q(m)
  const w = Number(meme.width) || 0
  const h = Number(meme.height) || 0
  const aspect = w && h ? w / h : Number(meme.aspectRatio) || 1
  const aspectOk = aspect >= 0.48 && aspect <= 2.3 ? 1 : 0.55
  const resOk = w >= 500 || h >= 500 ? 1 : w > 0 ? 0.72 : 0.8
  const qScore = aspectOk * 0.5 + resOk * 0.5

  // Exploration jitter
  const eps = deterministicJitter(seed, meme.id) * 0.12

  return (
    0.25 * rScore + 0.22 * tScore + 0.23 * eScore + 0.18 * fScore + 0.12 * qScore + tasteBias + eps - alreadySeen
  )
}

// Reorder only a sliding window of unseen cards. Keep the server's topic and region
// mix while avoiding runs of the same creator. Reserve occasional discovery slots.
export function diversifyFeed(items, { seed = 'feed', seen = new Set(), previous = [], weights } = {}) {
  const pool = items.map((item, index) => ({
    item,
    index,
    interest: weights ? interestScore(item, weights) : 0,
  }))
  const selected = []
  const history = previous.slice(-4)
  for (let pos = 0; pos < Math.min(items.length, 160); pos++) {
    const discovery = (previous.length + pos) % 7 === 6
    const last = history.at(-1)
    let bestIndex = 0
    let bestValue = -Infinity
    for (let k = 0; k < Math.min(pool.length, discovery ? 20 : 10); k++) {
      const { item, index, interest } = pool[k]
      let score = (pos - index) * 0.035 + interest
      if (seen.has(item.id)) score -= 1.1
      if (last?.author && last.author === item.author) score -= 0.3
      if (last?.templateId && last.templateId === item.templateId) score -= 0.34
      if (last?.source && last.source === item.source) score -= 0.085
      if (last?.mood && last.mood === item.mood) score -= 0.07
      if (discovery) {
        score += deterministicJitter(seed, item.id) * 0.42
        if (!history.some((h) => h.source === item.source)) score += 0.24
        if (!history.some((h) => h.mood === item.mood)) score += 0.14
      }
      if (score > bestValue) {
        bestIndex = k
        bestValue = score
      }
    }
    const chosen = pool.splice(bestIndex, 1)[0].item
    selected.push(chosen)
    history.push(chosen)
    if (history.length > 4) history.shift()
  }
  return selected.concat(pool.map((p) => p.item))
}

function fastSimilarity(a, b) {
  if (a.author && a.author === b.author) return 0.84
  if (a.source && a.source === b.source && a.mood && a.mood === b.mood) return 0.7
  if (a.templateId && b.templateId && a.templateId === b.templateId) return 1.0
  if (a.dHash && b.dHash && hammingDistance(a.dHash, b.dHash) <= 6) return 0.72
  const tagsA = a.tagSet
  const tagsB = b.tagSet
  if (!tagsA.size || !tagsB.size) return 0
  const smaller = tagsA.size <= tagsB.size ? tagsA : tagsB
  const larger = tagsA.size <= tagsB.size ? tagsB : tagsA
  let inter = 0
  for (const x of smaller) if (larger.has(x)) inter++
  return inter / (tagsA.size + tagsB.size - inter)
}

/**
 * Maximal Marginal Relevance (MMR) diversity re-ranking.
 * Uses incremental maxSim tracking so re-ranking stays fast on large live feeds.
 */
export function mmrRerank(scoredItems, alpha = 0.78, limit = scoredItems.length) {
  const n = scoredItems.length
  if (n <= 1 || limit <= 0) return scoredItems.slice(0, Math.max(0, limit))
  const target = Math.min(n, limit)

  const entries = scoredItems
    .slice()
    .sort((a, b) => b._score - a._score)
    .map((item) => ({
      item,
      score: alpha * item._score,
      templateId: item.templateId || '',
      author: item.author,
      source: item.source,
      mood: item.mood,
      dHash: item.dHash || '',
      tagSet: new Set((item.tags || []).map((t) => String(t).toLowerCase())),
      maxSim: 0,
      used: false,
    }))

  const penalty = 1 - alpha
  const selected = []
  let lastPicked = null

  for (let step = 0; step < target; step++) {
    let bestIdx = -1
    let bestVal = -Infinity
    for (let i = 0; i < n; i++) {
      const e = entries[i]
      if (e.used) continue
      if (lastPicked && e.maxSim < 1) {
        const sim = fastSimilarity(e, lastPicked)
        if (sim > e.maxSim) e.maxSim = sim
      }
      const mmr = e.score - penalty * e.maxSim
      if (mmr > bestVal) {
        bestVal = mmr
        bestIdx = i
      }
    }
    if (bestIdx === -1) break
    const chosen = entries[bestIdx]
    chosen.used = true
    selected.push(chosen.item)
    lastPicked = chosen
  }
  return selected
}
