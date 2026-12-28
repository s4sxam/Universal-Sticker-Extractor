import { feedKey, firstPage, readFeed, networkPlan } from './services/feedLoader.js'
import { loadMemePrefs } from './services/regionMix.js'
import { loadTasteProfile } from './services/tasteProfile.js'
import { LANGUAGES, MOODS, parseLocale } from './data/library.js'

// Give a direct link its actual first poster and caption while the UI loads.
// Keep this outside the React root and never create a second video player.
function showPoster(item, poster) {
  const root = document.getElementById('root')
  if (!root || !document.body || root.querySelector('.shared-page')) return
  const target = location.href
  const box = document.createElement('div')
  box.id = 'clip-start'
  box.setAttribute('role', 'status')
  const label = document.createElement('span')
  label.textContent = 'Loading clips…'
  const caption = document.createElement('strong')
  caption.textContent = item.title
  caption.lang = item.language || ''
  caption.dir = 'auto'
  poster.alt = ''
  poster.addEventListener('error', () => poster.remove(), { once: true })
  box.append(poster, label, caption)
  document.body.append(box)
  const observer = new MutationObserver(() => {
    if (location.href === target && !root.querySelector('.shared-page') && root.querySelector('.route-loading'))
      return
    box.remove()
    observer.disconnect()
  })
  observer.observe(root, { childList: true, subtree: true })
}

// Loaded only on a direct visit to /shared, independently of the main UI bundle.
async function start() {
  const href = location.href
  const p = new URLSearchParams(location.search)
  const tab = p.get('tab') || 'memes'
  if (!['memes', 'sfx'].includes(tab) || document.querySelector('.library-filters')) return
  let category = p.get('category') || 'all'
  let media = ['image', 'video'].includes(p.get('media')) ? p.get('media') : 'mixed'
  if (['images', 'videos'].includes(category)) {
    media = category.slice(0, -1)
    category = 'all'
  }
  if (tab === 'sfx') media = 'audio'
  const raw = p.get('language') || p.get('lang')
  const language = ['in', 'global'].includes(raw) ? raw : parseLocale(raw, LANGUAGES)
  const key = feedKey({
    media,
    category,
    language,
    mood: parseLocale(p.get('mood'), MOODS),
    query: tab === 'sfx' ? '' : p.get('q') || '',
    prefs: loadMemePrefs(),
  })
  const page = readFeed(key) || (await firstPage(key))
  if (media === 'audio' || href !== location.href || document.hidden || document.querySelector('.library-filters'))
    return
  const hidden = new Set(loadTasteProfile().hiddenIds)
  const count = Math.min(networkPlan().posters, media === 'video' ? 1 : innerWidth < 760 ? 2 : 4)
  for (const item of page.items.filter((i) => !hidden.has(i.id)).slice(0, count)) {
    if (item.sensitive) continue
    const url = item.previewProxyUrl || item.imageUrl
    if (!url) continue
    const poster = new Image()
    poster.referrerPolicy = 'no-referrer'
    poster.fetchPriority = media === 'video' ? 'high' : 'low'
    if (media === 'video') {
      showPoster(item, poster)
      // Warm only the active file host. No speculative video bytes.
      if (
        !item.embed &&
        item.videoUrl?.startsWith('https://') &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches &&
        !/^(slow-2g|2g)$/.test(navigator.connection?.effectiveType)
      ) {
        const link = document.createElement('link')
        link.rel = 'preconnect'
        link.href = new URL(item.videoUrl).origin
        document.head.append(link)
      }
    }
    poster.src = url
  }
}
start().catch(() => {
  /* The mounted feed handles offline fallback and retry. */
})
