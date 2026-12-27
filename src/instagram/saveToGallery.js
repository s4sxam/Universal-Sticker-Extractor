export function chunk(files, size = 10) {
  if (!Number.isSafeInteger(size) || size < 1) throw new RangeError('Choose a positive batch size.')
  return Array.from({ length: Math.ceil(files.length / size) }, (_, i) =>
    files.slice(i * size, (i + 1) * size))
}

// Files must already be prepared so the share sheet opens in the click gesture.
export function shareBatch(files) {
  return navigator.share({ files, title: 'Stickers' })
}
