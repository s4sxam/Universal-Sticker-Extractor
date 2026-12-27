import { useEffect, useRef, useState } from 'react'
import { recordTasteEvent, TASTE_DELTAS } from '../../services/tasteProfile'
import { Bookmark, Download, EyeOff, Heart, Play, Share2, Sparkles } from 'lucide-react'

export default function MemeCard({
  meme,
  index = 0,
  busy = false,
  liked = false,
  safeMode = true,
  impressions,
  onOpen,
  onLike,
  onDownload,
  onStudio,
  onShare,
  onSave,
  onDismiss,
}) {
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const sources = [...new Set([meme.previewProxyUrl, meme.proxyUrl, meme.imageUrl].filter(Boolean))]
  const imgSrc = sources[attempt]
  const imgRef = useRef(null)
  const [loaded, setLoaded] = useState(false)
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    setFailed(false)
    setRevealed(false)
    setAttempt(0)
  }, [meme.id])

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true)
    } else {
      setLoaded(false)
    }
  }, [imgSrc])

  const video = Boolean(meme.videoUrl)
  const isNsfwLike = Boolean(meme.sensitive) && safeMode && !revealed
  useEffect(() => {
    const img = imgRef.current
    if (!img || !loaded || isNsfwLike || !impressions || impressions.has(meme.id) ||
        typeof IntersectionObserver === 'undefined') return
    let entered
    let timer
    const record = delta => {
      if (!document.hidden && !impressions.has(meme.id) && !document.querySelector('dialog[open]')) {
        impressions.add(meme.id)
        recordTasteEvent(meme.tags, delta)
      }
      observer.disconnect()
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= 0.6) {
        entered = entry.time
        timer = setTimeout(() => record(TASTE_DELTAS.dwell), 2400)
      } else if (entered !== undefined) {
        clearTimeout(timer)
        if (entry.time - entered < 400) record(TASTE_DELTAS.fastSkip)
        entered = undefined
      }
    }, { threshold: 0.6 })
    observer.observe(img)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [loaded, isNsfwLike, impressions, meme])

  const showReasons = Array.isArray(meme.matchReasons) && meme.matchReasons.length > 0
  const isEager = index < 8
  const isHighPriority = index < 4

  return (
    <li
      className="meme-v3-card feed-item-enter"
      data-meme-id={meme.id}
      style={{ '--i': Math.min(index, 8) }}
    >
      <div className="meme-v3-media is-contain">
        <button className={'open-meme' + (!loaded && !failed ? ' skel' : '')} type="button" aria-label={'View ' + meme.title}
          disabled={isNsfwLike} onClick={() => onOpen(meme)}>
          {failed ? <span className="poster-failed">Open original</span> : (
            <img
              ref={imgRef}
              src={imgSrc}
              alt={meme.title}
              loading={isEager ? 'eager' : 'lazy'}
              fetchpriority={isHighPriority ? 'high' : 'auto'}
              decoding="async"
              referrerPolicy="no-referrer"
              className={'meme-img' + (loaded ? ' is-loaded' : '')}
              onLoad={() => setLoaded(true)}
              onError={() => {
                if (attempt + 1 < sources.length) setAttempt(attempt + 1)
                else setFailed(true)
              }}
            />
          )}
          {video && <span className="clip-tag"><Play size={13} fill="currentColor" />{meme.mediaType === 'gif' ? 'GIF' : meme.duration ? Math.floor(meme.duration / 60) + ':' + String(meme.duration % 60).padStart(2, '0') : 'Video'}</span>}
        </button>
        {onDismiss && (
          <button
            type="button"
            className="meme-dismiss-btn"
            aria-label={'Not interested in ' + meme.title}
            title="Not interested"
            onClick={() => onDismiss(meme)}
          >
            <EyeOff size={14} />
          </button>
        )}
        {isNsfwLike && (
          <button
            type="button"
            className="meme-blur-veil"
            onClick={() => setRevealed(true)}
          >
            Tap to reveal
          </button>
        )}
      </div>
      <div className="meme-v3-body">
        <button type="button" disabled={isNsfwLike} className="meme-v3-title" dir="auto" onClick={() => onOpen(meme)}>{meme.title}</button>
        {showReasons && (
          <div className="meme-match-reasons" aria-label="Matched terms">
            {meme.matchReasons.map(reason => (
              <span key={reason}>Match: {reason}</span>
            ))}
          </div>
        )}
        <div className="shared-card-stats tabular">
          <span>{meme.source}</span>
          {Number(meme.likes) > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{Number(meme.likes).toLocaleString()}</span>
            </>
          )}
        </div>
        <div className="meme-v3-actions">
          {onLike && (
            <button
              type="button"
              className={'icon-only meme-like-btn' + (liked ? ' is-liked' : '')}
              aria-pressed={liked}
              onClick={() => onLike(meme)}
              title={liked ? 'Unlike meme' : 'Like meme'}
              aria-label={(liked ? 'Unlike ' : 'Like ') + meme.title}
            >
              <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => onDownload(meme)} title={video ? 'Download video' : 'Download PNG'} aria-label={'Download ' + meme.title}>
            <Download size={17} />
          </button>
          {!video && <button type="button" disabled={busy} onClick={() => onStudio(meme)} title="Edit in Studio" aria-label={'Edit ' + meme.title + ' in Studio'}>
            <Sparkles size={17} />
          </button>}
          {onSave && (
            <button type="button" className="icon-only" onClick={() => onSave(meme)} title="Save to collection" aria-label={'Save ' + meme.title}>
              <Bookmark size={14} />
            </button>
          )}
          <button type="button" className="icon-only" disabled={busy} onClick={() => onShare?.(meme)} title="Share" aria-label={'Share ' + meme.title}>
            <Share2 size={14} />
          </button>
        </div>
      </div>
    </li>
  )
}

