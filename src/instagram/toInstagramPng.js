import { convertImage } from '../services/imageOps.js'

export function instagramName(name, index, total) {
  const prefix = String(index + 1).padStart(Math.max(2, String(total).length), '0')
  return `${prefix}_${name.replace(/\.[^.]+$/, '')}.png`
}

export function toInstagramPng(blob, options = {}) {
  const { size = 1024, padding = 8, outline = 0, color, signal, onNotice } = options
  return convertImage(blob, {
    type: 'image/png', trim: true, margin: 0, enlarge: false,
    maxSize: size === 'original' ? 0 : size, padding, outline, color, signal, onNotice,
  })
}
