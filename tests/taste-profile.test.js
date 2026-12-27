import test from 'node:test'
import assert from 'node:assert/strict'
import { updateTasteProfile, addHiddenMemeId, scoreMemeCandidate, mmrRerank } from '../src/services/tasteProfile.js'

test('updateTasteProfile applies exponential time decay and clamps weights', () => {
  const start = 1_700_000_000_000
  let p = updateTasteProfile({ weights: {}, hiddenIds: [], updatedAt: start }, ['coding'], 18, start)
  assert.equal(p.weights.coding, 18)

  // Clamping max to 20
  p = updateTasteProfile(p, ['coding'], 10, start)
  assert.equal(p.weights.coding, 20)

  // 14 days later should halve to ~10
  const fourteenDays = start + 14 * 86_400_000
  p = updateTasteProfile(p, [], 0, fourteenDays)
  assert.ok(Math.abs(p.weights.coding - 10) < 0.05)

  // Dismissing tracks hidden ID
  p = addHiddenMemeId(p, 'bad_meme_1', fourteenDays)
  assert.ok(p.hiddenIds.includes('bad_meme_1'))
})

test('mmrRerank diversifies duplicate template families', () => {
  const items = [
    { id: '1', templateId: 'famA', tags: ['a'], width: 600, height: 600, likes: 1000, region: 'global', language: 'en' },
    { id: '2', templateId: 'famA', tags: ['a'], width: 600, height: 600, likes: 990, region: 'global', language: 'en' },
    { id: '3', templateId: 'famB', tags: ['b'], width: 600, height: 600, likes: 950, region: 'global', language: 'en' },
  ].map(m => ({ ...m, _score: scoreMemeCandidate(m, {}) }))

  const ranked = mmrRerank(items, 0.78)
  assert.equal(ranked[0].templateId, 'famA')
  assert.equal(ranked[1].templateId, 'famB')
})
