import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import JSZip from 'jszip'
import { MAX_BYTES } from '../src/services/limits.js'
import { buildExportNames } from '../src/services/renameOps.js'
import {
  downloadPrepared, downloadSticker, downloadZip, extractZip, formatSize, revokeStickers,
} from '../src/utils/archive.js'

async function pack(files, compression = 'DEFLATE') {
  const zip = new JSZip()
  for (const [path, contents] of Object.entries(files)) zip.file(path, contents)
  const bytes = await zip.generateAsync({ type: 'uint8array', compression })
  return new File([bytes], 'Pack.ZIP')
}

test('extracts mixed nested media in batches, skips thumbnails and preserves TGS', async t => {
  const file = await pack({
    'stickers/10.WeBp': 'webp', 'stickers/2.gif': 'gif', '1.PNG': 'png',
    '3.MP4': 'mp4', '4.mov': 'mov', '5.webm': 'webm', '6.jpeg': 'jpeg', '7.jpg': 'jpg',
    'stickers/animated.TGS': 'tgs', 'stickers/animated.TGS_thumb.jpg': 'preview',
    'stickers/10.WeBp_thumb.jpg': 'preview', '__MACOSX/one.png': 'metadata',
    'stickers/._1.PNG': 'metadata', 'result.json': 'metadata',
  })
  const progress = []
  const { stickers } = await extractZip(file, (done, total) => progress.push([done, total]))
  t.after(() => revokeStickers(stickers))
  assert.equal(stickers.at(-1).type, 'tgs')
  assert.deepEqual(stickers.map(s => s.ext), ['png', 'gif', 'mp4', 'mov', 'webm', 'jpeg', 'jpg', 'webp', 'tgs'])
  assert.deepEqual(stickers.filter(s => s.type === 'video').map(s => s.blob.type),
    ['video/mp4', 'video/quicktime', 'video/webm'])
  assert.equal(stickers.at(-2).name, '10.WeBp')
  assert.equal(stickers.at(-2).size, 4)
  assert.equal(await resolveObjectURL(stickers.at(-2).url).text(), 'webp')
  assert.ok(progress.length > 2)
  assert.deepEqual(progress[0], [0, 9])
  assert.deepEqual(progress.at(-1), [9, 9])
})

test('gives actionable errors for invalid, oversized, corrupted and unsupported packs', async () => {
  await assert.rejects(extractZip(new File(['x'], 'foo.txt')), /\.zip file/)
  await assert.rejects(extractZip({ name: 'large.zip', size: 257 * 1024 ** 2 }), /256 MB/)
  await assert.rejects(extractZip(new File(['bad'], 'broken.zip')), /read this ZIP/)
  await assert.rejects(extractZip(await pack({ 'animated.json': 'x' })), /No stickers found.*\.tgs/)
  await assert.rejects(downloadZip([]), /Select at least one/)
})

test('catches damaged media even when the ZIP directory is intact and releases earlier previews', async t => {
  const files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${i}.png`, `media-${i}`]))
  const bytes = Buffer.from(await (await pack(files, 'STORE')).arrayBuffer())
  bytes[bytes.indexOf('media-11')] ^= 1
  const created = t.mock.method(URL, 'createObjectURL')
  await assert.rejects(extractZip(new File([bytes], 'damaged.zip')), /read this ZIP/)
  assert.ok(created.mock.callCount() > 0)
  for (const call of created.mock.calls) assert.equal(resolveObjectURL(call.result), undefined)
})

// Supply only the DOM interfaces used for canvas encoding and download dispatch.
function captureDownloads(t) {
  const downloads = []
  t.mock.timers.enable({ apis: ['setTimeout'] })
  globalThis.Image = class {
    naturalWidth = 2
    naturalHeight = 3
    async decode() { assert.equal(resolveObjectURL(this.src).type, 'image/webp') }
  }
  globalThis.document = {
    body: { append() {} },
    createElement(tag) {
      if (tag === 'canvas') return {
        getContext: () => ({ drawImage() {} }),
        toBlob(callback, mime) {
          assert.equal(mime, 'image/png')
          assert.deepEqual([this.width, this.height], [2, 3])
          callback(new Blob(['canvas output'], { type: mime }))
        },
      }
      assert.equal(tag, 'a')
      return {
        click() { downloads.push({ name: this.download, url: this.href, blob: resolveObjectURL(this.href) }) },
        remove() {},
      }
    },
  }
  t.after(() => {
    delete globalThis.Image
    delete globalThis.document
    t.mock.timers.runAll()
    for (const download of downloads) assert.equal(resolveObjectURL(download.url), undefined)
  })
  return downloads
}

test('downloads converted PNGs and preserves colliding names inside one ZIP', async t => {
  const { stickers } = await extractZip(await pack({
    'a/Face.png': 'original', 'b/face.PNG': 'duplicate', 'c/face.WEBP': 'webp', 'd/video.mp4': 'video',
  }))
  t.after(() => revokeStickers(stickers))
  const downloads = captureDownloads(t)
  assert.equal(await downloadSticker(stickers.find(s => s.ext === 'webp')), 'face.png')
  assert.equal(downloads[0].blob.type, 'image/png')
  assert.equal(await downloads[0].blob.text(), 'canvas output')

  const progress = []
  const name = await downloadZip(stickers.filter(s => s.type === 'image'), (...value) => progress.push(value))
  assert.equal(downloads.length, 2)
  assert.equal(downloads[1].name, name)
  assert.equal(name, 'universal-stickers.zip')
  assert.deepEqual(progress.at(-1), [3, 3])
  const output = await JSZip.loadAsync(await downloads[1].blob.arrayBuffer(), { checkCRC32: true })
  const entries = Object.values(output.files)
  assert.deepEqual(entries.map(entry => entry.name.toLowerCase()), ['face.png', 'face (2).png', 'face (3).png'])
  assert.deepEqual(await Promise.all(entries.map(entry => entry.async('text'))),
    ['original', 'duplicate', 'canvas output'])

  revokeStickers(stickers)
  for (const sticker of stickers) assert.equal(resolveObjectURL(sticker.url), undefined)
})

test('formats bytes and binary units', () => {
  assert.deepEqual([0, 512, 1024, 1572864].map(formatSize), ['0 B', '512 B', '1.0 KB', '1.5 MB'])
})

test('assigns stable ids in natural order across batches, nested paths and duplicate names', async t => {
  const webp = await readFile(new URL('fixtures/dot.webp', import.meta.url))
  const webm = await readFile(new URL('fixtures/flash.webm', import.meta.url))
  const tgs = await readFile(new URL('fixtures/dot.tgs', import.meta.url))
  const file = await pack({
    '10.webm': webm, '2.webp': webp, '3.webp': webp, '4.webp': webp, '5.webp': webp,
    'a/Dot.webp': webp, 'b/dot.WEBP': webp, 'dot.tgs': tgs, 'dot.tgs_thumb.jpg': 'sidecar',
    '__MACOSX/nested.webp': webp,
  })
  const { stickers, name } = await extractZip(file)
  t.after(() => revokeStickers(stickers))
  assert.equal(name, 'Pack.ZIP')
  assert.equal(stickers.find(item => item.type === 'tgs').blob.type, 'application/x-tgsticker')
  assert.deepEqual(stickers.map(item => item.id), ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7'])
  assert.deepEqual(stickers.map(item => item.name),
    ['2.webp', '3.webp', '4.webp', '5.webp', '10.webm', 'dot.tgs', 'Dot.webp', 'dot (2).WEBP'])
  assert.deepEqual(Buffer.from(await stickers[0].blob.arrayBuffer()), webp)
  assert.deepEqual(Buffer.from(await stickers[4].blob.arrayBuffer()), webm)
})

test('cancelling extraction revokes every preview already emitted', async t => {
  const file = await pack(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i + '.png', 'images'])))
  const created = t.mock.method(URL, 'createObjectURL')
  const controller = new AbortController()
  await assert.rejects(extractZip(file, done => {
    if (done > 0) controller.abort()
  }, controller.signal), { name: 'AbortError' })
  assert.equal(created.mock.callCount(), 6)
  for (const call of created.mock.calls) assert.equal(resolveObjectURL(call.result), undefined)
})

test('renamed normal downloads preserve original names, ids and output extensions', async t => {
  const { stickers, name } = await extractZip(await pack({ 'a.png': 'static', 'b.webp': 'convert' }))
  t.after(() => revokeStickers(stickers))
  const names = buildExportNames(stickers, '{pack}_{nn}.{ext}', name)
  const renamed = stickers.map((sticker, index) => ({ ...sticker, exportName: names[index] }))
  const downloads = captureDownloads(t)
  assert.equal(await downloadSticker(renamed[0]), 'Pack_01.png')
  assert.equal(await downloadSticker(renamed[1]), 'Pack_02.png')
  assert.equal(await downloads[1].blob.text(), 'canvas output')
  await downloadZip(renamed)
  const zip = await JSZip.loadAsync(await downloads.at(-1).blob.arrayBuffer(), { checkCRC32: true })
  assert.deepEqual(Object.keys(zip.files), names)
  assert.equal(await zip.file('Pack_01.png').async('text'), 'static')
  assert.equal(await zip.file('Pack_02.png').async('text'), 'canvas output')
  assert.deepEqual(renamed.map(({ id, name }) => [id, name]), [['s0', 'a.png'], ['s1', 'b.webp']])
})

test('prepared files keep encoded bytes and are safe to download individually or as a ZIP', async t => {
  const downloads = captureDownloads(t)
  const file = new File(['webp bytes'], '../Face.webp', { type: 'image/webp' })
  const duplicate = { name: '\\face.png', blob: new Blob(['another'], { type: 'image/webp' }) }
  assert.equal(await downloadPrepared([file]), 'Face.webp')
  assert.equal(await downloads[0].blob.text(), 'webp bytes')
  const progress = []
  await downloadPrepared([file, duplicate], { onProgress: (...step) => progress.push(step) })
  assert.deepEqual(progress, [[0, 2], [1, 2], [2, 2]])
  const zip = await JSZip.loadAsync(await downloads[1].blob.arrayBuffer(), { checkCRC32: true })
  assert.deepEqual(Object.keys(zip.files), ['Face.webp', 'face (2).webp'])
  assert.equal(await zip.file('face (2).webp').async('text'), 'another')
  assert.equal(await zip.file('Face.webp').async('text'), 'webp bytes')
})

test('cancellation, invalid formats and oversized output stop before dispatching a download', async t => {
  const downloads = captureDownloads(t)
  const file = new File(['webp'], 'face.webp', { type: 'image/webp' })
  const controller = new AbortController()
  await assert.rejects(downloadPrepared([file, file], {
    signal: controller.signal,
    onProgress: done => { if (done === 1) controller.abort() },
  }), { name: 'AbortError' })
  await assert.rejects(downloadZip([file], undefined, controller.signal), { name: 'AbortError' })
  await assert.rejects(downloadPrepared([new File(['text'], 'x.png', { type: 'text/plain' })]), /Unsupported/)
  await assert.rejects(downloadPrepared([file, file], { zip: false }), /multiple stickers/)
  const huge = { name: 'test.png', blob: { size: MAX_BYTES + 1, type: 'image/png' } }
  await assert.rejects(downloadPrepared([huge]), /256 MB/)
  await assert.rejects(downloadPrepared([file, huge]), /256 MB/)
  assert.equal(downloads.length, 0)
})
