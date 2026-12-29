import { useEffect, useRef, useState } from 'react'
import {
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { bufferedThrough, formatClipTime } from '../../services/clipPlayback'
import { recordEvent, exposureTracker } from '../../services/feedEvents'
import { releaseVideo } from '../../services/clipBuffer'
import ClipMedia from './ClipMedia'
import '../../styles/clip-player.css'

const fraction = (part, total) => (total > 0 ? Math.min(1, Math.max(0, part / total)) * 100 + '%' : '0%')

export default function ClipPlayer({
  src,
  fallback,
  poster,
  title = 'Clip',
  item,
  autoPlay = true,
  inline = false,
  buffer,
  onDoubleTap,
  initiallyMuted = false,
  onMuteChange,
  suspended = false,
}) {
  const root = useRef(null)
  const video = useRef(null)
  const tracker = useRef(null)
  const hideTimer = useRef(null)
  const [attempt, setAttempt] = useState(0)
  const [generation, retry] = useState(0)
  const [error, setError] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [waiting, setWaiting] = useState(autoPlay)
  const [ended, setEnded] = useState(false)
  const [muted, setMuted] = useState(initiallyMuted)
  const lastTap = useRef(null)
  const resume = useRef(false)
  const blocked = useRef(suspended)
  blocked.current = suspended
  const [volume, setVolume] = useState(1)
  const [loop, setLoop] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [visible, setVisible] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const full = fullscreen || expanded
  const url = attempt ? fallback : src

  function wake() {
    setVisible(true)
    clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setVisible(false), 2600)
  }
  useEffect(() => {
    const player = root.current
    const update = () => setFullscreen(document.fullscreenElement === player)
    const pause = () => {
      if (document.hidden) video.current?.pause()
    }
    document.addEventListener('fullscreenchange', update)
    document.addEventListener('visibilitychange', pause)
    if (player.closest('.meme-viewer[open]')) player.focus({ preventScroll: true })
    return () => {
      clearTimeout(hideTimer.current)
      document.removeEventListener('fullscreenchange', update)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [])

  useEffect(() => {
    const session=exposureTracker((action,timing)=>{if(item?.exposureId)recordEvent(item,action,undefined,timing)})
    if(item)item.leftBySwipe=false
    tracker.current = session
    return () => {
      session.leave(item?.leftBySwipe)
      tracker.current = null
    }
  }, [item])

  useEffect(() => {
    const el = video.current
    if (!el) return
    const play = () => {
      if (el.dataset.userPaused === 'true') {
        setWaiting(false)
        return
      }
      if (!autoPlay || document.hidden || !el.paused) return
      if (blocked.current) {
        resume.current = true
        return
      }
      el.play().catch(() => {
        if (video.current === el && el.paused) setWaiting(false)
      })
    }
    // A browser may block autoplay even when muted. Leave Play available.
    play()
    return () => {
      el.pause()
      // Stop the offscreen media download as soon as a swipe removes its player.
      // StrictMode may immediately reattach the same node during development.
      queueMicrotask(() => {
        if (!el.isConnected) releaseVideo(el)
      })
    }
  }, [autoPlay, url, generation])

  useEffect(() => {
    const el = video.current
    if (!el) return
    if (suspended) {
      resume.current = resume.current || !el.paused
      el.pause()
    } else if (resume.current && !document.hidden) {
      resume.current = false
      el.play().catch(() => {
        if (el === video.current) setWaiting(false)
      })
    }
  }, [suspended])

  function activate(event) {
    root.current.focus({ preventScroll: true })
    if (!inline || !onDoubleTap || !event.detail || full) return togglePlay()
    const previous = lastTap.current
    lastTap.current = { at: event.timeStamp, x: event.clientX, y: event.clientY }
    if (
      previous &&
      event.timeStamp - previous.at < 320 &&
      Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 56
    ) {
      lastTap.current = null
      onDoubleTap()
    }
    togglePlay()
  }

  async function toggleFullscreen() {
    wake()
    if (expanded) {
      setExpanded(false)
      return
    }
    if (document.fullscreenElement === root.current) {
      await document.exitFullscreen().catch(() => {})
      return
    }
    try {
      if (!root.current.requestFullscreen) throw Error()
      await root.current.requestFullscreen()
    } catch {
      setExpanded(true)
    }
  }

  function togglePlay() {
    const el = video.current
    if (!el) return
    wake()
    if (!el.paused) {
      el.pause()
      return
    }
    if (el.ended) {
      tracker.current?.replay()
      el.currentTime = 0
    }
    el.play().catch(() => {
      if (video.current === el && el.paused) setWaiting(false)
    })
  }
  function seek(value) {
    if (!video.current || !duration) return
    const target = Math.min(duration, Math.max(0, value))
    video.current.currentTime = target
    setTime(target)
    wake()
  }
  function changeVolume(value) {
    if (!video.current) return
    const amount = Math.min(1, Math.max(0, value))
    video.current.volume = amount
    video.current.muted = amount === 0
    setVolume(amount)
    setMuted(amount === 0)
    onMuteChange?.(amount === 0)
    wake()
  }
  function toggleMute() {
    if (!video.current) return
    if (volume === 0) return changeVolume(1)
    video.current.muted = !muted
    setMuted(!muted)
    onMuteChange?.(!muted)
    wake()
  }
  function keyboard(e) {
    if (e.key === 'Escape' && full) {
      e.preventDefault()
      e.stopPropagation()
      toggleFullscreen()
      return
    }
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest('select,input,button,a')) return
    const el = video.current
    if (!el) return
    if (inline && !full && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return
    switch (e.key.toLowerCase()) {
      case ' ':
      case 'k':
        togglePlay()
        break
      case 'm':
        toggleMute()
        break
      case 'f':
        toggleFullscreen()
        break
      case 'l':
        setLoop((v) => !v)
        break
      case 'arrowleft':
        seek(el.currentTime - Math.min(5, duration / 5))
        break
      case 'arrowright':
        seek(el.currentTime + Math.min(5, duration / 5))
        break
      case 'arrowup':
        changeVolume(muted ? 0.1 : volume + 0.1)
        break
      case 'arrowdown':
        changeVolume(muted ? 0 : volume - 0.1)
        break
      default:
        return
    }
    e.preventDefault()
    e.stopPropagation()
    wake()
  }
  function sync(el) {
    if (el !== video.current) return
    setTime(el.currentTime)
    setBuffered(bufferedThrough(el.buffered, el.currentTime))
    tracker.current?.sample(el,!document.hidden&&!blocked.current&&(!document.querySelector('dialog[open]')||Boolean(el.closest('dialog[open]'))),el.ended)
  }
  function reset() {
    setError(false)
    setPlaying(false)
    setTime(0)
    setBuffered(0)
    setDuration(0)
    setEnded(false)
    setWaiting(autoPlay)
    wake()
  }
  const show = visible || !playing || waiting
  const PlayIcon = ended ? RotateCcw : playing ? Pause : Play
  const SoundIcon = muted || !volume ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  const FullIcon = full ? Minimize : Maximize
  return (
    <div
      className={
        'clip-player' +
        (show ? '' : ' is-idle') +
        (expanded ? ' is-expanded' : '') +
        (inline && !full ? ' clip-inline' : '')
      }
      ref={root}
      tabIndex={0}
      role="group"
      aria-label="Video player"
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse') wake()
      }}
      onFocus={wake}
      onKeyDown={keyboard}
    >
      {error ? (
        <div className="clip-failure">
          <span role="status">This clip couldn’t load.</span>
          <button
            type="button"
            onClick={() => {
              reset()
              setAttempt(0)
              retry((n) => n + 1)
            }}
          >
            <RotateCcw size={16} />
            Retry
          </button>
          {item?.postUrl && (
            <a href={item.postUrl} target="_blank" rel="noreferrer">
              Open original
            </a>
          )}
          {full && (
            <button type="button" onClick={toggleFullscreen}>
              Exit fullscreen
            </button>
          )}
        </div>
      ) : (
        <>
          <ClipMedia
            key={generation + '-' + attempt + '-' + url}
            buffer={buffer}
            videoRef={video}
            src={url}
            poster={poster}
            aria-label={title}
            playsInline
            muted={muted}
            loop={loop}
            preload={autoPlay ? 'auto' : inline ? 'none' : 'metadata'}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget
              el.playbackRate = speed
              el.volume = volume
              setDuration(Number.isFinite(el.duration) ? el.duration : 0)
            }}
            onDurationChange={(e) => {
              if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration)
            }}
            onPlaying={(e) => {
              sync(e.currentTarget)
              if (document.hidden || blocked.current) {
                e.currentTarget.pause()
                return
              }
              setPlaying(true)
              setWaiting(false)
              setEnded(false)
              wake()
            }}
            onWaiting={() => {tracker.current?.stall();setWaiting(true)}}
            onCanPlay={() => setWaiting(false)}
            onSeeking={(e) => {
              tracker.current?.reset()
              if (e.currentTarget.readyState < 3) setWaiting(true)
            }}
            onSeeked={(e) => {
              setWaiting(false)
              sync(e.currentTarget)
            }}
            onTimeUpdate={(e) => sync(e.currentTarget)}
            onProgress={(e) => setBuffered(bufferedThrough(e.currentTarget.buffered, e.currentTarget.currentTime))}
            onPause={(e) => {
              sync(e.currentTarget)
              setPlaying(false)
              setWaiting(false)
            }}
            onEnded={(e) => {
              sync(e.currentTarget)
              setEnded(true)
              setPlaying(false)
              setWaiting(false)
            }}
            onError={(e) => {
              tracker.current?.stall()
              if (video.current !== e.currentTarget) return
              reset()
              if (!attempt && fallback && fallback !== src) setAttempt(1)
              else setError(true)
            }}
          />
          <button
            className="clip-surface"
            tabIndex={-1}
            type="button"
            aria-label={playing ? 'Pause clip' : 'Play clip'}
            onClick={activate}
          >
            {waiting ? (
              <span className="clip-wait" role="status" aria-label="Buffering">
                <LoaderCircle className="spin" />
              </span>
            ) : (
              !playing && (
                <span className="clip-main">
                  <PlayIcon fill={ended ? 'none' : 'currentColor'} />
                </span>
              )
            )}
          </button>
          <div className="clip-panel" onPointerDown={wake} onPointerMove={wake}>
            <input
              className="clip-track"
              type="range"
              aria-label="Seek"
              min={0}
              max={duration || 1}
              step="any"
              disabled={!duration}
              value={Math.min(duration, time)}
              onChange={(e) => seek(Number(e.target.value))}
              style={{ '--played': fraction(time, duration), '--buffered': fraction(buffered, duration) }}
              aria-valuetext={formatClipTime(time) + ' of ' + formatClipTime(Math.ceil(duration))}
            />
            <div className="clip-controls">
              <button
                className="clip-play"
                type="button"
                aria-label={ended ? 'Replay' : playing ? 'Pause' : 'Play'}
                onClick={togglePlay}
              >
                <PlayIcon fill={ended ? 'none' : 'currentColor'} />
              </button>
              <button
                type="button"
                className="clip-sound"
                aria-label={muted ? 'Unmute' : 'Mute'}
                onClick={toggleMute}
              >
                <SoundIcon />
              </button>
              <input
                type="range"
                className="clip-volume"
                min="0"
                max="1"
                step="0.05"
                value={muted ? 0 : volume}
                aria-label="Volume"
                onChange={(e) => changeVolume(Number(e.target.value))}
              />
              <div className="clip-time" dir="ltr">
                {formatClipTime(time)}
                <span> / {duration ? formatClipTime(Math.ceil(duration)) : '–:––'}</span>
              </div>
              <button
                className="clip-loop"
                aria-pressed={loop}
                onClick={() => setLoop((v) => !v)}
                type="button"
                aria-label="Loop"
              >
                <Repeat />
              </button>
              <select
                aria-label="Playback speed"
                value={speed}
                onChange={(e) => {
                  const value = Number(e.target.value)
                  video.current.playbackRate = value
                  setSpeed(value)
                }}
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}×
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="clip-expand"
                aria-label={full ? 'Exit fullscreen' : 'Fullscreen'}
                onClick={toggleFullscreen}
              >
                <FullIcon />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
