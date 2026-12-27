import { useEffect, useRef, useState } from 'react'
import { Bookmark, Sparkles, X } from 'lucide-react'
import { isFxEnabled } from '../../fx/flags'
import { playClack, playPop } from '../../fx/sound'
import { burst } from '../../fx/burst'

export default function GachaModal({ items = [], onClose, onSave, onStudio, onOpen }) {
  const dialogRef = useRef(null)
  const [spinning, setSpinning] = useState(false)
  const [picked, setPicked] = useState(null)
  const [crankDeg, setCrankDeg] = useState(0)
  const [shakeOn, setShakeOn] = useState(false)
  const angleAccumRef = useRef(0)
  const lastAngleRef = useRef(null)
  const lastShakeRef = useRef(0)

  useEffect(() => {
    const d = dialogRef.current
    if (d && !d.open) d.showModal()
  }, [])

  const spin = () => {
    if (spinning || !items.length) return
    setSpinning(true)
    setPicked(null)
    setCrankDeg(d => d + 360)
    playClack()
    window.setTimeout(() => {
      const choice = items[Math.floor(Math.random() * items.length)]
      setPicked(choice)
      setSpinning(false)
      playPop()
      burst(dialogRef.current, { count: 12, spread: 70 })
    }, 680)
  }

  useEffect(() => {
    if (!shakeOn) return
    let last = { x: 0, y: 0, z: 0 }
    const onMotion = e => {
      const acc = e.accelerationIncludingGravity
      if (!acc) return
      const delta = Math.abs((acc.x || 0) - last.x) + Math.abs((acc.y || 0) - last.y) + Math.abs((acc.z || 0) - last.z)
      last = { x: acc.x || 0, y: acc.y || 0, z: acc.z || 0 }
      const now = Date.now()
      if (delta > 18 && now - lastShakeRef.current > 1000) {
        lastShakeRef.current = now
        spin()
      }
    }
    window.addEventListener('devicemotion', onMotion, { passive: true })
    return () => window.removeEventListener('devicemotion', onMotion)
  })

  if (!isFxEnabled('gacha') || !items.length) return null

  const enableShake = async () => {
    try {
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        const res = await DeviceMotionEvent.requestPermission()
        if (res === 'granted') setShakeOn(true)
      } else if (typeof DeviceMotionEvent !== 'undefined') {
        setShakeOn(true)
      }
    } catch { /* denied */ }
  }

  return (
    <dialog
      ref={dialogRef}
      className="gacha-dialog"
      aria-label="Surprise me sticker gacha machine"
      onCancel={onClose}
      onClick={e => { if (e.target === dialogRef.current) onClose() }}
    >
      <div className="foil-head">
        <h2>Surprise meme machine</h2>
        <button type="button" className="icon-button" aria-label="Close gacha machine" onClick={onClose}>
          <X size={18} />
        </button>
      </div>

      <div className="gacha-stage">
        <div className="gacha-machine">
          <div className="gacha-dome">
            <span className="gacha-orb a" />
            <span className="gacha-orb b" />
            <span className="gacha-orb c" />
            <span className="gacha-orb d" />
          </div>
          <button
            type="button"
            className="gacha-crank-btn"
            aria-label="Turn crank to drop a surprise meme"
            onClick={spin}
            onPointerDown={e => {
              const r = e.currentTarget.getBoundingClientRect()
              lastAngleRef.current = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
              angleAccumRef.current = 0
              e.currentTarget.setPointerCapture?.(e.pointerId)
            }}
            onPointerMove={e => {
              if (lastAngleRef.current === null) return
              const r = e.currentTarget.getBoundingClientRect()
              const ang = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
              let diff = ang - lastAngleRef.current
              if (diff > Math.PI) diff -= Math.PI * 2
              if (diff < -Math.PI) diff += Math.PI * 2
              lastAngleRef.current = ang
              angleAccumRef.current += Math.abs(diff)
              setCrankDeg(d => d + (diff * 180) / Math.PI)
              if (angleAccumRef.current >= Math.PI * 2) {
                lastAngleRef.current = null
                spin()
              }
            }}
            onPointerUp={() => { lastAngleRef.current = null }}
            style={{ transform: `rotate(${crankDeg}deg)` }}
          >
            <span className="gacha-crank-bar" />
          </button>
          <span className="gacha-chute">{spinning ? 'Dropping…' : 'Spin!'}</span>
        </div>

        <div className="gacha-result">
          {picked ? (
            <div className="gacha-capsule-open">
              <button type="button" aria-label={'View ' + picked.title} onClick={() => onOpen(picked)}>
                <img src={picked.previewProxyUrl || picked.proxyUrl} alt={picked.title} referrerPolicy="no-referrer" />
              </button>
              <strong dir="auto">{picked.title}</strong>
              <div className="gacha-actions">
                {onSave && (
                  <button type="button" className="secondary" onClick={() => { onClose(); onSave(picked) }}>
                    <Bookmark size={14} /> Save
                  </button>
                )}
                {onStudio && !picked.videoUrl && (
                  <button type="button" className="primary" onClick={() => { onClose(); onStudio(picked) }}>
                    <Sparkles size={14} /> Studio
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="gacha-empty">Click or spin the crank to pull a random meme from the loaded feed.</p>
          )}
        </div>
      </div>

      <div className="gacha-footer">
        {typeof window !== 'undefined' && 'DeviceMotionEvent' in window && !shakeOn && (
          <button type="button" className="secondary" onClick={enableShake}>Shake to spin</button>
        )}
        <button type="button" className="primary" onClick={spin} disabled={spinning}>
          {spinning ? 'Spinning…' : 'Spin again'}
        </button>
      </div>
    </dialog>
  )
}
