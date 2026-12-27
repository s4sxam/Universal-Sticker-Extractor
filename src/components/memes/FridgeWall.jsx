import { useEffect, useState } from 'react'
import { RotateCcw, Sparkles, Trash2 } from 'lucide-react'
import { isFxEnabled } from '../../fx/flags'
import MemeViewer from './MemeViewer'
import { playClack } from '../../fx/sound'

const POS_KEY = 'sticker-fridge-positions'

function hash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

function readPositions() {
  try {
    const obj = JSON.parse(localStorage.getItem(POS_KEY) || '{}')
    return obj && typeof obj === 'object' ? obj : {}
  } catch {
    return {}
  }
}

function defaultSlot(index) {
  const col = index % 4
  const row = Math.floor(index / 4)
  return {
    x: 6 + col * 23,
    y: 6 + (row % 4) * 26,
  }
}

function MagnetItem({ item, pos, z, onMove, onFocus, onOpenStudio, onRemove }) {
  const [viewing, setViewing] = useState(false)
  const [url, setUrl] = useState('')
  const tilt = (hash(String(item.id)) % 13) - 6

  useEffect(() => {
    if (item.previewBlob instanceof Blob) {
      const next = URL.createObjectURL(item.previewBlob)
      setUrl(next)
      return () => URL.revokeObjectURL(next)
    }
    setUrl(item.sourceUrl || '')
  }, [item.previewBlob, item.sourceUrl])

  return (
    <div
      className="fridge-magnet"
      tabIndex={0}
      role="group"
      aria-label={`${item.title} magnet. Use arrow keys to nudge.`}
      style={{
        left: `${pos.x}%`,
        top: `${pos.y}%`,
        zIndex: z,
        transform: `rotate(${tilt}deg)`,
      }}
      onPointerDown={e => {
        if (e.target.closest('button, dialog')) return
        const magnet = e.currentTarget
        onFocus(item.id)
        const board = e.currentTarget.parentElement.getBoundingClientRect()
        const startX = e.clientX
        const startY = e.clientY
        const originX = pos.x
        const originY = pos.y
        e.currentTarget.setPointerCapture?.(e.pointerId)

        const move = ev => {
          const dxPct = ((ev.clientX - startX) / Math.max(1, board.width)) * 100
          const dyPct = ((ev.clientY - startY) / Math.max(1, board.height)) * 100
          onMove(item.id, Math.max(2, Math.min(82, originX + dxPct)), Math.max(2, Math.min(78, originY + dyPct)), false)
        }
        const up = ev => {
          const dxPct = ((ev.clientX - startX) / Math.max(1, board.width)) * 100
          const dyPct = ((ev.clientY - startY) / Math.max(1, board.height)) * 100
          onMove(item.id, Math.max(2, Math.min(82, originX + dxPct)), Math.max(2, Math.min(78, originY + dyPct)), true)
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 7) setViewing(true)
          playClack()
          magnet.removeEventListener('pointermove', move)
          magnet.removeEventListener('pointerup', up)
        }
        e.currentTarget.addEventListener('pointermove', move)
        e.currentTarget.addEventListener('pointerup', up)
      }}
      onKeyDown={e => {
        if (e.key === 'Enter' && e.target === e.currentTarget) setViewing(true)
        const step = 2.5
        if (e.key === 'ArrowLeft') { e.preventDefault(); onMove(item.id, Math.max(2, pos.x - step), pos.y, true) }
        if (e.key === 'ArrowRight') { e.preventDefault(); onMove(item.id, Math.min(82, pos.x + step), pos.y, true) }
        if (e.key === 'ArrowUp') { e.preventDefault(); onMove(item.id, pos.x, Math.max(2, pos.y - step), true) }
        if (e.key === 'ArrowDown') { e.preventDefault(); onMove(item.id, pos.x, Math.min(78, pos.y + step), true) }
      }}
    >
      {viewing && <MemeViewer items={[{ ...item, proxyUrl: url }]} initialId={item.id} onClose={() => setViewing(false)} />}
      <span className="magnet-pin" aria-hidden="true" />
      {url && <img src={url} alt={item.title} draggable={false} referrerPolicy="no-referrer" />}
      <div className="magnet-actions">
        {!item.videoUrl && <button type="button" onClick={() => onOpenStudio(item)} aria-label={`Open ${item.title} in Studio`}>
          <Sparkles size={12} />
        </button>}
        <button type="button" onClick={() => onRemove(item)} aria-label={`Remove ${item.title}`}>
          <Trash2 size={12} />
        </button>
      </div>
    </div>
  )
}

export default function FridgeWall({ items = [], onOpenStudio, onRemove }) {
  const [positions, setPositions] = useState(() => readPositions())
  const [topId, setTopId] = useState('')

  if (!isFxEnabled('fridgeWall')) return null

  const savePos = next => {
    setPositions(next)
    try { localStorage.setItem(POS_KEY, JSON.stringify(next)) } catch { /* ignore */ }
  }

  const updatePos = (id, x, y, persist) => {
    const next = { ...positions, [id]: { x, y } }
    setPositions(next)
    if (persist) {
      try { localStorage.setItem(POS_KEY, JSON.stringify(next)) } catch { /* ignore */ }
    }
  }

  const tidy = () => {
    savePos({})
    playClack()
  }

  return (
    <div className="fridge-wrap">
      <div className="fridge-toolbar">
        <span>Drag magnets anywhere or nudge with arrow keys</span>
        <button type="button" className="secondary" onClick={tidy}>
          <RotateCcw size={14} /> Tidy up
        </button>
      </div>
      <div className="fridge-door" role="region" aria-label="Fridge magnet wall">
        {items.map((item, idx) => (
          <MagnetItem
            key={item.id}
            item={item}
            pos={positions[item.id] || defaultSlot(idx)}
            z={topId === item.id ? 25 : idx + 1}
            onFocus={setTopId}
            onMove={updatePos}
            onOpenStudio={onOpenStudio}
            onRemove={onRemove}
          />
        ))}
      </div>
    </div>
  )
}
