import test from 'node:test'
import assert from 'node:assert/strict'
import { computeRegionWeights, interleaveByRegion } from '../src/services/regionMix.js'

test('interleaveByRegion hits target ratio, prevents long streaks, and spills over cleanly', () => {
  const buckets = {
    'in-hi': Array.from({ length: 20 }, (_, i) => ({ id: `hi-${i}`, bucket: 'in-hi' })),
    'in-ta': Array.from({ length: 3 }, (_, i) => ({ id: `ta-${i}`, bucket: 'in-ta' })),
    global: Array.from({ length: 20 }, (_, i) => ({ id: `gl-${i}`, bucket: 'global' })),
  }
  const weights = computeRegionWeights({
    regions: ['in', 'global'],
    languages: ['hi', 'ta', 'en'],
    includeInternational: true,
    intlRatio: 0.35,
  })
  const page = interleaveByRegion(buckets, weights, 20, 2)
  assert.equal(page.length, 20)

  // Should contain all 3 Tamil memes and mix Hindi + Global
  assert.equal(page.filter(x => x.bucket === 'in-ta').length, 3)
  assert.ok(page.filter(x => x.bucket === 'global').length >= 6)
  assert.ok(page.filter(x => x.bucket === 'in-hi').length >= 8)

  // Verify no run exceeds maxRun = 2 while multiple buckets remain active
  let maxSeenRun = 1
  let curRun = 1
  for (let i = 1; i < 12; i++) {
    curRun = page[i].bucket === page[i - 1].bucket ? curRun + 1 : 1
    maxSeenRun = Math.max(maxSeenRun, curRun)
  }
  assert.ok(maxSeenRun <= 2, `Expected max run <= 2, got ${maxSeenRun}`)
})
