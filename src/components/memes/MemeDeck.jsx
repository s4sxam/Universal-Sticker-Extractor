import { useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, Download, ExternalLink, RotateCcw, Sparkles, X } from 'lucide-react'
import { isFxEnabled } from '../../fx/flags'
import { useMotionPrefs } from '../../fx/useMotionPrefs'
import { playClack, playPop } from '../../fx/sound'
import { burst } from '../../fx/burst'

const SKIP_KEY = 'sticker-deck-skipped'

function readSkipped() {
  try {
    const arr = JSON.parse(localStorage.getItem(SKIP_KEY) || '[]')
    return Array.isArray(arr) ? arr.slice(-500) : []
  } catch {
    return []
  }
}

function writeSkipped(arr) {
  try {
    localStorage.setItem(SKIP_KEY, JSON.stringify(arr.slice(-500)))
  } catch { /* ignore */ }
}

export default function MemeDeck({
  items = [],
  onOpen,
  onSaveToDeck,
  onStudio,
  onDownload,
  onNeedMore,
  hasMore,
}) {
  const { effectiveReduced } = useMotionPrefs()
  const [skipped, setSkipped] = useState(() => readSkipped())
  const [history, setHistory] = useState([])
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false })
  const topCardRef = useRef(null)
  const startRef = useRef(null)

  const skippedSet = useMemo(() => new Set(skipped), [skipped])
  const queue = useMemo(
    () => items.filter(m => !skippedSet.has(m.id)),
    [items, skippedSet]
  )
  const visible = queue.slice(0, 3)
  const top = visible[0]

  useEffect(() => {
    if (queue.length < 4 && hasMore) {
      onNeedMore?.()
    }
  }, [queue.length, hasMore, onNeedMore])

  const commit = (dir) => {
    if (!top) return
    const target = topCardRef.current
    const finish = () => {
      if (dir === 'right') {
        playPop()
        burst(target)
        onSaveToDeck?.(top)
      } else if (dir === 'up') {
        if (top.videoUrl) {
          target?.getAnimations().forEach(animation => animation.cancel())
          setDrag({ x: 0, y: 0, active: false })
          onOpen(top)
          return
        }
        playPop()
        onStudio?.(top)
      } else {
        playClack()
      }
      const nextSkipped = [...skipped, top.id].slice(-500)
      setSkipped(nextSkipped)
      writeSkipped(nextSkipped)
      setHistory(h => [{ item: top, dir }, ...h.slice(0, 19)])
      setDrag({ x: 0, y: 0, active: false })
    }

    if (!effectiveReduced && target && typeof target.animate === 'function') {
      const tx = dir === 'right' ? 420 : dir === 'left' ? -420 : 0
      const ty = dir === 'up' ? -420 : 40
      const rot = dir === 'right' ? 22 : dir === 'left' ? -22 : 0
      const anim = target.animate(
        [
          { transform: `translate(${drag.x}px, ${drag.y}px) rotate(${(drag.x / 20).toFixed(1)}deg)`, opacity: 1 },
          { transform: `translate(${tx}px, ${ty}px) rotate(${rot}deg)`, opacity: 0 },
        ],
        { duration: 220, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
      )
      anim.onfinish = finish
    } else {
      finish()
    }
  }

  const undo = () => {
    const last = history[0]
    if (!last) return
    const nextSkipped = skipped.filter(id => id !== last.item.id)
    setSkipped(nextSkipped)
    writeSkipped(nextSkipped)
    setHistory(h => h.slice(1))
    playClack()
  }

  useEffect(() => {
    if (!isFxEnabled('memeDeck') || !top) return
    const onKey = e => {
      if (document.querySelector('dialog[open], [role="dialog"]')) return
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
      if (e.key === 'ArrowRight') { e.preventDefault(); commit('right') }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); commit('left') }
      else if (e.key === 'ArrowUp') { e.preventDefault(); commit('up') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!isFxEnabled('memeDeck')) return null

  if (!top) {
    return (
      <div className="shared-empty">
        <h2>End of the deck</h2>
        <p>{hasMore ? 'Fetching more memes for your stack…' : 'You swiped through everything loaded.'}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          {history.length > 0 && (
            <button type="button" className="secondary" onClick={undo}><RotateCcw size={15} /> Undo</button>
          )}
          <button
            type="button"
            className="primary"
            onClick={() => {
              setSkipped([])
              writeSkipped([])
              setHistory([])
            }}
          >
            Shuffle again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="meme-deck-wrap">
      <div className="meme-deck-stage">
        {visible.map((meme, i) => {
          const isTop = i === 0
          const src = meme.previewProxyUrl || meme.proxyUrl
          const style = isTop
            ? {
                zIndex: 3,
                transform: `translate(${drag.x}px, ${drag.y}px) rotate(${(drag.x / 20).toFixed(1)}deg)`,
                transition: drag.active ? 'none' : 'transform 220ms var(--ease-peel)',
              }
            : {
                zIndex: 3 - i,
                transform: `translateY(${i * 10}px) scale(${1 - i * 0.045})`,
                opacity: 1 - i * 0.16,
              }

          return (
            <article
              key={meme.id}
              ref={isTop ? topCardRef : undefined}
              className={`deck-card${isTop ? ' is-top' : ''}`}
              style={style}
              onPointerDown={isTop ? e => {
                startRef.current = { x: e.clientX, y: e.clientY, t: performance.now(), w: e.currentTarget.offsetWidth || 320 }
                setDrag({ x: 0, y: 0, active: true })
                e.currentTarget.setPointerCapture?.(e.pointerId)
              } : undefined}
              onPointerMove={isTop ? e => {
                if (!startRef.current) return
                setDrag({
                  x: e.clientX - startRef.current.x,
                  y: e.clientY - startRef.current.y,
                  active: true,
                })
              } : undefined}
              onPointerUp={isTop ? e => {
                const start = startRef.current
                startRef.current = null
                if (!start) return
                const dx = e.clientX - start.x
                const dy = e.clientY - start.y
                const dt = Math.max(16, performance.now() - start.t)
                const vx = Math.abs(dx) / dt
                const vy = -dy / dt
                if (Math.hypot(dx, dy) <= 7) {
                  setDrag({ x: 0, y: 0, active: false })
                  onOpen(meme)
                } else if (dx > start.w * 0.35 || (vx > 0.6 && dx > 40)) {
                  commit('right')
                } else if (dx < -start.w * 0.35 || (vx > 0.6 && dx < -40)) {
                  commit('left')
                } else if (dy < -110 || vy > 0.7) {
                  commit('up')
                } else {
                  setDrag({ x: 0, y: 0, active: false })
                }
              } : undefined}
              onPointerCancel={isTop ? () => {
                startRef.current = null
                setDrag({ x: 0, y: 0, active: false })
              } : undefined}
            >
              <img src={src} alt={meme.title} draggable={false} referrerPolicy="no-referrer" />
              <div className="deck-card-meta">
                <strong dir="auto">{meme.title}</strong>
                <span>{meme.source}</span>
              </div>
              {isTop && drag.x > 40 && <span className="deck-stamp save">SAVE</span>}
              {isTop && drag.x < -40 && <span className="deck-stamp skip">SKIP</span>}
              {isTop && drag.y < -60 && <span className="deck-stamp studio">STUDIO</span>}
            </article>
          )
        })}
      </div>

      <div className="deck-controls" role="group" aria-label="Deck actions">
        <button type="button" className="secondary" onClick={undo} disabled={!history.length} aria-label="Undo last swipe">
          <RotateCcw size={17} />
        </button>
        <button type="button" className="secondary" onClick={() => commit('left')} aria-label="Skip meme (Left Arrow)">
          <X size={18} /> Skip
        </button>
        <button type="button" className="secondary" onClick={() => top.videoUrl ? onOpen(top) : commit('up')}>
          <Sparkles size={16} /> {top.videoUrl ? 'Play' : 'Studio'}
        </button>
        <button type="button" className="primary" onClick={() => commit('right')} aria-label="Save to Deck Saves (Right Arrow)">
          <Bookmark size={16} /> Save
        </button>
        {onDownload && (
          <button type="button" className="secondary" onClick={() => onDownload(top)} aria-label={top.sourceOnly?'Open source':'Download meme'}>
            {top.sourceOnly?<ExternalLink size={16}/>:<Download size={16} />}
          </button>
        )}
      </div>
      <p className="deck-hint">Tap to view · ← Skip · ↑ {top.videoUrl ? 'Play' : 'Studio'} · → Save</p>
    </div>
  )
}
