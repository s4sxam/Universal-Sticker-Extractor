import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { isFxEnabled } from '../../fx/flags'
import { playPeel, playPop } from '../../fx/sound'
import { burst } from '../../fx/burst'

export default function FoilPackDialog({ stickers = [], onClose }) {
  const dialogRef = useRef(null)
  const [tear, setTear] = useState(0)
  const [opened, setOpened] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const draggingRef = useRef(false)
  const cards = stickers.slice(0, 8)

  useEffect(() => {
    const d = dialogRef.current
    if (d && !d.open) d.showModal()
  }, [])

  if (!isFxEnabled('foilPack') || !cards.length) return null

  const openPack = () => {
    if (opened) return
    setTear(1)
    setOpened(true)
    playPop()
    burst(dialogRef.current, { count: 12, spread: 90 })
  }

  const onStripMove = e => {
    if (!draggingRef.current || opened) return
    const rect = e.currentTarget.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)))
    setTear(pct)
    if (pct >= 0.85) {
      draggingRef.current = false
      openPack()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="foil-dialog"
      aria-label="Open sticker pack reveal"
      onCancel={onClose}
      onClick={e => { if (e.target === dialogRef.current) onClose() }}
    >
      <div className="foil-head">
        <h2>{opened ? 'Pack opened!' : 'Tear across the top strip'}</h2>
        <div className="foil-head-actions">
          <button type="button" className="secondary" onClick={onClose}>
            {opened ? 'Done' : 'Skip'}
          </button>
          <button type="button" className="icon-button" aria-label="Close pack reveal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
      </div>

      {!opened ? (
        <div className="foil-pouch">
          <button
            type="button"
            className="foil-strip"
            style={{ '--tear': tear.toFixed(3) }}
            aria-label="Drag across or press Enter to tear open foil pack"
            onPointerDown={e => {
              draggingRef.current = true
              playPeel()
              e.currentTarget.setPointerCapture?.(e.pointerId)
            }}
            onPointerMove={onStripMove}
            onPointerUp={() => { draggingRef.current = false }}
            onPointerCancel={() => { draggingRef.current = false }}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                openPack()
              }
            }}
          >
            <span>Drag right or press Enter to tear →</span>
          </button>
          <div className="foil-body">
            <img src="/mark.svg" alt="" width="76" height="76" />
            <strong>{cards.length} sticker{cards.length === 1 ? '' : 's'} inside</strong>
          </div>
        </div>
      ) : (
        <div className="foil-fan" role="list">
          {cards.map((s, i) => {
            const deg = (i - (cards.length - 1) / 2) * 6
            const isActive = i === activeIdx
            return (
              <button
                key={s.id}
                type="button"
                role="listitem"
                className={`foil-card${isActive ? ' is-active' : ''}`}
                style={{ '--fan-deg': `${deg}deg`, zIndex: isActive ? 20 : i + 1 }}
                onClick={() => {
                  playPop()
                  setActiveIdx(i)
                }}
              >
                <img src={s.url} alt={s.name} />
                <span>{s.name}</span>
              </button>
            )
          })}
        </div>
      )}
    </dialog>
  )
}
