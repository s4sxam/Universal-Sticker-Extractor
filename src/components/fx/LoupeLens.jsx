import { useRef, useState } from 'react'
import { ZoomIn } from 'lucide-react'
import { isFxEnabled } from '../../fx/flags'
import { useMotionPrefs } from '../../fx/useMotionPrefs'

const ZOOM = 2.5
const LENS_SIZE = 132

export default function LoupeLens({ src, alt, children, className = '' }) {
  const { effectiveReduced } = useMotionPrefs()
  const wrapRef = useRef(null)
  const [active, setActive] = useState(false)
  const [pos, setPos] = useState({ x: 0.5, y: 0.5, w: 200, h: 200 })

  if (!isFxEnabled('loupe') || effectiveReduced || !src) {
    return children
  }

  const updatePos = (clientX, clientY) => {
    const rect = wrapRef.current?.getBoundingClientRect()
    if (!rect || !rect.width || !rect.height) return
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height))
    setPos({ x, y, w: rect.width, h: rect.height })
  }

  const onKeyDown = e => {
    if (e.key === 'Escape') {
      setActive(false)
      return
    }
    const step = 0.06
    if (e.key === 'ArrowLeft') { e.preventDefault(); setActive(true); setPos(p => ({ ...p, x: Math.max(0, p.x - step) })) }
    if (e.key === 'ArrowRight') { e.preventDefault(); setActive(true); setPos(p => ({ ...p, x: Math.min(1, p.x + step) })) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive(true); setPos(p => ({ ...p, y: Math.max(0, p.y - step) })) }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(true); setPos(p => ({ ...p, y: Math.min(1, p.y + step) })) }
  }

  return (
    <div
      ref={wrapRef}
      className={`loupe-wrap${className ? ' ' + className : ''}`}
      tabIndex={0}
      aria-label={`Inspect ${alt || 'sticker'}. Use arrow keys to move magnifier or Escape to close.`}
      onPointerEnter={e => {
        if (e.pointerType === 'mouse') {
          updatePos(e.clientX, e.clientY)
          setActive(true)
        }
      }}
      onPointerMove={e => {
        if (active) updatePos(e.clientX, e.clientY)
      }}
      onPointerLeave={() => setActive(false)}
      onPointerDown={e => {
        if (e.pointerType === 'touch') {
          updatePos(e.clientX, e.clientY)
          setActive(true)
        }
      }}
      onPointerUp={e => {
        if (e.pointerType === 'touch') setActive(false)
      }}
      onKeyDown={onKeyDown}
    >
      {children}
      {!active && (
        <span className="loupe-badge" aria-hidden="true"><ZoomIn size={13} /> 2.5×</span>
      )}
      {active && (
        <span
          className="loupe-lens"
          aria-hidden="true"
          style={{
            left: `${pos.x * 100}%`,
            top: `${pos.y * 100}%`,
            width: `${LENS_SIZE}px`,
            height: `${LENS_SIZE}px`,
            backgroundImage: `url("${src}")`,
            backgroundSize: `${pos.w * ZOOM}px ${pos.h * ZOOM}px`,
            backgroundPosition: `${-pos.x * pos.w * ZOOM + LENS_SIZE / 2}px ${-pos.y * pos.h * ZOOM + LENS_SIZE / 2}px`,
          }}
        />
      )}
    </div>
  )
}
