import { useEffect, useRef, useState } from 'react'
import { Link2, X } from 'lucide-react'

export default function GlobalUrlPasteToast({ onFetch }) {
  const [detectedUrl, setDetectedUrl] = useState('')
  const dismissedRef = useRef(new Set())

  useEffect(() => {
    function handlePaste(event) {
      const target = event.target
      const tag = target?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return
      const text = event.clipboardData?.getData('text/plain')?.trim() || ''
      if (!/^https?:\/\/\S+$/i.test(text)) return
      if (dismissedRef.current.has(text)) return
      try {
        const parsed = new URL(text)
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          setDetectedUrl(text)
        }
      } catch { /* ignore invalid URL */ }
    }
    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [])

  if (!detectedUrl) return null

  function dismiss() {
    dismissedRef.current.add(detectedUrl)
    setDetectedUrl('')
  }

  return (
    <div className="url-paste-toast" role="status" aria-live="polite">
      <Link2 size={17} color="var(--gold)" />
      <span>Meme URL detected — Fetch &amp; preview?</span>
      <button
        type="button"
        className="primary"
        style={{ minHeight: 34, padding: '5px 12px', fontSize: '.82rem' }}
        onClick={() => {
          const url = detectedUrl
          dismiss()
          onFetch(url)
        }}
      >
        Fetch
      </button>
      <button
        type="button"
        className="icon-button"
        style={{ minWidth: 30, minHeight: 30 }}
        aria-label="Dismiss URL prompt"
        onClick={dismiss}
      >
        <X size={15} />
      </button>
    </div>
  )
}
