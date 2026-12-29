import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Download,
  ExternalLink,
  EyeOff,
  Heart,
  Play,
  RefreshCw,
  Send,
  AudioLines,
} from 'lucide-react'
import { LANGUAGES, moodName } from '../../data/library'
import { clipPolicy, createClipBuffer, upcomingClips } from '../../services/clipBuffer'
import ClipPlayer from './ClipPlayer'
import '../../styles/clip-feed.css'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
function currentPolicy() {
  return clipPolicy(navigator.connection, reduced(), navigator.onLine)
}

function useClipPolicy() {
  const [policy, setPolicy] = useState(currentPolicy)
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setPolicy(currentPolicy())
    motion.addEventListener?.('change', update)
    navigator.connection?.addEventListener?.('change', update)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      motion.removeEventListener?.('change', update)
      navigator.connection?.removeEventListener?.('change', update)
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return policy
}

import { WhyCard } from './FeedControls'
import { visit } from '../../services/feedVisit'

function ClipCard({
  item,
  active,
  buffer,
  autoPlay,
  muted,
  onMuteChange,
  blocked,
  liked,
  saved,
  safeMode,
  busy,
  onOpen,
  onLike,
  onSave,
  onShare,
  onDismiss,
  onDownload,
}) {
  const [burst, setBurst] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const hidden = safeMode && item.sensitive && !revealed
  const poster = item.previewProxyUrl || item.imageUrl
  const embedded = Boolean(item.embed)
  const native = LANGUAGES[item.language]?.[1] || item.language
  function doubleTap() {
    if (!liked) onLike(item)
    setBurst(performance.now())
  }
  if (hidden)
    return (
      <button className="rail-reveal" onClick={() => setRevealed(true)} type="button">
        Tap to reveal
      </button>
    )
  return (
    <>
      {poster && (
        <img className="rail-ambient" src={poster} referrerPolicy="no-referrer" alt="" decoding="async" />
      )}
      {active && !embedded ? (
        <ClipPlayer
          inline
          src={item.videoUrl}
          fallback={item.proxyVideoUrl}
          poster={poster}
          item={item}
          title={item.title}
          initiallyMuted={muted}
          onMuteChange={onMuteChange}
          suspended={blocked}
          buffer={buffer}
          autoPlay={autoPlay}
          onDoubleTap={doubleTap}
        />
      ) : (
        <button
          type="button"
          className="rail-poster"
          aria-label={'Play ' + item.title}
          onClick={() => onOpen(item)}
        >
          <img src={poster} alt="" referrerPolicy="no-referrer" decoding="async" />
          {embedded && (
            <span className="rail-play">
              <Play size={27} fill="currentColor" />
            </span>
          )}
        </button>
      )}
      <div className="rail-gradient" />
      {burst > 0 && (
        <Heart
          className="rail-burst"
          key={burst}
          fill="currentColor"
          aria-hidden="true"
          onAnimationEnd={() => setBurst(0)}
        />
      )}
      <div className="rail-caption">
        <div className="rail-byline">
          <span className="rail-avatar" aria-hidden="true">
            <AudioLines size={18} />
          </span>
          <a href={item.postUrl || item.videoUrl} rel="noreferrer" target="_blank">
            {item.author || item.source}
          </a>
        </div>
        <h2 lang={item.language} dir="auto" title={item.title}>
          {item.title}
        </h2>
        <div className="rail-tags">
          <span>{native}</span>
          {item.mood && <span>{moodName(item.mood)}</span>}
          {item.author && <span>{item.source}</span>}
        </div>
      </div>
      <div className="rail-actions">
        <WhyCard item={item}/>
        <button
          type="button"
          title={liked ? 'Unlike' : 'Like'}
          aria-label={liked ? 'Unlike clip' : 'Like clip'}
          aria-pressed={liked}
          className="rail-like"
          onClick={() => onLike(item)}
        >
          <Heart fill={liked ? 'currentColor' : 'none'} />
        </button>
        <button type="button" title="Share" aria-label="Share clip" disabled={busy} onClick={() => onShare(item)}>
          <Send />
        </button>
        <button
          type="button"
          title="Save to collection"
          aria-label="Save clip"
          aria-pressed={saved}
          className="rail-save"
          onClick={() => onSave(item)}
        >
          <Bookmark fill={saved ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          title={item.sourceOnly ? 'Open source' : 'Download clip'}
          disabled={busy}
          aria-label={item.sourceOnly ? 'Open clip source' : 'Download clip'}
          onClick={() => onDownload(item)}
        >
          {item.sourceOnly ? <ExternalLink /> : <Download />}
        </button>
        <button type="button" title="Not interested" aria-label="Not interested" onClick={() => onDismiss(item)}>
          <EyeOff />
        </button>
      </div>
    </>
  )
}

export default function ClipFeed({
  anchor,
  items,
  hasMore,
  status,
  total,
  onMore,
  onRefresh,
  likedIds,
  savedIds,
  busyId,
  blocked,
  ...actions
}) {
  const viewport = useRef(null)
  const [buffer] = useState(() => createClipBuffer())
  const { depth, slow, autoPlay } = useClipPolicy()
  const [index, setIndex] = useState(()=>visit().anchors.get('clip:'+anchor)||0)
  const first=Math.max(0,index-5), end=Math.min(items.length,index+6)
  useLayoutEffect(()=>{
    const el=viewport.current
    if(el)el.scrollTop=index*el.clientHeight
  },[anchor])
  const [visible, setVisible] = useState(() => !document.hidden && Boolean(document.getElementById('clip-first')))
  const [muted, setMuted] = useState(false)
  const [advance, setAdvance] = useState(false)
  const current = Math.min(index, items.length - 1)
  const currentRef = useRef(0)
  currentRef.current = current
  const last = current === items.length - 1

  useEffect(() => {
    const el = viewport.current
    let onscreen = !('IntersectionObserver' in window)
    const update = () => setVisible(onscreen && !document.hidden)
    const io =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(
            ([entry]) => {
              onscreen = entry.intersectionRatio >= 0.60
              update()
            },
            { threshold: [0, 0.6] },
          )
    // Preserve the visible startup video until the first intersection result.
    if (io) io.observe(el)
    else update()
    document.addEventListener('visibilitychange', update)
    const resize =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            el.scrollTop = currentRef.current * el.clientHeight
          })
    resize?.observe(el)
    return () => {
      io?.disconnect()
      resize?.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  useLayoutEffect(() => {
    if (current !== index) setIndex(current)
  }, [index, current])

  useLayoutEffect(() => {
    buffer.setWindow(visible && !blocked ? upcomingClips(items, current, depth) : [], slow)
  }, [buffer, visible, blocked, items, current, depth, slow])

  useLayoutEffect(() => () => buffer.setWindow([], false), [buffer])

  useEffect(() => {
    if (visible && !blocked && hasMore && status === 'ready' && items.length - current <= depth + 2) onMore()
  }, [visible, blocked, hasMore, status, items.length, current, onMore, depth])

  function go(next) {
    const el = viewport.current
    if (next >= items.length && hasMore) {
      setAdvance(true)
      if (status !== 'more') onMore()
      return
    }
    el.scrollTo({
      top: Math.min(items.length - 1, Math.max(0, next)) * el.clientHeight,
      behavior: reduced() ? 'instant' : 'smooth',
    })
  }
  useEffect(() => {
    if (advance && status !== 'more') {
      if (!last && status === 'ready') go(current + 1)
      setAdvance(false)
    }
  }, [advance, status, last, current])

  useEffect(() => {
    function key(e) {
      if (
        !visible ||
        blocked ||
        e.defaultPrevented ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        document.fullscreenElement ||
        document.querySelector('dialog[open], .clip-player.is-expanded') ||
        e.target.closest('input,select,textarea,[contenteditable]')
      )
        return
      if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(e.key)) return
      e.preventDefault()
      go(current + (/Down$/.test(e.key) ? 1 : -1))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  function scroll() {
    const el = viewport.current
    const next = Math.min(items.length - 1, Math.max(0, Math.round(el.scrollTop / Math.max(1, el.clientHeight))))
    // Switch as soon as most of the next card is visible, even before snap ends.
    if(next!==currentRef.current && items[currentRef.current])items[currentRef.current].leftBySwipe=true
    visit().anchors.set('clip:'+anchor,next)
    setIndex(next)
  }
  return (
    <section className="clip-stage" aria-label="Meme clips">
      <div
        className="clip-stream"
        role="region"
        aria-label="Swipe vertically to browse clips"
        ref={viewport}
        onScroll={scroll}
        tabIndex={0}
      >
        {first>0 && <div aria-hidden="true" style={{height:(first*100)+'%',flex:'none'}}/>}
        {items.slice(first,end).map((item, offset) => {
          const i=offset+first
          const near = i === current || (visible && i >= current - 1 && i <= current + depth && depth > 0)
          const active = i === current && visible
          return (
            <article
              className="rail-card"
              key={item.id}
              data-meme-id={item.id}
              data-language={item.language}
              data-active={active ? 'true' : undefined}
              aria-hidden={i !== current}
              inert={i !== current ? '' : undefined}
              aria-label={'Clip ' + (i + 1)}
            >
              {near && (
                <ClipCard
                  item={item}
                  active={active}
                  buffer={buffer}
                  autoPlay={autoPlay}
                  blocked={blocked}
                  muted={muted}
                  onMuteChange={setMuted}
                  liked={likedIds.has(item.id)}
                  saved={savedIds.has(item.id)}
                  busy={busyId === item.id}
                  {...actions}
                />
              )}
            </article>
          )
        })}
        {end<items.length && <div aria-hidden="true" style={{height:((items.length-end)*100)+'%',flex:'none'}}/>}
      </div>
      <div className="rail-navigation">
        <button
          type="button"
          aria-label="Previous clip"
          title="Previous clip"
          disabled={!current}
          onClick={() => go(current - 1)}
        >
          <ArrowUp />
        </button>
        <span aria-live="polite" aria-atomic="true">
          {current + 1} / {Math.max(total || 0, items.length)}
        </span>
        {last && !hasMore ? (
          <button type="button" aria-label="Refresh clips" title="Refresh clips" onClick={onRefresh}>
            <RefreshCw />
          </button>
        ) : (
          <button type="button" aria-label="Next clip" title="Next clip" onClick={() => go(current + 1)}>
            <ArrowDown />
          </button>
        )}
      </div>
      {last && (status === 'more' || status === 'retry') && (
        <div className="rail-end">
          {status === 'more' ? (
            <span role="status">Loading more…</span>
          ) : (
            <button type="button" onClick={onMore}>
              Retry
            </button>
          )}
        </div>
      )}
    </section>
  )
}
