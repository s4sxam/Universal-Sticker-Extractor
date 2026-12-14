import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cookie, SlidersHorizontal, X } from 'lucide-react'

const STORAGE_KEY = 'sticker-cookie-consent'
const COOKIE_NAME = 'sticker_consent'

function readSavedConsent() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed.preferences === 'boolean') {
        return { essential: true, preferences: parsed.preferences }
      }
    }
    const match = document.cookie.match(/(?:^|;\s*)sticker_consent=([^;]+)/)
    if (match?.[1] === 'all') return { essential: true, preferences: true }
    if (match?.[1] === 'essential') return { essential: true, preferences: false }
  } catch {
    // Storage may be restricted in private browsing
  }
  return null
}

function writeConsent(preferences) {
  const value = preferences ? 'all' : 'essential'
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      essential: true,
      preferences,
      updatedAt: Date.now(),
    }))
    if (!preferences) {
      localStorage.setItem('sticker-recents', '0')
    }
  } catch {
    // Ignore restricted storage
  }
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${COOKIE_NAME}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`
  } catch {
    // Ignore cookie restrictions
  }
}

export default function CookieConsent() {
  const [visible, setVisible] = useState(false)
  const [preferences, setPreferences] = useState(true)
  const dialog = useRef(null)

  useEffect(() => {
    const saved = readSavedConsent()
    if (saved) {
      setPreferences(saved.preferences)
      setVisible(false)
    } else {
      setVisible(true)
    }

    function openSettings() {
      const current = readSavedConsent()
      setPreferences(current ? current.preferences : true)
      dialog.current?.showModal()
    }

    window.addEventListener('sticker-open-cookies', openSettings)
    return () => window.removeEventListener('sticker-open-cookies', openSettings)
  }, [])

  function applyChoice(allowPreferences) {
    writeConsent(allowPreferences)
    setPreferences(allowPreferences)
    setVisible(false)
    if (dialog.current?.open) dialog.current.close()
  }

  return (
    <>
      {visible && (
        <aside className="cookie-banner" role="region" aria-label="Cookie consent">
          <div className="cookie-banner-inner">
            <div className="cookie-banner-copy">
              <Cookie size={20} aria-hidden="true" />
              <div>
                <strong>Cookies &amp; local storage</strong>
                <p>
                  We use essential cookies and browser storage for theme, language, local Studio projects, and optional Google Sign-In. No ad tracking.{' '}
                  <Link className="text-link" to="/privacy">Privacy details</Link>
                </p>
              </div>
            </div>
            <div className="cookie-banner-actions">
              <button type="button" className="secondary" onClick={() => dialog.current?.showModal()}>
                <SlidersHorizontal size={15} /> Customize
              </button>
              <button type="button" className="secondary" onClick={() => applyChoice(false)}>
                Essential only
              </button>
              <button type="button" className="primary" onClick={() => applyChoice(true)}>
                Accept all
              </button>
            </div>
          </div>
        </aside>
      )}

      <dialog
        ref={dialog}
        className="cookie-dialog"
        aria-labelledby="cookie-dialog-title"
        onClick={event => { if (event.target === dialog.current) dialog.current.close() }}
      >
        <div className="cookie-dialog-head">
          <h2 id="cookie-dialog-title">Cookie preferences</h2>
          <button type="button" className="icon-button" aria-label="Close cookie preferences" onClick={() => dialog.current?.close()}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <p className="cookie-dialog-intro">
          Manage how this browser stores preferences and session data on your device.
        </p>

        <div className="cookie-options">
          <label className="cookie-option">
            <div>
              <strong>Essential cookies &amp; storage</strong>
              <span>Required for theme, language, Studio autosave, and Google Sign-In sessions.</span>
            </div>
            <input type="checkbox" checked disabled aria-label="Essential cookies always enabled" />
          </label>

          <label className="cookie-option">
            <div>
              <strong>Convenience &amp; recent packs</strong>
              <span>Remembers optional recent pack history preferences on this device.</span>
            </div>
            <input
              type="checkbox"
              checked={preferences}
              onChange={event => setPreferences(event.target.checked)}
            />
          </label>
        </div>

        <div className="cookie-dialog-actions">
          <button type="button" className="secondary" onClick={() => applyChoice(false)}>
            Essential only
          </button>
          <button type="button" className="secondary" onClick={() => applyChoice(preferences)}>
            Save preferences
          </button>
          <button type="button" className="primary" onClick={() => applyChoice(true)}>
            Accept all
          </button>
        </div>
      </dialog>
    </>
  )
}
