export function parseByteRange(headerValue, totalLength) {
  if (typeof headerValue !== 'string') return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(headerValue.trim())
  if (!match) return { invalid: true }
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return { invalid: true }
  let start
  let end
  if (rawStart === '') {
    const suffix = Number(rawEnd)
    if (!Number.isFinite(suffix) || suffix <= 0) return { invalid: true }
    start = Math.max(0, totalLength - suffix)
    end = totalLength - 1
  } else {
    start = Number(rawStart)
    end = rawEnd === '' ? totalLength - 1 : Number(rawEnd)
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalLength || end < start) {
    return { invalid: true }
  }
  return { start, end: Math.min(end, totalLength - 1) }
}

export function sanitizeRangeHeader(headerValue) {
  if (typeof headerValue !== 'string') return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(headerValue.trim())
  if (!match || (match[1] === '' && match[2] === '')) return null
  return `bytes=${match[1]}-${match[2]}`
}
