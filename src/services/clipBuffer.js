import { bufferedThrough } from './clipPlayback.js'
import { networkPlan } from './feedLoader.js'

export function clipPolicy(connection, reducedMotion = false, online = true) {
  const autoPlay = !connection?.saveData && !reducedMotion
  const slow = networkPlan(connection).initial < 20
  return { autoPlay, depth: online && autoPlay ? (slow ? 2 : 3) : 0, slow }
}

export function upcomingClips(items, current, depth) {
  const urls = new Set()
  for (const item of items.slice(current + 1, current + 1 + depth)) {
    if (item.embed || item.sensitive || !isClipUrl(item.videoUrl)) continue
    if (item.videoUrl !== items[current]?.videoUrl) urls.add(item.videoUrl)
  }
  return [...urls]
}

export function releaseVideo(video) {
  video.pause()
  video.removeAttribute('src')
  video.load()
}

export function canSpareBandwidth(video, seconds) {
  if (video.readyState < 3 || video.error || video.seeking) return false
  const through = bufferedThrough(video.buffered, video.currentTime)
  return through - video.currentTime >= seconds || (video.duration > 0 && through >= video.duration - 0.08)
}

// Keep actual media elements, including the decoded first frame and the
// browser's own range buffer. A fetch into the HTTP cache can't guarantee reuse.
export function createClipBuffer(makeVideo = () => document.createElement('video')) {
  const pending = new Map()
  const skipped = new Set()
  let active = null
  let targets = []
  let slow = false
  let started = false

  function remove(url, discard = true) {
    const entry = pending.get(url)
    if (!entry) return
    pending.delete(url)
    entry.stop()
    if (discard) releaseVideo(entry.video)
    return entry.video
  }

  function warm(url) {
    const video = makeVideo()
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true
    const events = ['loadeddata', 'canplay', 'progress', 'suspend', 'error']
    const timeout = setTimeout(() => {
      if (video.readyState >= 2) ready()
      else skip()
    }, 12000)
    function stop() {
      clearTimeout(timeout)
      for (const event of events) video.removeEventListener(event, update)
    }
    function skip() {
      skipped.add(url)
      remove(url)
      pump()
    }
    function update() {
      if (video.error) return skip()
      // Start with the next clip. Give it a useful lead before opening another.
      if (!canSpareBandwidth(video, slow ? 1.5 : 0.7) && !(video.readyState >= 2 && video.networkState === 1))
        return
      ready()
    }
    function ready() {
      entry.ready = true
      stop()
      pump()
    }
    const entry = { video, ready: false, stop }
    pending.set(url, entry)
    for (const event of events) video.addEventListener(event, update)
    video.src = url
  }

  function pump() {
    if (!active || !started || active.paused || !canSpareBandwidth(active, slow ? 2.25 : 1.2)) return
    for (const url of targets) {
      if (url === active.src || skipped.has(url)) continue
      const entry = pending.get(url)
      if (!entry) return warm(url)
      if (!entry.ready) return
    }
  }

  function onMedia(event) {
    if (event.type === 'playing') started = true
    if (event.type === 'waiting' || event.type === 'stalled') {
      // Looping and seeking inside a downloaded range can briefly emit
      // 'waiting' while the decoder resets. They don't need network priority.
      if (active.seeking && bufferedThrough(active.buffered, active.currentTime) > active.currentTime) return
      if (active.readyState < 3) {
        // Yield a constrained connection to the foreground. Retain completed files.
        for (const [url, { video }] of pending) {
          if (video.networkState === 2 || video.readyState < 2) remove(url)
        }
      }
      return
    }
    pump()
  }

  return {
    // React attaches the new element before updating the window for this swipe.
    take(url) {
      const video = remove(url, false)
      if (!video?.error) return video
      releaseVideo(video)
    },
    watch(video) {
      active = video
      started = !video.paused && video.readyState >= 3
      const events = ['playing', 'progress', 'canplay', 'timeupdate', 'waiting', 'stalled']
      for (const event of events) video.addEventListener(event, onMedia)
      return () => {
        for (const event of events) video.removeEventListener(event, onMedia)
        if (active === video) active = null
      }
    },
    setWindow(urls, constrained) {
      slow = constrained
      targets = [...new Set(urls)].slice(0, slow ? 2 : 3)
      for (const url of pending.keys()) if (!targets.includes(url)) remove(url)
      for (const url of skipped) if (!targets.includes(url)) skipped.delete(url)
      pump()
    },
  }
}

export const isClipUrl = url => Boolean(url?.startsWith('https://') || /^\/api\/feed-asset\?id=[a-zA-Z0-9_-]+&action=play$/.test(url))
