import { useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { sendStorySticker, storyAvailable } from './story'

export default function StoryShare({ file, disabled }) {
  const [available, setAvailable] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    let current = true
    const check = () => storyAvailable(file, window.StickerStoryHost).then(ok => {
      if (current) setAvailable(ok)
    })
    setAvailable(false)
    setError(false)
    check()
    window.addEventListener('focus', check)
    return () => {
      current = false
      window.removeEventListener('focus', check)
    }
  }, [file])

  async function send() {
    setSending(true)
    setError(false)
    try {
      await sendStorySticker(file, window.StickerStoryHost)
    } catch {
      setError(true)
    } finally {
      setSending(false)
    }
  }

  if (!file || !available) return null
  return <>
    <button className="secondary" disabled={disabled || sending} onClick={send}>
      <Send size={17} aria-hidden="true" />{sending ? 'Opening Instagram…' : 'Send to Story'}
    </button>
    <p className="field-hint">Opens a new Instagram draft. On iPhone, the PNG replaces your clipboard temporarily.</p>
    {error && <p role="alert">Couldn’t open Instagram. Save the PNG and try Cutouts instead.</p>}
  </>
}
