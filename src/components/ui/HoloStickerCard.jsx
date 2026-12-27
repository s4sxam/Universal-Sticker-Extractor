import { useRef } from 'react'
import { isFxEnabled } from '../../fx/flags'
import { prefersReducedMotion } from '../../fx/useMotionPrefs'

export default function HoloStickerCard({ children, className = '', maxTilt = 7, foil = true }) {
  const ref = useRef(null)

  function onMove(e) {
    if (!isFxEnabled('holoTilt') || e.pointerType !== 'mouse' || !ref.current) return
    if (prefersReducedMotion()) return
    const rect = ref.current.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    const rx = (0.5 - py) * maxTilt * 2
    const ry = (px - 0.5) * maxTilt * 2
    ref.current.style.setProperty('--mx', `${px * 100}%`)
    ref.current.style.setProperty('--my', `${py * 100}%`)
    ref.current.style.setProperty('--rx', `${rx.toFixed(2)}deg`)
    ref.current.style.setProperty('--ry', `${ry.toFixed(2)}deg`)
    ref.current.style.setProperty('--foil-o', '1')
  }

  function onLeave() {
    if (!ref.current) return
    ref.current.style.setProperty('--rx', '0deg')
    ref.current.style.setProperty('--ry', '0deg')
    ref.current.style.setProperty('--foil-o', '0')
  }

  return (
    <div
      ref={ref}
      className={`holo-card${foil ? ' has-foil' : ''}${className ? ' ' + className : ''}`}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      {children}
      {foil && <span className="holo-glare" aria-hidden="true" />}
    </div>
  )
}
