export const siteName = 'Universal Sticker Extractor'
export const origin = 'https://telegram-sticker-extractor.vercel.app'
export const repository = 'https://github.com/s4sxam/universal-sticker-extractor'
export const exportPath = '/how-to-export-telegram-stickers'
export const instagramPath = '/telegram-stickers-to-instagram'
export const creativeRoutes = { '/studio': 'studio', '/story': 'story', '/templates': 'templates', '/my-stickers': 'library' }

export function getOrigin() {
  if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
    return window.location.origin
  }
  const envUrl = typeof process !== 'undefined' && process.env?.APP_URL
  return envUrl ? String(envUrl).replace(/\/+$/, '') : origin
}

export const pages = {
  '/studio': {
    title: 'Sticker Studio | ' + siteName,
    description: 'Create custom stickers and memes with photos, cutouts, text, and drawings right in your browser, then export or share online.',
  },
  '/story': {
    title: 'Story Composer | ' + siteName,
    description: 'Arrange stickers, photos, and bold captions on a 1080×1920 vertical canvas ready for Instagram Stories and WhatsApp Status.',
  },
  '/templates': {
    title: 'Meme Maker | ' + siteName,
    description: 'Pick from 16 meme layouts and 6 topics, upload panel photos, edit captions, and turn your memes into shareable PNG stickers.',
  },
  '/my-stickers': {
    title: 'My Stickers & Backups | ' + siteName,
    description: 'Reopen saved sticker designs, organize local browser projects, and export or restore portable ZIP backups anytime for free.',
  },
  '/': {
    title: siteName + ' – Extract, Edit & Share',
    description: 'Extract Telegram sticker ZIPs locally, preview animated TGS & WebP, customize memes in Studio, and share stickers online for free.',
  },
  [exportPath]: {
    title: 'Export Telegram Stickers | ' + siteName,
    description: 'Step-by-step guide to export Telegram sticker packs as a ZIP file on Windows, Mac, Android, or iPhone in just a few clicks.',
  },
  [instagramPath]: {
    title: 'Telegram to Instagram Stickers | ' + siteName,
    description: 'Convert any Telegram sticker to a crisp transparent PNG, save it to your phone gallery, and add it to Instagram Stories.',
  },
  '/faq': {
    title: 'FAQ & Supported Formats | ' + siteName,
    description: 'Get answers about Telegram ZIP extraction, WebP to PNG conversion, animated TGS support, Sticker Studio, and browser privacy.',
  },
  '/privacy': {
    title: 'Privacy Policy | ' + siteName,
    description: 'Learn how Universal Sticker Extractor processes sticker ZIPs locally in your browser and keeps your private files on your device.',
  },
  '/terms': {
    title: 'Terms of Use | ' + siteName,
    description: 'Read the terms for using Universal Sticker Extractor, including sticker ownership, community uploads, and permitted downloads.',
  },
  '/about': {
    title: 'About Us | ' + siteName,
    description: 'Discover how Universal Sticker Extractor helps creators preview, convert, design, and share Telegram stickers and memes privately.',
  },
  '/contact': {
    title: 'Contact & Support | ' + siteName,
    description: 'Need help with a sticker ZIP, Sticker Studio, or shared stickers? Reach support or report an issue on GitHub anytime.',
  },
  '/shared': {
    title: 'Community & Popular Memes | ' + siteName,
    description: 'Browse trending memes, follow top creators, customize your @username and avatar, and download or remix community stickers.',
  },
  '/share': {
    title: 'Shared Sticker | ' + siteName,
    description: 'Preview, download as PNG or WebP, copy a shareable link, or open and remix this sticker directly inside Sticker Studio.',
  },
  '/creator': {
    title: 'Creator Profile | ' + siteName,
    description: 'Explore a creator portfolio of memes and sticker packs, follow their new drops, and remix or download their creations.',
  },
  '/404': {
    title: 'Page Not Found | ' + siteName,
    description: 'That page could not be found. Return to Universal Sticker Extractor to extract, edit, or share stickers.',
  },
}

export function pageKey(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path.startsWith('/share/')) return '/share'
  if (path.startsWith('/creator/')) return '/creator'
  return Object.hasOwn(pages, path) ? path : '/404'
}
