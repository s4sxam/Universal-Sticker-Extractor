import { useEffect, useRef } from 'react'
import { on } from '../../fx/fxBus'

const MAX_R = 2.6 // socket radius - pupil radius - 1 (SVG units)

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

/**
 * Zero React re-render eye gaze controller using direct SVG transform refs.
 * Priority: drag > tap (1.5s) > scroll > cord > focused input (2s idle) > mouse / tilt > center.
 */
export function useGaze({
  buttonRef,
  leftPupilRef,
  rightPupilRef,
  disabled,
  tiltEnabled,
}) {
  const targetRef = useRef({ x: 0, y: 0 })
  const posRef = useRef({ x: 0, y: 0 })
  const rafRef = useRef(null)
  const lastTimeRef = useRef(0)
  const rectRef = useRef({ cx: 0, cy: 0 })
  const tapHoldUntilRef = useRef(0)
  const lastMouseAtRef = useRef(0)
  const cordActiveUntilRef = useRef(0)
  const scrollClearRef = useRef(null)
  const lastScrollYRef = useRef(0)
  const lastScrollAtRef = useRef(0)
  const neutralTiltRef = useRef(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (disabled) {
      if (leftPupilRef.current) leftPupilRef.current.setAttribute('transform', 'translate(0 0)')
      if (rightPupilRef.current) rightPupilRef.current.setAttribute('transform', 'translate(0 0)')
      return
    }

    const measure = () => {
      const btn = buttonRef.current
      if (!btn) return
      const r = btn.getBoundingClientRect()
      rectRef.current = { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
    }

    const aimAtPoint = (clientX, clientY) => {
      const { cx, cy } = rectRef.current
      const dx = clientX - cx
      const dy = clientY - cy
      const angle = Math.atan2(dy, dx)
      const radius = Math.min(Math.hypot(dx, dy) / 28, MAX_R)
      targetRef.current = {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
      }
      startLoop()
    }

    const tick = now => {
      rafRef.current = null
      if (document.hidden) return

      const dt = lastTimeRef.current ? Math.min(64, now - lastTimeRef.current) : 16.7
      lastTimeRef.current = now

      const k = 1 - Math.pow(0.82, dt / 16.7)
      const pos = posRef.current
      const target = targetRef.current
      pos.x += (target.x - pos.x) * k
      pos.y += (target.y - pos.y) * k

      const tx = pos.x.toFixed(2)
      const ty = pos.y.toFixed(2)
      const transform = `translate(${tx} ${ty})`
      leftPupilRef.current?.setAttribute('transform', transform)
      rightPupilRef.current?.setAttribute('transform', transform)

      if (Math.hypot(target.x - pos.x, target.y - pos.y) >= 0.05) {
        rafRef.current = window.requestAnimationFrame(tick)
      } else {
        lastTimeRef.current = 0
      }
    }

    const startLoop = () => {
      if (rafRef.current !== null || document.hidden) return
      rafRef.current = window.requestAnimationFrame(tick)
    }

    const onPointerMove = e => {
      const now = performance.now()
      if (now < tapHoldUntilRef.current || now < cordActiveUntilRef.current) return
      lastMouseAtRef.current = now
      aimAtPoint(e.clientX, e.clientY)
    }

    const onPointerDown = e => {
      if (e.pointerType !== 'touch') return
      tapHoldUntilRef.current = performance.now() + 1500
      aimAtPoint(e.clientX, e.clientY)
      window.setTimeout(() => {
        if (performance.now() >= tapHoldUntilRef.current) {
          targetRef.current = { x: 0, y: 0 }
          startLoop()
        }
      }, 1550)
    }

    const onDragOver = e => {
      if (!e.dataTransfer?.types?.includes('Files')) return
      aimAtPoint(e.clientX, e.clientY)
    }

    const onScroll = () => {
      measure()
      const now = performance.now()
      const y = window.scrollY
      const dt = Math.max(1, now - lastScrollAtRef.current)
      const vy = (y - lastScrollYRef.current) / dt
      lastScrollYRef.current = y
      lastScrollAtRef.current = now

      if (Math.abs(vy) > 0.05) {
        targetRef.current = { x: 0, y: clamp(vy * 3.5, -MAX_R, MAX_R) }
        startLoop()
      }
      clearTimeout(scrollClearRef.current)
      scrollClearRef.current = window.setTimeout(() => {
        if (performance.now() >= tapHoldUntilRef.current) {
          targetRef.current = { x: 0, y: 0 }
          startLoop()
        }
      }, 450)
    }

    const onFocusIn = e => {
      const el = e.target
      if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return
      if (performance.now() - lastMouseAtRef.current < 2000) return
      const r = el.getBoundingClientRect()
      aimAtPoint(r.left + r.width / 2, r.top + r.height / 2)
    }

    const onOrientation = e => {
      if (!tiltEnabled || e.gamma == null || e.beta == null) return
      if (!neutralTiltRef.current) {
        neutralTiltRef.current = { b0: e.beta, g0: e.gamma }
      }
      const { b0, g0 } = neutralTiltRef.current
      targetRef.current = {
        x: clamp((e.gamma - g0) / 30, -1, 1) * MAX_R,
        y: clamp((e.beta - b0) / 30, -1, 1) * MAX_R,
      }
      startLoop()
    }

    const onVisibility = () => {
      if (document.hidden && rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
        lastTimeRef.current = 0
      }
    }

    const offCord = on('cord:move', pt => {
      if (!pt) return
      cordActiveUntilRef.current = performance.now() + 260
      aimAtPoint(pt.x, pt.y)
    })

    measure()
    lastScrollYRef.current = window.scrollY
    lastScrollAtRef.current = performance.now()

    window.addEventListener('resize', measure, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('dragover', onDragOver, { passive: true })
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('visibilitychange', onVisibility)
    if (tiltEnabled) {
      window.addEventListener('deviceorientation', onOrientation, { passive: true })
    }

    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
      clearTimeout(scrollClearRef.current)
      offCord()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('dragover', onDragOver)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('deviceorientation', onOrientation)
    }
  }, [buttonRef, leftPupilRef, rightPupilRef, disabled, tiltEnabled])
}
