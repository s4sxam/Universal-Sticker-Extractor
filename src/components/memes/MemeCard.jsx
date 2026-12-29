import { useEffect, useRef, useState } from 'react'
import { recordEvent } from '../../services/feedEvents'
import { WhyCard } from './FeedControls'
import { LANGUAGES, moodName } from '../../data/library'
import { Bookmark, Download, ExternalLink, EyeOff, Heart, Play, Share2, Sparkles } from 'lucide-react'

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
    if (
      !img ||
      !loaded ||
      isNsfwLike ||
      !impressions ||
      impressions.has(meme.id) ||
      typeof IntersectionObserver === 'undefined'
    )
      return
    let visible=false,viewTimer,dwellTimer
    const cancel=()=>{clearTimeout(viewTimer);clearTimeout(dwellTimer)}
    function restart(){
      cancel()
      if(!visible||document.hidden||!document.hasFocus()||document.querySelector('dialog[open]'))return
      viewTimer=setTimeout(()=>recordEvent(meme,'impression',meme.exposureId+':view',{visibleMs:1000}),1000)
      if(!video)dwellTimer=setTimeout(()=>{
        impressions.add(meme.id)
        recordEvent(meme,'dwell',meme.exposureId+':dwell',{visibleMs:2400})
      },2400)
    }
    const observer=new IntersectionObserver(([entry])=>{
      visible=entry.intersectionRatio>=.6
      restart()
    },{threshold:.6})
    observer.observe(img)
    const cover=new MutationObserver(restart)
    cover.observe(document.body,{attributes:true,subtree:true,attributeFilter:['open']})
    window.addEventListener('focus',restart)
    window.addEventListener('blur',cancel)
    document.addEventListener('visibilitychange',restart)
    return ()=>{
      cancel()
      cover.disconnect()
      observer.disconnect()
      window.removeEventListener('focus',restart)
      window.removeEventListener('blur',cancel)
      document.removeEventListener('visibilitychange',restart)
    }
  }, [loaded, isNsfwLike, impressions, meme])

  const showReasons = Array.isArray(meme.matchReasons) && meme.matchReasons.length > 0
  const isEager = index < 4
  const isHighPriority = index < 4

  return (
    <li
      className={'meme-v3-card' + (video ? ' clip-tile' : '')}
      data-meme-id={meme.id}
      data-language={meme.language}
      data-mood={meme.mood}
    >
      <div className="meme-v3-media is-contain">
        <button
          className={'open-meme' + (!loaded && !failed ? ' skel' : '')}
          type="button"
          aria-label={'View ' + meme.title}
          disabled={isNsfwLike}
          onClick={() => onOpen(meme)}
        >
          {video && imgSrc && !failed && !isNsfwLike && (
            <img
              className="tile-ambient"
              src={imgSrc}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              alt=""
            />
          )}
          {failed || !imgSrc ? (
            <span className="poster-failed">{video ? 'Play clip' : 'Preview unavailable'}</span>
          ) : (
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
          {video && (
            <span className="clip-tag" aria-hidden="true">
              <Play size={15} fill="currentColor" />
            </span>
          )}
        </button>
        <WhyCard item={meme}/>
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
          <button type="button" className="meme-blur-veil" onClick={() => setRevealed(true)}>
            Tap to reveal
          </button>
        )}
      </div>
      <div className="meme-v3-body">
        <button
          type="button"
          disabled={isNsfwLike}
          className="meme-v3-title"
          title={meme.title}
          lang={meme.language}
          dir="auto"
          onClick={() => onOpen(meme)}
        >
          {meme.title}
        </button>
        <div
          className="shared-card-stats tabular"
          title={showReasons ? 'Matched ' + meme.matchReasons.join(', ') : meme.author}
        >
          <span>{LANGUAGES[meme.language]?.[1] || meme.language?.toUpperCase()}</span>
          {meme.mood && <span className="card-mood">{moodName(meme.mood)}</span>}
          {meme.postUrl ? (
            <a className="media-credit" href={meme.postUrl} target="_blank" rel="noreferrer">
              {meme.source}
            </a>
          ) : (
            <span>{meme.source}</span>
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
          {meme.sourceOnly ? (
            <button
              type="button"
              onClick={() => onDownload(meme)}
              title="Open source"
              aria-label={'Open source for ' + meme.title}
            >
              <ExternalLink size={17} />
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onDownload(meme)}
              title={video ? 'Download video' : 'Download PNG'}
              aria-label={'Download ' + meme.title}
            >
              <Download size={17} />
            </button>
          )}
          {!video && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStudio(meme)}
              title="Edit in Studio"
              aria-label={'Edit ' + meme.title + ' in Studio'}
            >
              <Sparkles size={17} />
            </button>
          )}
          {onSave && meme.permissions?.saveReference && (
            <button
              type="button"
              className="icon-only"
              onClick={() => onSave(meme)}
              title="Save to collection"
              aria-label={'Save ' + meme.title}
            >
              <Bookmark size={14} />
            </button>
          )}
          <button
            type="button"
            className="icon-only"
            disabled={busy}
            onClick={() => onShare?.(meme)}
            title="Share"
            aria-label={'Share ' + meme.title}
          >
            <Share2 size={14} />
          </button>
        </div>
      </div>
    </li>
  )
}
