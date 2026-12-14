import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, FileImage, Info } from 'lucide-react'
import TgsPreview from './TgsPreview'

function Video({ sticker, reduced, onError }) {
  const element = useRef(null)
  useEffect(() => {
    const video = element.current
    if (reduced) {
      video.pause()
      return
    }
    const play = () => video.play().catch(() => { /* Autoplay can be disabled. */ })
    if (!window.IntersectionObserver) {
      play()
      return () => video.pause()
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) play()
      else video.pause()
    })
    observer.observe(video)
    return () => {
      observer.disconnect()
      video.pause()
    }
  }, [reduced])
  return <video ref={element} src={sticker.url} muted playsInline loop={!reduced}
    title={'Video sticker ' + sticker.name} onError={onError} preload="metadata" />
}

// Render a single frame for animated image formats when motion is disabled.
export function Still({ sticker, onError }) {
  const ref = useRef(null)
  useEffect(() => {
    const image = new Image()
    const canvas = ref.current
    image.onload = () => {
      const scale = Math.min(1, 400 / Math.max(image.naturalWidth, image.naturalHeight))
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
    }
    image.onerror = onError
    image.src = sticker.url
    return () => { image.onload = image.onerror = null }
  }, [sticker.url, onError])
  return <canvas ref={ref} role="img" aria-label={'Still preview of ' + sticker.name} />
}

export default function StickerCard({ sticker, index, selected, onClick, onHold, onInspect, onCopy, disabled, reduced, warnings }) {
  const [failed, setFailed] = useState(false)
  const press = useRef(null)
  const held = useRef(false)
  const video = sticker.type === 'video'
  const selectMode = selected !== undefined
  const action = selectMode ? 'Select ' : 'Download '
  const name = sticker.exportName ?? sticker.name
  const failedPreview = useCallback(() => setFailed(true), [])

  function stopPress() {
    clearTimeout(press.current?.timer)
    press.current = null
  }
  useEffect(() => stopPress, [disabled, selectMode])

  function beginPress(event) {
    stopPress()
    held.current = false
    if (disabled || !event.isPrimary || event.button !== 0 || event.shiftKey) return
    press.current = {
      x: event.clientX, y: event.clientY,
      timer: setTimeout(() => {
        held.current = true
        onHold()
      }, 500),
    }
  }

  return <li data-sticker={sticker.id} className="sticker-enter" style={{ '--delay': Math.min(index, 10) * 22 + 'ms' }}>
    <button className="sticker-card" disabled={disabled} aria-pressed={selected}
      aria-label={action + name} title={action + name}
      onPointerDown={beginPress} onPointerUp={stopPress} onPointerLeave={stopPress} onPointerCancel={stopPress}
      onPointerMove={event => {
        const start = press.current
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) stopPress()
      }}
      onContextMenu={event => { if (held.current || press.current) event.preventDefault() }}
      onClick={event => {
        if (!held.current) onClick(event.shiftKey)
        held.current = false
      }} onKeyDown={() => { held.current = false }}>
      <span className="media">
        {failed ? <span className="failed-media"><FileImage /> Preview unavailable</span> :
          sticker.type === 'tgs' ? <TgsPreview sticker={sticker} reduced={reduced} onError={failedPreview} /> :
          video ? <Video sticker={sticker} reduced={reduced} onError={failedPreview} /> :
          reduced && ['gif', 'webp', 'png'].includes(sticker.ext)
            ? <Still sticker={sticker} onError={failedPreview} />
            : <img src={sticker.url} alt={'Sticker ' + sticker.name} loading="lazy" draggable={false} onError={failedPreview} />}
        {(video || sticker.ext === 'gif') && <span className="badge">{video ? 'VIDEO' : 'GIF'}</span>}
        {sticker.type === 'tgs' && <span className="badge">TGS</span>}
        {selectMode && <span className="check-box">{selected && <Check size={15} strokeWidth={3} />}</span>}
      </span>
      <span className="card-footer">
        <span className="full-name" dir="auto">{name}</span>
        <span className="compact-name" aria-hidden="true">
          <span dir="auto">{name.slice(0, name.lastIndexOf('.'))}</span>
          <small>{name.slice(name.lastIndexOf('.') + 1).toUpperCase()}</small>
        </span>
      </span>
    </button>
    <div className="card-actions">
      {onCopy && !selectMode && !video && !failed &&
        <button aria-label={'Copy ' + name + ' as PNG'} title="Copy PNG" onClick={onCopy} disabled={disabled}><Copy size={16} /></button>}
      <button title={warnings ? 'Review Instagram tips' : 'Sticker details and export'} disabled={disabled}
        className={warnings ? 'has-tips' : ''} aria-label={'Inspect ' + name} onClick={onInspect}><Info size={17} /></button>
    </div>
  </li>
}
