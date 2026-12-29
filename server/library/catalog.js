import reviews from './approved.json' with { type: 'json' }
import { approvedProvider } from './policy.js'

export function safeUrl(value, domain) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.host === domain && !url.username && !url.password &&
      !url.hash && !url.search && url.href === value
  } catch { return false }
}

const CC_RE = /^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$|^CC0\b|^CC BY(?:-SA)?\s+\d(?:\.\d)?$|^Public domain$/i

// Imported metadata stays outside the application. Only explicitly reviewed records enter the release.
export function publish(item, now = Date.now()) {
  const { provider, nativeId, title, author, preview, sourceUrl, license, review, expiresAt } = item || {}
  if (!['freesound', 'imgflip', 'memegen', 'wikimedia'].includes(provider) || !approvedProvider(provider) ||
    !/^[a-zA-Z0-9_-]{1,54}$/.test(nativeId || '') || typeof title !== 'string' || !title.trim() || title.length > 150 ||
    typeof author !== 'string' || !author.trim() || author.length > 80 || typeof license !== 'string' || !license.trim() ||
    review?.status !== 'approved' || !review.proofRef?.trim() || !review.reviewer?.trim() ||
    !(Date.parse(review.reviewedAt) <= now && Date.parse(expiresAt) > now) || item.removed || item.revokedAt ||
    review.safe !== true || review.index !== true || review.preview !== true || review.rank !== true || review.shareLink !== true) return null

  const mediaType = provider === 'freesound'
    ? 'audio'
    : provider === 'wikimedia' && ['video', 'audio', 'image'].includes(item.mediaType)
      ? item.mediaType
      : 'image'
  const playable = mediaType !== 'image'

  if (provider === 'freesound') {
    if (!safeUrl(preview, 'cdn.freesound.org') || !safeUrl(sourceUrl, 'freesound.org') ||
      !new URL(preview).pathname.startsWith('/previews/') ||
      !new URL(preview).pathname.split('/').pop().startsWith(nativeId + '_') ||
      !new URL(sourceUrl).pathname.endsWith('/sounds/' + nativeId + '/') ||
      !/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/.test(license) ||
      !Number.isFinite(item.duration) || item.duration < 0.2 || item.duration > 8 || review.play !== true) return null
  } else if (provider === 'imgflip') {
    if (!safeUrl(preview, 'i.imgflip.com') || !safeUrl(sourceUrl, 'imgflip.com') ||
      !new URL(sourceUrl).pathname.startsWith('/memetemplate/' + nativeId)) return null
  } else if (provider === 'memegen') {
    if (!safeUrl(preview, 'api.memegen.link') || !safeUrl(sourceUrl, 'api.memegen.link') ||
      sourceUrl !== 'https://api.memegen.link/templates/' + nativeId) return null
    const pathname = new URL(preview).pathname
    const validBlank = new RegExp('^/images/' + nativeId + '(?:/|\\.(?:png|jpe?g|webp|gif)$)', 'i')
    if (!validBlank.test(pathname)) return null
  } else if (provider === 'wikimedia') {
    if (!safeUrl(preview, 'upload.wikimedia.org') || !safeUrl(sourceUrl, 'commons.wikimedia.org') ||
      !CC_RE.test(license.trim()) || (playable && review.play !== true)) return null
  }

  const id = provider + '-' + nativeId
  const canonicalId = /^[a-z0-9_-]{1,70}$/i.test(item.canonicalId || '') ? item.canonicalId : id
  const tags = Array.isArray(item.tags) ? item.tags.filter(x => typeof x === 'string' && x.length <= 36).slice(0, 8) : []
  return {
    id,
    canonicalId,
    provider,
    title,
    creatorId: provider + '-' + author,
    source: provider + ' · ' + author,
    license,
    tags,
    category: item.category || tags[0] || (provider === 'imgflip' || provider === 'memegen' ? 'templates' : 'reaction'),
    language: item.language || 'und',
    region: item.region || 'global',
    mood: item.mood,
    state: 'approved',
    visibility: 'public',
    sourceOnly: true,
    postUrl: sourceUrl,
    expiresAt,
    permissions: { index: true, preview: true, rank: true, play: playable, shareLink: true, saveReference: false, download: false, remix: false, cache: false },
    ...(mediaType === 'audio' ? { audioUrl: preview, duration: item.duration, mediaType: 'audio' }
      : mediaType === 'video' ? { videoUrl: preview, imageUrl: item.poster || preview, duration: item.duration, mediaType: 'video' }
        : { imageUrl: preview, mediaType: 'image' }),
  }
}

export function reviewedCatalog(records) {
  const rows = [], seen = new Set()
  const removed = new Set(records.filter(x => x?.removed || x?.revokedAt).map(x => x.provider + '-' + x.nativeId))
  for (const record of records) {
    try {
      const row = publish(record)
      if (row && !removed.has(row.id) && !seen.has(row.id)) { seen.add(row.id); rows.push(row) }
    } catch { /* Fail closed on malformed review data. */ }
  }
  return rows
}

export const catalog = [...reviewedCatalog(reviews)]
