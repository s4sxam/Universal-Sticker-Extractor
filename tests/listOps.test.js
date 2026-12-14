import test from 'node:test'
import assert from 'node:assert/strict'
import { applyView, rangeIds, toggleMatches, withExportNames } from '../src/services/listOps.js'
import { shouldHandleKey } from '../src/data/shortcuts.js'

const pack = { stickers: [
  { id: 's0', type: 'video', name: 'Cat 2.mov', size: 4 },
  { id: 's1', type: 'image', name: 'cat 10.png', size: 9 },
  { id: 's2', type: 'image', name: 'dog.png', size: 4 },
] }
const ids = options => applyView(pack.stickers, options).map(item => item.id)

test('filter and search combine, default order is natural and ties are stable', () => {
  assert.deepEqual(ids({ query: '  Cat  ' }), ['s0', 's1'])
  assert.deepEqual(ids({ filter: 'image', query: 'CAT' }), ['s1'])
  assert.deepEqual(ids({ sort: 'size' }), ['s1', 's0', 's2'])
  assert.deepEqual(ids({ sort: 'type' }), ['s1', 's2', 's0'])
  assert.deepEqual(ids({}), ['s0', 's1', 's2'])
})

test('ranges are inclusive and reversible across pages, without missing anchors', () => {
  const list = Array.from({ length: 109 }, (_, i) => ({ id: 's' + i }))
  assert.deepEqual(rangeIds(list, 's100', 's98'), ['s98', 's99', 's100'])
  assert.deepEqual(rangeIds(list, 's2', 's2'), ['s2'])
  assert.deepEqual(rangeIds(list.slice(1), 's0', 's1'), [])
})

test('toggling all preserves matches outside this view and the previous selection', () => {
  const selection = new Set(['s0', 's1'])
  const images = applyView(pack.stickers, { filter: 'image' })
  const all = toggleMatches(selection, images)
  assert.deepEqual([...all], ['s0', 's1', 's2'])
  assert.deepEqual([...toggleMatches(all, images)], ['s0'])
  assert.deepEqual([...selection], ['s0', 's1'])
})

test('renames preserve original pack and both names can be searched', () => {
  const next = withExportNames(pack, new Map([['s2', 'puppy.png']]))
  assert.equal(applyView(next.stickers, { query: 'PuP' })[0].id, 's2')
  assert.equal(applyView(next.stickers, { query: 'dog' })[0].exportName, 'puppy.png')
  assert.equal(pack.stickers[2].exportName, undefined)
  assert.equal(withExportNames(pack, new Map()), pack)
})

test('shortcuts leave text input, IME and browser actions alone', () => {
  for (const event of [{ key: 'c', ctrlKey: true }, { key: 'i', altKey: true }, { key: 'd', repeat: true },
    { key: '/', isComposing: true }, { key: 'd', target: { isContentEditable: true } },
    { key: 'a', metaKey: true, target: { tagName: 'INPUT' } }, { key: '/', target: { tagName: 'SELECT' } }]) {
    assert.equal(shouldHandleKey(event), false)
  }
  assert.ok(shouldHandleKey({ key: 'a', metaKey: true }))
  assert.ok(shouldHandleKey({ key: '?', shiftKey: true }))
  assert.ok(shouldHandleKey({ key: '/' }))
})
