import { useEffect, useRef, useState } from 'react'
import { isFxEnabled } from '../../fx/flags'
import { emit } from '../../fx/fxBus'
import { useMotionPrefs } from '../../fx/useMotionPrefs'
import { playClack } from '../../fx/sound'

export default function PullCordTheme({ onToggleTheme }) {
  const { effectiveReduced } = useMotionPrefs()
  const [pullY, setPullY] = useState(0)
  const [swingX, setSwingX] = useState(0)
  const [isDark, setIsDark] = useState(true)

  const btnRef = useRef(null)
  const draggingRef = useRef(false)
  const startYRef = useRef(0)
  const startXRef = useRef(0)
  const toggledRef = useRef(false)
  const rafRef = useRef(null)
  const springRef = useRef({ y: 0, vy: 0, x: 0, vx: 0 })

  useEffect(() => {
    if (typeof document === 'undefined') return
    const read = () => setIsDark(document.documentElement.dataset.theme !== 'light')
    read()
    const mo = new MutationObserver(read)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      mo.disconnect()
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  if (!isFxEnabled('pullCord')) return null

  const triggerToggle = () => {
    playClack()
    if (typeof navigator !== 'undefined') navigator.vibrate?.(18)
    onToggleTheme?.()
    emit('theme:changed')
  }

  const runSpring = (initialY, initialX) => {
    if (effectiveReduced) {
      setPullY(0)
      setSwingX(0)
      return
    }
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    springRef.current = { y: initialY, vy: 0, x: initialX, vx: 0 }
    let last = performance.now()
    const k = 180
    const d = 12

    const step = now => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const s = springRef.current
      const ay = -k * s.y - d * s.vy
      const ax = -k * 0.7 * s.x - d * 0.7 * s.vx
      s.vy += ay * dt
      s.y += s.vy * dt
      s.vx += ax * dt
      s.x += s.vx * dt

      setPullY(s.y)
      setSwingX(s.x)

      if (Math.abs(s.y) + Math.abs(s.vy) + Math.abs(s.x) + Math.abs(s.vx) > 0.35) {
        rafRef.current = requestAnimationFrame(step)
      } else {
        rafRef.current = null
        setPullY(0)
        setSwingX(0)
      }
    }
    rafRef.current = requestAnimationFrame(step)
  }

  const onPointerDown = e => {
    draggingRef.current = true
    toggledRef.current = false
    startYRef.current = e.clientY
    startXRef.current = e.clientX
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = e => {
    if (!draggingRef.current) return
    const rawY = Math.max(0, e.clientY - startYRef.current)
    const rawX = e.clientX - startXRef.current
    const dist = Math.min(rawY * 0.6, 80)
    const sx = Math.max(-22, Math.min(22, rawX * 0.35))
    setPullY(dist)
    setSwingX(sx)
    emit('cord:move', { x: e.clientX, y: e.clientY })
    if (dist >= 40 && !toggledRef.current) {
      toggledRef.current = true
      triggerToggle()
    }
  }

  const onPointerUp = e => {
    if (!draggingRef.current) return
    draggingRef.current = false
    const rawY = Math.max(0, e.clientY - startYRef.current)
    const dist = Math.min(rawY * 0.6, 80)
    const sx = Math.max(-22, Math.min(22, (e.clientX - startXRef.current) * 0.35))
    if (!toggledRef.current && dist < 8) {
      triggerToggle()
    }
    runSpring(dist, sx)
  }

  const length = 30 + pullY
  const bx = 18 + swingX
  const by = length

  return (
    <button
      ref={btnRef}
      type="button"
      className="pull-cord-btn"
      aria-label={isDark ? 'Pull cord to switch to light theme' : 'Pull cord to switch to dark theme'}
      title="Pull or click to toggle theme"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        draggingRef.current = false
        runSpring(pullY, swingX)
      }}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          triggerToggle()
          runSpring(34, 0)
        }
      }}
    >
      <svg width="36" height="120" viewBox="0 0 36 120" aria-hidden="true">
        <line x1="18" y1="0" x2={bx} y2={by} stroke="var(--outline)" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx={bx} cy={by - 12} r="2" fill="var(--outline)" />
        <circle cx={bx} cy={by - 6} r="2" fill="var(--outline)" />
        <circle cx={bx} cy={by} r="6.5" fill={isDark ? 'var(--gold)' : 'var(--ink)'} stroke="var(--outline)" strokeWidth="1.8" />
        <circle cx={bx - 1.8} cy={by - 1.8} r="1.7" fill="rgba(255,255,255,0.55)" />
      </svg>
    </button>
  )
}
