import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import confetti from 'canvas-confetti'
import { isFxEnabled } from '../../fx/flags'
import { on } from '../../fx/fxBus'
import { useMotionPrefs } from '../../fx/useMotionPrefs'
import { playBurp, playPop } from '../../fx/sound'
import { translate } from '../../i18n/t'
import {
  createMascotState,
  getMood,
  hasShades,
  onDragState,
  onInputActivity,
  onLongPress,
  onTap,
  onWorkResult,
  onWorkStart,
  pickQuipKey,
  QUIP_FALLBACKS,
} from './mascotMachine'
import { useGaze } from './useGaze'
import './mascot.css'

const HIDDEN_ROUTES = new Set(['/studio', '/templates', '/story'])

function getHaloColor(pathname, search) {
  const params = new URLSearchParams(search || '')
  const tab = params.get('tab')
  if (pathname === '/faq') return '#73bcff'
  if (pathname === '/shared') {
    if (tab === 'memes') return '#ff88a7'
    if (tab === 'creators') return '#bc9cff'
    return '#5de1ac'
  }
  return '#ffcf48'
}

function getQuipText(key) {
  const translated = translate(key)
  return translated && translated !== key ? translated : (QUIP_FALLBACKS[key] || 'Drop a ZIP!')
}

export default function MascotBuddy({ tool }) {
  const location = useLocation()
  const { effectiveReduced, mascotHidden, setMascotHidden } = useMotionPrefs()
  const hiddenRoute = HIDDEN_ROUTES.has(location.pathname)

  const [mState, setMState] = useState(() => createMascotState(0))
  const [nowMs, setNowMs] = useState(0)
  const [bubble, setBubble] = useState('')
  const [showControls, setShowControls] = useState(false)
  const [blink, setBlink] = useState(false)
  const [squint, setSquint] = useState(false)
  const [wink, setWink] = useState(false)
  const [heartPop, setHeartPop] = useState(false)
  const [tucked, setTucked] = useState(false)
  const [tiltEnabled, setTiltEnabled] = useState(false)
  const [dragHoverSelf, setDragHoverSelf] = useState(false)
  const [progressPct, setProgressPct] = useState(null)

  const buttonRef = useRef(null)
  const leftPupilRef = useRef(null)
  const rightPupilRef = useRef(null)
  const pointerDownRef = useRef(null)
  const longPressTimerRef = useRef(null)
  const longPressedRef = useRef(false)
  const dragDepthRef = useRef(0)
  const bubbleTimerRef = useRef(null)
  const lastQuipRef = useRef('')

  const showBubble = useCallback((text, ms = 2500, withControls = false) => {
    clearTimeout(bubbleTimerRef.current)
    setBubble(text)
    setShowControls(withControls)
    if (!withControls) {
      bubbleTimerRef.current = window.setTimeout(() => {
        setBubble('')
      }, ms)
    }
  }, [])

  const showRandomQuip = useCallback((withControls = false) => {
    const key = pickQuipKey(lastQuipRef.current)
    lastQuipRef.current = key
    showBubble(getQuipText(key), 2500, withControls)
  }, [showBubble])

  const spitThumbnails = useCallback((thumbs) => {
    if (effectiveReduced || !Array.isArray(thumbs) || !thumbs.length || !buttonRef.current) return
    const origin = buttonRef.current.getBoundingClientRect()
    const targetGrid = document.querySelector('.sticker-grid, .results-grid, main')
    const gridRect = targetGrid?.getBoundingClientRect()

    thumbs.slice(0, 12).forEach((url, i) => {
      if (!url) return
      const img = document.createElement('img')
      img.src = url
      img.alt = ''
      img.setAttribute('aria-hidden', 'true')
      img.className = 'mascot-spit-thumb'
      img.style.left = `${origin.left + origin.width / 2 - 20}px`
      img.style.top = `${origin.top + origin.height / 2 - 20}px`
      document.body.appendChild(img)

      const spreadX = gridRect
        ? gridRect.left + ((i % 4) + 0.5) * (gridRect.width / 4) - (origin.left + origin.width / 2)
        : -120 - (i % 4) * 52
      const spreadY = gridRect
        ? Math.min(gridRect.top + Math.floor(i / 4) * 70, window.innerHeight - 100) - (origin.top + origin.height / 2)
        : -140 - Math.floor(i / 4) * 50

      const anim = img.animate(
        [
          { transform: 'translate(0, 0) scale(0.25) rotate(-18deg)', opacity: 1 },
          { transform: `translate(${(spreadX * 0.55).toFixed(1)}px, ${(spreadY - 90).toFixed(1)}px) scale(1.08) rotate(${i % 2 ? 18 : -18}deg)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${spreadX.toFixed(1)}px, ${spreadY.toFixed(1)}px) scale(0.75) rotate(${i % 2 ? 10 : -10}deg)`, opacity: 0 },
        ],
        {
          duration: 720,
          delay: i * 45,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }
      )
      anim.onfinish = () => img.remove()
      anim.oncancel = () => img.remove()
    })
  }, [effectiveReduced])

  useGaze({
    buttonRef,
    leftPupilRef,
    rightPupilRef,
    disabled: effectiveReduced || mascotHidden || hiddenRoute || !isFxEnabled('mascot'),
    tiltEnabled,
  })

  useEffect(() => {
    if (mascotHidden || hiddenRoute || !isFxEnabled('mascot')) return
    const now = Date.now()
    setMState(prev => (prev.lastInputAt === 0 ? { ...prev, lastInputAt: now } : prev))
    setNowMs(now)
    const id = window.setInterval(() => setNowMs(Date.now()), 500)
    return () => clearInterval(id)
  }, [mascotHidden, hiddenRoute])

  // Natural blinking loop (2.8s–6.2s, 1 in 6 double blink)
  useEffect(() => {
    if (effectiveReduced || mascotHidden || hiddenRoute || !isFxEnabled('mascot')) return
    let alive = true
    let timer = null
    const schedule = () => {
      const wait = 2800 + Math.random() * 3400
      timer = window.setTimeout(() => {
        if (!alive || document.hidden) { schedule(); return }
        setBlink(true)
        const doubleBlink = Math.random() < 1 / 6
        window.setTimeout(() => {
          if (!alive) return
          setBlink(false)
          if (doubleBlink) {
            window.setTimeout(() => {
              if (!alive) return
              setBlink(true)
              window.setTimeout(() => { if (alive) setBlink(false) }, 120)
            }, 90)
          }
        }, 120)
        schedule()
      }, wait)
    }
    schedule()
    return () => { alive = false; clearTimeout(timer) }
  }, [effectiveReduced, mascotHidden, hiddenRoute])

  // Fast scroll tuck on phone
  useEffect(() => {
    if (effectiveReduced || mascotHidden || hiddenRoute || !isFxEnabled('mascot')) return
    let lastY = window.scrollY
    let lastT = performance.now()
    let restoreTimer = null
    const onScroll = () => {
      const now = performance.now()
      const y = window.scrollY
      const speed = Math.abs(y - lastY) / Math.max(1, now - lastT)
      lastY = y
      lastT = now
      if (speed > 2.2) {
        setTucked(true)
      }
      clearTimeout(restoreTimer)
      restoreTimer = window.setTimeout(() => setTucked(false), 600)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      clearTimeout(restoreTimer)
    }
  }, [effectiveReduced, mascotHidden, hiddenRoute])

  // Global file drag + FX bus events
  useEffect(() => {
    if (mascotHidden || hiddenRoute || !isFxEnabled('mascot')) return

    const onDragEnter = e => {
      if (!e.dataTransfer?.types?.includes('Files')) return
      dragDepthRef.current += 1
      setMState(prev => onDragState(prev, true, Date.now()))
    }
    const onDragLeave = () => {
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
      if (dragDepthRef.current === 0) {
        setDragHoverSelf(false)
        setMState(prev => onDragState(prev, false, Date.now()))
      }
    }
    const onDropOrEnd = () => {
      dragDepthRef.current = 0
      setDragHoverSelf(false)
      setMState(prev => onDragState(prev, false, Date.now()))
    }
    const onUserInput = () => {
      setMState(prev => (Date.now() - prev.lastInputAt > 1200 ? onInputActivity(prev, Date.now()) : prev))
    }

    const offs = [
      on('zip:start', () => {
        setProgressPct(null)
        setMState(prev => onWorkStart(prev, Date.now()))
      }),
      on('zip:progress', data => {
        if (data && typeof data.pct === 'number' && Number.isFinite(data.pct)) {
          setProgressPct(Math.max(0, Math.min(100, data.pct)))
        }
      }),
      on('zip:success', data => {
        setProgressPct(null)
        setMState(prev => onWorkResult(prev, 'success', Date.now()))
        playBurp()
        if (data?.count) showBubble(`Burp! ${data.count} crisp stickers!`, 2800)
        if (data?.thumbs?.length && isFxEnabled('mascotEatsZip')) {
          spitThumbnails(data.thumbs)
        }
      }),
      on('zip:error', data => {
        setProgressPct(null)
        const msg = data?.message || 'Oops, that ZIP did not open.'
        setMState(prev => onWorkResult(prev, 'error', Date.now(), msg))
        showBubble(msg, 3000)
      }),
      on('download:done', () => {
        setWink(true)
        playPop()
        window.setTimeout(() => setWink(false), 650)
      }),
      on('like:done', () => {
        setHeartPop(true)
        playPop()
        window.setTimeout(() => setHeartPop(false), 750)
      }),
      on('theme:changed', () => {
        setSquint(true)
        window.setTimeout(() => setSquint(false), 600)
      }),
    ]

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDropOrEnd)
    window.addEventListener('dragend', onDropOrEnd)
    window.addEventListener('pointerdown', onUserInput, { passive: true })
    window.addEventListener('keydown', onUserInput, { passive: true })

    return () => {
      offs.forEach(off => off())
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDropOrEnd)
      window.removeEventListener('dragend', onDropOrEnd)
      window.removeEventListener('pointerdown', onUserInput)
      window.removeEventListener('keydown', onUserInput)
    }
  }, [mascotHidden, hiddenRoute, showBubble, spitThumbnails])

  useEffect(() => () => {
    clearTimeout(longPressTimerRef.current)
    clearTimeout(bubbleTimerRef.current)
  }, [])

  if (!isFxEnabled('mascot') || mascotHidden || hiddenRoute) return null

  const now = nowMs || mState.lastInputAt
  const mood = getMood(mState, now)
  const shades = hasShades(mState, now)
  const haloColor = getHaloColor(location.pathname, location.search)

  const handleTap = () => {
    playPop()
    const result = onTap(mState, Date.now())
    setMState(result.state)
    if (result.triggerShades) {
      showBubble('Deal with it! 😎', 3000, true)
      if (!effectiveReduced) {
        confetti({
          particleCount: 55,
          spread: 70,
          origin: { x: 0.9, y: 0.85 },
          disableForReducedMotion: true,
        })
      }
    } else {
      showRandomQuip(true)
    }
  }

  const onPointerDown = e => {
    longPressedRef.current = false
    pointerDownRef.current = { x: e.clientX, y: e.clientY, t: performance.now() }
    clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = window.setTimeout(() => {
      longPressedRef.current = true
      setMState(prev => {
        const next = onLongPress(prev, Date.now())
        showBubble(next.asleep ? 'Zzz…' : 'I’m awake!', 1800)
        return next
      })
    }, 600)
  }

  const onPointerUp = e => {
    clearTimeout(longPressTimerRef.current)
    if (longPressedRef.current) {
      pointerDownRef.current = null
      return
    }
    const start = pointerDownRef.current
    pointerDownRef.current = null
    if (!start) return
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y)
    const held = performance.now() - start.t
    if (dist < 10 && held < 500) {
      handleTap()
    }
  }

  const onPointerCancel = () => {
    clearTimeout(longPressTimerRef.current)
    pointerDownRef.current = null
  }

  // N1: Mascot eats your ZIP when dropped directly on Saturn
  const onSelfDragOver = e => {
    if (!isFxEnabled('mascotEatsZip') || !e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    e.stopPropagation()
    setDragHoverSelf(true)
  }

  const onSelfDrop = e => {
    if (!isFxEnabled('mascotEatsZip') || !e.dataTransfer?.files?.length) return
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = 0
    setDragHoverSelf(false)
    setMState(prev => onDragState(prev, false, Date.now()))
    const file = e.dataTransfer.files[0]
    if (tool?.openZip) {
      tool.openZip(file, Boolean(tool.pack))
    }
  }

  const enableTilt = async () => {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission()
        if (res === 'granted') setTiltEnabled(true)
      } else if (typeof DeviceOrientationEvent !== 'undefined') {
        setTiltEnabled(true)
      }
    } catch { /* silently skip if denied */ }
    setShowControls(false)
  }

  const supportsTilt = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window

  return (
    <div
      className={`mascot-wrap mood-${mood}${tucked ? ' is-tucked' : ''}${shades ? ' has-shades' : ''}${dragHoverSelf ? ' is-eating' : ''}`}
      style={{ '--mascot-halo': haloColor }}
    >
      {(bubble || showControls) && (
        <div className="mascot-bubble" role="status" aria-live="polite">
          {bubble && <p>{bubble}</p>}
          {showControls && (
            <div className="mascot-bubble-actions">
              {supportsTilt && !tiltEnabled && (
                <button type="button" onClick={enableTilt}>Enable tilt eyes</button>
              )}
              <button
                type="button"
                onClick={() => {
                  setBubble('')
                  setShowControls(false)
                  setMascotHidden(true)
                }}
              >
                Hide mascot
              </button>
              <button
                type="button"
                aria-label="Close mascot bubble"
                onClick={() => { setBubble(''); setShowControls(false) }}
              >
                ×
              </button>
            </div>
          )}
        </div>
      )}

      {heartPop && (
        <span className="mascot-heart" aria-hidden="true">♥</span>
      )}

      {mood === 'asleep' && (
        <span className="mascot-zzz" aria-hidden="true">z</span>
      )}

      <button
        ref={buttonRef}
        type="button"
        className="mascot-btn"
        aria-label={`Saturn mascot, currently ${mood}. Tap for a tip or drop a ZIP file.`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={e => e.preventDefault()}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            handleTap()
          }
        }}
        onDragOver={onSelfDragOver}
        onDragLeave={() => setDragHoverSelf(false)}
        onDrop={onSelfDrop}
      >
        <svg className="mascot-svg" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="mascot-gold" x1=".3" y1="0" x2=".7" y2="1">
              <stop stopColor="#ffe36a" />
              <stop offset=".68" stopColor="#ffca32" />
              <stop offset="1" stopColor="#ff992a" />
            </linearGradient>
            <path id="mascot-ring" d="M16 36c-7 2-12 5-12 9 0 8 15 13 36 13s36-5 36-13c0-4-5-7-12-9l1 7c5 3-9 6-25 6s-30-3-25-6Z" />
          </defs>

          {mood === 'working' && progressPct !== null && (
            <circle
              cx="40"
              cy="40"
              r="37"
              stroke="var(--accent)"
              strokeWidth="3"
              strokeDasharray={232.5}
              strokeDashoffset={232.5 * (1 - progressPct / 100)}
              transform="rotate(-90 40 40)"
            />
          )}

          <g className="mascot-body" transform="rotate(-19 40 40)" strokeLinejoin="round">
            <g stroke="#fff" strokeWidth="9">
              <circle cx="40" cy="39" r="27" fill="white" />
              <use href="#mascot-ring" fill="white" />
            </g>
            <circle cx="40" cy="39" r="27" stroke="#19151f" strokeWidth="3.5" fill="url(#mascot-gold)" />
            <path d="M24 26q4-6 12-7" stroke="#fff4b4" strokeWidth="4.5" strokeLinecap="round" />

            <g className="mascot-face" fill="#19151f" transform="rotate(8 40 34)">
              {mood === 'happy' ? (
                <>
                  <path d="M26 34q4-5 8 0" stroke="#19151f" strokeWidth="3" strokeLinecap="round" fill="none" />
                  <path d="M46 34q4-5 8 0" stroke="#19151f" strokeWidth="3" strokeLinecap="round" fill="none" />
                </>
              ) : mood === 'asleep' || blink || squint ? (
                <>
                  <path d="M26 33h8" stroke="#19151f" strokeWidth="3" strokeLinecap="round" />
                  <path d="M46 33h8" stroke="#19151f" strokeWidth="3" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <g ref={leftPupilRef}>
                    <ellipse
                      cx="30"
                      cy="33"
                      rx={mood === 'surprised' ? 4 : 3.2}
                      ry={mood === 'sleepy' ? 2.4 : mood === 'surprised' ? 6.1 : 5.2}
                    />
                  </g>
                  <g ref={rightPupilRef}>
                    {wink ? (
                      <path d="M46 33q4-4 8 0" stroke="#19151f" strokeWidth="3" strokeLinecap="round" fill="none" />
                    ) : (
                      <ellipse
                        cx="50"
                        cy="33"
                        rx={mood === 'surprised' ? 4 : 3.2}
                        ry={mood === 'sleepy' ? 2.4 : mood === 'surprised' ? 6.1 : 5.2}
                      />
                    )}
                  </g>
                </>
              )}

              {mood === 'worried' && (
                <>
                  <path d="M25 26l8 3" stroke="#19151f" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M55 26l-8 3" stroke="#19151f" strokeWidth="2.4" strokeLinecap="round" />
                </>
              )}

              {shades && (
                <g className="mascot-shades">
                  <rect x="22" y="28" width="16" height="9" rx="2.5" fill="#19151f" />
                  <rect x="42" y="28" width="16" height="9" rx="2.5" fill="#19151f" />
                  <path d="M38 31h4" stroke="#19151f" strokeWidth="2.5" />
                  <path d="M25 30l5 5M45 30l5 5" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" strokeLinecap="round" />
                </g>
              )}

              {mood === 'surprised' || dragHoverSelf ? (
                <ellipse className="mascot-mouth" cx="40" cy="41.5" rx={dragHoverSelf ? 6.5 : 4.2} ry={dragHoverSelf ? 5.6 : 4.5} fill="#19151f" />
              ) : mood === 'working' ? (
                <ellipse className="mascot-mouth mascot-chew" cx="40" cy="41" rx="5.2" ry="3.2" fill="#19151f" />
              ) : mood === 'worried' ? (
                <path d="M35 43q5-5 10 0" stroke="#19151f" strokeWidth="3.2" strokeLinecap="round" fill="none" />
              ) : mood === 'sleepy' || mood === 'asleep' ? (
                <path d="M36 41h8" stroke="#19151f" strokeWidth="2.8" strokeLinecap="round" />
              ) : (
                <path d="M35 39q5 7 10 0" stroke="#19151f" strokeWidth="3.6" strokeLinecap="round" fill="none" />
              )}
            </g>

            <g className="mascot-ring-group">
              <use href="#mascot-ring" stroke="#19151f" strokeWidth="3.2" fill="#b795ff" />
              <path d="M14 43q-5 4 14 6" stroke="#19151f" strokeWidth="3" strokeLinecap="round" />
            </g>
          </g>
        </svg>
      </button>
    </div>
  )
}
