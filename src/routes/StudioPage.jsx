import { lazy, Suspense, useEffect, useState } from 'react'
import '../styles/studio.css'

const Studio = lazy(() => import('../studio/Studio'))

export default function StudioPage({ mode = 'studio', tool }) {
  const [mounted, mount] = useState(false)
  useEffect(() => { mount(true) }, [])
  const loading = <div className="info-page narrow">
    <h1>Sticker Studio</h1>
    <p>Create stickers, memes and stories with photos, text and drawings on your device.</p>
    <p role="status">Loading editor…</p>
  </div>
  return mounted ? <Suspense fallback={loading}><Studio key={mode} mode={mode} tool={tool} /></Suspense> : loading
}
