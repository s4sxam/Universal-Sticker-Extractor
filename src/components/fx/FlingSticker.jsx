import { useEffect, useRef } from 'react'
import { isFxEnabled } from '../../fx/flags'
import { useMotionPrefs } from '../../fx/useMotionPrefs'
import { playPop } from '../../fx/sound'

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

export default function FlingSticker({ src, className = '' }) {
  const { effectiveReduced } = useMotionPrefs()
  const ref = useRef(null)
  const stateRef = useRef({
    dragging: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    startX: 0,
    startY: 0,
    samples: [],
    raf: null,
  })

  useEffect(() => {
    const s = stateRef.current
    return () => {
      if (s.raf !== null) cancelAnimationFrame(s.raf)
    }
  }, [])

  const enabled = isFxEnabled('flingHero') && !effectiveReduced

  const applyTransform = (x, y, rot = 0) => {
    if (!ref.current) return
    ref.current.style.setProperty('--fling-x', `${x.toFixed(1)}px`)
    ref.current.style.setProperty('--fling-y', `${y.toFixed(1)}px`)
    ref.current.style.setProperty('--fling-r', `${rot.toFixed(1)}deg`)
  }

  const startSpring = () => {
    const s = stateRef.current
    if (s.raf !== null) cancelAnimationFrame(s.raf)
    let last = performance.now()
    const stiffness = 120
    const damping = 14

    const tick = now => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const ax = -stiffness * s.x - damping * s.vx
      const ay = -stiffness * s.y - damping * s.vy
      s.vx += ax * dt
      s.x += s.vx * dt
      s.vy += ay * dt
      s.y += s.vy * dt

      const tilt = clamp(s.vx * 0.04, -25, 25)
      applyTransform(s.x, s.y, tilt)

      if (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.vx) + Math.abs(s.vy) > 0.6) {
        s.raf = requestAnimationFrame(tick)
      } else {
        s.raf = null
        s.x = 0
        s.y = 0
        s.vx = 0
        s.vy = 0
        applyTransform(0, 0, 0)
      }
    }
    s.raf = requestAnimationFrame(tick)
  }

  const onPointerDown = e => {
    if (!enabled) return
    const s = stateRef.current
    if (s.raf !== null) {
      cancelAnimationFrame(s.raf)
      s.raf = null
    }
    s.dragging = true
    s.startX = e.clientX - s.x
    s.startY = e.clientY - s.y
    s.samples = [{ x: e.clientX, y: e.clientY, t: performance.now() }]
    e.currentTarget.setPointerCapture?.(e.pointerId)
    playPop()
  }

  const onPointerMove = e => {
    const s = stateRef.current
    if (!enabled || !s.dragging) return
    const rawX = e.clientX - s.startX
    const rawY = e.clientY - s.startY
    s.x = clamp(rawX, -180, 180)
    s.y = clamp(rawY, -120, 140)
    const now = performance.now()
    s.samples.push({ x: e.clientX, y: e.clientY, t: now })
    s.samples = s.samples.filter(pt => now - pt.t <= 80)
    const first = s.samples[0]
    const dt = Math.max(16, now - first.t)
    const vx = (e.clientX - first.x) / dt
    applyTransform(s.x, s.y, clamp(vx * 8, -25, 25))
  }

  const onPointerUp = () => {
    const s = stateRef.current
    if (!s.dragging) return
    s.dragging = false
    const now = performance.now()
    const recent = s.samples.filter(pt => now - pt.t <= 80)
    if (recent.length >= 2) {
      const a = recent[0]
      const b = recent[recent.length - 1]
      const dt = Math.max(0.016, (b.t - a.t) / 1000)
      s.vx = clamp((b.x - a.x) / dt, -1400, 1400)
      s.vy = clamp((b.y - a.y) / dt, -1400, 1400)
    }
    startSpring()
  }

  return (
    <img
      ref={ref}
      className={`${className}${enabled ? ' is-flingable' : ''}`}
      src={src}
      alt=""
      draggable={false}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  )
}
