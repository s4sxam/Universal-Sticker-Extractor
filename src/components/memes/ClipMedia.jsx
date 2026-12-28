import { useLayoutEffect, useRef } from 'react'

// The grid viewer and editor use the usual React video element. In the swipe
// feed, move the already buffered element into the player without setting src
// again. Media events don't bubble, so bind the player's handlers on that node.
export default function ClipMedia({ buffer, videoRef, ...props }) {
  if (!buffer) return <video ref={videoRef} {...props} />
  return <BufferedMedia buffer={buffer} videoRef={videoRef} props={props} />
}

function BufferedMedia({ buffer, videoRef, props }) {
  const host = useRef(null)
  const handlers = useRef(props)
  const prior = useRef(null)
  const { src, poster, muted, loop } = props

  useLayoutEffect(() => {
    handlers.current = props
  })
  useLayoutEffect(() => {
    const initial = handlers.current
    const early = document.getElementById('clip-first')
    const video =
      prior.current ||
      (early?.getAttribute('src') === src && !early.error && early) ||
      buffer.take(src) ||
      document.createElement('video')
    if (video === early) video.removeAttribute('id')
    prior.current = video
    videoRef.current = video
    video.playsInline = true
    video.muted = initial.muted
    video.loop = initial.loop
    video.preload = initial.preload
    video.setAttribute('aria-label', initial['aria-label'])
    if (initial.poster) video.poster = initial.poster
    const events = Object.keys(initial)
      .filter((key) => key.startsWith('on'))
      .map((key) => {
        const type = key.slice(2).toLowerCase()
        const listener = (event) => handlers.current[key](event)
        video.addEventListener(type, listener)
        return [type, listener]
      })
    host.current.append(video)
    const unwatch = buffer.watch(video)
    if (!video.hasAttribute('src')) video.src = src
    // Metadata and canplay may have already fired while the element was parked.
    const handoff = { currentTarget: video }
    if (video.readyState >= 1) {
      initial.onLoadedMetadata(handoff)
      initial.onTimeUpdate(handoff)
    }
    if (video.readyState >= 3) {
      initial.onCanPlay(handoff)
      if (!video.paused) initial.onPlaying(handoff)
    }
    return () => {
      unwatch()
      for (const [type, listener] of events) video.removeEventListener(type, listener)
      videoRef.current = null
      video.pause()
      video.remove()
    }
  }, [buffer, src, videoRef])

  useLayoutEffect(() => {
    const video = videoRef.current
    video.muted = muted
    video.loop = loop
    if (poster && video.getAttribute('poster') !== poster) video.poster = poster
  }, [videoRef, muted, loop, poster])

  return <div className="clip-media" ref={host} />
}
