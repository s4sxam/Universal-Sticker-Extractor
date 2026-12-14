import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, nodeFor, historyReducer, bounds, keepVisible, snapToGuides, layoutSelection, animated, migrateDoc, limitCheck } from '../src/studio/model.js'
import { wrap, fitText, arcPositions, floodMask, smoothMask, simplifyPath } from '../src/studio/math.js'
import { layouts, makeTemplate, resizeDoc, addCaption, topics, captionModes } from '../src/studio/templates.js'
import { memeFilters, filterPatch } from '../src/studio/filters.js'
import { useStudio } from '../src/studio/store.js'
import { backup, restore } from '../src/db/projects.js'

test('a blank document initializes with safe dimensions and bounded history', () => {
  const doc = blank()
  let state = historyReducer(null, { type: 'clear', doc })
  assert.equal(state.present.stage.width, 1024)
  for (let i = 0; i < 60; i++) state = historyReducer(state, { type: 'push', doc: { ...doc, name: String(i) }, time: i * 500 })
  assert.equal(state.past.length, 50)
  for (let i = 0; i < 50; i++) state = historyReducer(state, { type: 'undo' })
  assert.equal(state.present.name, '9')
  for (let i = 0; i < 50; i++) state = historyReducer(state, { type: 'redo' })
  assert.equal(state.present.name, '59')
  state = historyReducer(state, { type: 'undo' })
  const change = { type: 'push', key: 'alpha', label: 'Opacity', doc, time: 30600 }
  state = historyReducer(state, change)
  state = historyReducer(state, { ...change, time: 30700 })
  assert.equal(state.future.length, 0)
  assert.equal(state.past.at(-1).doc.name, '58')
})

test('templates produce valid documents with editable labels and image slots', () => {
  assert.ok(layouts.length >= 16)
  assert.ok(topics.length >= 6)
  for (const layout of layouts) {
    const doc = makeTemplate(layout)
    assert.equal(doc.nodes.filter(n => n.slot).length, layout.rows * layout.cols)
    assert.ok(doc.nodes.some(n => n.type === 'text'))
    assert.deepEqual(migrateDoc(doc), doc)
    const resized = resizeDoc(doc, 1080, 1920)
    assert.equal(resized.stage.height, 1920)
    assert.ok(resized.nodes.every(n => n.y > 0))
    assert.ok(addCaption(doc, 'Caption bar').stage.height > doc.stage.height)
  }
  for (const topic of topics) {
    const doc = makeTemplate(layouts[0], topic)
    assert.deepEqual(migrateDoc(doc), doc)
  }
  for (const mode of captionModes) {
    const updated = addCaption(blank(), mode)
    assert.ok(updated.nodes.some(n => n.type === 'text'))
    assert.deepEqual(migrateDoc(updated), updated)
  }
})

test('reject oversized, future and invalid asset references before loading', () => {
  const doc = blank()
  assert.throws(() => migrateDoc({ ...doc, v: 5 }), /newer version/)
  assert.throws(() => migrateDoc({ ...doc, nodes: [nodeFor(doc, 'image', 'Broken', { assetId: 'missing' })] }), /Invalid/)
  assert.throws(() => limitCheck({ ...doc, nodes: Array(51) }), /50 layers/)
  assert.throws(() => limitCheck(blank(8900)), /smaller/)
})

test('group selection, locking, duplication and undo leave immutable originals intact', () => {
  const doc = blank()
  const s = useStudio.getState()
  s.reset(doc)
  const pair = [nodeFor(doc, 'shape', 'A'), nodeFor(doc, 'shape', 'B')]
  s.add(pair)
  s.patch([pair[0].id], { locked: true })
  s.patch(pair.map(n => n.id), { opacity: .5 })
  s.duplicate()
  assert.equal(useStudio.getState().history.present.nodes.length, 4)
  s.step('undo')
  assert.deepEqual(useStudio.getState().history.present.nodes.map(n => n.opacity), [1, .5])
  assert.equal(pair[1].opacity, 1)
  assert.equal(doc.nodes.length, 0)
})

test('snap, clamp, alignment and motion use stage coordinates', () => {
  const doc = blank(512)
  const node = nodeFor(doc, 'shape', 'Star', { width: 100, height: 90, rotation: 90 })
  assert.equal(Math.round(bounds(node).width), 90)
  assert.equal(keepVisible({ ...node, x: -900 }, doc.stage).x, -25)
  const guides = snapToGuides({ x: 200, y: 208, width: 110, height: 100 }, [], doc.stage)
  assert.deepEqual([guides.dx, guides.dy], [1, -2])
  assert.equal(layoutSelection([node], doc.stage, 'right')[0].x, 467)
  assert.equal(animated({ ...node, animation: 'Spin' }, .25).rotation, 180)
})

test('brush math preserves detail and flood selection can remain contiguous', () => {
  const rgba = new Uint8ClampedArray([255,0,0,255, 0,0,0,255, 255,0,0,255])
  assert.deepEqual([...floodMask(rgba, 3, 1, 0, 0, 0)], [255,0,0])
  assert.deepEqual([...floodMask(rgba, 3, 1, 0, 0, 0, false)], [255,0,255])
  const alpha = new Uint8ClampedArray([255,255,255])
  assert.deepEqual(smoothMask(alpha, 3, 1), alpha)
  assert.deepEqual(simplifyPath([[0,0],[1,1],[2,2],[2,5]], .5), [[0,0],[2,2],[2,5]])
})

test('captions balance across lines with bounded automatic font sizing', () => {
  assert.deepEqual(wrap('one two three four', 2), ['one two', 'three four'])
  const fit = fitText('a b c d', 140, 100, (v, size) => size * v.length)
  assert.ok(fit.lines.length <= 3 && fit.lines.every(line => line.length * fit.size <= 140))
  assert.equal(arcPositions('CAT', 100, Math.PI / 2)[1].x, 0)
})

test('backup round trip restores valid non-image layouts without a database', async () => {
  const doc = makeTemplate(layouts[2])
  const file = new File([await backup(doc)], 'story.zip', { type: 'application/zip' })
  const result = await restore(file)
  assert.deepEqual(JSON.parse(JSON.stringify(result)), doc)
  await assert.rejects(restore(new File([], 'bad.png')), /backup ZIP/)
})

test('meme filter presets are unique, valid for serialization, and reset cleanly', () => {
  assert.ok(memeFilters.length >= 25)
  const names = new Set(memeFilters.map(f => f.name))
  assert.equal(names.size, memeFilters.length)
  for (const preset of memeFilters) {
    const doc = blank()
    doc.assets['a1'] = { w: 64, h: 64, type: 'image/png' }
    const node = nodeFor(doc, 'image', 'Sticker', { assetId: 'a1', ...filterPatch(preset) })
    const migrated = migrateDoc({ ...doc, nodes: [node] })
    assert.equal(migrated.nodes[0].filterName, preset.name)
  }
  const reset = filterPatch(memeFilters[0])
  assert.equal(reset.filterName, 'Normal')
  assert.equal(reset.contrast, 0)
  assert.equal(reset.scanlines, false)
})

