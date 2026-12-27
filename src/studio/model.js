import { MAX_BYTES } from '../services/limits.js'

export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('')
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

export function blank(width = 1024, height = width, name = 'My sticker') {
  return { v: 1, id: uid(), name, createdAt: Date.now(), updatedAt: Date.now(),
    stage: { width, height, background: 'transparent' }, nodes: [], assets: {} }
}

export function nodeFor(doc, type, name, values = {}) {
  const { width, height } = doc.stage
  return { id: uid(), name, type, x: width / 2, y: height / 2, rotation: 0,
    scaleX: 1, scaleY: 1, opacity: 1, blend: 'source-over', visible: true, locked: false,
    width: width * .5, height: height * .5, fill: '#ffcf48', stroke: '#151519', strokeWidth: 0,
    ...values }
}

export function usedAssets(doc) {
  const ids = new Set(doc.nodes.flatMap(n => [n.assetId, n.maskAssetId]).filter(Boolean))
  return Object.fromEntries(Object.entries(doc.assets).filter(([id]) => ids.has(id)))
}

export function limitCheck(doc) {
  if (doc.nodes.length > 50) throw new Error('This project has 50 layers. Delete a layer to add more.')
  if (Object.keys(doc.assets).length > 40) throw new Error('This project has 40 assets. Remove an image to add more.')
  const { width, height } = doc.stage
  if (![width, height].every(v => Number.isInteger(v) && v >= 1 && v <= 4096) || width * height * 4 > MAX_BYTES) {
    throw new Error('Choose a smaller canvas.')
  }
}

const validId = id => typeof id === 'string' && /^[a-z0-9_-]{1,64}$/i.test(id) && !Object.hasOwn(Object.prototype, id)
const invalid = () => { throw new Error('Invalid project. Choose an unmodified Studio backup.') }

export function migrateDoc(doc) {
  if (doc?.v > 1) throw new Error('This project was made with a newer version. Update the app and try again.')
  if (!doc || !validId(doc.id) || !doc.stage || !doc.assets || !Array.isArray(doc.nodes) ||
      typeof doc.name !== 'string' || doc.name.length > 100 || !/^(transparent|#[\da-f]{6})$/i.test(doc.stage.background)) invalid()
  limitCheck(doc)
  const ids = new Set()
  for (const [id, spec] of Object.entries(doc.assets)) {
    if (!validId(id) || !spec || ![spec.w, spec.h].every(n => Number.isInteger(n) && n > 0 && n <= 2048)) invalid()
  }
  for (const n of doc.nodes) {
    if (!n || !validId(n.id) || ids.has(n.id) || typeof n.name !== 'string' || n.name.length > 100 ||
        !['image', 'shape', 'drawing', 'text'].includes(n.type)) invalid()
    if (![n.width, n.height].every(v => Number.isFinite(v) && v > 0 && v <= 8192) ||
        ![n.x, n.y, n.rotation, n.scaleX, n.scaleY, n.opacity].every(v => Number.isFinite(v) && Math.abs(v) <= 1e5)) invalid()
    for (const [key, value] of Object.entries(n)) {
      if (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > 1e5)) invalid()
      if (typeof value === 'string' && value.length > 300) invalid()
      if (typeof value === 'object' && value !== null && key !== 'points') invalid()
    }
    if (n.group && !validId(n.group)) invalid()
    if (n.type === 'image') {
      if (!validId(n.assetId) || !Object.hasOwn(doc.assets, n.assetId)) invalid()
      if (n.maskAssetId && (!validId(n.maskAssetId) || !Object.hasOwn(doc.assets, n.maskAssetId))) invalid()
    }
    if (n.type === 'drawing' && (!Array.isArray(n.points) || n.points.length > 10000 || n.points.length < 2 ||
        n.points.length % 2 || !n.points.every(p => Number.isFinite(p) && Math.abs(p) < 1e5))) invalid()
    if (n.type === 'text' && (typeof n.text !== 'string' || n.text.length > 200 || !(n.fontSize >= 1 && n.fontSize <= 2048))) invalid()
    ids.add(n.id)
  }
  return { ...doc, v: 1, assets: usedAssets(doc) }
}

export function historyReducer(state, action) {
  if (action.type === 'clear') return { past: [], present: action.doc, future: [] }
  const { past, present, future } = state
  if (action.type === 'push') {
    const previous = past.at(-1)
    const merge = !future.length && action.key && previous?.key === action.key && previous.label === action.label &&
      action.time - previous.time <= 300
    const item = { doc: merge ? previous.doc : present, label: action.label, key: action.key, time: action.time }
    const next = [...(merge ? past.slice(0, -1) : past), item].slice(-50)
    // Keep old immutable asset references bounded even after many large brush edits.
    const assets = new Set()
    let bytes = 0
    for (const entry of [{ doc: action.doc }, ...next.slice().reverse()]) {
      for (const { blob } of Object.values(entry.doc.assets ?? {})) {
        if (blob && !assets.has(blob)) { assets.add(blob); bytes += blob.size }
      }
      if (bytes > MAX_BYTES) {
        next.splice(0, next.indexOf(entry) + 1)
        break
      }
    }
    return { past: next, present: action.doc, future: [] }
  }
  if (action.type === 'undo' && past.length) {
    const item = past.at(-1)
    return { past: past.slice(0, -1), present: item.doc, future: [...future, { ...item, doc: present }] }
  }
  if (action.type === 'redo' && future.length) {
    const item = future.at(-1)
    return { past: [...past, { ...item, doc: present }], present: item.doc, future: future.slice(0, -1) }
  }
  return state
}

export function bounds(node) {
  const rad = node.rotation * Math.PI / 180
  const sin = Math.abs(Math.sin(rad)), cos = Math.abs(Math.cos(rad))
  const w = node.width * Math.abs(node.scaleX), h = node.height * Math.abs(node.scaleY)
  const width = w * cos + h * sin, height = h * cos + w * sin
  return { x: node.x - width / 2, y: node.y - height / 2, width, height }
}

export function keepVisible(n, stage) {
  const { width, height } = bounds(n)
  const clampAxis = (v, size, max) => clamp(v, Math.min(size, 20) - size / 2, max + size / 2 - Math.min(size, 20))
  return { ...n, x: clampAxis(n.x, width, stage.width), y: clampAxis(n.y, height, stage.height) }
}

export function snapToGuides(rect, others, canvas, threshold = 6) {
  const result = { dx: 0, dy: 0, lines: [] }
  for (const [axis, size] of [['x', 'width'], ['y', 'height']]) {
    const values = r => [r[axis], r[axis] + r[size] / 2, r[axis] + r[size]]
    let best = threshold, line
    const own = values(rect)
    for (const target of [{ ...canvas, x: 0, y: 0 }, ...others].flatMap(values)) {
      for (const value of own) {
        if (Math.abs(target - value) < best) {
          result['d' + axis] = target - value
          best = Math.abs(target - value)
          line = { axis, value: target }
        }
      }
    }
    if (line) result.lines.push(line)
  }
  return result
}

export function layoutSelection(nodes, stage, action) {
  const horizontal = ['left', 'center', 'right', 'spaceX'].includes(action)
  const axis = horizontal ? 'x' : 'y', size = horizontal ? 'width' : 'height'
  const sorted = nodes.slice().sort((a, b) => a[axis] - b[axis])
  const amount = sorted.reduce((s, n) => s + bounds(n)[size], 0)
  const gap = (stage[size] - amount) / Math.max(1, sorted.length - 1)
  let cursor = 0
  return sorted.map(n => {
    const span = bounds(n)[size]
    let position = stage[size] / 2
    if (['left', 'top'].includes(action)) position = span / 2
    if (['right', 'bottom'].includes(action)) position = stage[size] - span / 2
    if (action.startsWith('space') && sorted.length > 1) position = cursor + span / 2
    cursor += span + gap
    return { ...n, [axis]: position }
  })
}

export function animated(n, t) {
  const angle = Math.PI * 2 * t
  const moved = { ...n }
  if (n.animation === 'Bounce') moved.y -= Math.abs(Math.sin(angle)) * n.height * .12
  if (n.animation === 'Shake') { moved.x += Math.sin(angle * 4) * n.width * .03; moved.rotation += Math.sin(angle * 4) * 3 }
  if (n.animation === 'Spin') moved.rotation += t * 360
  if (n.animation === 'Float') moved.y += Math.sin(angle) * n.height * .08
  if (n.animation === 'Pulse') { moved.scaleX *= 1 + Math.sin(angle) * .08; moved.scaleY *= 1 + Math.sin(angle) * .08 }
  if (n.animation === 'PeelIn') {
    const p = Math.min(1, t * 2.2)
    const ease = 1 - Math.pow(1 - p, 3)
    moved.rotation += (1 - ease) * -18
    moved.scaleX *= 0.86 + ease * 0.14
    moved.scaleY *= 0.65 + ease * 0.35
    moved.y -= (1 - ease) * n.height * .16
  }
  if (n.animation === 'ZoomSlam') {
    const s = t < 0.3 ? 1.85 - (t / 0.3) * 0.91 : t < 0.5 ? 0.94 + ((t - 0.3) / 0.2) * 0.06 : 1
    moved.scaleX *= s
    moved.scaleY *= s
    if (t >= 0.28 && t <= 0.42) moved.x += Math.sin(t * 95) * n.width * 0.025
  }
  if (n.animation === 'Wobble') {
    const wave = Math.sin(angle * 2)
    moved.rotation += wave * 6
    moved.scaleX *= 1 + wave * 0.07
    moved.scaleY *= 1 - wave * 0.06
  }
  if (n.animation === 'Glitch') {
    const pulse = Math.sin(angle * 7) > 0.72
    if (pulse) {
      moved.x += (Math.sin(t * 140) > 0 ? 1 : -1) * n.width * 0.045
      moved.opacity = Math.max(0.55, (n.opacity ?? 1) * 0.82)
    }
  }
  if (n.animation === 'VHSJitter') {
    moved.y += Math.sin(angle * 6) * n.height * 0.015
    moved.x += Math.cos(angle * 10) * n.width * 0.008
    moved.rotation += Math.sin(angle * 3) * 0.8
  }
  if (n.animation === 'PopReveal') {
    const s = t < 0.25 ? (t / 0.25) * 1.15 : t < 0.45 ? 1.15 - ((t - 0.25) / 0.2) * 0.15 : 1
    moved.scaleX *= Math.max(0.05, s)
    moved.scaleY *= Math.max(0.05, s)
  }
  return moved
}
