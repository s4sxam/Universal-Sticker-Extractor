import assert from 'node:assert/strict'
import test from 'node:test'
import { applyTemplate, buildExportNames, outputName, uniqueName } from '../src/services/renameOps.js'

const sticker = { name: 'happy.cat.webp', ext: 'webp' }

test('templates replace every supported token once per occurrence', () => {
  const item = { name: sticker.name, ext: 'png' }
  assert.equal(applyTemplate('{pack}_{nnn}.{ext}', item, 0, 'cats'), 'cats_001.png')
  assert.equal(applyTemplate('{n}-{n}-{nn}', item, 8, 'cats'), '9-9-09')
  assert.equal(applyTemplate('{orig}.{mystery}', item, 0, 'cats'), 'happy.cat.{mystery}')
  assert.equal(applyTemplate('{pack}-{nn}', item, 123, '{orig}'), '{orig}-124')
})

test('preview names match output formats and leave originals alone', () => {
  const stickers = [Object.freeze(sticker), { name: 'Dance.WEBM', ext: 'webm' }]
  assert.deepEqual(buildExportNames(stickers, '{pack}_{nnn}.{ext}', 'cats.ZIP'),
    ['cats_001.png', 'cats_002.webm'])
  assert.deepEqual(buildExportNames(stickers, '{orig}', 'cats.ZIP'), ['happy.cat.png', 'Dance.webm'])
  assert.deepEqual(buildExportNames(stickers, '...', 'cats.ZIP'), ['happy.cat.png', 'Dance.webm'])
  assert.deepEqual(buildExportNames(stickers, '{pack}', 'a.b.zip'), ['a.b.png', 'a.b.webm'])
})

test('filenames remove unsafe characters, keep the encoded extension and fit filesystem limits', () => {
  assert.equal(outputName('   .. /\\:*?"<>|\u0000\u200f\u202eHello.. .png', 'png'), 'Hello.png')
  assert.equal(outputName('  .. /  .webp', 'png', 'Cat.webp'), 'Cat.png')
  assert.equal(outputName('CON.png', 'png'), '_CON.png')
  assert.equal(outputName('photo.jpg', 'png'), 'photo.png')
  assert.equal(outputName('foo.txt', 'png'), 'foo.txt.png')
  const long = outputName('⭐'.repeat(400), 'webp')
  assert.ok(Buffer.byteLength(long) <= 255)
  assert.match(long, /^⭐+\.webp$/u)
})

test('case-insensitive collisions keep the original filename suffix pattern', () => {
  const used = new Map()
  assert.equal(uniqueName('cat.png', used), 'cat.png')
  assert.equal(uniqueName('CAT (2).png', used), 'CAT (2).png')
  assert.equal(uniqueName('Cat.PNG', used), 'Cat (3).PNG')
  assert.deepEqual(buildExportNames([sticker, sticker, sticker], 'Cat', 'Pack.zip'),
    ['Cat.png', 'Cat (2).png', 'Cat (3).png'])
})
