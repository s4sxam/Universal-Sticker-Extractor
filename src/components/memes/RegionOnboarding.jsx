import { useEffect, useRef, useState } from 'react'
import { Check, Globe, RotateCcw, X } from 'lucide-react'
import {
  HUMOR_TOPICS,
  INDIA_SUB_LANGUAGES,
  REGIONS,
  TOPIC_LABELS,
  saveMemePrefs,
} from '../../services/regionMix'
import { HistoryOptions } from './FeedControls'
import { resetTasteProfile } from '../../services/tasteProfile'

export default function RegionOnboarding({
  initialPrefs,
  onSave,
  onReset,
  onClose,
  uiLang = 'en',
  onUiLangChange,
  notify,
}) {
  const [regions, setRegions] = useState(() => new Set(initialPrefs.regions || ['in', 'global']))
  const [languages, setLanguages] = useState(() => new Set(initialPrefs.languages || ['hi', 'en']))
  const [includeIntl, setIncludeIntl] = useState(initialPrefs.includeInternational !== false)
  const [intlRatio, setIntlRatio] = useState(
    Number.isFinite(Number(initialPrefs.intlRatio)) ? Number(initialPrefs.intlRatio) : 0.35
  )
  const [topics, setTopics] = useState(() => new Set(initialPrefs.topics || ['reaction', 'coding', 'cricket']))
  const [safeMode, setSafeMode] = useState(initialPrefs.safeMode !== false)
  const dialogRef = useRef(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])

  function toggleRegion(id) {
    setRegions(prev => {
      const next = new Set(prev)
      if (next.has(id)) {
        if (next.size > 1) next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  function toggleLanguage(id) {
    setLanguages(prev => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  function toggleTopic(id) {
    setTopics(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function handleSave() {
    const selectedRegions = [...regions]
    const selectedLangs = [...languages]
    if (selectedRegions.includes('global') && !selectedLangs.includes('en')) selectedLangs.push('en')
    const saved = saveMemePrefs({
      onboardingComplete: true,
      regions: selectedRegions,
      languages: selectedLangs.length ? selectedLangs : ['en'],
      includeInternational: includeIntl,
      intlRatio,
      topics: [...topics],
      safeMode,
    })
    onSave(saved)
    notify?.('Meme region & language mix saved.')
  }

  function handleSkip() {
    const saved = saveMemePrefs({
      onboardingComplete: true,
      regions: ['global'],
      languages: ['en'],
      includeInternational: true,
      intlRatio: 1,
      topics: ['reaction', 'coding', 'wholesome'],
      safeMode: true,
    })
    onSave(saved)
  }

  function handleResetTaste() {
    resetTasteProfile()
    onReset?.()
    notify?.('Local meme recommendations reset.')
  }

  const hasLocalRegion = [...regions].some(r => r !== 'global')
  const localPct = includeIntl ? Math.round((1 - intlRatio) * 100) : 100
  const globalPct = 100 - localPct

  return (
    <dialog
      ref={dialogRef}
      className="ott-dialog"
      aria-modal="true"
      aria-labelledby="ott-title"
      onCancel={e => { e.preventDefault(); onClose?.() }}
      onClick={e => { if (e.target === dialogRef.current) onClose?.() }}
    >
      <div className="ott-inner">
        <div className="ott-head">
          <div>
            <h2 id="ott-title">Personalize your meme feed</h2>
            <p>Choose your favorite meme regions and languages. You can change this anytime.</p>
          </div>
          {onClose && (
            <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
              <X size={20} />
            </button>
          )}
        </div>

        <div>
          <strong style={{ display: 'block', marginBottom: 8, fontSize: '.86rem', color: 'var(--muted)' }}>
            1. Meme Regions
          </strong>
          <div className="ott-region-grid">
            {REGIONS.map(r => {
              const active = regions.has(r.id)
              return (
                <button
                  key={r.id}
                  type="button"
                  className="ott-region-card"
                  aria-pressed={active}
                  onClick={() => toggleRegion(r.id)}
                >
                  <div className="ott-card-badge">
                    <span style={{ color: r.accent }}>{r.code}</span>
                    {active && <span className="ott-card-check"><Check size={13} strokeWidth={3} /></span>}
                  </div>
                  <strong>{r.label}</strong>
                  <span>{r.description}</span>
                </button>
              )
            })}
          </div>
        </div>

        {regions.has('in') && (
          <div>
            <strong style={{ display: 'block', marginBottom: 8, fontSize: '.86rem', color: 'var(--muted)' }}>
              India Languages &amp; Vibes
            </strong>
            <div className="ott-subchips">
              {INDIA_SUB_LANGUAGES.map(sub => (
                <button
                  key={sub.id}
                  type="button"
                  aria-pressed={languages.has(sub.id)}
                  onClick={() => toggleLanguage(sub.id)}
                  title={sub.desc}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {hasLocalRegion && (
          <div className="mix-slider-box">
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: '.9rem', fontWeight: 660 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Globe size={16} /> Include International memes
              </span>
              <input
                type="checkbox"
                checked={includeIntl}
                onChange={e => setIncludeIntl(e.target.checked)}
              />
            </label>
            {includeIntl && (
              <>
                <input
                  type="range"
                  min={0.1}
                  max={0.8}
                  step={0.05}
                  value={intlRatio}
                  onChange={e => setIntlRatio(Number(e.target.value))}
                  aria-label="International meme mix ratio"
                  style={{ accentColor: 'var(--gold)' }}
                />
                <div className="mix-bar-preview" aria-hidden="true">
                  <div className="mix-bar-local" style={{ width: `${localPct}%` }} />
                  <div className="mix-bar-global" style={{ width: `${globalPct}%` }} />
                </div>
                <div className="mix-labels">
                  <span>Regional: {localPct}%</span>
                  <span>International: {globalPct}%</span>
                </div>
              </>
            )}
          </div>
        )}

        <div>
          <strong style={{ display: 'block', marginBottom: 8, fontSize: '.86rem', color: 'var(--muted)' }}>
            2. Humor Topics (Optional)
          </strong>
          <div className="ott-subchips">
            {HUMOR_TOPICS.map(topic => (
              <button
                key={topic}
                type="button"
                aria-pressed={topics.has(topic)}
                onClick={() => toggleTopic(topic)}
              >
                {TOPIC_LABELS[topic]}
              </button>
            ))}
          </div>
        </div>

        <div className="mix-slider-box" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '.86rem', fontWeight: 650 }}>
            <input type="checkbox" checked={safeMode} onChange={e => setSafeMode(e.target.checked)} />
            Safe-browse blur filter
          </label>

          <button type="button" className="text-link" style={{ fontSize: '.82rem' }} onClick={handleResetTaste}>
            <RotateCcw size={13} /> Reset device recommendations
          </button>
        </div>

        <HistoryOptions/>
        <div className="ott-footer">
          <button type="button" className="secondary" onClick={handleSkip}>
            Skip (Global feed)
          </button>
          <button type="button" className="primary" onClick={handleSave}>
            Save &amp; Explore Memes
          </button>
        </div>
      </div>
    </dialog>
  )
}
