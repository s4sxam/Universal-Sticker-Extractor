import { useCallback, useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react'
import { feedKey, firstPage, nextPage, readFeed, commitOpening, networkPlan } from '../services/feedLoader'

import { allowedHere, visit, controls } from '../services/feedVisit'

const empty = { items: [], nextCursor: null, detectedMode: 'name' }

export default function useMemeFeed(options) {
  const { active, notify } = options
  const [revision,bump]=useState(0)
  const [idle,setIdle]=useState(false)
  useEffect(()=>{
    const changed=()=>bump(x=>x+1)
    let hiddenAt=0
    const visibility=()=>{
      if(document.hidden)hiddenAt=Date.now()
      else if(hiddenAt && Date.now()-hiddenAt>=1800000)setIdle(true)
    }
    window.addEventListener('feed-controls',changed)
    window.addEventListener('pageshow',changed)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      window.removeEventListener('feed-controls',changed)
      window.removeEventListener('pageshow',changed)
      document.removeEventListener('visibilitychange',visibility)
    }
  },[])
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
      const refresh = action === 'refresh'||action==='earlier'
      if (more && (inflight.current || !previous.nextCursor || previous.key !== key)) return
      inflight.current?.abort()
      const controller = new AbortController()
      inflight.current = controller
      setError('')
      setStatus(action)
      try {
        const result = more
          ? await nextPage(previous, controller.signal)
          : await firstPage(key, controller.signal, refresh ? previous : null, action==='earlier')
        if (controller.signal.aborted) return
        current.current = result
        setFeed(result)
        setOffline(false)
        setStatus(result.paused?'paused':'ready')
        if(refresh)setIdle(false)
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
    setIdle(false)
    const cached = readFeed(key)
    current.current = cached || empty
    setFeed(current.current)
    setError('')
    setOffline(false)
    if (cached) setStatus(cached.paused?'paused':'ready')
    else request('loading')
    return () => {
      inflight.current?.abort()
      inflight.current = null
    }
  }, [active, key, request])

  const ready = feed.key === key
  const items = useMemo(()=>{
    if(!ready)return []
    const state=controls()
    return feed.items.filter(i=>allowedHere(i,state))
  },[ready,feed,revision])
  useLayoutEffect(()=>{
    if(active && ready)commitOpening(feed)
  },[active,ready,feed])
  const seed=ready?feed.rank.seed:''
  useLayoutEffect(()=>{
    if(!active||!seed)return
    const anchors=visit().anchors
    const saved=anchors.get(seed)
    let y=window.scrollY
    const track=()=>{y=window.scrollY}
    const frame=requestAnimationFrame(()=>{if(saved!=null)window.scrollTo({top:saved,behavior:'instant'})})
    window.addEventListener('scroll',track,{passive:true})
    return ()=>{cancelAnimationFrame(frame);anchors.set(seed,y);window.removeEventListener('scroll',track)}
  },[seed,active])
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
    end:ready?{idle,refresh,more:loadMore,paused:status==='paused',earlier:feed.rank.picks==='earlier',
      caughtUp:!feed.nextCursor && status==='ready' && !JSON.parse(key).q && (items.length>0||feed.terminalReason==='earlier_available'),
      available:feed.terminalReason==='earlier_available',replay:()=>request('earlier')}:null,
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
    feedId: ready ? seed : key,
    total: ready ? Math.max(items.length, (feed.total || 0) - (feed.items.length - items.length)) : 0,
  }
}
