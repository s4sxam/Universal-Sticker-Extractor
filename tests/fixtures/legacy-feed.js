// Frozen offline diagnostic for the pre-policy snapshot. Never mounted as a route.
import { present, compactCard } from '../../src/services/feedItem.js'
import initial from '../../server/library/index.json' with { type: 'json' }
import sounds from '../../server/library/sounds.json' with { type: 'json' }
import { providers, fetchProvider } from '../../server/library/providers.js'
import { CURATED_MEME_CATALOG } from '../../server/meme-catalog.js'
import { LANGUAGES, MOODS, parseLocale } from '../../src/data/library.js'
import { searchMemes } from '../../src/services/memeSearch.js'
import { computeRegionWeights, interleaveByRegion } from '../../src/services/regionMix.js'
import { scoreMemeCandidate, mmrRerank, diversifyFeed } from '../../src/services/tasteProfile.js'
import { dedupeByDHash } from '../../src/services/dhash.js'

const updates = new Map()
const jobs = new Map()
const retryAt = new Map()
const rankings = new Map()
const staticItems = [
  ...sounds,
  ...CURATED_MEME_CATALOG.filter((i) => !i.unverifiedMedia).map((item) => ({ ...item, mediaType: 'image' })),
]
const TTL = 15 * 60_000
const MAX_JOBS = 3
const keyFor = (item) => (item.region === 'in' ? 'in-' + item.language : item.region)
const mediaKey = (item) => item.audioUrl || item.videoUrl || item.imageUrl
const parseList = (raw) =>
  raw
    .slice(0, 400)
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 24)
function refresh(provider) {
  if (jobs.has(provider.key)) return jobs.get(provider.key)
  if (jobs.size >= MAX_JOBS || retryAt.get(provider.key) > Date.now()) return
  const job = fetchProvider(provider)
    .then((items) => {
      const history = updates.get(provider.key) || []
      updates.set(provider.key, [{ at: Date.now(), items }, ...history.slice(0, 1)])
      retryAt.set(provider.key, Date.now() + TTL)
    })
    .catch(() => {
      retryAt.set(provider.key, Date.now() + 60_000)
    })
    .finally(() => jobs.delete(provider.key))
  jobs.set(provider.key, job)
  return job
}

function chooseProviders(kind, language, category) {
  const candidates = providers.filter(
    (p) =>
      !p.onlySync &&
      (kind === 'mixed' ? p.type !== 'audio' : p.type === kind) &&
      (language === 'in'
        ? p.language !== 'en'
        : language === 'global'
          ? p.language === 'en'
          : !language || p.language === language),
  )
  const priority = (p) => {
    if (initial[p.key]?.[0]?.category === category) return 0
    if (['bcat', 'bsnd', 'bgl', 'soupVideo', 'soupFx', 'memes', 'hiimg', 'bangla'].includes(p.key)) return 1
    return 2
  }
  return candidates
    .filter((p) => !retryAt.get(p.key) || retryAt.get(p.key) <= Date.now())
    .sort((a, b) => priority(a) - priority(b))
    .slice(0, language ? 2 : 1)
}

function includesLanguage(item, language) {
  if (!language) return true
  if (language === 'in') return item.region === 'in'
  if (language === 'global') return item.region !== 'in'
  return item.language === language
}

function collect(kind, language, prefs, at) {
  const seen = new Set()
  const ids = new Set()
  const output = []
  const accept = (item) => {
    if (kind === 'mixed' ? item.mediaType === 'audio' : kind !== item.mediaType) return
    if (!includesLanguage(item, language)) return
    if (!language) {
      if (prefs.regions.length === 1 && prefs.regions[0] === 'global' && item.region === 'in') return
      if (
        (!prefs.includeInternational || prefs.intlRatio === 0) &&
        prefs.regions.includes('in') &&
        item.region !== 'in'
      )
        return
    }
    const key = mediaKey(item)
    if (seen.has(key) || ids.has(item.id)) return
    ids.add(item.id)
    seen.add(key)
    output.push(item)
  }
  staticItems.forEach(accept)
  for (const p of providers) {
    if (kind !== 'mixed' && kind !== p.type && p.type !== 'collection') continue
    const version = updates.get(p.key)?.find((v) => v.at <= at)
    for (const item of version?.items || initial[p.key] || []) accept(item)
  }
  return output
}

function rank(items, { prefs, taste, seed, language, at }) {
  const groups = Object.create(null)
  for (const item of items) {
    const key = keyFor(item)
    const bucket = (groups[key] ||= [])
    bucket.push({ ...item, _score: scoreMemeCandidate(item, { prefs, taste, seed, now: at }) })
  }
  const weights = computeRegionWeights(prefs)
  for (const [key, bucket] of Object.entries(groups)) {
    // Bound the quadratic part of diversity ranking even for large catalogues.
    bucket.sort((a, b) => b._score - a._score)
    const top = bucket.slice(0, 72)
    groups[key] = mmrRerank(top, 0.83).concat(bucket.slice(72))
    const interest = Number(taste.weights['lang.' + bucket[0].language]) || 0
    const base = language ? 1 : (weights[key] ?? 0.045)
    weights[key] = base * (1 + 0.65 * Math.tanh(interest / 4))
  }
  const mass = Object.keys(groups).reduce((sum, key) => sum + weights[key], 0) || 1
  for (const key of Object.keys(groups)) weights[key] /= mass
  const ordered = dedupeByDHash(interleaveByRegion(groups, weights, items.length, 2))
  return diversifyFeed(ordered, { seed, seen: taste.seen }).map(({ _score, ...item }) => item)
}

function tasteFrom(raw) {
  const weights = Object.create(null)
  for (const pair of raw.split(',').slice(0, 32)) {
    const [key, n] = pair.split(':')
    if (!key || !Number.isFinite(Number(n))) continue
    try {
      weights[decodeURIComponent(key).slice(0, 48)] = Math.min(20, Math.max(-10, Number(n)))
    } catch {
      /* Ignore corrupt tags. */
    }
  }
  return { weights }
}

function cursorFor(raw) {
  if (raw && raw.length <= 400) {
    try {
      const obj = JSON.parse(Buffer.from(raw, 'base64url'))
      if (
        Number.isSafeInteger(obj.offset) &&
        obj.offset > 0 &&
        typeof obj.seed === 'string' &&
        Number.isSafeInteger(obj.at) &&
        obj.at > 0 &&
        obj.at <= Date.now()
      )
        return obj
    } catch {
      /* Start at the first page if a cursor cannot be restored. */
    }
  }
  return null
}
function param(req, key) {
  const value = req.body?.[key] ?? req.query?.[key]
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (!req.query && req.url) return new URL(req.url, 'http://localhost').searchParams.get(key) || ''
  return ''
}

export function libraryHandler(type) {
  return async (req, res) => {
    if (!['HEAD', 'GET', 'POST'].includes(req.method)) {
      res.setHeader('Allow', 'GET, HEAD, POST')
      return res.status(405).end()
    }
    const get = (k) => param(req, k)
    const limit = Math.min(40, Math.max(1, Math.floor(Number(get('limit')) || 20)))
    let category = get('category').toLowerCase().slice(0, 40) || 'all'
    let kind = type
    if (kind === 'mixed' && ['images', 'videos'].includes(category)) {
      kind = category === 'videos' ? 'video' : 'image'
      category = 'all'
    }
    if (kind === 'mixed' && ['image', 'video'].includes(get('media'))) kind = get('media')
    const rawLanguage = (get('language') || get('lang')).toLowerCase()
    const language = ['in', 'global'].includes(rawLanguage) ? rawLanguage : parseLocale(rawLanguage, LANGUAGES)
    const mood = parseLocale(get('mood'), MOODS)
    if ((rawLanguage && rawLanguage !== 'all' && !language) || (get('mood') && get('mood') !== 'all' && !mood)) {
      return res.status(400).json({ error: 'Unknown library language or mood.' })
    }
    const q = get('q').trim().slice(0, 120)
    const mode = ['name', 'describe'].includes(get('mode')) ? get('mode') : 'auto'
    const prefs = {
      regions: parseList(get('regions') || 'in,global'),
      languages: parseList(get('langs') || 'hi,en'),
      topics: parseList(get('topics')),
      includeInternational: get('intl') !== '0',
      intlRatio:
        get('intlRatio') !== '' && Number.isFinite(+get('intlRatio'))
          ? Math.min(1, Math.max(0, +get('intlRatio')))
          : 0.35,
    }
    const compact = get('view') === 'cards'
    const force = get('refresh') === '1' || req.body?.refresh === true
    const cursor = force ? null : cursorFor(get('cursor'))
    const refreshSources = () => chooseProviders(kind, language, category).map(refresh).filter(Boolean)
    const online = !cursor && process.env.LIBRARY_NETWORK !== 'off'
    if (online && force && !compact) {
      const pending = refreshSources()
      if (pending.length) await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, 850))])
    }
    const seed = (cursor?.seed || get('seed') || new Date().toISOString().slice(0, 10)).slice(0, 48)
    const at = cursor?.at || Date.now()
    const rawTaste = get('taste').slice(0, 1500)
    const idsOnly = (value, max) =>
      Array.isArray(value) ? value.slice(0, max).filter((id) => typeof id === 'string' && id.length <= 80) : []
    const seen = idsOnly(req.body?.seenIds, 80)
    const recent = idsOnly(req.body?.recentIds, 40)
    const key = JSON.stringify([kind, category, language, mood, q, mode, prefs, rawTaste, seed, at, seen, recent])
    let result = cursor && rankings.get(key)
    if (!result) {
      const all = collect(kind, language, prefs, at)
      const counts = Object.create(null)
      const moodCounts = Object.create(null)
      const matchesTopic = (item) =>
        category === 'all' || item.category === category || item.tags?.includes(category)
      let pool = all.filter((item) => {
        const topicMatch = matchesTopic(item)
        const moodMatch = !mood || item.mood === mood
        if (topicMatch && item.mood) moodCounts[item.mood] = (moodCounts[item.mood] || 0) + 1
        if (moodMatch) counts[item.category] = (counts[item.category] || 0) + 1
        return topicMatch && moodMatch
      })
      let detectedMode = mode === 'auto' ? 'name' : mode
      let items
      if (q) {
        const byLanguage = parseLocale(q, LANGUAGES)
        const byMood = parseLocale(q, MOODS)
        if (byLanguage || byMood) {
          pool = pool.filter((i) => (byLanguage ? i.language === byLanguage : i.mood === byMood))
        } else {
          const found = searchMemes(pool, q, { mode, regions: prefs.regions, languages: prefs.languages })
          items = found.items
          detectedMode = found.detectedMode
        }
      }
      if (!items) {
        const taste = tasteFrom(rawTaste)
        taste.seen = new Set(seen)
        items = rank(pool, { prefs, taste, seed, language, at })
      }
      // Start Clips with a playable file when one matches. Never override search relevance.
      if (kind === 'video' && !q && items[0]?.embed) {
        const pos = items.findIndex((i) => !i.embed && !seen.includes(i.id) && !recent.includes(i.id))
        if (pos > 0) items.unshift(...items.splice(pos, 1))
      }
      if (kind === 'mixed' && category === 'all' && !q) {
        const pos = items.findIndex((i) => i.videoUrl)
        if (pos > 5) items.splice(5, 0, ...items.splice(pos, 1))
      }
      if (recent.length && !q) {
        const prior = new Set(recent)
        items = [...items.filter((i) => !prior.has(i.id)), ...items.filter((i) => prior.has(i.id))]
        if (items.length > 1 && items[0].id === recent[0]) items.push(items.shift())
      }
      result = { items, counts, moodCounts, detectedMode }
      rankings.set(key, result)
      while (rankings.size > 24) rankings.delete(rankings.keys().next().value)
    }
    const excluded = new Set(
      (Array.isArray(req.body?.excludeIds) ? req.body.excludeIds : get('exclude').slice(0, 20000).split(','))
        .slice(0, 3000)
        .filter((id) => typeof id === 'string' && id && id.length <= 80),
    )
    const available = result.items.filter((i) => !excluded.has(i.id))
    // Clients may send a fixed hide list, or append every previously displayed id.
    const offset = cursor && !excluded.has(cursor.last) ? cursor.offset : 0
    const items = available.slice(offset, offset + limit).map(compact ? compactCard : present)
    const remaining = Math.max(0, available.length - offset - items.length)
    const nextCursor = remaining
      ? Buffer.from(
          JSON.stringify({ seed, at, offset: (cursor?.offset || 0) + items.length, last: items.at(-1)?.id }),
        ).toString('base64url')
      : null
    const mixSummary = {}
    for (const item of items) mixSummary[keyFor(item)] = (mixSummary[keyFor(item)] || 0) + 1
    res.setHeader(
      'Cache-Control',
      req.method === 'POST' || q || rawTaste || force || excluded.size
        ? 'private, no-store'
        : 'public, max-age=45, stale-while-revalidate=180',
    )
    res.json({
      items,
      hasMore: Boolean(nextCursor),
      nextCursor,
      total: result.items.length,
      totalEstimate: compact ? available.length : result.items.length,
      unseenRemaining: remaining,
      mixSummary,
      categoryCounts: result.counts,
      moodCounts: result.moodCounts,
      detectedMode: result.detectedMode,
    })
    // Write the response before starting metadata I/O. Paging stays on its original snapshot.
    if (online && (!force || compact)) setImmediate(refreshSources)
  }
}

export const listMemes=libraryHandler('mixed'), listSoundFx=libraryHandler('audio'), listVideoMemes=libraryHandler('video')
