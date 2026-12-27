export const filterZero = {
  filterName: 'Normal',
  brightness: 0,
  contrast: 0,
  saturation: 0,
  hue: 0,
  sepia: 0,
  invert: 0,
  blur: 0,
  pixelate: 0,
  posterize: 0,
  vignette: 0,
  scanlines: false,
  tint: '#ff1f3d',
  tintOpacity: 0,
}

export const filterCategories = ['All', 'Chaos', 'Meme', 'Mood', 'Retro']

export const memeFilters = [
  { name: 'Normal', category: 'All', values: {} },
  { name: 'Clean Pop', category: 'All', values: { brightness: 8, contrast: 18, saturation: 28 } },
  { name: 'Crisp HD', category: 'All', values: { brightness: 5, contrast: 32, saturation: 12 } },

  { name: 'Deep Fried', category: 'Chaos', values: { brightness: 15, contrast: 140, saturation: 220, vignette: 45, posterize: 6 } },
  { name: 'Nuked', category: 'Chaos', values: { brightness: 25, contrast: 190, saturation: 250, hue: 14, vignette: 65, posterize: 4 } },
  { name: 'Cursed', category: 'Chaos', values: { brightness: -15, contrast: 120, saturation: -55, sepia: 35, vignette: 75 } },
  { name: 'Triggered', category: 'Chaos', values: { brightness: 10, contrast: 55, saturation: 80, tint: '#ff1f3d', tintOpacity: 0.34, vignette: 40 } },
  { name: 'Rage Red', category: 'Chaos', values: { brightness: 8, contrast: 85, saturation: 40, tint: '#e10025', tintOpacity: 0.48, vignette: 55 } },

  { name: 'Wasted', category: 'Meme', values: { brightness: -8, contrast: 35, saturation: -100, tint: '#7f1d1d', tintOpacity: 0.24, vignette: 70 } },
  { name: 'MLG Glow', category: 'Meme', values: { brightness: 12, contrast: 45, saturation: 140, hue: -25, vignette: 30 } },
  { name: '8-Bit Pixel', category: 'Meme', values: { brightness: 6, contrast: 25, saturation: 30, pixelate: 12 } },
  { name: 'Censored', category: 'Meme', values: { contrast: 10, pixelate: 24 } },
  { name: 'X-Ray', category: 'Meme', values: { brightness: 15, contrast: 65, saturation: -80, invert: 100, tint: '#38bdf8', tintOpacity: 0.25 } },
  { name: 'Negative', category: 'Meme', values: { contrast: 20, invert: 100 } },
  { name: 'Thermal', category: 'Meme', values: { brightness: 12, contrast: 75, saturation: 180, hue: 170, invert: 75, vignette: 30 } },

  { name: 'Sad Noir', category: 'Mood', values: { brightness: -10, contrast: 45, saturation: -100, vignette: 65 } },
  { name: 'Dramatic', category: 'Mood', values: { brightness: -12, contrast: 60, saturation: -35, vignette: 80 } },
  { name: 'Dreamy Soft', category: 'Mood', values: { brightness: 18, contrast: -12, saturation: 15, blur: 2, tint: '#f472b6', tintOpacity: 0.14 } },
  { name: 'Golden Hour', category: 'Mood', values: { brightness: 12, contrast: 18, saturation: 42, sepia: 28, tint: '#f59e0b', tintOpacity: 0.2 } },
  { name: 'Ice Cold', category: 'Mood', values: { brightness: 8, contrast: 22, saturation: -15, tint: '#38bdf8', tintOpacity: 0.3 } },

  { name: 'Vaporwave', category: 'Retro', values: { brightness: 8, contrast: 25, saturation: 75, hue: -35, tint: '#d946ef', tintOpacity: 0.28, scanlines: true } },
  { name: 'Synthwave', category: 'Retro', values: { brightness: -4, contrast: 45, saturation: 90, tint: '#7c3aed', tintOpacity: 0.34, scanlines: true, vignette: 40 } },
  { name: 'VHS Retro', category: 'Retro', values: { brightness: 4, contrast: 22, saturation: 20, sepia: 20, scanlines: true, vignette: 25 } },
  { name: 'Cyber Neon', category: 'Retro', values: { brightness: 10, contrast: 50, saturation: 120, hue: 145, tint: '#06b6d4', tintOpacity: 0.24 } },
  { name: 'Toxic Green', category: 'Retro', values: { brightness: 8, contrast: 55, saturation: 60, hue: 75, tint: '#22c55e', tintOpacity: 0.32, vignette: 35 } },
  { name: 'Night Vision', category: 'Retro', values: { brightness: 10, contrast: 55, saturation: -65, tint: '#16a34a', tintOpacity: 0.45, scanlines: true, vignette: 60 } },
  { name: 'Sepia 1999', category: 'Retro', values: { brightness: 4, contrast: 20, saturation: -20, sepia: 90, vignette: 35 } },
  { name: 'Vintage Film', category: 'Retro', values: { brightness: 6, contrast: 18, saturation: -18, sepia: 45, vignette: 30 } },
]

export function filterPatch(preset) {
  return { ...filterZero, ...preset.values, filterName: preset.name }
}
