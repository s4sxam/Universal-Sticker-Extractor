import { useState } from 'react'

export default function Avatar({ name, photo, className = 'auth-avatar', size }) {
  const [broken, setBroken] = useState(false)
  const initial = String(name || 'S').trim().slice(0, 1).toUpperCase() || 'S'
  const style = size ? { width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.42)) + 'px' } : undefined

  if (photo && !broken) {
    return (
      <img
        className={className}
        src={photo}
        alt=""
        style={style}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    )
  }

  return (
    <span className="auth-avatar-fallback" style={style} aria-hidden="true">
      {initial}
    </span>
  )
}
