import { withFrame } from './imageOps.js'

// Flood from the edge only. Enclosed white details such as eyes stay intact.
export function colorCutout(data, width, height, tolerance = 42) {
  const corners = [0, width - 1, width * (height - 1), width * height - 1]
  const limit = tolerance ** 2 * 3
  const matches = (p, q) => {
    const r = data[p * 4] - data[q * 4]
    const g = data[p * 4 + 1] - data[q * 4 + 1]
    const b = data[p * 4 + 2] - data[q * 4 + 2]
    return r * r + g * g + b * b <= limit
  }
  const score = c => corners.filter(other => matches(c, other)).length
  const base = corners.sort((a, b) => score(b) - score(a))[0]
  const mask = new Uint8Array(width * height).fill(255)
  const queue = new Uint32Array(mask.length)
  let tail = 0
  function visit(i) {
    if (!mask[i] || (data[i * 4 + 3] > 0 && !matches(i, base))) return
    mask[i] = 0
    queue[tail++] = i
  }
  for (let x = 0; x < width; x++) {
    visit(x)
    visit(mask.length - width + x)
  }
  for (let y = 0; y < height; y++) {
    visit(y * width)
    visit(y * width + width - 1)
  }
  for (let i = 0; i < tail; i++) {
    const p = queue[i]
    if (p % width) visit(p - 1)
    if ((p + 1) % width) visit(p + 1)
    visit(p - width)
    visit(p + width)
  }
  return mask
}

function segment(canvas, signal, progress) {
  const input = document.createElement('canvas')
  input.width = input.height = 320
  const ctx = input.getContext('2d')
  ctx.drawImage(canvas, 0, 0, 320, 320)
  const pixels = ctx.getImageData(0, 0, 320, 320)
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/segment.js', import.meta.url), { type: 'module' })
    const abort = () => finish(signal.reason)
    const timeout = setTimeout(() => finish(new Error('Cutout timed out. Try manual erase.')), 120000)
    function finish(error, mask) {
      clearTimeout(timeout)
      worker.terminate()
      signal?.removeEventListener('abort', abort)
      if (error) reject(error)
      else resolve(mask)
    }
    signal?.addEventListener('abort', abort, { once: true })
    worker.onerror = () => finish(new Error('Cutout unavailable. Try manual erase.'))
    worker.onmessage = ({ data }) => {
      if (data.progress) return progress(data.progress)
      if (!data.mask) return finish(new Error('Couldn’t load the local model. Try again online.'))
      const output = ctx.createImageData(320, 320)
      for (let i = 0; i < data.mask.length; i++) output.data[i * 4 + 3] = data.mask[i]
      ctx.putImageData(output, 0, 0)
      finish(null, input)
    }
    worker.postMessage(pixels.data, [pixels.data.buffer])
  })
}

export async function removeBackground(blob, { signal, onProgress = () => {}, simple = false } = {}) {
  onProgress(0.02)
  return withFrame(blob, signal, async (source, width, height) => {
    const scale = Math.min(1, 1024 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    const w = canvas.width = Math.max(1, Math.round(width * scale))
    const h = canvas.height = Math.max(1, Math.round(height * scale))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    try {
      ctx.drawImage(source, 0, 0, w, h)
      signal?.throwIfAborted()
      if (import.meta.env?.MODE !== 'standalone' && !simple && typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined') {
        const mask = await segment(canvas, signal, onProgress)
        ctx.globalCompositeOperation = 'destination-in'
        ctx.drawImage(mask, 0, 0, w, h)
      } else {
        const image = ctx.getImageData(0, 0, w, h)
        const mask = colorCutout(image.data, w, h)
        if (!mask.includes(255)) throw new Error('No subject found. Try the erase brush.')
        for (let i = 0; i < mask.length; i++) if (!mask[i]) image.data[i * 4 + 3] = 0
        ctx.putImageData(image, 0, 0)
      }
      signal?.throwIfAborted()
      const out = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
      if (!out) throw new Error('Couldn’t encode this sticker. Try a smaller photo.')
      onProgress(1)
      return out
    } finally {
      canvas.width = canvas.height = 0
    }
  })
}
