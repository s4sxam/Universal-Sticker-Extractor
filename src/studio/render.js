import { convertImage } from '../services/imageOps.js'
import { clamp, animated, uid, nodeFor } from './model.js'
import { fitText, arcPositions, floodMask, simplifyPath, smoothMask } from './math.js'
import { REGIONAL_FONT_FAMILIES } from './regionalFonts.js'

export function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

export function encode(c, type = 'image/png') {
  return new Promise((resolve, reject) => c.toBlob(blob =>
    blob?.type === type ? resolve(blob) : reject(new Error('Couldn’t export. Try a smaller size or PNG.')), type, .94))
}

const sources = new WeakMap()
const assetIds = new WeakMap()
let nextAssetId = 1
function blobKey(asset) {
  if (!asset?.blob) return ''
  let id = assetIds.get(asset.blob)
  if (!id) { id = nextAssetId++; assetIds.set(asset.blob, id) }
  return id
}

function pointsHash(pts) {
  if (!pts?.length) return ''
  const len = pts.length
  let h = len | 0
  const stride = Math.max(1, Math.floor(len / 24))
  for (let i = 0; i < len; i += stride) {
    h = (Math.imul(h, 31) + Math.round(pts[i] * 10)) | 0
  }
  return len + ':' + h + ':' + Math.round(pts[len - 1] * 10)
}

export function paintSignature(n, assets) {
  if (!n) return ''
  const parts = [
    n.type, n.width, n.height,
    n.fill, n.gradient, n.gradientColor, n.stroke, n.strokeWidth, n.corner,
    n.outline, n.outlineColor, n.borderStyle, n.edgeColor,
  ]
  if (n.type === 'text') {
    parts.push(n.text, n.font, n.fontSize, n.fit, n.uppercase, n.bold, n.italic, n.align, n.leading, n.spacing, n.curve, n.pill, n.pillColor)
  } else if (n.type === 'shape') {
    parts.push(n.shape)
  } else if (n.type === 'drawing') {
    parts.push(n.brush, n.weight, pointsHash(n.points))
  } else if (n.type === 'image') {
    parts.push(
      blobKey(assets?.[n.assetId]), blobKey(assets?.[n.maskAssetId]),
      n.cover, n.crop, n.brightness, n.contrast, n.saturation, n.hue,
      n.sepia, n.invert, n.blur, n.pixelate, n.posterize,
      n.tint, n.tintOpacity, n.scanlines, n.vignette,
    )
  }
  return parts.join('|')
}

export async function decode(blob) {
  if (!sources.has(blob)) {
    const loading = (async () => {
      const bitmap = await createImageBitmap(blob)
      try {
        const surface = canvas(bitmap.width, bitmap.height)
        surface.getContext('2d').drawImage(bitmap, 0, 0)
        return surface
      } finally { bitmap.close() }
    })()
    sources.set(blob, loading)
  }
  return sources.get(blob)
}

export async function placeImage(doc, blob, name, slot) {
  const png = await convertImage(blob, { maxSize: 2048, frame: 0 })
  const { width: w, height: h } = await decode(png)
  const assetId = uid()
  const scale = Math.min(doc.stage.width * .84 / w, doc.stage.height * .84 / h)
  const area = slot ? { width: slot.width, height: slot.height, x: slot.x, y: slot.y, cover: true } :
    { width: w * scale, height: h * scale }
  return { node: nodeFor(doc, 'image', name.slice(0, 80), { assetId, ...area }), assets: { [assetId]: { blob: png, w, h } } }
}

export const fonts = ['DM Sans Variable', 'Anton', 'Bangers', 'Oswald', 'Bebas Neue', 'Permanent Marker', 'Noto Sans Devanagari Variable', 'Baloo 2 Variable', 'Hind', 'Mukta']
const allCanvasFonts = new Set([...fonts, ...REGIONAL_FONT_FAMILIES])
function font(n, size) {
  const family = allCanvasFonts.has(n.font) ? n.font : fonts[0]
  return (n.italic ? 'italic ' : '') + (n.bold ? 'bold ' : '') + size + 'px "' + family + '", "Noto Sans Devanagari Variable", sans-serif'
}

function shape(ctx, type, w, h, corner) {
  ctx.beginPath()
  if (type === 'Circle' || type === 'Smile') ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
  else if (type === 'Bolt') {
    for (const [x, y] of [[.59, 0], [.07, .56], [.39, .56], [.27, 1], [.93, .4], [.62, .4], [.76, 0]]) ctx.lineTo(w * x, h * y)
  } else if (type === 'Cloud') {
    ctx.moveTo(.2 * w, .81 * h)
    ctx.bezierCurveTo(-w * .06, .81 * h, -w * .06, .36 * h, .23 * w, .36 * h)
    ctx.bezierCurveTo(.29 * w, -.02 * h, .77 * w, .04 * h, .77 * w, .36 * h)
    ctx.bezierCurveTo(w * 1.07, .34 * h, w * 1.07, .81 * h, .81 * w, .81 * h)
  } else if (type === 'Sparkle') {
    ctx.moveTo(w * .5, 0)
    for (const [x, y] of [[1, .5], [.5, 1], [0, .5], [.5, 0]]) ctx.quadraticCurveTo(w / 2, h / 2, w * x, h * y)
  }
  else if (type === 'Heart') {
    ctx.moveTo(w / 2, h)
    ctx.bezierCurveTo(-w * .47, h * .32, w * .2, -h * .28, w / 2, h * .17)
    ctx.bezierCurveTo(w * .8, -h * .28, w * 1.47, h * .32, w / 2, h)
  } else if (type === 'Star' || type === 'Burst') {
    const count = type === 'Star' ? 10 : 26
    for (let i = 0; i < count; i++) {
      const angle = i * 2 * Math.PI / count
      const r = i % 2 ? type === 'Star' ? .24 : .39 : .5
      ctx.lineTo(w * (.5 + Math.sin(angle) * r), h * (.5 - Math.cos(angle) * r))
    }
  } else if (type === 'Triangle') {
    ctx.moveTo(w / 2, 0)
    ctx.lineTo(w, h)
    ctx.lineTo(0, h)
  } else if (type === 'Arrow') {
    for (const [x, y] of [[0, .32], [.56, .32], [.56, 0], [1, .5], [.56, 1], [.56, .68], [0, .68]]) ctx.lineTo(w * x, h * y)
  } else if (type === 'Bubble') {
    ctx.roundRect(0, 0, w, h * .8, w * .09)
    ctx.moveTo(.32 * w, .8 * h)
    ctx.lineTo(.18 * w, h)
    ctx.lineTo(.2 * w, .8 * h)
  } else ctx.roundRect(0, 0, w, h, Math.max(0, corner || 0))
  ctx.closePath()
}

function paintText(ctx, n, w, h) {
  const text = n.uppercase ? n.text.toUpperCase() : n.text
  const leading = n.leading || 1.1
  ctx.letterSpacing = (n.spacing || 0) + 'px'
  const measure = (s, size) => { ctx.font = font(n, size); return ctx.measureText(s).width }
  const { lines, size } = n.fit
    ? fitText(text, w * .93, h * .96, measure, n.fontSize, leading)
    : { lines: text.split('\n'), size: n.fontSize }
  if (n.pill) {
    ctx.save()
    ctx.fillStyle = n.pillColor || '#ffffff'
    ctx.beginPath()
    ctx.roundRect(0, 0, w, h, Math.min(h / 2, n.corner ?? 24))
    ctx.fill()
    ctx.restore()
  }
  ctx.font = font(n, size)
  ctx.textAlign = n.curve ? 'center' : n.align || 'center'
  ctx.textBaseline = 'middle'
  const write = (line, x, y) => {
    if (n.strokeWidth) ctx.strokeText(line, x, y, w)
    ctx.fillText(line, x, y, w)
  }
  if (n.curve) {
    const angle = Math.max(.1, Math.abs(n.curve) * Math.PI / 180)
    const r = Math.min(w / (2 * Math.sin(angle / 2)), h / (1.2 - Math.cos(angle / 2))) * .78
    const sign = Math.sign(n.curve)
    for (const pos of arcPositions(text, r, angle)) {
      ctx.save()
      ctx.translate(w / 2 + pos.x, h / 2 + sign * (pos.y - r * (1 - Math.cos(angle / 2)) / 2))
      ctx.rotate(pos.angle * sign)
      write(pos.char, 0, 0)
      ctx.restore()
    }
  } else {
    lines.forEach((s, i) => write(s, n.align === 'left' ? 0 : n.align === 'right' ? w : w / 2,
      h / 2 + (i - (lines.length - 1) / 2) * size * leading))
  }
}

export function strokePath(ctx, points, width, color, brush) {
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = width
  if (brush === 'Neon') { ctx.shadowBlur = width; ctx.shadowColor = color; ctx.strokeStyle = '#ffffff' }
  if (brush === 'Marker') ctx.lineCap = 'square'
  if (brush === 'Spray') {
    for (let i = 0; i < points.length; i += 2) {
      for (let j = 0; j < 8; j++) {
        const theta = Math.sin(i + j) * 1000
        const r = Math.abs(Math.cos(i * 7 - j * 3)) * width / 2
        ctx.fillRect(points[i] + Math.sin(theta) * r, points[i + 1] + Math.cos(theta) * r, 2, 2)
      }
    }
    return
  }
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length - 2; i += 2) {
    ctx.quadraticCurveTo(points[i], points[i + 1], (points[i] + points[i + 2]) / 2, (points[i + 1] + points[i + 3]) / 2)
  }
  ctx.lineTo(points.at(-2) + .01, points.at(-1))
  ctx.stroke()
}

export function sourceBox(n, asset) {
  if (!n.cover) return { x: 0, y: 0, w: asset.w, h: asset.h }
  const ratio = Math.max(n.width / asset.w, n.height / asset.h)
  const w = n.width / ratio, h = n.height / ratio
  return { x: (asset.w - w) / 2, y: (asset.h - h) / 2, w, h }
}

async function paintPhoto(ctx, n, assets, w, h, showMask) {
  const image = assets[n.assetId]
  const src = await decode(image.blob)
  const crop = sourceBox(n, image)
  const draw = data => ctx.drawImage(data, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h)
  const filterParts = []
  if (n.brightness) filterParts.push('brightness(' + (100 + n.brightness) + '%)')
  if (n.contrast) filterParts.push('contrast(' + (100 + n.contrast) + '%)')
  if (n.saturation) filterParts.push('saturate(' + (100 + n.saturation) + '%)')
  if (n.hue) filterParts.push('hue-rotate(' + n.hue + 'deg)')
  if (n.sepia) filterParts.push('sepia(' + clamp(n.sepia, 0, 100) + '%)')
  if (n.invert) filterParts.push('invert(' + clamp(n.invert, 0, 100) + '%)')
  if (n.blur) filterParts.push('blur(' + Math.max(0, n.blur) + 'px)')
  const filterStr = filterParts.join(' ') || 'none'

  const hasFx = (n.pixelate > 1) || (n.posterize >= 2 && n.posterize <= 12) ||
    (n.tint && n.tintOpacity > 0) || !!n.scanlines || (n.vignette > 0)

  ctx.save()
  if (n.crop) { shape(ctx, n.crop, w, h, n.corner); ctx.clip() }

  if (!hasFx) {
    if ('filter' in ctx) ctx.filter = filterStr
    draw(src)
  } else {
    const sw = Math.max(1, Math.round(w)), sh = Math.max(1, Math.round(h))
    const surface = canvas(sw, sh)
    const sctx = surface.getContext('2d')
    if (n.pixelate > 1) {
      const pw = Math.max(4, Math.round(sw / n.pixelate))
      const ph = Math.max(4, Math.round(sh / n.pixelate))
      const tiny = canvas(pw, ph)
      const tctx = tiny.getContext('2d')
      if ('filter' in tctx) tctx.filter = filterStr
      tctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, pw, ph)
      sctx.imageSmoothingEnabled = false
      sctx.drawImage(tiny, 0, 0, sw, sh)
      tiny.width = tiny.height = 0
    } else {
      if ('filter' in sctx) sctx.filter = filterStr
      sctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, sw, sh)
      if ('filter' in sctx) sctx.filter = 'none'
    }
    if (n.posterize >= 2 && n.posterize <= 12) {
      const imgData = sctx.getImageData(0, 0, sw, sh)
      const d = imgData.data
      const levels = Math.round(n.posterize)
      const step = 255 / (levels - 1)
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue
        d[i] = Math.round(Math.round(d[i] / step) * step)
        d[i + 1] = Math.round(Math.round(d[i + 1] / step) * step)
        d[i + 2] = Math.round(Math.round(d[i + 2] / step) * step)
      }
      sctx.putImageData(imgData, 0, 0)
    }
    sctx.globalCompositeOperation = 'source-atop'
    if (n.tint && n.tintOpacity > 0) {
      sctx.save()
      sctx.globalAlpha = clamp(n.tintOpacity, 0, 0.9)
      sctx.fillStyle = n.tint
      sctx.fillRect(0, 0, sw, sh)
      sctx.restore()
    }
    if (n.scanlines) {
      const step = Math.max(3, Math.round(sh / 90))
      sctx.fillStyle = 'rgba(0, 0, 0, 0.28)'
      for (let y = 0; y < sh; y += step) sctx.fillRect(0, y, sw, Math.max(1, Math.floor(step * 0.42)))
    }
    if (n.vignette > 0) {
      const grad = sctx.createRadialGradient(sw / 2, sh / 2, Math.min(sw, sh) * .22, sw / 2, sh / 2, Math.max(sw, sh) * .72)
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)')
      grad.addColorStop(1, 'rgba(0, 0, 0, ' + clamp(n.vignette / 100, 0, 0.92) + ')')
      sctx.fillStyle = grad
      sctx.fillRect(0, 0, sw, sh)
    }
    ctx.drawImage(surface, 0, 0, w, h)
    surface.width = surface.height = 0
  }
  ctx.restore()
  if (n.maskAssetId) {
    const mask = await decode(assets[n.maskAssetId].blob)
    ctx.globalCompositeOperation = 'destination-in'
    draw(mask)
    ctx.globalCompositeOperation = 'source-over'
    if (showMask) {
      // Tint the discarded region for editing without touching either source asset.
      const preview = canvas(mask.width, mask.height)
      const m = preview.getContext('2d')
      m.drawImage(src, 0, 0)
      m.globalCompositeOperation = 'source-atop'
      m.fillStyle = 'rgba(245, 17, 75, .64)'
      m.fillRect(0, 0, preview.width, preview.height)
      m.globalCompositeOperation = 'destination-out'
      m.drawImage(mask, 0, 0)
      draw(preview)
      preview.width = preview.height = 0
    }
  }
}

function outline(ctx, size, color, fast = false) {
  const { width, height } = ctx.canvas
  const mask = canvas(width, height)
  const m = mask.getContext('2d')
  m.drawImage(ctx.canvas, 0, 0)
  ctx.globalCompositeOperation = 'destination-over'
  for (let filled = 0; filled < size;) {
    const radius = Math.min(size - filled, filled + 1)
    const steps = fast
      ? Math.min(16, Math.max(8, Math.ceil(Math.PI * radius * 0.45)))
      : Math.max(16, Math.ceil(Math.PI * radius))
    for (let i = 0; i < steps; i++) {
      const angle = i / steps * 2 * Math.PI
      ctx.drawImage(mask, Math.cos(angle) * radius, Math.sin(angle) * radius)
    }
    filled += radius
    m.drawImage(ctx.canvas, 0, 0)
  }
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  ctx.globalCompositeOperation = 'source-over'
  mask.width = mask.height = 0
}

const MAX_RASTER_CACHE = 32
const rasterCache = new Map()
const rasterInflight = new Map()

function cacheGet(key) {
  const hit = rasterCache.get(key)
  if (!hit) return null
  rasterCache.delete(key)
  rasterCache.set(key, hit)
  return hit
}

function cacheSet(key, value) {
  rasterCache.set(key, value)
  if (rasterCache.size > MAX_RASTER_CACHE) {
    const oldest = rasterCache.keys().next().value
    rasterCache.delete(oldest)
  }
}

export async function raster(n, assets, limit = 2048, showMask = false, options = {}) {
  const fast = !!options.fast
  const useCache = !options.noCache && limit <= 1200
  const key = useCache ? `${paintSignature(n, assets)}#${limit}#${showMask ? 1 : 0}#${fast ? 1 : 0}` : ''
  if (useCache) {
    const hit = cacheGet(key)
    if (hit) return hit
    const inflight = rasterInflight.get(key)
    if (inflight) return inflight
  }
  const job = rasterUncached(n, assets, limit, showMask, fast)
  if (useCache) {
    rasterInflight.set(key, job)
    try {
      const result = await job
      cacheSet(key, result)
      return result
    } finally {
      rasterInflight.delete(key)
    }
  }
  return job
}

async function rasterUncached(n, assets, limit = 2048, showMask = false, fast = false) {
  if (n.type === 'text') await document.fonts?.load(font(n, n.fontSize), n.text).catch(() => {})
  const w = n.width, h = n.height
  const border = clamp(n.outline || 0, 0, 40)
  const pad = Math.ceil(border * 2 + Math.min(80, n.strokeWidth || 0) + (n.type === 'drawing' ? Math.min(180, n.weight) : 4))
  const scale = Math.min(limit / Math.max(w + pad * 2, h + pad * 2), 2)
  const image = canvas((w + pad * 2) * scale, (h + pad * 2) * scale)
  const ctx = image.getContext('2d')
  ctx.save()
  ctx.scale(scale, scale)
  ctx.translate(pad, pad)
  ctx.strokeStyle = n.stroke
  ctx.lineJoin = 'round'
  ctx.lineWidth = n.strokeWidth || 1
  ctx.fillStyle = n.fill
  if (n.gradient) {
    const grad = ctx.createLinearGradient(0, 0, w, h)
    grad.addColorStop(0, n.fill)
    grad.addColorStop(1, n.gradientColor || '#ff6688')
    ctx.fillStyle = grad
  }
  if (n.type === 'image') await paintPhoto(ctx, n, assets, w, h, showMask)
  if (n.type === 'shape') {
    shape(ctx, n.shape, w, h, n.corner)
    ctx.fill()
    if (n.strokeWidth) ctx.stroke()
    if (n.shape === 'Smile') {
      ctx.beginPath()
      ctx.fillStyle = ctx.strokeStyle = '#201d29'
      for (const x of [.33, .67]) {
        ctx.moveTo(x * w, .4 * h)
        ctx.ellipse(x * w, .4 * h, .045 * w, .09 * h, 0, 0, 2 * Math.PI)
      }
      ctx.fill()
      ctx.lineWidth = w * .045
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.ellipse(w / 2, h * .54, w * .26, h * .24, 0, .2, Math.PI - .2)
      ctx.stroke()
    }
  }
  if (n.type === 'drawing') strokePath(ctx, n.points, n.weight, n.fill, n.brush)
  if (n.type === 'text') paintText(ctx, n, w, h)
  ctx.restore()
  if (border) {
    const original = canvas(image.width, image.height)
    original.getContext('2d').drawImage(image, 0, 0)
    const main = n.outlineColor || '#ffffff'
    if (n.borderStyle === 'Double') outline(ctx, border * scale * 1.65, n.edgeColor || '#191919', fast)
    if (n.borderStyle === 'Glow') {
      ctx.shadowColor = main
      ctx.shadowBlur = border * scale * 1.5
      for (let i = 0; i < 5; i++) ctx.drawImage(original, 0, 0)
      ctx.shadowBlur = 0
    } else {
      let color = main
      if (n.borderStyle === 'Gradient') {
        color = ctx.createLinearGradient(0, 0, image.width, image.height)
        color.addColorStop(0, main)
        color.addColorStop(1, n.edgeColor || '#ff6688')
      }
      if (n.borderStyle === 'Double') {
        const outer = canvas(image.width, image.height)
        outer.getContext('2d').drawImage(image, 0, 0)
        ctx.clearRect(0, 0, image.width, image.height)
        ctx.drawImage(original, 0, 0)
        outline(ctx, border * scale, color, fast)
        ctx.globalCompositeOperation = 'destination-over'
        ctx.drawImage(outer, 0, 0)
        ctx.globalCompositeOperation = 'source-over'
        outer.width = outer.height = 0
      } else outline(ctx, border * scale, color, fast)
    }
    ctx.drawImage(original, 0, 0)
    original.width = original.height = 0
  }
  return { image, width: w + pad * 2, height: h + pad * 2, pad }
}

export async function compose(doc, maxSide = 2048, signal) {
  const layers = []
  const { width, height, background } = doc.stage
  let budget = 0
  for (const n of doc.nodes) {
    signal?.throwIfAborted()
    if (!n.visible) continue
    const part = await raster(n, doc.assets, Math.min(maxSide, 2048))
    budget += part.image.width * part.image.height
    if (budget > 60_000_000) throw new Error('Too many large layers. Try a smaller export.')
    layers.push({ n, ...part })
  }
  return (ctx, t = 0, matte) => {
    ctx.save()
    ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height)
    if (background !== 'transparent') {
      ctx.fillStyle = background
      ctx.fillRect(0, 0, width, height)
    }
    for (const { n, image, width: w, height: h } of layers) {
      const node = animated(n, t)
      ctx.save()
      ctx.globalCompositeOperation = node.blend
      ctx.globalAlpha = node.opacity
      ctx.translate(node.x, node.y)
      ctx.rotate(node.rotation * Math.PI / 180)
      ctx.scale(node.scaleX, node.scaleY)
      if (node.shadow) {
        ctx.shadowColor = node.shadowColor || '#101012'
        ctx.shadowOffsetX = ctx.shadowOffsetY = (node.offset || 0) * ctx.canvas.width / width
        ctx.shadowBlur = (node.softness || 0) * ctx.canvas.width / width
      }
      ctx.drawImage(image, -w / 2, -h / 2, w, h)
      ctx.restore()
    }
    if (matte) {
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = matte
      ctx.fillRect(0, 0, width, height)
    }
    ctx.restore()
  }
}

export async function renderStill(doc, scale = 1, signal) {
  const { width, height } = doc.stage
  if (width * height * scale ** 2 > 16_700_000) throw new Error('Try a smaller export size.')
  const out = canvas(width * scale, height * scale)
  const draw = await compose(doc, Math.ceil(Math.max(width, height) * scale), signal)
  signal?.throwIfAborted()
  draw(out.getContext('2d'))
  const blob = await encode(out)
  out.width = out.height = 0
  return blob
}

export async function editMask(n, assets, points, options) {
  const spec = assets[n.assetId]
  const { w, h } = spec
  const mask = canvas(w, h)
  const ctx = mask.getContext('2d', { willReadFrequently: true })
  const original = await decode(spec.blob)
  if (n.maskAssetId) ctx.drawImage(await decode(assets[n.maskAssetId].blob), 0, 0)
  else ctx.fillRect(0, 0, w, h)
  const { mode, restore, size, tolerance, contiguous, hardness, smooth } = options
  ctx.globalCompositeOperation = restore ? 'source-over' : 'destination-out'
  if (mode === 'Brush') {
    if (hardness < 100) ctx.filter = 'blur(' + ((100 - hardness) * size / 500) + 'px)'
    strokePath(ctx, points.flat(), size, '#ffffff')
  }
  if (mode === 'Lasso') {
    if (points.length < 3) throw new Error('Draw a closed area to use the lasso.')
    const polygon = simplifyPath(points, 1.5)
    ctx.beginPath()
    for (const [x, y] of polygon) ctx.lineTo(x, y)
    ctx.closePath()
    if (options.feather) ctx.filter = 'blur(' + options.feather + 'px)'
    if (options.inside) ctx.globalCompositeOperation = 'destination-in'
    ctx.fill()
  }
  if (mode === 'Wand') {
    const scale = Math.min(1, Math.sqrt(1_500_000 / (w * h)))
    const proxy = canvas(w * scale, h * scale)
    const c = proxy.getContext('2d', { willReadFrequently: true })
    c.drawImage(original, 0, 0, proxy.width, proxy.height)
    const data = c.getImageData(0, 0, proxy.width, proxy.height)
    const [x, y] = points[0]
    const alpha = floodMask(data.data, proxy.width, proxy.height, x * scale, y * scale, tolerance, contiguous)
    alpha.forEach((a, i) => { data.data[i * 4 + 3] = a })
    c.putImageData(data, 0, 0)
    ctx.drawImage(proxy, 0, 0, w, h)
  }
  if (mode === 'Smooth') {
    const data = ctx.getImageData(0, 0, w, h)
    const values = new Uint8ClampedArray(w * h)
    values.forEach((_, i) => { values[i] = data.data[i * 4 + 3] })
    const blurred = smoothMask(values, w, h, smooth)
    blurred.forEach((v, i) => { data.data[i * 4 + 3] = v })
    ctx.putImageData(data, 0, 0)
  }
  return encode(mask)
}
