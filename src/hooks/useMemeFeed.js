import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fetchPopularMemesApi, fetchVideoMemesApi } from '../services/creatorOps'
import { loadTasteProfile, serializeTasteWeights } from '../services/tasteProfile'

const SNAPSHOT = 'sticker-meme-feed-snap-v2'
const emptyFeed = { items: [], nextCursor: null, detectedMode: 'name' }

function readSnapshot(key) {
  try {
    const snap = JSON.parse(sessionStorage.getItem(SNAPSHOT))
    if (snap?.key === key && Array.isArray(snap.items) && Date.now() - snap.savedAt < 300_000) return snap
  } catch { /* Browsing without session storage is supported. */ }
}

function mediaKey(meme) {
  return (meme.videoUrl || meme.imageUrl || meme.proxyUrl || meme.id).split('?')[0]
}

export default function useMemeFeed({ active, category, query, mode, prefs, hiddenIds, notify }) {
  const params = useMemo(() => ({
    category, q: query, mode, regions: prefs.regions, langs: prefs.languages,
    topics: prefs.topics, includeInternational: prefs.includeInternational, intlRatio: prefs.intlRatio,
  }), [category, query, mode, prefs])
  const key = JSON.stringify(params)
  const [feed, setFeed] = useState(emptyFeed)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const cache = useRef(new Map())
  const inflight = useRef(null)
  const current = useRef(emptyFeed)
  const notifyRef = useRef(notify)
  notifyRef.current = notify

  const request = useCallback(async action => {
    if (!active) return
    const more = action === 'more'
    const refresh = action === 'refresh'
    const previous = current.current
    if (more && (inflight.current || !previous.nextCursor || previous.key !== key)) return
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    setError('')
    setStatus(action)
    const profile = loadTasteProfile()
    const existing = more ? previous.items : []
    const recentIds = refresh && !query ? previous.items.slice(0, 40).map(item => item.id) : []
    const seed = more ? previous.seed : Date.now().toString()
    try {
      const fetcher = params.category === 'videos' ? fetchVideoMemesApi : fetchPopularMemesApi
      const reqParams = params.category === 'videos' ? { ...params, category: 'all' } : params
      const data = await fetcher({
        ...reqParams, limit: 20, seed, refresh, cursor: more ? previous.nextCursor : '',
        taste: serializeTasteWeights(profile),
        recentIds, excludeIds: [...existing.map(item => item.id), ...profile.hiddenIds],
      }, controller.signal)
      if (controller.signal.aborted) return
      const urls = new Set(existing.map(mediaKey))
      const ids = new Set(existing.map(item => item.id))
      const fresh = data.items.filter(item => {
        const url = mediaKey(item)
        if (ids.has(item.id) || urls.has(url)) return false
        ids.add(item.id)
        urls.add(url)
        return true
      })
      const next = {
        key, seed, savedAt: Date.now(), items: [...existing, ...fresh],
        nextCursor: fresh.length && data.hasMore ? data.nextCursor : null,
        detectedMode: data.detectedMode,
      }
      cache.current.set(key, next)
      if (cache.current.size > 12) cache.current.delete(cache.current.keys().next().value)
      current.current = next
      setFeed(next)
      setStatus('ready')
      if (refresh) notifyRef.current?.('Feed refreshed.')
    } catch (err) {
      if (controller.signal.aborted) return
      if (more) setStatus('retry')
      else if (refresh && previous.items.length) {
        setStatus('ready')
        notifyRef.current?.('Refresh failed. Showing the previous posts.', true)
      } else {
        setStatus('error')
        setError(err.message || 'Could not load memes.')
      }
    } finally {
      if (inflight.current === controller) inflight.current = null
    }
  }, [active, key, params, query])

  useEffect(() => {
    if (!active) return
    const cached = cache.current.get(key) || readSnapshot(key)
    let frame
    if (cached && Date.now() - cached.savedAt < 300_000) {
      current.current = cached
      setFeed(cached)
      setStatus('ready')
      setError('')
      if (cached.scrollY) frame = requestAnimationFrame(() => window.scrollTo(0, cached.scrollY))
    } else {
      current.current = emptyFeed
      setFeed(emptyFeed)
      request('loading')
    }
    return () => {
      if (frame) cancelAnimationFrame(frame)
      inflight.current?.abort()
      inflight.current = null
    }
  }, [active, key, request])

  useEffect(() => () => {
    const latest = current.current
    if (!latest.items.length) return
    try {
      sessionStorage.setItem(SNAPSHOT, JSON.stringify({
        ...latest, items: latest.items.slice(0, 120), scrollY: window.scrollY,
      }))
    } catch { /* Ignore storage quota errors. */ }
  }, [])

  const items = useMemo(() => feed.items.filter(item => !hiddenIds.has(item.id)), [feed, hiddenIds])
  const refresh = useCallback(() => request('refresh'), [request])
  const loadMore = useCallback(() => request('more'), [request])

  return { items, refresh, loadMore, status, error, detectedMode: feed.detectedMode, hasMore: Boolean(feed.nextCursor) }
}
