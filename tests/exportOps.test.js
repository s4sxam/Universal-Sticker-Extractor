import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareExport } from '../src/services/exportOps.js'
import { MAX_BYTES } from '../src/services/limits.js'

const items = [
  { name: 'x.webp', size: 0, blob: new Blob() },
  { name: 'y.png', exportName: 'X.png', size: 1, blob: new Blob() },
]
const output = async () => new Blob(['a'], { type: 'image/png' })

test('converted files keep rename stems, new extensions and unique output names', async () => {
  const calls = []
  const result = await prepareExport(items, { type: 'image/png', progress: (...args) => calls.push(args) }, output)
  assert.deepEqual(result.files.map(file => file.name), ['x.png', 'X (2).png'])
  assert.equal(result.larger, 1)
  assert.equal(result.bytes, 2)
  assert.deepEqual(calls, [[0, 2], [1, 2], [2, 2]])
  const ig = await prepareExport(items, { instagram: true }, output)
  assert.deepEqual(ig.files.map(file => file.name), ['01_x.png', '02_X.png'])
})

test('conversion stops on cancellation or over-budget results', async () => {
  const controller = new AbortController()
  await assert.rejects(prepareExport(items, { signal: controller.signal }, () => {
    controller.abort()
    return output()
  }), { name: 'AbortError' })
  await assert.rejects(prepareExport(items, {}, () => ({ size: MAX_BYTES + 1 })), /256 MB/)
})
