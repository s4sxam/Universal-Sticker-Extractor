import { clamp } from './model.js'

export function simplifyPath(points, epsilon = 2) {
  if (points.length <= 2) return points
  const keep = new Set([0, points.length - 1])
  const work = [[0, points.length - 1]]
  while (work.length) {
    const [a, b] = work.pop()
    const [x, y] = points[a]
    const dx = points[b][0] - x, dy = points[b][1] - y
    let distance = epsilon, best = -1
    for (let i = a + 1; i < b; i++) {
      const px = points[i][0] - x, py = points[i][1] - y
      const t = clamp((px * dx + py * dy) / (dx * dx + dy * dy || 1), 0, 1)
      const d = Math.hypot(px - t * dx, py - t * dy)
      if (d > distance) { distance = d; best = i }
    }
    if (best !== -1) {
      keep.add(best)
      work.push([a, best], [best, b])
    }
  }
  return points.filter((_, index) => keep.has(index))
}

export function floodMask(data, w, h, x, y, tolerance, contiguous = true) {
  const result = new Uint8ClampedArray(w * h)
  const seed = clamp(Math.floor(y), 0, h - 1) * w + clamp(Math.floor(x), 0, w - 1)
  const limit = (tolerance * 2.55) ** 2 * 4
  function match(i) {
    if (result[i]) return false
    let delta = 0
    for (let k = 0; k < 4; k++) delta += (data[i * 4 + k] - data[seed * 4 + k]) ** 2
    return delta <= limit
  }
  if (!contiguous) {
    for (let i = 0; i < result.length; i++) if (match(i)) result[i] = 255
    return result
  }
  const stack = [seed]
  while (stack.length) {
    let i = stack.pop()
    if (!match(i)) continue
    const last = i - i % w + w
    while (i % w && match(i - 1)) i--
    let top = false, bottom = false
    for (; i < last && match(i); i++) {
      result[i] = 255
      const above = i >= w && match(i - w)
      const below = i + w < result.length && match(i + w)
      if (above && !top) stack.push(i - w)
      if (below && !bottom) stack.push(i + w)
      top = above
      bottom = below
    }
  }
  return result
}

export function smoothMask(alpha, w, h, radius = 1) {
  const copy = new Uint8ClampedArray(alpha)
  const temp = new Uint8ClampedArray(copy.length)
  for (const axis of [0, 1]) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sum = 0
      for (let d = -radius; d <= radius; d++) {
        sum += axis ? copy[clamp(y + d, 0, h - 1) * w + x] : copy[y * w + clamp(x + d, 0, w - 1)]
      }
      const value = sum / (2 * radius + 1)
      temp[y * w + x] = axis ? 128 + (value - 128) * 1.7 : value
    }
    copy.set(temp)
  }
  return copy
}

export function arcPositions(text, radius, sweep) {
  const chars = Array.from(text)
  return chars.map((char, i) => {
    const angle = (chars.length <= 1 ? 0 : i / (chars.length - 1) - .5) * sweep
    return { char, x: radius * Math.sin(angle), y: radius * (1 - Math.cos(angle)), angle }
  })
}

export function wrap(text, lines, measure = s => s.length) {
  const words = text.trim().split(/\s+/)
  const output = []
  while (words.length && output.length < lines - 1) {
    const count = Math.min(lines - output.length, words.length)
    const goal = measure(words.join(' ')) / count
    let part = words.shift()
    while (words.length >= count && Math.abs(measure(part + ' ' + words[0]) - goal) < Math.abs(measure(part) - goal)) {
      part += ' ' + words.shift()
    }
    output.push(part)
  }
  if (words.length) output.push(words.join(' '))
  return output
}

export function fitText(text, boxW, boxH, measure, maxSize = boxH, leading = 1.1) {
  let best = { size: 14, lines: wrap(text, 3) }
  for (let n = 1; n <= 3; n++) {
    for (let size = Math.floor(Math.min(maxSize, boxH / n)); size >= best.size; size -= 2) {
      const lines = text.includes('\n') ? text.split('\n') : wrap(text, n, value => measure(value, size))
      if (lines.length * size * leading <= boxH && lines.every(line => measure(line, size) <= boxW)) {
        if (size > best.size || size === 14) best = { lines, size }
        break
      }
    }
  }
  return best
}
