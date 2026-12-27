import { useEffect, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { isFxEnabled } from '../../fx/flags'
import { useMotionPrefs } from '../../fx/useMotionPrefs'
import { playClack } from '../../fx/sound'

const WORDS = ['That', 'page', 'is', 'missing']

export default function Falling404() {
  const { effectiveReduced } = useMotionPrefs()
  const boxRef = useRef(null)
  const wordRefs = useRef([])
  const bodiesRef = useRef([])
  const rafRef = useRef(null)
  const [fallen, setFallen] = useState(false)

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const enabled = isFxEnabled('falling404') && !effectiveReduced

  const startDrop = () => {
    if (!enabled || fallen || !boxRef.current) return
    const boxRect = boxRef.current.getBoundingClientRect()
    const floorY = 140
    bodiesRef.current = wordRefs.current.map((el, i) => {
      const r = el?.getBoundingClientRect() || { left: 0, top: 0, width: 60, height: 32 }
      return {
        x: r.left - boxRect.left,
        y: r.top - boxRect.top,
        vx: (Math.random() - 0.5) * 260,
        vy: -80 - Math.random() * 140,
        rot: (Math.random() - 0.5) * 18,
        vrot: (Math.random() - 0.5) * 180,
        w: r.width,
        h: r.height,
        maxY: floorY - r.height + (i % 2) * 4,
        maxX: Math.max(20, boxRect.width - r.width),
      }
    })
    setFallen(true)
    playClack()

    let last = performance.now()
    const tick = now => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      let moving = false
      bodiesRef.current.forEach((b, i) => {
        b.vy += 1800 * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.rot += b.vrot * dt

        if (b.y >= b.maxY) {
          b.y = b.maxY
          b.vy *= -0.5
          b.vx *= 0.9
          b.vrot *= 0.72
          if (Math.abs(b.vy) < 28) b.vy = 0
        }
        if (b.x < 0) { b.x = 0; b.vx *= -0.6 }
        if (b.x > b.maxX) { b.x = b.maxX; b.vx *= -0.6 }

        if (Math.abs(b.vx) > 4 || Math.abs(b.vy) > 4) moving = true
        const el = wordRefs.current[i]
        if (el) {
          el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px, 0) rotate(${b.rot.toFixed(1)}deg)`
        }
      })
      if (moving) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        rafRef.current = null
      }
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  const reset = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    wordRefs.current.forEach(el => {
      if (el) el.style.transform = ''
    })
    setFallen(false)
  }

  return (
    <div ref={boxRef} className={`falling-404-wrap${fallen ? ' is-fallen' : ''}`}>
      <h1 className="sr-only">That page is missing</h1>
      <div
        className="falling-404-stage"
        aria-hidden="true"
        onClick={startDrop}
        onPointerEnter={startDrop}
      >
        {WORDS.map((word, i) => (
          <span
            key={word}
            ref={el => { wordRefs.current[i] = el }}
            className="falling-word"
          >
            {word}
          </span>
        ))}
      </div>
      {fallen && (
        <button type="button" className="secondary falling-reset-btn" onClick={reset}>
          <RotateCcw size={14} /> Put it back
        </button>
      )}
    </div>
  )
}
