// Static export targets for the local comparison, independent of any upload service.
export const PRESETS = {
  original: { label: 'Original' },
  instagram: { label: 'Instagram', type: 'image/png', maxSide: 1024, enlarge: false },
  whatsapp: {
    label: 'WhatsApp', type: 'image/webp', width: 512, height: 512, maxBytes: 100_000, fit: 'contain',
  },
  tray: {
    label: 'WhatsApp tray icon', type: 'image/png', width: 96, height: 96, maxBytes: 50_000, fit: 'contain', fixed: true,
  },
  discordEmoji: {
    label: 'Discord emoji', type: 'image/png', width: 128, height: 128, maxBytes: 256_000, fit: 'contain',
  },
  discordSticker: {
    label: 'Discord sticker', type: 'image/png', width: 320, height: 320, maxBytes: 512_000, fit: 'contain', fixed: true,
  },
  signal: {
    label: 'Signal', type: 'image/webp', width: 512, height: 512, maxBytes: 100 * 1024, fit: 'contain',
  },
}

export function presetSummary(target) {
  const type = target.type.split('/')[1].toUpperCase()
  const size = target.maxSide ? 'Up to ' + target.maxSide + ' px' : target.width + ' × ' + target.height + ' px'
  const budget = target.maxBytes === 102400 ? '100 KiB' : target.maxBytes / 1000 + ' KB'
  return size + ' · ' + type + (target.maxBytes ? ' · ' + budget : '')
}
