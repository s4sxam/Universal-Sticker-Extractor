import { useEffect, useRef, useState } from 'react'
import { Bookmark, Download, EyeOff, Heart, Share2, Sparkles } from 'lucide-react'

function regionLabel(region, language) {
  if (region === 'in') {
    if (language === 'cricket') return 'IN · CRICKET'
    if (language && language !== 'en') return 'IN · ' + language.toUpperCase()
    return 'INDIA'
  }
  if (region === 'jp') return 'ANIME'
  if (region === 'kr') return 'K-DRAMA'
  if (region === 'latam') return 'LATAM'
  if (region === 'sea') return 'SEA'
  if (region === 'mena') return 'MENA'
  return 'GLOBAL'
}

export default function MemeCard({
  meme,
  index = 0,
  busy = false,
  liked = false,
  safeMode = true,
  onLike,
  onDownload,
  onStudio,
  onShare,
  onSave,
  onDismiss,
}) {
  const [fellBack, setFellBack] = useState(false)
  const primarySrc = meme.previewProxyUrl || meme.proxyUrl
  const imgSrc = fellBack && meme.previewProxyUrl ? meme.proxyUrl : primarySrc
  const imgRef = useRef(null)
  const [loaded, setLoaded] = useState(false)
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    setFellBack(false)
  }, [meme.id])

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true)
    } else {
      setLoaded(false)
    }
  }, [imgSrc])

  const ratio = Number(meme.aspectRatio)
  const hasKnownRatio = Number(meme.width) > 0 && Number(meme.height) > 0
  const clampedRatio = hasKnownRatio && Number.isFinite(ratio) && ratio > 0.5 && ratio < 2.2 ? ratio : 1
  const useContain = meme.category === 'templates' || !hasKnownRatio
  const isNsfwLike = Boolean(meme.sensitive) && safeMode && !revealed
  const showReasons = Array.isArray(meme.matchReasons) && meme.matchReasons.length > 0
  const isEager = index < 8
  const isHighPriority = index < 4

  return (
    <li
      className="meme-v3-card feed-item-enter"
      data-meme-id={meme.id}
      style={{ '--i': Math.min(index, 8) }}
    >
      <div
        className={'meme-v3-media' + (useContain ? ' is-contain' : '')}
        style={{ aspectRatio: String(clampedRatio) }}
      >
        <span className="meme-region-tag">{regionLabel(meme.region, meme.language)}</span>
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
        <img
          ref={imgRef}
          src={imgSrc}
          alt={meme.title}
          loading={isEager ? 'eager' : 'lazy'}
          fetchPriority={isHighPriority ? 'high' : 'auto'}
          decoding="async"
          referrerPolicy="no-referrer"
          className={'meme-img' + (loaded ? ' is-loaded' : '')}
          onLoad={() => setLoaded(true)}
          onError={() => {
            if (!fellBack && meme.previewProxyUrl && meme.proxyUrl && meme.previewProxyUrl !== meme.proxyUrl) {
              setFellBack(true)
            } else {
              setLoaded(true)
            }
          }}
        />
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
        <strong className="meme-v3-title" dir="auto">{meme.title}</strong>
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
          <button type="button" disabled={busy} onClick={() => onDownload?.(meme)} title="Download PNG" aria-label={'Download PNG of ' + meme.title}>
            <Download size={14} /><span className="meme-action-label">PNG</span>
          </button>
          <button type="button" disabled={busy} onClick={() => onStudio?.(meme)} title="Edit in Studio" aria-label={'Edit ' + meme.title + ' in Studio'}>
            <Sparkles size={14} /><span className="meme-action-label">Studio</span>
          </button>
          {onSave && (
            <button type="button" className="icon-only" onClick={() => onSave(meme)} title="Save to collection" aria-label={'Save ' + meme.title}>
              <Bookmark size={14} />
            </button>
          )}
          <button type="button" className="icon-only" disabled={busy} onClick={() => onShare?.(meme)} title="Share remix" aria-label={'Share ' + meme.title}>
            <Share2 size={14} />
          </button>
        </div>
      </div>
    </li>
  )
}

