export function canCopyPng() {
  return typeof navigator !== 'undefined' && !!navigator.clipboard?.write &&
    typeof ClipboardItem !== 'undefined' && (ClipboardItem.supports?.('image/png') ?? true)
}

// Keep the write inside the original click, even when conversion takes time.
export async function copyPng(blob, toPng) {
  const png = blob.type === 'image/png' ? Promise.resolve(blob) : toPng(blob)
  // Some browsers reject write() before reading the promised representation.
  png.catch(() => {})
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
}

export function shareableFile(item) {
  if (!item || !navigator.share || !navigator.canShare || typeof File === 'undefined') return null
  try {
    const name = item.exportName?.replace(/\.[^.]+$/, '.' + item.ext) || item.name
    const file = new File([item.blob], name, { type: item.blob.type })
    return navigator.canShare({ files: [file] }) ? file : null
  } catch { return null }
}
