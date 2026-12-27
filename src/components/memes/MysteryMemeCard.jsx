import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Sparkles } from 'lucide-react'
import { isFxEnabled } from '../../fx/flags'
import { useMotionPrefs } from '../../fx/useMotionPrefs'
import { playPeel, playPop } from '../../fx/sound'
import { burst } from '../../fx/burst'

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function hashStr(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

const STORAGE_KEY = 'sticker-mystery-meme'
const COLS = 12
const ROWS = 8
const TOTAL_CELLS = COLS * ROWS

export default function MysteryMemeCard({ items = [], onDownload, onStudio, onOpen }) {
  const { effectiveReduced } = useMotionPrefs()
  const canvasRef = useRef(null)
  const drawingRef = useRef(false)
  const lastPtRef = useRef(null)
  const cellsRef = useRef(new Set())
  const [revealed, setRevealed] = useState(false)
  const [dayKey, setDayKey] = useState('')

  useEffect(() => {
    setDayKey(todayKey())
  }, [])

  const pick = useMemo(() => {
    if (!items.length || !dayKey) return null
    const idx = hashStr(dayKey) % items.length
    return items[idx]
  }, [items, dayKey])

  useEffect(() => {
    if (!dayKey || !pick) return
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
      if (saved && saved.day === dayKey && saved.revealed) {
        setRevealed(true)
      }
    } catch { /* ignore */ }
  }, [dayKey, pick])

  useEffect(() => {
    if (!isFxEnabled('scratchCard') || !pick || revealed || effectiveReduced) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.max(1, Math.round(rect.width * dpr))
    canvas.height = Math.max(1, Math.round(rect.height * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    const grad = ctx.createLinearGradient(0, 0, rect.width, rect.height)
    grad.addColorStop(0, '#c6c9d1')
    grad.addColorStop(0.5, '#e8eaf0')
    grad.addColorStop(1, '#9fa5b1')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, rect.width, rect.height)

    ctx.fillStyle = '#333640'
    ctx.font = '600 15px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('Scratch to reveal Mystery Meme of the Day', rect.width / 2, rect.height / 2)
  }, [pick, revealed, effectiveReduced])

  if (!isFxEnabled('scratchCard') || !items.length || !pick) return null

  const completeReveal = () => {
    if (revealed) return
    setRevealed(true)
    playPop()
    burst(canvasRef.current)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ day: dayKey, id: pick.id, revealed: true }))
    } catch { /* ignore */ }
  }

  const scratchAt = (clientX, clientY) => {
    const canvas = canvasRef.current
    if (!canvas || revealed) return
    const rect = canvas.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 36
    ctx.beginPath()
    if (lastPtRef.current) {
      ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y)
      ctx.lineTo(x, y)
    } else {
      ctx.moveTo(x - 0.1, y)
      ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.restore()
    lastPtRef.current = { x, y }

    const col = Math.max(0, Math.min(COLS - 1, Math.floor((x / rect.width) * COLS)))
    const row = Math.max(0, Math.min(ROWS - 1, Math.floor((y / rect.height) * ROWS)))
    cellsRef.current.add(`${col},${row}`)
    if (cellsRef.current.size / TOTAL_CELLS >= 0.42) {
      completeReveal()
    }
  }

  const imgSrc = pick.previewProxyUrl || pick.proxyUrl

  return (
    <section className="mystery-card" aria-label="Mystery Meme of the Day">
      <div className="mystery-card-head">
        <div>
          <span className="mystery-eyebrow">Mystery Meme of the Day</span>
          <strong dir="auto">{revealed ? pick.title : 'Scratch the silver foil'}</strong>
        </div>
        {!revealed ? (
          <button type="button" className="secondary" onClick={completeReveal}>Reveal</button>
        ) : (
          <div className="mystery-actions">
            {onDownload && (
              <button type="button" className="secondary" onClick={() => onDownload(pick)}>
                <Download size={14} /> PNG
              </button>
            )}
            {onStudio && (
              <button type="button" className="primary" onClick={() => onStudio(pick)}>
                <Sparkles size={14} /> Studio
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mystery-stage">
        <button type="button" disabled={!revealed} onClick={() => onOpen(pick)} aria-label="View mystery meme">
          <img src={imgSrc} alt={revealed ? pick.title : 'Hidden mystery meme'} referrerPolicy="no-referrer" />
        </button>
        {!revealed && !effectiveReduced && (
          <canvas
            ref={canvasRef}
            className="mystery-canvas"
            aria-label="Scratch surface to reveal today's mystery meme"
            onPointerDown={e => {
              drawingRef.current = true
              lastPtRef.current = null
              e.currentTarget.setPointerCapture?.(e.pointerId)
              playPeel()
              scratchAt(e.clientX, e.clientY)
            }}
            onPointerMove={e => {
              if (!drawingRef.current) return
              scratchAt(e.clientX, e.clientY)
            }}
            onPointerUp={() => { drawingRef.current = false; lastPtRef.current = null }}
            onPointerCancel={() => { drawingRef.current = false; lastPtRef.current = null }}
          />
        )}
      </div>
    </section>
  )
}
