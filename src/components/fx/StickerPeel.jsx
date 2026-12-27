import { useState } from 'react'
import { isFxEnabled } from '../../fx/flags'
import { useMotionPrefs } from '../../fx/useMotionPrefs'
import { playPeel } from '../../fx/sound'

export default function StickerPeel({ src, alt, children }) {
  const { effectiveReduced } = useMotionPrefs()
  const [peel, setPeel] = useState(0) // 0 to 1
  const [dragging, setDragging] = useState(false)

  if (!isFxEnabled('stickerPeel') || effectiveReduced) {
    return children || <img src={src} alt={alt} referrerPolicy="no-referrer" />
  }

  const updateFromPointer = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const dx = Math.max(0, rect.right - e.clientX)
    const dy = Math.max(0, rect.bottom - e.clientY)
    const pct = Math.min(0.85, Math.max(0, (dx + dy) / (rect.width + rect.height)))
    setPeel(pct)
  }

  const cut = Math.round(peel * 100)

  return (
    <div
      className={`sticker-peel-stage${dragging ? ' is-peeling' : ''}`}
      style={{ '--peel': peel.toFixed(3) }}
      onPointerDown={e => {
        if (e.button !== 0) return
        setDragging(true)
        e.currentTarget.setPointerCapture?.(e.pointerId)
        playPeel()
        updateFromPointer(e)
      }}
      onPointerMove={e => {
        if (!dragging) return
        updateFromPointer(e)
      }}
      onPointerUp={() => {
        setDragging(false)
        setPeel(0)
      }}
      onPointerCancel={() => {
        setDragging(false)
        setPeel(0)
      }}
      onKeyDown={e => {
        if (e.key === 'Escape') setPeel(0)
      }}
    >
      <div
        className="sticker-peel-front"
        style={{
          clipPath: peel > 0.01
            ? `polygon(0 0, 100% 0, 100% ${100 - cut}%, ${100 - cut}% 100%, 0 100%)`
            : 'none',
        }}
      >
        {children || <img src={src} alt={alt} referrerPolicy="no-referrer" draggable={false} />}
      </div>
      {peel > 0.01 && (
        <div
          className="sticker-peel-back"
          aria-hidden="true"
          style={{
            width: `${Math.max(24, cut * 1.15)}%`,
            height: `${Math.max(24, cut * 1.15)}%`,
          }}
        />
      )}
      <button
        type="button"
        className="sticker-peel-hint"
        aria-label={peel > 0.1 ? 'Flatten sticker corner' : 'Peek peel sticker corner'}
        onClick={e => {
          e.stopPropagation()
          playPeel()
          setPeel(p => (p > 0.1 ? 0 : 0.36))
        }}
        onPointerDown={e => e.stopPropagation()}
      >
        {peel > 0.1 ? 'Flat' : 'Peel'}
      </button>
    </div>
  )
}
