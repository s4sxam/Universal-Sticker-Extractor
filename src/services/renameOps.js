export function applyTemplate(template, { name, ext }, index, pack) {
  const orig = name.replace(/\.[^.]+$/, '')
  const n = String(index + 1)
  const values = { pack, orig, ext, n, nn: n.padStart(2, '0'), nnn: n.padStart(3, '0') }
  return template.replace(/\{(pack|orig|ext|nnn|nn|n)\}/g, (_, key) => values[key])
}

// Preserve room for a suffix and extension on filesystems with 255-byte names.
function cleanStem(value) {
  let stem = value.normalize()
    .replace(/[\\/:*?"<>|\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim().replace(/\.(webp|png|gif|jpe?g|mp4|mov|webm|tgs|json|pdf)$/i, '')
    .replace(/^[.\s]+/, '')
  if (stem.length * 3 > 220) {
    // Streaming discards a partial UTF-8 character at the cutoff.
    const bytes = new TextEncoder().encode(stem)
    stem = new TextDecoder().decode(bytes.subarray(0, 220), { stream: true })
  }
  stem = stem.replace(/[.\s]+$/, '')
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(stem) ? '_' + stem : stem
}

export function outputName(name, ext, fallback = 'sticker') {
  const stem = cleanStem(name) || cleanStem(fallback) || 'sticker'
  return stem + '.' + ext
}

// Remember the next suffix so a constant template still scales to large packs.
export function uniqueName(name, used) {
  const dot = name.lastIndexOf('.')
  const key = name.toLowerCase()
  let candidate = name
  let next = used.get(key) ?? 2
  while (used.has(candidate.toLowerCase())) {
    candidate = name.slice(0, dot) + ' (' + next++ + ')' + name.slice(dot)
  }
  used.set(candidate.toLowerCase(), 2)
  used.set(key, next)
  return candidate
}

export function buildExportNames(stickers, template, packName) {
  const pack = packName.replace(/\.zip$/i, '')
  const used = new Map()
  return stickers.map(({ name, ext }, index) => {
    const format = ext === 'webp' ? 'png' : ext
    const rendered = applyTemplate(template, { name, ext: format }, index, pack)
    return uniqueName(outputName(rendered, format, name), used)
  })
}
