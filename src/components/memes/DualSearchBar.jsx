import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Search, X } from 'lucide-react'

const HINTS = [
  'drake hotline bling',
  'ipl cricket match',
  'bollywood movie scene',
  'anime reaction meme',
  'programmer bug fix',
  'two buttons sweating',
]

const MODES = [
  ['auto', 'Smart Auto'],
  ['name', 'By Name'],
  ['describe', 'Describe it'],
]

export default function DualSearchBar({
  value,
  onChange,
  mode,
  onModeChange,
  detectedMode,
  onClear,
}) {
  const [hintIdx, setHintIdx] = useState(0)
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (focused || value) return
    const timer = setInterval(() => {
      setHintIdx(prev => (prev + 1) % HINTS.length)
    }, 3500)
    return () => clearInterval(timer)
  }, [focused, value])

  const placeholder = mode === 'name'
    ? 'Search meme name, quote, or Hinglish alias…'
    : `Search by name or describe it: "${HINTS[hintIdx]}"`

  return (
    <div className="dual-search-card">
      <div className="dual-search-input-row">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          dir="auto"
          value={value}
          onChange={e => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          aria-label="Search memes by name or description"
        />
        {value && (
          <button type="button" className="dual-search-clear" onClick={onClear} aria-label="Clear search">
            <X size={16} />
          </button>
        )}
      </div>

      <div className="dual-search-footer">
        <div className="search-mode-track" role="group" aria-label="Search mode">
          {MODES.map(([id, label]) => {
            const active = mode === id
            return (
              <button
                key={id}
                type="button"
                className={active ? 'has-motion-pill' : undefined}
                aria-pressed={active}
                style={{ position: 'relative', isolation: 'isolate', zIndex: 1 }}
                onClick={() => onModeChange(id)}
              >
                {active && (
                  <motion.span
                    layoutId="search-mode-pill"
                    className="mode-active-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    aria-hidden="true"
                  />
                )}
                {label}
              </button>
            )
          })}
        </div>

        <div className="search-suggestions">
          {value && mode === 'auto' && detectedMode && (
            <span>Mode: <strong>{detectedMode === 'describe' ? 'Describe' : 'Name'}</strong></span>
          )}
          {!value && (
            <>
              <span>Try:</span>
              {HINTS.slice(0, 3).map(hint => (
                <button key={hint} type="button" onClick={() => onChange(hint)}>
                  {hint}
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
