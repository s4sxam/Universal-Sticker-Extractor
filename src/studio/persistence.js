import { useEffect, useState } from 'react'
import { saveProject } from '../db/projects.js'
import { renderStill } from './render.js'
import { useStudio } from './store.js'

export const persistent = import.meta.env?.MODE !== 'standalone' && typeof indexedDB !== 'undefined'
const pending = new Map()
let chain = Promise.resolve()

export function flush() {
  const { history: { present: doc }, revision, saveState } = useStudio.getState()
  if (!doc || !persistent || !revision || saveState === 'saved') return Promise.resolve(true)
  if (pending.has(doc)) return pending.get(doc)
  if (saveState === 'pending') useStudio.setState({ saveState: 'saving' })
  chain = chain.then(async () => {
    try {
      const thumb = await renderStill(doc, Math.min(1, 256 / Math.max(doc.stage.width, doc.stage.height)))
      await saveProject(doc, thumb)
      if (useStudio.getState().history.present === doc) useStudio.setState({ saveState: 'saved' })
      return true
    } catch {
      if (useStudio.getState().history.present === doc) useStudio.setState({
        saveState: 'error', message: 'Couldn’t save your work. Download a backup so you don’t lose it.',
      })
      return false
    } finally {
      pending.delete(doc)
    }
  })
  pending.set(doc, chain)
  return chain
}

export function useAutosave() {
  const doc = useStudio(s => s.history.present)
  useEffect(() => {
    if (!persistent || !doc) return
    const timer = setTimeout(flush, 1500)
    return () => clearTimeout(timer)
  }, [doc])
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hidden)
      flush()
    }
  }, [])
}

export function useBlobUrl(blob) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    setUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return url
}
