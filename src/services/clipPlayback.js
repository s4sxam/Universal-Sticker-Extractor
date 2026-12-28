export function formatClipTime(seconds) {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0')
}

export function playedSeconds(ranges) {
  let total = 0
  for (let i = 0; i < ranges.length; i++) total += Math.max(0, ranges.end(i) - ranges.start(i))
  return total
}

export function bufferedThrough(ranges, time) {
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= time + 0.05 && ranges.end(i) >= time) return ranges.end(i)
  }
  return time
}

// HTMLMediaElement.played contains only the intervals actually played. A seek
// across the timeline or an automatic loop must not manufacture extra views.
export function watchTracker(record) {
  let best = 0,
    seconds = 0,
    replayed = false,
    finished = false,
    stopped = false
  return {
    progress(watched, duration) {
      if (stopped || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(watched)) return
      seconds = Math.max(seconds, watched)
      best = Math.max(best, Math.min(1, watched / duration))
      if (best >= 0.85 && !finished) {
        finished = true
        record('complete')
      }
    },
    replay() {
      if (finished && !stopped && !replayed) {
        replayed = true
        record('replay')
      }
    },
    leave() {
      if (stopped) return
      stopped = true
      if (finished || seconds < 0.2) return
      if (best < 0.15 && seconds < 1.5) record('skipClip')
      else if (best >= 0.45 || seconds >= 4) record('dwell')
    },
  }
}
