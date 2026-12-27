import { PRESETS } from '../data/presets.js'
import { withFrame } from './imageOps.js'

export function platformFit(info, preset) {
  return !info.unavailable &&
    (!preset.type || info.mime === preset.type) &&
    (!preset.width || info.width === preset.width) &&
    (!preset.height || info.height === preset.height) &&
    (!preset.maxSide || Math.max(info.width, info.height) <= preset.maxSide) &&
    (!preset.maxBytes || info.bytes <= preset.maxBytes)
}

export async function checkPack(items, signal, progress = () => {}, read = inspect) {
  const targets = Object.entries(PRESETS).filter(([, target]) => target.type)
  const counts = Object.fromEntries(targets.map(([key]) => [key, 0]))
  let unavailable = 0
  for (let i = 0; i < items.length; i += 4) {
    signal?.throwIfAborted()
    const batch = items.slice(i, i + 4)
    const infos = await Promise.all(batch.map(item => read(item, signal)))
    signal?.throwIfAborted()
    for (const info of infos) {
      if (info.unavailable) unavailable++
      else for (const [key, target] of targets) if (platformFit(info, target)) counts[key]++
    }
    progress(i + batch.length)
  }
  return { total: items.length, unavailable, counts }
}

function sampleAlpha(source, width, height) {
  const scale = Math.min(1, 256 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  canvas.width = w
  canvas.height = h
  try {
    const ctx = canvas.getContext('2d')
    ctx.drawImage(source, 0, 0, w, h)
    const { data } = ctx.getImageData(0, 0, w, h)
    let opaque = 0
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] === 255) opaque++
    }
    return { hasAlpha: opaque < w * h, opaqueRatio: opaque / (w * h) }
  } finally {
    canvas.width = canvas.height = 0
  }
}

export async function inspect(sticker, signal) {
  const { name, ext, blob, size } = sticker
  const basic = { name, ext, mime: blob.type, bytes: size }
  try {
    return await withFrame(blob, signal, (source, width, height, animation) => {
      const info = { ...basic, width, height, ...sampleAlpha(source, width, height) }
      if (Number.isFinite(source.duration)) info.durationSec = source.duration
      if (animation) {
        info.frames = animation.frames
        info.fps = animation.fps
        info.durationSec = animation.duration
      }
      info.platformFit = Object.values(PRESETS).filter(preset => preset.type).map(preset => ({
        label: preset.label, fits: platformFit(info, preset),
      }))
      return info
    })
  } catch (error) {
    signal?.throwIfAborted()
    if (error.name === 'AbortError') throw error
    return { ...basic, unavailable: true, platformFit: [] }
  }
}
