import { useEffect, useRef, useState } from 'react'

export default function usePullRefresh(enabled, onRefresh) {
  const [distance, setDistance] = useState(0)
  const refresh = useRef(onRefresh)
  refresh.current = onRefresh

  useEffect(() => {
    if (!enabled) return
    let origin
    let pull = 0
    const start = event => {
      if (window.scrollY > 0 || event.touches.length !== 1 ||
        event.target.closest('dialog, [role="dialog"], .deck-card, .clip-stream, input, textarea, video')) return
      origin = event.touches[0]
    }
    const cancel = () => {
      origin = null
      pull = 0
      setDistance(0)
    }
    const move = event => {
      if (!origin) return
      const touch = event.touches[0]
      const dy = touch.clientY - origin.clientY
      if (event.touches.length !== 1 || window.scrollY > 0 || dy < 0 ||
        Math.abs(touch.clientX - origin.clientX) > dy) return cancel()
      if (dy < 6) return
      if (event.cancelable) event.preventDefault()
      pull = Math.min(100, dy * 0.65)
      setDistance(pull)
    }
    const end = () => {
      if (pull >= 65) refresh.current()
      cancel()
    }
    window.addEventListener('touchstart', start, { passive: true })
    window.addEventListener('touchmove', move, { passive: false })
    window.addEventListener('touchend', end)
    window.addEventListener('touchcancel', cancel)
    return () => {
      window.removeEventListener('touchstart', start)
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', end)
      window.removeEventListener('touchcancel', cancel)
      cancel()
    }
  }, [enabled])
  return distance
}
