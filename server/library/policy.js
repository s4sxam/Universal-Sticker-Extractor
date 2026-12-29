// Being in the old metadata dump is not proof of a distribution grant.
export const registry = Object.freeze({
  original: { mode: 'disabled', reviewed: false, basis: 'Removed AI-generated starter pack' },
  sticker: { mode: 'rankable', reviewed: true, basis: 'Per-post approval required' },
  ...Object.fromEntries(['freesound', 'imgflip', 'memegen', 'wikimedia'].map(id => [id, {
    mode: 'rankable',
    get reviewed() {
      return process.env.LIBRARY_NETWORK === 'on' &&
        (process.env.FEED_APPROVED_PROVIDERS || '').split(',').map(s => s.trim()).includes(id)
    },
  }])),
  klipy: { mode: 'provider_grid', reviewed: false },
  giphy: { mode: 'provider_grid', reviewed: false },
  youtube: { mode: 'embed', reviewed: false },
  vimeo: { mode: 'embed', reviewed: false },
})

export function approvedProvider(id, sources = registry) {
  const source = Object.hasOwn(sources, id) && sources[id]
  if (!source?.reviewed || source.mode !== 'rankable') return false
  const list = key => (process.env[key] || '').split(',').map(s => s.trim())
  if (list('FEED_DISABLED_PROVIDERS').includes(id)) return false
  return ['sticker'].includes(id) || sources !== registry || list('FEED_APPROVED_PROVIDERS').includes(id)
}

export function permitted(item, action, now = Date.now(), sources = registry) {
  if (!item?.id || !item.canonicalId || !approvedProvider(item.provider, sources)) return false
  if (item.state !== 'approved' || item.visibility !== 'public' || item.sensitive || item.revokedAt || item.unavailable) return false
  if (item.expiresAt != null && !(Date.parse(item.expiresAt) > now)) return false
  if (item.sourceOnly && ['download', 'remix', 'cache'].includes(action)) return false
  return item.permissions?.[action] === true
}

export function eligible(item, now = Date.now(), sources = registry) {
  if (!['image', 'video', 'audio'].includes(item.mediaType) || item.embed) return false
  const required = ['index', 'rank', 'preview']
  if (item.mediaType !== 'image') required.push('play')
  return required.every(op => permitted(item, op, now, sources)) &&
    Boolean(item[item.mediaType + 'Url'] || (item.provider === 'sticker' && item.postId))
}

// Legacy absolute URL proxies cannot establish a grant by host alone.
// No third-party binary delivery has been cleared for this release.
export function allowLegacyFile() { return false }
