export function fixture(count = 80, overrides = {}) {
  return Array.from({ length: count }, (_, i) => ({
    id: 'clip-' + i, canonicalId: 'c-' + i, familyId: 'family-' + (i % 9),
    creatorId: 'creator-' + (i % 12), region: 'in', language: 'bn',
    mediaType: 'video', title: 'Clip ' + i, tags: [i % 2 ? 'exam' : 'cricket'],
    videoUrl: 'https://example.test/' + i + '.mp4', duration: 8,
    publishedAt: '2026-12-01T00:00:00Z', state: 'approved', visibility: 'public',
    provider: 'fixture', permissions: { index:true, rank:true, preview:true, play:true },
    ...overrides
  }))
}

export function edgeCases() {
  const rows = fixture(27)
  return [...rows, { ...rows[0], id:'duplicate' }, { ...rows[0], id:'gone', canonicalId:'removed', state:'removed' },
    { ...rows[0], id:'other', canonicalId:'other', language:'mr' }]
}
