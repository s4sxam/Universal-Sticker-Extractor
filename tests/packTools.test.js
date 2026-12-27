import test from 'node:test'
import assert from 'node:assert/strict'
import { duplicateGroups, findDuplicates } from '../src/services/hashOps.js'
import { sheetLayout } from '../src/services/sheetOps.js'
import { shareableFile } from '../src/services/shareOps.js'

test('exact duplicates are grouped in original order even with different names', async () => {
  const items = ['one', 'two', 'one', 'one'].map((data, id) => ({ id, blob: new Blob([data]) }))
  const controller = new AbortController()
  const counts = []
  assert.deepEqual(await findDuplicates(items, controller.signal, n => counts.push(n)), [[0, 2, 3]])
  assert.deepEqual(counts, [4])
  assert.deepEqual(duplicateGroups([{ id: 'a' }, { id: 'b' }]), [])
  controller.abort()
  await assert.rejects(findDuplicates(items, controller.signal), { name: 'AbortError' })
})

test('contact sheets split without clipping partial rows or exceeding 4096px', () => {
  for (let cols = 3; cols <= 8; cols++) {
    const layout = sheetLayout(500, cols)
    assert.equal(layout.rows, Math.ceil(500 / cols))
    assert.ok(layout.cell * layout.perPage / cols <= 4096)
    assert.equal(layout.pages, Math.ceil(500 / layout.perPage))
    assert.equal(layout.perPage % cols, 0)
  }
  assert.throws(() => sheetLayout(0, 3))
  assert.throws(() => sheetLayout(2, 10))
})

test('unsupported share is hidden and original format is preserved', t => {
  assert.equal(shareableFile(null), null)
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { value: { share() {}, canShare: () => true }, configurable: true })
  t.after(() => Object.defineProperty(globalThis, 'navigator', old))
  const item = { blob: new Blob(['data'], { type: 'image/webp' }), ext: 'webp', name: 'pic.webp', exportName: 'photo.png' }
  assert.equal(shareableFile(item).name, 'photo.webp')
  navigator.canShare = () => false
  assert.equal(shareableFile(item), null)
})
