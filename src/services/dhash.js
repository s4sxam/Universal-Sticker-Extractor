/**
 * 64-bit grayscale difference hash (dHash) helpers for perceptual deduplication
 * and Reverse Meme Finder template matching.
 */

export function hammingDistance(hashA, hashB) {
  if (typeof hashA !== 'string' || typeof hashB !== 'string') return 64
  if (hashA.length !== 16 || hashB.length !== 16) return 64
  let dist = 0
  for (let i = 0; i < 16; i++) {
    const a = parseInt(hashA[i], 16)
    const b = parseInt(hashB[i], 16)
    if (Number.isNaN(a) || Number.isNaN(b)) return 64
    let x = a ^ b
    while (x) {
      dist += x & 1
      x >>= 1
    }
  }
  return dist
}

export function hashFromPixels9x8(lumaValues) {
  if (!lumaValues || lumaValues.length < 72) return ''
  let bits = ''
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const idx = row * 9 + col
      bits += lumaValues[idx] > lumaValues[idx + 1] ? '1' : '0'
    }
  }
  let hex = ''
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16)
  }
  return hex
}

export function dedupeByDHash(items, threshold = 6) {
  const kept = []
  for (const item of items) {
    if (!item?.dHash || item.dHash.length !== 16) {
      kept.push(item)
      continue
    }
    const existingIdx = kept.findIndex(k => k.dHash && hammingDistance(k.dHash, item.dHash) <= threshold)
    if (existingIdx === -1) {
      kept.push(item)
    } else {
      const existing = kept[existingIdx]
      const areaA = (Number(existing.width) || 0) * (Number(existing.height) || 0)
      const areaB = (Number(item.width) || 0) * (Number(item.height) || 0)
      if (areaB > areaA) kept[existingIdx] = item
    }
  }
  return kept
}

export async function computeImageDHash(blob) {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return ''
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 9
    canvas.height = 8
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(bitmap, 0, 0, 9, 8)
    const { data } = ctx.getImageData(0, 0, 9, 8)
    const luma = new Float32Array(72)
    for (let i = 0; i < 72; i++) {
      const off = i * 4
      luma[i] = 0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2]
    }
    return hashFromPixels9x8(luma)
  } finally {
    bitmap.close()
  }
}
