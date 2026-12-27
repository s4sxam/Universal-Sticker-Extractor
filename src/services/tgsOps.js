// Telegram animations are small vector-only Lottie documents. Constrain the
// inner gzip stream independently of the outer ZIP's extraction budget.
const compressedLimit = 512 * 1024
const jsonLimit = 4 * 1024 * 1024
const invalid = 'Couldn’t read this animation. Try another TGS file.'
const unsupported = 'This animation uses unsupported features. Download the original TGS instead.'

async function decompress(blob, signal) {
  const chunks = []
  let size = 0
  const collect = bytes => {
    signal?.throwIfAborted()
    size += bytes.byteLength
    if (size > jsonLimit) throw new Error('The expanded animation is too large. Try a smaller TGS file.')
    chunks.push(bytes)
  }
  if (typeof DecompressionStream === 'function') {
    const reader = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        collect(value)
      }
    } finally {
      await reader.cancel().catch(() => {})
      reader.releaseLock()
    }
  } else {
    const { Inflate } = await import('pako')
    const stream = new Inflate({ windowBits: 31, chunkSize: 64 * 1024 })
    stream.onData = collect
    stream.push(new Uint8Array(await blob.arrayBuffer()), true)
    if (stream.err || !stream.ended) throw new Error(invalid)
  }
  return new Blob(chunks).text()
}

export function validateTgs(data) {
  if (!data || ![data.w, data.h].every(value => Number.isInteger(value) && value > 0 && value <= 1024) ||
    ![data.fr, data.ip, data.op].every(Number.isFinite) || data.fr <= 0 || data.fr > 60 ||
    data.op - data.ip < 1 || data.op - data.ip > Math.min(180, data.fr * 3 + 1) ||
    !Array.isArray(data.layers) || !Array.isArray(data.assets ?? [])) throw new Error(invalid)

  let remaining = 450_000
  const fail = () => { throw new Error(unsupported) }
  function scan(node, depth) {
    if (--remaining < 0 || depth > 80) fail()
    if (typeof node === 'number' && (!Number.isFinite(node) || Math.abs(node) > 1e9)) fail()
    if (node === null || typeof node !== 'object') return
    if (Array.isArray(node)) {
      if (node.length > 32_768) fail()
      for (const child of node) scan(child, depth + 1)
      return
    }
    if (typeof node.x === 'string' || node.ty === 'rp' || node.ty === 'zig' || node.ty === 'op' ||
      Number(node.tt) > 1 || Number(node.g?.p) > 512) fail()
    if (node.ty === 'sr') {
      const points = node.pt?.k
      const counts = Array.isArray(points) ? points.flatMap(key => [...(key.s || []), ...(key.e || [])]) : [points]
      if (counts.some(n => !Number.isFinite(n) || n < 0 || n > 512)) fail()
    }
    for (const [key, value] of Object.entries(node)) {
      if (['__proto__', 'constructor', 'prototype', 'segments', 'fonts', 'chars', 'slots',
        '__complete', '__used', 'expression', 'length'].includes(key)) fail()
      scan(value, depth + 1)
    }
  }
  scan(data, 0)
  const compositions = new Map()
  for (const asset of data.assets ?? []) {
    if (!asset || !Array.isArray(asset.layers) || asset.p || asset.u || asset.e || asset.xt ||
      typeof asset.id !== 'string' || compositions.has(asset.id)) fail()
    compositions.set(asset.id, asset.layers)
  }

  // Bound expanded composition work, including repeated references and mattes.
  let layersLeft = 500
  let mattesLeft = 12
  let expandedBytes = 10 * 1024 * 1024
  function visit(layers, stack) {
    if (stack.length > 16) fail()
    const parents = new Map()
    for (const layer of layers) {
      if (--layersLeft < 0 || !layer || ![0, 1, 3, 4].includes(layer.ty) ||
        (layer.tt && --mattesLeft < 0) || layer.layers) fail()
      if (layer.parent != null) parents.set(layer.ind, layer.parent)
      if (layer.ty === 0) {
        if (!compositions.has(layer.refId) || stack.includes(layer.refId)) fail()
        const nested = compositions.get(layer.refId)
        expandedBytes -= JSON.stringify(nested).length
        if (expandedBytes < 0) fail()
        visit(nested, [...stack, layer.refId])
      }
    }
    for (let index of parents.keys()) {
      let count = 0
      while (parents.has(index)) {
        if (++count > parents.size) fail()
        index = parents.get(index)
      }
    }
  }
  visit(data.layers, [])
  return data
}

export async function readTgs(blob, signal) {
  signal?.throwIfAborted()
  if (!blob.size || blob.size > compressedLimit) throw new Error('This TGS file is empty or too large.')
  try {
    const json = await decompress(blob, signal)
    signal?.throwIfAborted()
    return validateTgs(JSON.parse(json))
  } catch (error) {
    signal?.throwIfAborted()
    if (error.message === unsupported || error.message.startsWith('The expanded animation')) throw error
    throw new Error(invalid, { cause: error })
  }
}

export async function openTgs(blob, signal, canvas = document.createElement('canvas'), maxSide = 1024) {
  const data = await readTgs(blob, signal)
  // The light renderer excludes expression evaluation. All assets are local vectors.
  const { default: lottie } = await import('lottie-web/build/player/lottie_light_canvas.js')
  signal?.throwIfAborted()
  const scale = Math.min(1, maxSide / Math.max(data.w, data.h))
  canvas.width = Math.max(1, Math.round(data.w * scale))
  canvas.height = Math.max(1, Math.round(data.h * scale))
  const frames = Math.floor(data.op - data.ip)
  const fps = data.fr
  let animation
  const destroy = () => {
    animation?.destroy()
    animation = null
    canvas.width = canvas.height = 0
  }
  try {
    animation = lottie.loadAnimation({
      animationData: data, renderer: 'canvas', autoplay: false, loop: true, autoloadSegments: false,
      rendererSettings: { context: canvas.getContext('2d'), dpr: 1, clearCanvas: true, runExpressions: false },
    })
    if (!animation.isLoaded) throw new Error(invalid)
    animation.setSubframe(false)
    return {
      canvas, fps, frames, duration: frames / fps, destroy,
      play: () => animation?.play(),
      pause: () => animation?.pause(),
      seek(frame) {
        signal?.throwIfAborted()
        animation.goToAndStop(Math.max(0, Math.min(frames - 1, Math.floor(frame))), true)
        return canvas
      },
    }
  } catch (error) {
    destroy()
    throw new Error(invalid, { cause: error })
  }
}

export async function withTgs(blob, signal, callback) {
  const animation = await openTgs(blob, signal)
  try {
    return await callback(animation)
  } finally {
    animation.destroy()
  }
}
