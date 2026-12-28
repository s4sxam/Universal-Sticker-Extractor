import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { feedKey, firstPage, nextPage, readFeed, isFresh, networkPlan } from '../services/feedLoader'

const empty = { items: [], nextCursor: null, detectedMode: 'name' }

export default function useMemeFeed(options) {
  const { active, hiddenIds, notify } = options
  const key = feedKey(options)
  const [feed, setFeed] = useState(() => (active && readFeed(key)) || empty)
  const [status, setStatus] = useState(() => (feed.key ? 'ready' : 'loading'))
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const inflight = useRef(null)
  const current = useRef(feed)
  const notifyRef = useRef(notify)
  notifyRef.current = notify

  const request = useCallback(
    async (action) => {
      if (!active) return
      const previous = current.current
      const more = action === 'more'
      const refresh = action === 'refresh'
      if (more && (inflight.current || !previous.nextCursor || previous.key !== key)) return
      inflight.current?.abort()
      const controller = new AbortController()
      inflight.current = controller
      setError('')
      setStatus(action)
      try {
        const result = more
          ? await nextPage(previous, controller.signal)
          : await firstPage(key, controller.signal, refresh ? previous : null)
        if (controller.signal.aborted) return
        current.current = result
        setFeed(result)
        setOffline(false)
        setStatus('ready')
        if (refresh) notifyRef.current?.('Feed refreshed.')
      } catch (err) {
        if (controller.signal.aborted) return
        if (more) setStatus('retry')
        else if (previous.key === key && previous.items.length) {
          setStatus('ready')
          setOffline(true)
        } else {
          setStatus('error')
          setError(err?.message || 'Could not load this library.')
        }
      } finally {
        if (inflight.current === controller) inflight.current = null
      }
    },
    [active, key],
  )

  useEffect(() => {
    if (!active) return
    const sync = new AbortController()
    const cached = readFeed(key)
    current.current = cached || empty
    setFeed(current.current)
    setError('')
    setOffline(false)
    if (cached) {
      setStatus('ready')
      // Refresh the next visit without moving cards the user is already reading.
      if (!isFresh(cached)) {
        firstPage(key, sync.signal).catch(() => {
          if (!sync.signal.aborted && current.current.savedAt === cached.savedAt) setOffline(true)
        })
      }
    } else request('loading')
    return () => {
      sync.abort()
      inflight.current?.abort()
      inflight.current = null
    }
  }, [active, key, request])

  const ready = feed.key === key
  const items = useMemo(
    () => (!ready ? [] : hiddenIds ? feed.items.filter((i) => !hiddenIds.has(i.id)) : feed.items),
    [ready, feed, hiddenIds],
  )
  const refresh = useCallback(() => request('refresh'), [request])
  const loadMore = useCallback(() => request('more'), [request])
  useEffect(() => {
    if (active && ready && status === 'ready' && !items.length && feed.nextCursor) loadMore()
  }, [active, ready, status, items.length, feed.nextCursor, loadMore])

  useEffect(() => {
    if (!active || (!offline && !['error', 'retry'].includes(status))) return
    const retry = () => {
      if (status === 'retry') loadMore()
      else if (status === 'error') request('loading')
      else setOffline(false)
    }
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [active, offline, status, request, loadMore])

  return {
    items,
    refresh,
    loadMore,
    status: !ready && status !== 'error' ? 'loading' : status,
    error,
    detectedMode: feed.detectedMode,
    hasMore: ready && Boolean(feed.nextCursor),
    counts: ready ? feed.counts || {} : {},
    moodCounts: ready ? feed.moodCounts : undefined,
    margin: networkPlan().margin,
    offline: ready && offline,
    feedId: ready ? feed.key + '-' + feed.savedAt : key,
    total: ready ? Math.max(items.length, (feed.total || 0) - (feed.items.length - items.length)) : 0,
  }
}
