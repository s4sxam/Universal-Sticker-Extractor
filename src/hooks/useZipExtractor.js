import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast as sonnerToast } from 'sonner'
import sample from '../../examples/Sample-Stickers.zip?url'
import { withExportNames } from '../services/listOps'
import { downloadSticker, downloadZip, extractZip, revokeStickers } from '../utils/archive'
import { celebrateStickers } from '../utils/celebrate'
import { emit } from '../fx/fxBus'

const emptyView = { filter: 'all', query: '', sort: 'name', page: 1, selection: null, names: new Map() }

async function sampleFile(signal) {
  try {
    // The offline build contains a data URL. It never needs a file server.
    let bytes
    if (sample.startsWith('data:')) {
      bytes = Uint8Array.from(atob(sample.split(',')[1]), character => character.charCodeAt(0))
    } else {
      const response = await fetch(sample, { signal })
      if (!response.ok) throw new Error('Sample unavailable')
      bytes = await response.arrayBuffer()
    }
    return new File([bytes], 'Sample-Stickers.zip', { type: 'application/zip' })
  } catch (error) {
    if (signal.aborted) throw error
    throw new Error('Couldn’t open the sample. Try a ZIP from your device.')
  }
}

export default function useZipExtractor() {
  const [original, setOriginal] = useState(null)
  const [loading, setLoading] = useState(null)
  const [error, setError] = useState('')
  const [view, setView] = useState(emptyView)
  const [saving, setSaving] = useState(null)
  const [saved, setSaved] = useState(false)
  const [toast, setToast] = useState(null)
  const job = useRef(null)
  const timer = useRef(null)
  const focusNext = useRef(false)
  const owned = useRef([])
  const pack = useMemo(() => withExportNames(original, view.names), [original, view.names])

  // Only the original archive owns the URLs. Renaming must keep previews alive.
  useEffect(() => () => {
    revokeStickers(owned.current)
    clearTimeout(timer.current)
    job.current?.abort()
  }, [])

  const notify = useCallback((message, error = false) => {
    clearTimeout(timer.current)
    setToast({ message, error })
    if (error) sonnerToast.error(message)
    else sonnerToast.success(message)
    timer.current = setTimeout(() => {
      setToast(null)
      setSaved(false)
    }, 3200)
  }, [])

  function update(values) {
    setView(previous => ({ ...previous, ...values }))
    setSaved(false)
  }

  async function openZip(file, replace = false) {
    if (!file || job.current || (pack && !replace)) return
    if (replace && original) {
      revokeStickers(owned.current)
      owned.current = []
      setOriginal(null)
      setView(emptyView)
    }
    const controller = new AbortController()
    job.current = controller
    setError('')
    setLoading({ done: 0, total: 0 })
    emit('zip:start')
    try {
      const input = file === 'sample' ? await sampleFile(controller.signal) : file
      const next = await extractZip(input, (done, total) => {
        setLoading({ done, total })
        if (total > 0) emit('zip:progress', { pct: Math.round((done / total) * 100) })
      }, controller.signal)
      focusNext.current = true
      owned.current = next.stickers
      setOriginal(next)
      const thumbs = next.stickers.filter(s => s.type === 'image' && s.url).slice(0, 12).map(s => s.url)
      emit('zip:success', { count: next.stickers.length, thumbs })
      if (import.meta.env.MODE !== 'standalone') {
        try {
          if (localStorage.getItem('sticker-recents') === '1') {
            import('../db/recent').then(m => m.rememberPack(next)).catch(() => notify('Couldn’t save this pack to recent history.', true))
          }
        } catch { /* Storage is optional. */ }
      }
    } catch (err) {
      if (controller.signal.aborted) {
        notify('Extraction cancelled.')
        emit('zip:error', { message: 'Extraction cancelled.' })
      } else {
        setError(err.message)
        emit('zip:error', { message: err.message })
      }
    } finally {
      job.current = null
      setLoading(null)
    }
  }

  function reset() {
    if (job.current) return
    clearTimeout(timer.current)
    focusNext.current = true
    revokeStickers(owned.current)
    owned.current = []
    setOriginal(null)
    setView(emptyView)
    setToast(null)
    setSaved(false)
  }

  async function save(sticker) {
    if (job.current || !pack) return
    clearTimeout(timer.current)
    setSaved(false)
    setToast(null)
    const controller = new AbortController()
    job.current = controller
    setSaving({ single: sticker?.id, done: 0, total: 0 })
    try {
      if (sticker) {
        notify('Saved ' + await downloadSticker(sticker, controller.signal))
        emit('download:done')
      } else {
        const items = view.selection
          ? pack.stickers.filter(item => view.selection.has(item.id))
          : pack.stickers
        const progress = (done, total) => setSaving({ done, total })
        const filename = await downloadZip(items, progress, controller.signal)
        setSaved(true)
        celebrateStickers()
        emit('download:done')
        notify('Saved ' + filename)
      }
    } catch (err) {
      if (controller.signal.aborted) notify('Download cancelled.')
      else notify(err.message, true)
    } finally {
      setSaving(null)
      job.current = null
    }
  }

  function cancel() {
    job.current?.abort()
  }

  function removeItems(ids) {
    if (job.current || !original) return
    const stickers = original.stickers.filter(item => !ids.has(item.id))
    if (!stickers.length) return
    revokeStickers(original.stickers.filter(item => ids.has(item.id)))
    owned.current = stickers
    setOriginal({ ...original, stickers })
    const names = new Map(view.names)
    const selection = view.selection && new Set(view.selection)
    for (const id of ids) {
      names.delete(id)
      selection?.delete(id)
    }
    update({ names, selection, query: '', filter: 'all', page: 1 })
  }
  return { pack, loading, error, view, saving, saved, toast, openZip, update, save, reset, cancel, notify, focusNext, removeItems }
}
