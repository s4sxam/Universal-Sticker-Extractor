import { scopeKey } from './feedVisit.js'
export const REGIONS = Object.freeze([
  { id: 'global', label: 'Global / International', short: 'Global', code: 'INTL', accent: '#73bcff', description: 'Internet classics, Reddit trends, coding, gaming' },
  { id: 'in', label: 'India', short: 'India', code: 'IN', accent: '#ffcf48', description: 'Bollywood, Desi daily life, cricket & regional cinema', expandable: true },
  { id: 'jp', label: 'Japan / Anime', short: 'Anime', code: 'JP', accent: '#ff88a7', description: 'Anime reactions, manga panels & shonen classics' },
  { id: 'kr', label: 'Korea / K-Drama', short: 'K-Drama', code: 'KR', accent: '#bc9cff', description: 'K-Drama expressions, K-Pop moments & variety shows' },
  { id: 'latam', label: 'Spanish / LATAM', short: 'LATAM', code: 'ES', accent: '#5de1ac', description: 'Telenovela reactions & viral Latin templates' },
  { id: 'sea', label: 'Indonesia / SEA', short: 'SEA', code: 'SEA', accent: '#ffae6d', description: 'Everyday humor & Southeast Asian reaction memes' },
  { id: 'mena', label: 'Arabic / MENA', short: 'MENA', code: 'AR', accent: '#8be0d5', description: 'Classic cinema reactions & Arabic internet culture' },
])

export const INDIA_SUB_LANGUAGES = Object.freeze([
  { id: 'hi', label: 'Hindi / Hinglish', desc: 'Hera Pheri, Mirzapur, Panchayat, Desi life' },
  { id: 'ta', label: 'Tamil', desc: 'Kollywood, Vadivelu, Santhanam, Yogi Babu' },
  { id: 'te', label: 'Telugu', desc: 'Tollywood, Brahmanandam classics' },
  { id: 'ml', label: 'Malayalam', desc: 'Mollywood, Salim Kumar, Suraj classics' },
  { id: 'kn', label: 'Kannada', desc: 'Sandalwood & Bengaluru banter' },
  { id: 'bn', label: 'Bengali', desc: 'Tollywood, adda & classic cinema' },
  { id: 'mr', label: 'Marathi', desc: 'Pune/Mumbai humor & Marathi classics' },
  { id: 'pa', label: 'Punjabi', desc: 'Vibrant reactions & music culture' },
  { id: 'gu', label: 'Gujarati', desc: 'Business humor & family banter' },
])

export const HUMOR_TOPICS = Object.freeze([
  'reaction',
  'coding',
  'exam',
  'cricket',
  'friends',
  'gaming',
  'anime',
  'wholesome',
  'finance',
  'sarcasm',
])

export const TOPIC_LABELS = Object.freeze({
  reaction: 'Reaction',
  coding: 'Work & Coding',
  exam: 'Exam / College',
  cricket: 'Cricket',
  friends: 'Friends',
  gaming: 'Gaming',
  anime: 'Anime',
  wholesome: 'Wholesome',
  finance: 'Finance',
  sarcasm: 'Sarcasm',
})

export const PREFS_KEY = 'sticker-meme-prefs'

export const DEFAULT_MEME_PREFS = Object.freeze({
  version: 1,
  onboardingComplete: false,
  regions: ['in', 'global'],
  languages: ['hi', 'en'],
  includeInternational: true,
  intlRatio: 0.35,
  topics: ['reaction', 'coding', 'cricket', 'friends'],
  safeMode: true,
  updatedAt: 0,
})

const VALID_REGION_IDS = new Set(REGIONS.map(r => r.id))
const VALID_LANG_IDS = new Set(['en', 'ja', 'ko', 'es', 'id', 'ar', ...INDIA_SUB_LANGUAGES.map(l => l.id)])

export function normalizeMemePrefs(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_MEME_PREFS }
  const regions = Array.isArray(raw.regions)
    ? [...new Set(raw.regions.filter(r => typeof r === 'string' && VALID_REGION_IDS.has(r)))]
    : [...DEFAULT_MEME_PREFS.regions]
  const languages = Array.isArray(raw.languages)
    ? [...new Set(raw.languages.filter(l => typeof l === 'string' && VALID_LANG_IDS.has(l)))]
    : [...DEFAULT_MEME_PREFS.languages]
  const topics = Array.isArray(raw.topics)
    ? [...new Set(raw.topics.filter(t => typeof t === 'string' && HUMOR_TOPICS.includes(t)))]
    : [...DEFAULT_MEME_PREFS.topics]
  if (raw.languages?.includes?.('cricket') && !topics.includes('cricket')) topics.push('cricket')
  const intlRatio = Number.isFinite(Number(raw.intlRatio))
    ? Math.max(0, Math.min(1, Number(raw.intlRatio)))
    : DEFAULT_MEME_PREFS.intlRatio
  const includeInternational = typeof raw.includeInternational === 'boolean'
    ? raw.includeInternational
    : true
  const safeRegions = regions.length ? regions : ['global']
  return {
    version: 1,
    onboardingComplete: Boolean(raw.onboardingComplete),
    regions: safeRegions,
    languages: languages.length ? languages : ['en'],
    includeInternational: safeRegions.length === 1 && safeRegions[0] === 'global' ? true : includeInternational,
    intlRatio: safeRegions.length === 1 && safeRegions[0] === 'global' ? 1 : intlRatio,
    topics,
    safeMode: typeof raw.safeMode === 'boolean' ? raw.safeMode : true,
    updatedAt: Number(raw.updatedAt) || Date.now(),
  }
}

export function loadMemePrefs() {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_MEME_PREFS }
  try {
    const raw = localStorage.getItem(scopeKey(PREFS_KEY)) || (scopeKey('x').endsWith(':guest:x') && localStorage.getItem(PREFS_KEY))
    if (!raw) return { ...DEFAULT_MEME_PREFS }
    return normalizeMemePrefs(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_MEME_PREFS }
  }
}

export function saveMemePrefs(prefs) {
  const normalized = normalizeMemePrefs({ ...prefs, updatedAt: Date.now() })
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(scopeKey(PREFS_KEY), JSON.stringify(normalized))
    } catch { /* Private browsing */ }
  }
  return normalized
}

export function resetMemePrefs() {
  if (typeof localStorage !== 'undefined') {
    try { localStorage.removeItem(scopeKey(PREFS_KEY)) } catch { /* ignore */ }
  }
  return { ...DEFAULT_MEME_PREFS }
}

/**
 * Compute normalized target bucket weights summing to 1.0.
 * Bucket keys match either region-lang (e.g. 'in-hi', 'in-ta') or region ('global', 'jp', 'kr').
 */
export function computeRegionWeights({ regions = ['global'], languages = ['en'], includeInternational = true, intlRatio = 0.35 } = {}) {
  const localBuckets = []
  for (const r of regions) {
    if (r === 'global') continue
    if (r === 'in') {
      const indiaLangs = languages.filter(l => INDIA_SUB_LANGUAGES.some(s => s.id === l))
      if (indiaLangs.length) {
        for (const l of indiaLangs) localBuckets.push(`in-${l}`)
      } else {
        localBuckets.push('in-hi')
      }
    } else {
      localBuckets.push(r)
    }
  }

  const uniqueLocals = [...new Set(localBuckets)]
  if (!uniqueLocals.length) {
    return { global: 1 }
  }

  const useGlobal = includeInternational && intlRatio > 0
  const globalWeight = useGlobal ? Math.max(0, Math.min(0.9, intlRatio)) : 0
  const localShare = 1 - globalWeight
  const weights = {}

  if (useGlobal) {
    weights.global = globalWeight
  }

  // Give primary selected local bucket a gentle lift when multiple local buckets are active.
  if (uniqueLocals.length === 1) {
    weights[uniqueLocals[0]] = localShare
  } else {
    const primaryBoost = 1.25
    const denom = primaryBoost + (uniqueLocals.length - 1)
    uniqueLocals.forEach((key, idx) => {
      weights[key] = localShare * ((idx === 0 ? primaryBoost : 1) / denom)
    })
  }

  return weights
}

/**
 * Build a balanced, non-clumped feed page using Deficit Round-Robin (DRR).
 * Prevents consecutive clustering while handling sparse regional buckets.
 */
export function interleaveByRegion(buckets, targetWeights, pageSize = 20, maxRun = 2) {
  const keys = Object.keys(targetWeights).filter(k => targetWeights[k] > 0)
  if (!keys.length) return []
  const deficit = Object.fromEntries(keys.map(k => [k, 0]))
  const cursor = Object.fromEntries(keys.map(k => [k, 0]))
  const output = []
  let lastKey = null
  let runLen = 0

  while (output.length < pageSize) {
    const activeKeys = keys.filter(k => cursor[k] < (buckets[k]?.length || 0))
    if (!activeKeys.length) break

    for (const k of activeKeys) deficit[k] += targetWeights[k]

    let eligible = activeKeys.filter(k => !(k === lastKey && runLen >= maxRun))
    if (!eligible.length) eligible = activeKeys

    eligible.sort((a, b) => deficit[b] - deficit[a])
    const chosen = eligible[0]

    output.push(buckets[chosen][cursor[chosen]++])
    deficit[chosen] -= 1
    runLen = chosen === lastKey ? runLen + 1 : 1
    lastKey = chosen
  }

  return output
}

export function formatPrefsBadge(prefs) {
  const parts = []
  if (prefs.regions.includes('in')) {
    const inLangs = prefs.languages.filter(l => INDIA_SUB_LANGUAGES.some(s => s.id === l))
    if (inLangs.length) {
      parts.push('IN · ' + inLangs.slice(0, 2).map(l => l.toUpperCase()).join('+'))
    } else {
      parts.push('India')
    }
  }
  const others = prefs.regions.filter(r => r !== 'in' && r !== 'global')
  if (others.length) {
    parts.push(others.slice(0, 2).map(r => r.toUpperCase()).join(', '))
  }
  if ((prefs.includeInternational && prefs.intlRatio > 0) || prefs.regions.includes('global') || !parts.length) {
    parts.push('Global')
  }
  return parts.join(' + ')
}
