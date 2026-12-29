import { present } from './feedItem.js'

async function fetchFeedApi(endpoint, options = {}, signal, errorLabel = 'feed') {
  const {
    category = 'all',
    language = '',
    mood = '',
    media = '',
    q = '',
    mode = 'auto',
    cursor = '',
    limit = 20,
    regions = [],
    langs = [],
    topics = [],
    includeInternational = true,
    intlRatio = 0.35,
    seed = '',
    refresh = false,
    taste = '',
    exclude = '',
    excludeIds = [],
    recentIds = [],
    seenIds = [],
    compact = false,
  } = options
  if (typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function') {
    signal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(12000)])
  }
  const usePost = Boolean(options.feedVersion || q || taste || seenIds.length || excludeIds.length || recentIds.length)
  let response
  if (usePost) {
    response = await fetch(endpoint, {
      method: 'POST',
      signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        feedVersion: options.feedVersion,
        picks: options.picks, requestId: options.requestId,
        onboardingComplete: options.onboardingComplete, safeMode: options.safeMode,
        blocked:options.blocked, muted:options.muted,
        category,
        language,
        mood,
        media,
        view: compact ? 'cards' : '',
        seenIds: seenIds.slice(-80),
        q,
        mode,
        cursor,
        limit,
        regions: regions?.length ? regions.join(',') : '',
        langs: langs?.length ? langs.join(',') : '',
        topics: topics.join(','),
        intl: includeInternational === false ? '0' : '1',
        intlRatio: String(intlRatio),
        seed,
        refresh: Boolean(refresh),
        taste,
        excludeIds: excludeIds.slice(-3000),
        recentIds: recentIds.slice(0, 40),
      }),
    })
  } else {
    const params = new URLSearchParams()
    if (compact) params.set('view', 'cards')
    if (category) params.set('category', category)
    if (language) params.set('language', language)
    if (mood) params.set('mood', mood)
    if (media) params.set('media', media)
    if (q) params.set('q', q)
    if (mode) params.set('mode', mode)
    if (cursor) params.set('cursor', cursor)
    if (limit) params.set('limit', String(limit))
    if (regions?.length) params.set('regions', regions.join(','))
    if (langs?.length) params.set('langs', langs.join(','))
    if (topics.length) params.set('topics', topics.join(','))
    params.set('intl', includeInternational === false ? '0' : '1')
    params.set('intlRatio', String(intlRatio))
    if (seed) params.set('seed', seed)
    if (refresh) params.set('refresh', '1')
    if (taste) params.set('taste', taste)
    if (exclude) params.set('exclude', exclude)
    response = await fetch(endpoint + '?' + params.toString(), {
      signal,
      headers: { Accept: 'application/json' },
    })
  }
  if (!response.ok) throw Object.assign(new Error(response.status===410 ? 'Feed expired. Refresh for new picks.' : 'Could not load '+errorLabel+' right now.'),{status:response.status})
  const data = await response.json()
  return {
    version:data.version, terminalReason:data.terminalReason,
    items: Array.isArray(data?.items) ? (compact ? data.items.map(present) : data.items) : [],
    nextCursor: data?.nextCursor || null,
    hasMore: Boolean(data?.hasMore),
    recycled: Boolean(data?.recycled),
    unseenRemaining: Number(data?.unseenRemaining ?? 0),
    totalEstimate: Number(data?.totalEstimate || data?.total || 0),
    mixSummary: data?.mixSummary || {},
    categoryCounts: data?.categoryCounts || {},
    moodCounts: data?.moodCounts,
    detectedMode: data?.detectedMode || mode,
  }
}

export function fetchPopularMemesApi(options = {}, signal) {
  return fetchFeedApi('/api/memes', options, signal, 'popular memes feed')
}

export function fetchVideoMemesApi(options = {}, signal) {
  return fetchFeedApi('/api/video-memes', options, signal, 'video memes feed')
}

export function fetchSoundFxApi(options = {}, signal) {
  return fetchFeedApi('/api/sound-fx', options, signal, 'sound FX feed')
}
