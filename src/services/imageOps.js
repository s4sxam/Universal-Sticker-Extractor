import { MAX_BYTES } from './limits.js'

const extensions = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

export function extFor(type) {
  return Object.hasOwn(extensions, type) ? extensions[type] : undefined
}

export function fitBox(sw, sh, dw, dh, fit = 'contain', enlarge = true) {
  if (fit === 'stretch') return { x: 0, y: 0, w: dw, h: dh }
  let scale = fit === 'cover' ? Math.max(dw / sw, dh / sh) : Math.min(dw / sw, dh / sh)
  if (!enlarge) scale = Math.min(scale, 1)
  const w = sw * scale
  const h = sh * scale
  return { x: (dw - w) / 2, y: (dh - h) / 2, w, h }
}

export function trimBounds(data, width, height, threshold = 8) {
  let left = width, top = height, right = -1, bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= threshold) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      bottom = y
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

export function outlineSteps(size) {
  return Math.max(16, Math.ceil(Math.PI * size))
}

// Include the border in the pixel cap. Padding is measured at a 1024 px long side.
export function frameSize(width, height, { maxSize = 0, padding = 0, outline = 0, expandOutline = false } = {}) {
  if (expandOutline) {
    const stroke = Math.round(outline)
    return { width: width + 4 * stroke, height: height + 4 * stroke, inset: 2 * stroke, stroke }
  }
  const longest = Math.max(width, height)
  const target = maxSize ? Math.min(longest, Math.round(maxSize)) : longest
  const stroke = Math.min(Math.round(outline), Math.floor((target - 1) / 2))
  const inset = Math.min(stroke + Math.round(padding * target / 1024), Math.floor((target - 1) / 2))
  const scale = (target - inset * 2) / longest
  return {
    width: Math.max(1, Math.round(width * scale)) + inset * 2,
    height: Math.max(1, Math.round(height * scale)) + inset * 2,
    inset, stroke,
  }
}

function checkSize(width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new Error('Invalid image dimensions. Choose a different size.')
  }
  if (width * height * 4 > MAX_BYTES) throw new Error('Image too large. Try a smaller sticker.')
}

function makeCanvas(width, height) {
  checkSize(width, height)
  if (typeof OffscreenCanvas !== 'undefined' && OffscreenCanvas.prototype.convertToBlob) {
    return new OffscreenCanvas(width, height)
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function loadMedia(media, url, video, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => finish(signal.reason)
    const fail = () => finish(new Error('Couldn’t read this sticker. Try another file or browser.'))
    const timer = setTimeout(fail, 15000)
    function finish(error) {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      media.onerror = media.onload = media.onloadeddata = null
      if (error) reject(error)
      else resolve()
    }
    signal?.addEventListener('abort', abort, { once: true })
    media.onerror = fail
    if (video) {
      media.muted = true
      media.playsInline = true
      media.preload = 'auto'
      // A fresh paused video starts at time zero. Metadata alone cannot be drawn.
      media.onloadeddata = () => finish()
    } else {
      media.onload = () => finish()
    }
    media.src = url
  })
}

// The callback owns the decoded frame only until its promise settles.
export async function withFrame(blob, signal, callback, frame = 0) {
  signal?.throwIfAborted()
  if (blob.type === 'application/x-tgsticker') {
    const { withTgs } = await import('./tgsOps.js')
    return withTgs(blob, signal, animation => {
      const canvas = animation.seek(frame)
      return callback(canvas, canvas.width, canvas.height, animation)
    })
  }
  const video = blob.type.startsWith('video/')
  let source, url
  try {
    if (!video && typeof createImageBitmap === 'function') {
      try {
        source = await createImageBitmap(blob)
      } catch (cause) {
        throw new Error('Couldn’t decode this image. Try another sticker.', { cause })
      }
    } else {
      source = video ? document.createElement('video') : new Image()
      url = URL.createObjectURL(blob)
      await loadMedia(source, url, video, signal)
    }
    signal?.throwIfAborted()
    const width = video ? source.videoWidth : source.naturalWidth ?? source.width
    const height = video ? source.videoHeight : source.naturalHeight ?? source.height
    checkSize(width, height)
    return await callback(source, width, height)
  } finally {
    if (url) {
      URL.revokeObjectURL(url)
      source.removeAttribute('src')
      if (video) source.load()
    } else {
      source?.close?.()
    }
  }
}

// Scan in strips so trimming a large photo doesn't require two full-size copies.
function cropBox(source, width, height, { trim, margin = 4, onNotice }) {
  const full = { x: 0, y: 0, width, height }
  if (!trim) return full
  const rows = Math.min(height, Math.max(1, Math.floor(1024 * 1024 / width)))
  const canvas = makeCanvas(width, rows)
  let left = width, top = height, right = 0, bottom = 0
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Couldn’t trim this image. Try a smaller size.')
    for (let y = 0; y < height; y += rows) {
      const h = Math.min(rows, height - y)
      ctx.clearRect(0, 0, width, rows)
      ctx.drawImage(source, 0, y, width, h, 0, 0, width, h)
      const bounds = trimBounds(ctx.getImageData(0, 0, width, h).data, width, h)
      if (!bounds) continue
      left = Math.min(left, bounds.x)
      top = Math.min(top, y + bounds.y)
      right = Math.max(right, bounds.x + bounds.width)
      bottom = y + bounds.y + bounds.height
    }
  } finally {
    canvas.width = canvas.height = 0
  }
  if (!right) {
    onNotice?.('Trim skipped because the image is transparent.')
    return full
  }
  const x = Math.max(0, left - margin)
  const y = Math.max(0, top - margin)
  const w = Math.min(width, right + margin) - x
  const h = Math.min(height, bottom + margin) - y
  if (w === width && h === height) onNotice?.('No transparent edges to trim.')
  return { x, y, width: w, height: h }
}

async function encode(canvas, type, quality) {
  const blob = canvas.convertToBlob
    ? await canvas.convertToBlob({ type, quality })
    : await new Promise(resolve => canvas.toBlob(resolve, type, quality))
  // Browsers may silently substitute PNG when the requested encoder is absent.
  if (!blob || blob.type !== type) {
    throw new Error(`Couldn’t encode ${extFor(type).toUpperCase()}. Try a different format or browser.`)
  }
  if (blob.size > MAX_BYTES) throw new Error('This image exceeds 256 MB. Try a smaller size.')
  return blob
}

// A single ring leaves a hole around thin strokes. Grow a filled silhouette in
// overlapping rings, doubling the radius with each pass.
function drawOutline(ctx, width, height, stamp, size, color) {
  const mask = makeCanvas(width, height)
  try {
    const temp = mask.getContext('2d')
    if (!temp) throw new Error('Couldn’t draw the outline. Try a smaller size.')
    stamp(0, 0)
    for (let filled = 0; filled < size;) {
      const radius = Math.min(size - filled, filled + 1)
      temp.clearRect(0, 0, width, height)
      temp.drawImage(ctx.canvas, 0, 0)
      const steps = outlineSteps(radius)
      for (let i = 0; i < steps; i++) {
        const angle = i * 2 * Math.PI / steps
        ctx.drawImage(mask, Math.cos(angle) * radius, Math.sin(angle) * radius)
      }
      filled += radius
    }
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    ctx.globalCompositeOperation = 'source-over'
  } finally {
    mask.width = mask.height = 0
  }
}

export async function convertImage(blob, options = {}) {
  const { type = 'image/png', quality = 0.92, background, fit, enlarge, signal,
    outline = 0, color = '#ffffff', maxSize = 0, padding = 0 } = options
  if (!extFor(type)) throw new Error('Choose PNG, JPEG or WebP.')
  if (!(outline >= 0 && outline <= 24 && padding >= 0 && maxSize >= 0)) {
    throw new Error('Invalid export settings. Check the size, padding and outline.')
  }
  return withFrame(blob, signal, async (source, sw, sh) => {
    const crop = cropBox(source, sw, sh, options)
    const frame = frameSize(crop.width, crop.height, options)
    const width = Math.round(options.width ?? frame.width)
    const height = Math.round(options.height ?? frame.height)
    const { inset, stroke } = frame
    checkSize(width - 2 * inset, height - 2 * inset)
    const box = fitBox(crop.width, crop.height, width - 2 * inset, height - 2 * inset, fit, enlarge)
    const canvas = makeCanvas(width, height)
    try {
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Couldn’t create the image. Try a smaller size.')
      ctx.imageSmoothingQuality = 'high'
      const stamp = (dx, dy) => ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height,
        inset + box.x + dx, inset + box.y + dy, box.w, box.h)
      if (stroke) drawOutline(ctx, width, height, stamp, stroke, color)
      stamp(0, 0)
      if (background || type === 'image/jpeg') {
        ctx.globalCompositeOperation = 'destination-over'
        ctx.fillStyle = background || '#ffffff'
        ctx.fillRect(0, 0, width, height)
      }
      signal?.throwIfAborted()
      const result = await encode(canvas, type, quality)
      signal?.throwIfAborted()
      return result
    } finally {
      canvas.width = canvas.height = 0
    }
  }, options.frame)
}

export function addOutline(blob, { size = 8, color, signal } = {}) {
  return convertImage(blob, { outline: size, color, signal, expandOutline: true })
}

export function trimImage(blob, { margin = 4, onNotice, signal } = {}) {
  return convertImage(blob, { trim: true, margin, onNotice, signal })
}

export function canEncodeWebp() {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    return canvas.toDataURL('image/webp').startsWith('data:image/webp')
  } catch { return false }
}

// Exact-size presets must fail clearly if no valid file fits. PNG encoders
// ignore quality, so only flexible PNG targets can shrink their canvas.
export async function compressToLimit(blob, preset, encoder = convertImage) {
  const { type, maxBytes, maxSide, signal, width, height, fixed = false } = preset
  const convert = async options => {
    signal?.throwIfAborted()
    const out = await encoder(blob, { ...preset, maxSize: maxSide ?? 0, ...options })
    signal?.throwIfAborted()
    if (out.type && type && out.type !== type) throw new Error('This browser can’t encode that format. Try PNG.')
    return out
  }
  if (!maxBytes) return convert({})
  if (type === 'image/png') {
    for (let step = 10; step >= (fixed ? 10 : 4); step--) {
      const result = await convert({
        width: Math.max(1, Math.round(width * step / 10)),
        height: Math.max(1, Math.round(height * step / 10)),
      })
      if (result.size <= maxBytes) return result
    }
  } else {
    let lo = 0.1, hi = 0.95, best = null
    const high = await convert({ quality: hi })
    if (high.size <= maxBytes) return high
    for (let i = 0; i < 7; i++) {
      const quality = (lo + hi) / 2
      const result = await convert({ quality })
      if (result.size <= maxBytes) {
        best = result
        lo = quality
      } else hi = quality
    }
    if (best) return best
    const low = await convert({ quality: 0.1 })
    if (low.size <= maxBytes) return low
  }
  throw new Error('This file exceeds the export target. Try a simpler sticker or another preset.')
}
