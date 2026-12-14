import { fitBox, withFrame } from './imageOps.js'
import { MAX_BYTES } from './limits.js'

export function sheetLayout(count, columns) {
  if (!Number.isInteger(count) || count < 1 || !Number.isInteger(columns) || columns < 3 || columns > 8) {
    throw new Error('Choose at least one sticker and 3 to 8 columns.')
  }
  const cell = Math.floor(1440 / columns)
  const rows = Math.ceil(count / columns)
  const perPage = Math.floor(4096 / cell) * columns
  return { width: cell * columns, cell, rows, perPage, pages: Math.ceil(count / perPage) }
}

export async function createSheets(items, { columns, names, background, pdf, signal, progress }) {
  const { width, cell, pages, perPage } = sheetLayout(items.length, columns)
  const files = []
  let documentPdf, bytes = 0, missed = 0
  const Pdf = pdf && (await import('jspdf')).jsPDF
  const font = '600 ' + Math.round(cell * 0.075) + 'px "DM Sans Variable", "Noto Sans Devanagari Variable", sans-serif'
  if (names) await document.fonts?.load(font)
  const canvas = document.createElement('canvas')
  try {
    for (let page = 0; page < pages; page++) {
      signal.throwIfAborted()
      const start = page * perPage
      const group = items.slice(start, start + perPage)
      canvas.width = width
      canvas.height = Math.ceil(group.length / columns) * cell
      const ctx = canvas.getContext('2d')
      if (background !== 'transparent' || pdf) {
        ctx.fillStyle = background === 'dark' ? '#19191e' : '#ffffff'
        ctx.fillRect(0, 0, width, canvas.height)
      }
      ctx.fillStyle = background === 'dark' ? '#ffffff' : '#1d1d21'
      ctx.font = font
      ctx.textAlign = 'center'
      for (const [index, item] of group.entries()) {
        signal.throwIfAborted()
        const x = index % columns * cell
        const y = Math.floor(index / columns) * cell
        const inner = cell * (names ? 0.72 : 0.84)
        try {
          await withFrame(item.blob, signal, (image, w, h) => {
            const box = fitBox(w, h, inner, inner)
            ctx.drawImage(image, x + (cell - inner) / 2 + box.x, y + cell * 0.08 + box.y, box.w, box.h)
          })
        } catch {
          signal.throwIfAborted()
          missed++
          ctx.fillText('Preview unavailable', x + cell / 2, y + cell * .45, cell * .9)
        }
        if (names) ctx.fillText(item.exportName ?? item.name, x + cell / 2, y + cell * .92, cell * .9)
        progress(start + index + 1)
      }
      const type = pdf ? 'image/jpeg' : 'image/png'
      const blob = await new Promise(resolve => canvas.toBlob(resolve, type, 0.95))
      if (!blob || (bytes += blob.size) > MAX_BYTES) throw new Error('This sheet is too large. Choose fewer stickers.')
      if (pdf) {
        const orientation = width >= canvas.height ? 'landscape' : 'portrait'
        const format = [width, canvas.height]
        if (!documentPdf) documentPdf = new Pdf({ orientation, unit: 'px', format, hotfixes: ['px_scaling'] })
        else documentPdf.addPage(format, orientation)
        documentPdf.addImage(new Uint8Array(await blob.arrayBuffer()), 'JPEG', 0, 0, width, canvas.height)
      } else {
        files.push({ blob, name: 'stickers-' + String(page + 1).padStart(3, '0') + '.png' })
      }
    }
    signal.throwIfAborted()
    if (pdf) files.push({ name: 'stickers.pdf', blob: documentPdf.output('blob') })
    return { files, missed }
  } finally {
    canvas.width = canvas.height = 0
  }
}

export function saveFile(blob, name) {
  if (blob.size > MAX_BYTES) throw new Error('This file exceeds 256 MB. Try a smaller export.')
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(blob)
  try {
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
}
