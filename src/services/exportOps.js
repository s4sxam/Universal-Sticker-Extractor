import { MAX_BYTES } from './limits.js'
import { compressToLimit, convertImage, extFor } from './imageOps.js'
import { PRESETS } from '../data/presets.js'
import { instagramName, toInstagramPng } from '../instagram/toInstagramPng.js'
import { outputName, uniqueName } from './renameOps.js'

const outputExtensions = { 'image/gif': 'gif', 'video/mp4': 'mp4', 'application/json': 'json' }

export async function renderExport(blob, options) {
  const { instagram, type, preset, frame, signal } = options
  if (instagram) return toInstagramPng(blob, options)
  if (preset && PRESETS[preset]?.type) {
    return compressToLimit(blob, { ...PRESETS[preset], frame, signal })
  }
  if (type === 'application/json') {
    const { readTgs } = await import('./tgsOps.js')
    const data = await readTgs(blob, signal)
    return new Blob([JSON.stringify(data)], { type })
  }
  if (type === 'image/gif' || type === 'video/mp4') {
    const { convertAnimation } = await import('./videoOps.js')
    return convertAnimation(blob, options)
  }
  return convertImage(blob, options)
}

export async function prepareExport(items, options, render = renderExport) {
  const { instagram, type, signal, progress } = options
  const files = []
  const used = new Map()
  let bytes = 0
  let larger = 0
  let unchanged = 0
  for (const [index, item] of items.entries()) {
    signal?.throwIfAborted()
    progress?.(index, items.length)
    const blob = await render(item.blob, { ...options, onNotice: () => { unchanged++ },
      onProgress: (done, total) => options.onFrame?.(done, total, index + 1, items.length) })
    signal?.throwIfAborted()
    bytes += blob.size
    if (bytes > MAX_BYTES) throw new Error('The converted files exceed 256 MB. Choose fewer stickers or a smaller size.')
    if (blob.size > item.size) larger++
    const original = item.exportName ?? item.name
    const name = instagram ? instagramName(original, index, items.length) : original
    const ext = instagram ? 'png' : outputExtensions[type] ?? extFor(PRESETS[options.preset]?.type ?? type)
    files.push(new File([blob], uniqueName(outputName(name, ext), used), { type: blob.type }))
  }
  progress?.(items.length, items.length)
  return { files, bytes, larger, unchanged }
}
