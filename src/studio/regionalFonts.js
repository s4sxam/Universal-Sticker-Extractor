// Lazy-loads regional meme font CSS only when selected by the user
const loaders = {
  hi: () => Promise.all([
    import('@fontsource/rozha-one'),
    import('@fontsource/anek-devanagari/800.css'),
  ]),
  ta: () => import('@fontsource/anek-tamil/800.css'),
  bn: () => import('@fontsource/anek-bangla/800.css'),
  gu: () => import('@fontsource/anek-gujarati/800.css'),
  kn: () => import('@fontsource/anek-kannada/800.css'),
  ml: () => import('@fontsource/anek-malayalam/800.css'),
  pa: () => import('@fontsource/anek-gurmukhi/800.css'),
}

const loaded = new Set()

export const REGIONAL_FONT_OPTIONS = [
  { lang: 'hi', family: 'Rozha One', label: 'Hindi · Rozha One' },
  { lang: 'hi', family: 'Anek Devanagari', label: 'Hindi · Anek Devanagari' },
  { lang: 'ta', family: 'Anek Tamil', label: 'Tamil · Anek Tamil' },
  { lang: 'bn', family: 'Anek Bangla', label: 'Bengali · Anek Bangla' },
  { lang: 'gu', family: 'Anek Gujarati', label: 'Gujarati · Anek Gujarati' },
  { lang: 'kn', family: 'Anek Kannada', label: 'Kannada · Anek Kannada' },
  { lang: 'ml', family: 'Anek Malayalam', label: 'Malayalam · Anek Malayalam' },
  { lang: 'pa', family: 'Anek Gurmukhi', label: 'Punjabi · Anek Gurmukhi' },
]

export const REGIONAL_FONT_FAMILIES = REGIONAL_FONT_OPTIONS.map(o => o.family)

export function getRegionalLangForFamily(family) {
  return REGIONAL_FONT_OPTIONS.find(o => o.family === family)?.lang || null
}

export async function loadRegionalFont(lang) {
  const fn = loaders[lang]
  if (!fn || loaded.has(lang)) return
  loaded.add(lang)
  await fn()
  if (typeof document !== 'undefined') {
    await document.fonts?.ready
  }
}
