import { useEffect, useRef } from 'react'
import { isFxEnabled } from '../../fx/flags'
import { useMotionPrefs } from '../../fx/useMotionPrefs'

export default function AmbientCursorGlow() {
  const { effectiveReduced, finePointer } = useMotionPrefs()
  const ref = useRef(null)

  useEffect(() => {
    if (!isFxEnabled('cursorGlow') || effectiveReduced || !finePointer) return
    if (typeof window === 'undefined') return

    let tx = window.innerWidth / 2
    let ty = window.innerHeight / 2
    let cx = tx
    let cy = ty
    let raf = null

    const tick = () => {
      raf = null
      if (document.hidden) return
      cx += (tx - cx) * 0.12
      cy += (ty - cy) * 0.12
      if (ref.current) {
        ref.current.style.transform = `translate3d(${(cx - 250).toFixed(1)}px, ${(cy - 250).toFixed(1)}px, 0)`
      }
      if (Math.hypot(tx - cx, ty - cy) > 0.6) {
        raf = requestAnimationFrame(tick)
      }
    }

    const onMove = e => {
      tx = e.clientX
      ty = e.clientY
      if (raf === null && !document.hidden) {
        raf = requestAnimationFrame(tick)
      }
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      if (raf !== null) cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
    }
  }, [effectiveReduced, finePointer])

  if (!isFxEnabled('cursorGlow') || effectiveReduced || !finePointer) return null

  return <div ref={ref} className="ambient-cursor-glow" aria-hidden="true" />
}
