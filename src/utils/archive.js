import { MAX_BYTES } from '../services/limits.js'
import { outputName, uniqueName } from '../services/renameOps.js'

const MIME = {
  png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webm: 'video/webm', mp4: 'video/mp4', mov: 'video/quicktime',
  tgs: 'application/x-tgsticker',
}
const BATCH_SIZE = 6
const sortNames = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

class ArchiveError extends Error {}

function checkCancelled(signal) {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`
}

export function revokeStickers(stickers) {
  for (const sticker of stickers) URL.revokeObjectURL(sticker.url)
}

function listMedia(zip) {
  const entries = []
  zip.forEach((path, entry) => {
    const parts = path.split(/[\\/]/)
    if (entry.dir || parts.some(part => part.startsWith('.') || part === '__MACOSX')) return
    const name = parts.at(-1).normalize().replace(/[<>:"|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_')
    // Telegram desktop exports include thumbnails alongside the original media.
    if (/\.(tgs|webp|png|gif|mp4|mov|webm)_thumb\.jpe?g$/i.test(name)) return
    const ext = name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase()
    if (Object.hasOwn(MIME, ext)) entries.push({ entry, name, ext })
  })
  entries.sort((a, b) => sortNames.compare(a.name, b.name))
  return entries
}

// JSZip's global checkCRC32 would eagerly inflate every file, even non-media.
// Instead verify each media stream in one pass while enforcing the byte budget.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value
})

// JSZip streams can be paused at a chunk boundary on cancellation or overrun.
async function collectStream(stream, mime, signal, onChunk) {
  checkCancelled(signal)
  const chunks = []
  await new Promise((resolve, reject) => {
    stream.on('data', chunk => {
      try {
        checkCancelled(signal)
        onChunk?.(chunk)
        chunks.push(chunk)
      } catch (error) {
        stream.pause()
        reject(error)
      }
    })
    stream.on('error', reject)
    stream.on('end', resolve)
    stream.resume()
  })
  checkCancelled(signal)
  return new Blob(chunks, { type: mime })
}

async function readBlob(entry, mime, budget, signal) {
  let crc = -1
  const blob = await collectStream(entry.internalStream('uint8array'), mime, signal, chunk => {
    budget.remaining -= chunk.byteLength
    if (budget.remaining < 0) throw new ArchiveError('This pack expands beyond 256 MB. Try a smaller ZIP.')
    for (let i = 0; i < chunk.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ chunk[i]) & 255]
  })
  const expected = entry._data?.crc32
  if (typeof expected === 'number' && ~crc !== (expected | 0)) throw new Error('CRC mismatch')
  return blob
}

export async function extractZip(file, onProgress = () => {}, signal) {
  checkCancelled(signal)
  if (!/\.zip$/i.test(file?.name)) throw new ArchiveError('That file isn’t a ZIP. Choose a .zip file.')
  if (file.size > MAX_BYTES) throw new ArchiveError('Choose a ZIP of 256 MB or less.')
  const stickers = []
  try {
    const { default: JSZip } = await import('jszip')
    const input = await file.arrayBuffer()
    checkCancelled(signal)
    const zip = await JSZip.loadAsync(input)
    checkCancelled(signal)
    const entries = listMedia(zip)
    if (!entries.length) {
      throw new ArchiveError('No stickers found. Choose a ZIP with images, videos or animated .tgs stickers.')
    }
    const budget = { remaining: MAX_BYTES }
    const names = new Map()
    onProgress(0, entries.length)
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      checkCancelled(signal)
      const batch = entries.slice(i, i + BATCH_SIZE)
      const blobs = await Promise.all(batch.map(({ entry, ext }) => readBlob(entry, MIME[ext], budget, signal)))
      batch.forEach(({ name, ext }, index) => {
        const blob = blobs[index]
        stickers.push({
          id: 's' + (i + index), name: uniqueName(name, names), ext, type: ext === 'tgs' ? 'tgs' : blob.type.split('/')[0],
          blob, size: blob.size, url: URL.createObjectURL(blob),
        })
      })
      onProgress(stickers.length, entries.length)
    }
    checkCancelled(signal)
    return { stickers, name: file.name }
  } catch (error) {
    revokeStickers(stickers)
    checkCancelled(signal)
    if (error instanceof ArchiveError) throw error
    throw new ArchiveError('We couldn’t read this ZIP. Try exporting again.', { cause: error })
  }
}

async function pngFromWebp(sticker) {
  const canvas = document.createElement('canvas')
  const image = new Image()
  try {
    image.src = sticker.url
    await image.decode()
    if (image.naturalWidth * image.naturalHeight * 4 > MAX_BYTES) throw new Error('Image too large')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    canvas.getContext('2d').drawImage(image, 0, 0)
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!png) throw new Error('PNG encoding failed')
    return png
  } catch (error) {
    throw new ArchiveError(`Couldn’t convert ${sticker.name} to PNG. Try another sticker.`, { cause: error })
  } finally {
    canvas.width = canvas.height = 0
  }
}

async function prepare(sticker) {
  const webp = sticker.ext === 'webp'
  const name = sticker.exportName == null
    ? sticker.name.replace(/\.webp$/i, '.png')
    : outputName(sticker.exportName, webp ? 'png' : sticker.ext, sticker.name)
  return { name, blob: webp ? await pngFromWebp(sticker) : sticker.blob }
}

function preparedFile(file) {
  const blob = file.blob ?? file
  const ext = blob.type === 'application/json' ? 'json' : Object.keys(MIME).find(key => MIME[key] === blob.type)
  if (!ext) throw new ArchiveError('Unsupported file format. Choose another format.')
  return { name: outputName(file.name, ext), blob }
}

function save(blob, name) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  try {
    link.href = url
    link.download = name
    document.body.append(link)
    link.click()
    return name
  } finally {
    link.remove()
    // The browser may still be resolving the URL when click() returns.
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}

function checkSize(bytes) {
  if (bytes > MAX_BYTES) throw new ArchiveError('The converted files exceed 256 MB. Download a smaller selection.')
}

async function downloadFiles(files, prepareFile, zipOutput, onProgress, signal) {
  checkCancelled(signal)
  if (!files.length) throw new ArchiveError('Select at least one sticker.')
  if (!zipOutput && files.length > 1) throw new ArchiveError('Choose a ZIP to download multiple stickers.')
  try {
    if (!zipOutput) {
      onProgress?.(0, 1)
      checkCancelled(signal)
      const { name, blob } = await prepareFile(files[0])
      checkCancelled(signal)
      checkSize(blob.size)
      const filename = save(blob, name)
      onProgress?.(1, 1)
      return filename
    }
    const { default: JSZip } = await import('jszip')
    const zip = new JSZip()
    const names = new Map()
    let bytes = 0
    // Process one canvas at a time. WebP files can grow substantially as PNGs.
    for (const [index, file] of files.entries()) {
      onProgress?.(index, files.length)
      checkCancelled(signal)
      const { blob, name } = await prepareFile(file)
      checkCancelled(signal)
      bytes += blob.size
      checkSize(bytes)
      zip.file(uniqueName(name, names), await blob.arrayBuffer())
    }
    const stream = zip.generateInternalStream({ type: 'uint8array', streamFiles: true })
    const bundle = await collectStream(stream, 'application/zip', signal)
    const filename = save(bundle, 'universal-stickers.zip')
    onProgress?.(files.length, files.length)
    return filename
  } catch (error) {
    checkCancelled(signal)
    if (error instanceof ArchiveError) throw error
    if (!zipOutput) throw new ArchiveError('Couldn’t save this file. Try another sticker.', { cause: error })
    throw new ArchiveError('Couldn’t prepare this ZIP. Try a smaller selection.', { cause: error })
  }
}

export function downloadSticker(sticker, signal) {
  return downloadFiles([sticker], prepare, false, undefined, signal)
}

export function downloadZip(stickers, onProgress, signal) {
  return downloadFiles(stickers, prepare, true, onProgress, signal)
}

export function downloadPrepared(files, { zip = files.length > 1, onProgress, signal } = {}) {
  return downloadFiles(files, preparedFile, zip, onProgress, signal)
}
