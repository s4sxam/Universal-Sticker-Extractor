import { hammingDistance } from './dhash.js'

export const TASTE_STORAGE_KEY = 'sticker-taste-profile'

export const TASTE_DELTAS = Object.freeze({
  dismiss: -2.0,
  fastSkip: -0.05,
  dwell: 0.3,
  like: 1.5,
  download: 2.2,
  remix: 3.0,
  share: 2.8,
})

export function createEmptyTasteProfile(now = Date.now()) {
  return { weights: {}, hiddenIds: [], updatedAt: now }
}

/**
 * Decay old tastes (half-life ~14 days) and apply clamped event delta.
 */
export function updateTasteProfile(profile, memeTags = [], actionDelta = 0, now = Date.now()) {
  const base = profile || createEmptyTasteProfile(now)
  const daysElapsed = Math.max(0, (now - (base.updatedAt || now)) / 86_400_000)
  const decay = Math.pow(0.5, daysElapsed / 14)

  const nextWeights = {}
  for (const [key, val] of Object.entries(base.weights || {})) {
    const decayed = Number(val) * decay
    if (Number.isFinite(decayed) && Math.abs(decayed) >= 0.02) {
      nextWeights[key] = decayed
    }
  }

  for (const tag of memeTags) {
    const k = String(tag || '').toLowerCase().trim()
    if (!k) continue
    nextWeights[k] = Math.max(-10, Math.min(20, (nextWeights[k] || 0) + actionDelta))
  }

  return {
    weights: nextWeights,
    hiddenIds: Array.isArray(base.hiddenIds) ? base.hiddenIds.slice(-300) : [],
    updatedAt: now,
  }
}

export function addHiddenMemeId(profile, memeId, now = Date.now()) {
  const base = profile || createEmptyTasteProfile(now)
  const set = new Set(Array.isArray(base.hiddenIds) ? base.hiddenIds : [])
  if (memeId) set.add(String(memeId))
  return {
    weights: { ...(base.weights || {}) },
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
  } catch { /* Private browsing */ }
  return profile
}

export function resetTasteProfile() {
  const empty = createEmptyTasteProfile()
  if (typeof localStorage !== 'undefined') {
    try { localStorage.removeItem(TASTE_STORAGE_KEY) } catch { /* ignore */ }
  }
  return empty
}

export function recordTasteEvent(memeTags, actionDelta, dismissId = null) {
  let profile = loadTasteProfile()
  profile = updateTasteProfile(profile, memeTags, actionDelta)
  if (dismissId) {
    profile = addHiddenMemeId(profile, dismissId)
  }
  return saveTasteProfile(profile)
}

export function serializeTasteWeights(profile, maxTags = 20) {
  const weights = profile?.weights
  if (!weights || typeof weights !== 'object') return ''
  return Object.entries(weights)
    .filter(([k, v]) => k && Number.isFinite(Number(v)) && Math.abs(Number(v)) >= 0.15)
    .sort((a, b) => Math.abs(Number(b[1])) - Math.abs(Number(a[1])))
    .slice(0, maxTags)
    .map(([k, v]) => `${encodeURIComponent(k)}:${Number(v).toFixed(2)}`)
    .join(',')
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
export function scoreMemeCandidate(meme, {
  prefs = {},
  taste = {},
  maxEngagement = 50000,
  seed = 'default',
  now = Date.now(),
  halfLifeHours = 24 * 30,
} = {}) {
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

  // Topic affinity T(m, u) + Reels-style learned taste bias
  const tags = Array.isArray(meme.tags) ? meme.tags : []
  const explicitTopics = new Set(prefs.topics || [])
  const weights = taste.weights || {}
  let tAccum = 0
  let tasteSum = 0
  let tCount = 0
  for (const rawTag of tags) {
    const tag = String(rawTag).toLowerCase()
    if (explicitTopics.has(tag)) tAccum += 0.65
    if (Object.hasOwn(weights, tag)) {
      const clamped = Math.max(-1, Math.min(1, weights[tag] / 6))
      tAccum += clamped
      tasteSum += clamped
    }
    tCount++
  }
  const tScore = tCount ? Math.max(0, Math.min(1, 0.4 + tAccum / Math.max(2, tCount))) : 0.4
  const tasteBias = Math.max(-0.35, Math.min(0.45, tasteSum * 0.22))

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

  return 0.25 * rScore + 0.22 * tScore + 0.23 * eScore + 0.18 * fScore + 0.12 * qScore + tasteBias + eps
}

function fastSimilarity(a, b) {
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
    .map(item => ({
      item,
      score: alpha * item._score,
      templateId: item.templateId || '',
      dHash: item.dHash || '',
      tagSet: new Set((item.tags || []).map(t => String(t).toLowerCase())),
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
