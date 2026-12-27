import test from 'node:test'
import assert from 'node:assert/strict'
import { hammingDistance, hashFromPixels9x8, dedupeByDHash } from '../src/services/dhash.js'

test('hammingDistance and dedupeByDHash collapse near-duplicates keeping highest resolution', () => {
  assert.equal(hammingDistance('0000000000000000', '0000000000000000'), 0)
  assert.equal(hammingDistance('0000000000000000', '000000000000000f'), 4)

  const items = [
    { id: 'low', dHash: '8f3c2e9012a4b610', width: 320, height: 320 },
    { id: 'hd', dHash: '8f3c2e9012a4b611', width: 1024, height: 1024 },
    { id: 'other', dHash: '0011223344556677', width: 600, height: 600 },
  ]
  const out = dedupeByDHash(items, 6)
  assert.equal(out.length, 2)
  assert.equal(out[0].id, 'hd')
  assert.equal(out[1].id, 'other')

  const luma = new Float32Array(72)
  for (let i = 0; i < 72; i++) luma[i] = i % 9
  const hash = hashFromPixels9x8(luma)
  assert.equal(hash.length, 16)
})
