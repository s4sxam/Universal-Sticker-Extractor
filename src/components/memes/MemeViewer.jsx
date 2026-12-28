import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Share2,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import '../../styles/meme-viewer.css'
import ClipPlayer from './ClipPlayer'

function playerUrl(item) {
  if (item?.embed === 'youtube' && /^yt-[\w-]{11}$/.test(item.memeId || item.id)) {
    return 'https://www.youtube-nocookie.com/embed/' + (item.memeId || item.id).slice(3) + '?playsinline=1&rel=0'
  }
  if (item?.embed === 'vimeo' && /^vm-\d+$/.test(item.memeId || item.id)) {
    return 'https://player.vimeo.com/video/' + (item.memeId || item.id).slice(3) + '?dnt=1'
  }
  return ''
}

export default function MemeViewer({
  items,
  initialId,
  onNeedMore,
  onClose,
  onDownload,
  onShare,
  onStudio,
  safeMode = true,
}) {
  const dialog = useRef(null)
  const touch = useRef(null)
  const [selected, setSelected] = useState(initialId)
  const index = items.findIndex((item) => item.id === selected)
  const item = items[index]
  const embedUrl = playerUrl(item)
  useEffect(() => {
    if (index >= 0 && index >= items.length - 3) onNeedMore?.()
  }, [index, items.length, onNeedMore])
  const [zoom, setZoom] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const element = dialog.current
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element.showModal()
    element.querySelector('.clip-player')?.focus({ preventScroll: true })
    return () => {
      element.close()
      document.body.style.overflow = overflow
    }
  }, [])

  function step(amount) {
    const next = items[index + amount]
    if (!next) return
    setSelected(next.id)
    setFailed(false)
    setAttempt(0)
    setLoaded(false)
    setRevealed(false)
    setZoom(false)
  }

  function onKey(event) {
    event.stopPropagation()
    if (event.target.closest('.clip-player') || zoom) return
    if (event.key === 'ArrowRight') step(1)
    if (event.key === 'ArrowLeft') step(-1)
  }

  const isGif = item?.mediaType === 'gif' || /\.gif(\?|$)/i.test(item?.videoUrl || '')
  const isVideo = Boolean(item?.videoUrl) && !isGif
  const hidden = safeMode && item?.sensitive && !revealed
  const sources = [
    ...new Set(
      isGif
        ? [item?.proxyVideoUrl, item?.proxyUrl, item?.previewProxyUrl, item?.imageUrl]
        : [item?.imageUrl, item?.proxyUrl, item?.previewProxyUrl],
    ),
  ].filter(Boolean)
  const preview = item?.previewProxyUrl || item?.imageUrl || item?.proxyUrl

  return (
    <dialog
      ref={dialog}
      className="meme-viewer"
      aria-label="Meme viewer"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={onKey}
      onClick={(e) => {
        if (e.target === dialog.current) onClose()
      }}
    >
      <div className="viewer-shell">
        <header>
          <div>
            <strong dir="auto">{item?.title || 'Meme unavailable'}</strong>
            <span>
              {item?.postUrl ? (
                <a className="media-credit" href={item.postUrl} target="_blank" rel="noreferrer">
                  {item.source || 'Source'} ↗
                </a>
              ) : (
                item?.source
              )}{' '}
              {items.length > 1 && ' · ' + (index + 1) + ' / ' + items.length}
            </span>
          </div>
          {!isVideo && !hidden && !failed && (
            <button type="button" onClick={() => setZoom(!zoom)} aria-label={zoom ? 'Fit to screen' : 'Zoom in'}>
              {zoom ? <ZoomOut /> : <ZoomIn />}
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Close viewer" autoFocus>
            <X />
          </button>
        </header>
        <div
          className="viewer-stage"
          onTouchStart={(e) => {
            touch.current =
              !zoom &&
              !e.target.closest('.clip-panel, .clip-failure, .clip-player:fullscreen, .is-expanded') &&
              e.touches.length === 1
                ? e.touches[0]
                : null
          }}
          onTouchEnd={(e) => {
            if (!touch.current) return
            const dx = e.changedTouches[0].clientX - touch.current.clientX
            const dy = e.changedTouches[0].clientY - touch.current.clientY
            if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx > 0 ? -1 : 1)
            touch.current = null
          }}
        >
          {!item || failed ? (
            <p role="status">
              This media is unavailable.{' '}
              {item?.postUrl && (
                <a href={item.postUrl} target="_blank" rel="noreferrer">
                  Open original
                </a>
              )}
            </p>
          ) : hidden ? (
            <button type="button" onClick={() => setRevealed(true)}>
              Tap to reveal
            </button>
          ) : embedUrl ? (
            <iframe
              key={item.id}
              src={embedUrl}
              className="viewer-embed"
              title={item.title}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : isVideo ? (
            <ClipPlayer
              key={item.id}
              item={item}
              src={item.videoUrl}
              fallback={item.proxyVideoUrl}
              poster={preview}
              title={item.title}
            />
          ) : (
            <div className={zoom ? 'viewer-image zoomed' : 'viewer-image'} key={item.id}>
              {!loaded && item.previewProxyUrl && item.previewProxyUrl !== sources[attempt] && (
                <img className="viewer-preview" src={item.previewProxyUrl} alt="" aria-hidden="true" />
              )}
              <img
                src={sources[attempt]}
                alt={item.title}
                referrerPolicy="no-referrer"
                className={loaded ? 'is-loaded' : 'is-loading'}
                fetchpriority="high"
                onClick={() => setZoom(!zoom)}
                onLoad={() => setLoaded(true)}
                onError={() => (attempt + 1 < sources.length ? setAttempt(attempt + 1) : setFailed(true))}
              />
            </div>
          )}
        </div>
        <footer>
          {items.length > 1 && (
            <button type="button" onClick={() => step(-1)} disabled={index < 1} aria-label="Previous meme">
              <ChevronLeft />
            </button>
          )}
          <div>
            {!hidden && item && (
              <>
                {item.sourceOnly && item.postUrl ? (
                  <a
                    href={item.postUrl}
                    className="viewer-source"
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open source"
                  >
                    <ExternalLink />
                    <span>{item.embed ? 'Open on ' + item.source : 'Open source'}</span>
                  </a>
                ) : (
                  onDownload && (
                    <button type="button" onClick={() => onDownload(item)} aria-label="Download">
                      <Download />
                      <span>Download</span>
                    </button>
                  )
                )}
                {onStudio && !isVideo && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onStudio(item)
                    }}
                    aria-label="Edit in Studio"
                  >
                    <Sparkles />
                    <span>Studio</span>
                  </button>
                )}
                {onShare && (
                  <button
                    type="button"
                    className="viewer-share"
                    onClick={() => {
                      onClose()
                      onShare(item)
                    }}
                    aria-label="Share meme"
                  >
                    <Share2 />
                    <span>Share</span>
                  </button>
                )}
              </>
            )}
          </div>
          {items.length > 1 && (
            <button
              type="button"
              onClick={() => step(1)}
              disabled={index + 1 >= items.length}
              aria-label="Next meme"
            >
              <ChevronRight />
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
}
