import { useEffect, useRef } from 'react'
import { openTgs } from '../../services/tgsOps'

export default function TgsPreview({ sticker, reduced, onError }) {
  const element = useRef(null)
  useEffect(() => {
    const canvas = element.current
    let request, animation
    function stop() {
      request?.abort()
      animation?.destroy()
      request = animation = null
    }
    async function start() {
      if (request) return
      const controller = new AbortController()
      request = controller
      try {
        const player = await openTgs(sticker.blob, controller.signal, canvas, 384)
        if (controller.signal.aborted) return player.destroy()
        animation = player
        if (reduced) animation.seek(0)
        else animation.play()
      } catch {
        if (!controller.signal.aborted) onError?.()
      }
    }
    // Offscreen animations release their renderer, canvases and decoded JSON.
    if (!window.IntersectionObserver) {
      start()
      return stop
    }
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting ? start() : stop())
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      stop()
    }
  }, [sticker.blob, reduced, onError])
  return <canvas ref={element} role="img" aria-label={'Animated sticker ' + sticker.name} />
}
