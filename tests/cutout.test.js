import test from 'node:test'
import assert from 'node:assert/strict'
import { colorCutout } from '../src/services/bgRemoval.js'

test('plain background removal keeps enclosed details and respects the original pixels', () => {
  const data = new Uint8ClampedArray(100).fill(255)
  for (const p of [6, 7, 8, 11, 13, 16, 17, 18]) data[p * 4] = 0
  const copy = data.slice()
  const result = colorCutout(data, 5, 5)
  assert.equal(result.filter(v => v).length, 9)
  assert.equal(result[12], 255)
  assert.equal(result[20], 0)
  assert.deepEqual(data, copy)
})
