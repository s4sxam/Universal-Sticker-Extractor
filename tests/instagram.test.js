import assert from 'node:assert/strict'
import test from 'node:test'
import { chunk, shareBatch } from '../src/instagram/saveToGallery.js'
import { instagramName } from '../src/instagram/toInstagramPng.js'

test('gallery names preserve internal dots and sort numerically for large packs', () => {
  assert.equal(instagramName('cat.face.WEBP', 0, 3), '01_cat.face.png')
  assert.equal(instagramName('wave.mov', 9, 100), '010_wave.png')
  assert.equal(instagramName('sticker', 99, 100), '100_sticker.png')
})

test('gallery batches preserve order, reject invalid sizes and support an empty selection', () => {
  assert.deepEqual(chunk([]), [])
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
  assert.deepEqual(chunk(Array(21)).map(batch => batch.length), [10, 10, 1])
  assert.throws(() => chunk([1], 0), RangeError)
})

test('sharing happens synchronously from the gesture and forwards user cancellation', async t => {
  const files = [new File(['image'], '01_wave.png', { type: 'image/png' })]
  let request
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      share(data) {
        request = data
        return Promise.reject(new DOMException('Cancelled', 'AbortError'))
      },
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else delete globalThis.navigator
  })
  const promise = shareBatch(files)
  assert.deepEqual(request, { files, title: 'Stickers' })
  await assert.rejects(promise, { name: 'AbortError' })
})
