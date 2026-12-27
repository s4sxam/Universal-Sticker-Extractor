import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { instagramSteps as guide, detectOs } from '../data/instagramSteps'

export default function InstagramWizard() {
  const os = detectOs(navigator)
  const [open, setOpen] = useState(() => {
    try { return !localStorage.getItem('sticker-wizard-seen') } catch { return true }
  })
  return <details className="targets" open={open} onToggle={event => {
    setOpen(event.currentTarget.open)
    if (event.currentTarget.open) {
      try { localStorage.setItem('sticker-wizard-seen', '1') } catch { /* Storage is optional. */ }
    }
  }}>
    <summary>{guide.title}</summary>
    <p>{guide[os]}</p>
    <ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
    {os !== 'desktop' && <a href="instagram://story-camera" className="text-link">
      {guide.open}<ExternalLink size={16} /></a>}
  </details>
}
