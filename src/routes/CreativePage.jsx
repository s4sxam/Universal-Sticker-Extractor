import { lazy, Suspense, useEffect, useState } from 'react'
import { pages } from '../data/pages'
import '../styles/studio.css'

const loadStudio = () => import('../studio/Studio')
const Studio = lazy(loadStudio)

export function preloadStudio() {
  if (typeof window !== 'undefined') loadStudio().catch(() => {})
}

export default function CreativePage({ path, mode, tool }) {
  const [ready, setReady] = useState(false)
  useEffect(() => { setReady(true) }, [])
  const fallback = <div className="info-page narrow">
    <h1>{pages[path].title.split(' | ')[0]}</h1>
    <p>{pages[path].description}</p><p role="status">Loading editor…</p>
  </div>
  return ready ? <Suspense fallback={fallback}><Studio key={mode} mode={mode} tool={tool} /></Suspense> : fallback
}
