import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { PRESETS, presetSummary } from '../src/data/presets.js'
import { prepareExport, renderExport } from '../src/services/exportOps.js'
import { compressToLimit, canEncodeWebp } from '../src/services/imageOps.js'
import { checkPack } from '../src/services/inspectOps.js'
import { readTgs, validateTgs } from '../src/services/tgsOps.js'
import { animationPlan, animationSize, encodeAnimation, canRecordMp4, convertAnimation } from '../src/services/videoOps.js'

const sample = new Blob([await readFile(new URL('fixtures/dot.tgs', import.meta.url))], { type: 'application/x-tgsticker' })

test('TGS decompression, verified metadata, JSON export and non-native gzip fallback', async t => {
  const data = await readTgs(sample)
  assert.deepEqual([data.w, data.h, data.fr, data.op], [512, 512, 60, 60])
  const result = await prepareExport([{ name: 'dot.tgs', size: sample.size, blob: sample }], { type: 'application/json' })
  assert.equal(result.files[0].name, 'dot.json')
  assert.deepEqual(JSON.parse(await result.files[0].text()), data)
  const native = globalThis.DecompressionStream
  globalThis.DecompressionStream = undefined
  t.after(() => { globalThis.DecompressionStream = native })
  assert.deepEqual(await readTgs(sample), data)
})

test('reject corrupted or oversized TGS and avoid expression, asset and cyclic composition support', async () => {
  const data = await readTgs(sample)
  for (const invalid of [
    { w: 2048 }, { op: 1000 }, { fr: 0 }, { x: 'external expression' },
    { assets: [{ id: 'image', p: 'https://example.invalid/image.png' }] },
    { layers: [{ ty: 0, refId: 'x' }], assets: [{ id: 'x', layers: [{ ty: 0, refId: 'x' }] }] },
    { layers: [{ ty: 4, ind: 1, parent: 1 }] },
    { layers: [{ ty: 4, shapes: [{ ty: 'rp' }] }] },
  ]) assert.throws(() => validateTgs({ ...data, ...invalid }), /animation/)
  await assert.rejects(readTgs(new Blob(['broken'])), /Couldn’t read/)
  await assert.rejects(readTgs(new Blob([gzipSync(Buffer.alloc(4 * 1024 * 1024 + 1))])), /too large/)
  await assert.rejects(readTgs(sample, AbortSignal.abort()), { name: 'AbortError' })
})

test('lossy targets search quality and reject oversized or wrong-format results', async () => {
  const out = await compressToLimit(sample, PRESETS.whatsapp, (_, opts) => ({ size: 200000 * opts.quality }))
  assert.ok(out.size > 98000 && out.size <= 100000)
  await assert.rejects(compressToLimit(sample, PRESETS.whatsapp, () => ({ size: 100001 })), /exceeds/)
  await assert.rejects(compressToLimit(sample, PRESETS.signal, () => ({ type: 'image/png' })), /encode/)
  const controller = new AbortController()
  await assert.rejects(compressToLimit(sample, { ...PRESETS.signal, signal: controller.signal }, () => {
    controller.abort()
    return { size: 512 }
  }), { name: 'AbortError' })
})

test('PNG preserves exact sizes and scales only flexible targets', async () => {
  const attempts = []
  const encoder = (_, { width, height }) => {
    attempts.push([width, height])
    return { size: width <= 116 ? 100 : 700_000 }
  }
  const out = await compressToLimit(sample, PRESETS.discordEmoji, encoder)
  assert.equal(out.size, 100)
  assert.deepEqual(attempts, [[128, 128], [115, 115]])
  attempts.length = 0
  await assert.rejects(compressToLimit(sample, PRESETS.discordSticker, encoder), /exceeds/)
  assert.deepEqual(attempts, [[320, 320]])
  assert.equal((await compressToLimit(sample, PRESETS.tray, encoder)).size, 100)
  assert.equal(presetSummary(PRESETS.tray), '96 × 96 px · PNG · 50 KB')
  assert.equal(presetSummary(PRESETS.signal), '512 × 512 px · WEBP · 100 KiB')
  assert.equal(presetSummary(PRESETS.instagram), 'Up to 1024 px · PNG')
})

test('pack checker counts original-size matches and unavailable media independently, four at a time', async () => {
  const progress = []
  const webp = { mime: 'image/webp', width: 512, height: 512, bytes: 99000 }
  const items = [webp, webp, webp, { unavailable: true }, { ...webp, bytes: 102001 }]
  const result = await checkPack(items, null, done => progress.push(done), value => value)
  assert.equal(result.total, 5)
  assert.equal(result.unavailable, 1)
  assert.equal(result.counts.whatsapp, 3)
  assert.equal(result.counts.signal, 4)
  assert.deepEqual(progress, [4, 5])
  await assert.rejects(checkPack(items, AbortSignal.abort()), { name: 'AbortError' })
})

test('animation limits, even MP4 sizes, capability fallback and cancellation', async () => {
  assert.equal(animationPlan(3).total, 45)
  assert.equal(animationPlan(11, 30).total, 90)
  assert.deepEqual(animationSize(480, 333, 240, true), { width: 240, height: 166 })
  assert.equal(animationSize(8, 2048, 480).height, 1024)
  assert.throws(() => animationPlan(NaN), /length/)
  assert.throws(() => animationPlan(3, 400), /frame rate/)
  assert.throws(() => animationSize(0, 1), /size/)
  assert.equal(canRecordMp4(), false)
  assert.equal(canEncodeWebp(), false)
  await assert.rejects(convertAnimation(new Blob(), {}), /Choose a video/)
  await assert.rejects(renderExport(sample, { type: 'image/gif', signal: AbortSignal.abort() }), { name: 'AbortError' })
})

test('GIF encoder writes a frame per tick, reports final progress and releases the temporary canvas', async t => {
  const previous = globalThis.document
  const canvas = {
    getContext: () => ({
      canvas, clearRect() {}, save() {}, restore() {},
      getImageData: () => ({ data: new Uint8ClampedArray([255, 128, 40, 255, 0, 0, 0, 0]) }),
    }),
  }
  globalThis.document = { createElement: () => canvas }
  t.after(() => { globalThis.document = previous })
  const progress = []
  const frames = []
  const output = await encodeAnimation({
    duration: 3, fps: 15, width: 2, height: 1, drawFrame: (_, time) => frames.push(time),
    onProgress: (...args) => progress.push(args),
  })
  assert.equal(await output.slice(0, 6).text(), 'GIF89a')
  assert.equal(frames.length, 45)
  assert.equal(frames.at(-1), 44 / 15)
  assert.deepEqual(progress.at(-1), [45, 45])
  assert.equal(canvas.width, 0)
  const controller = new AbortController()
  await assert.rejects(encodeAnimation({
    duration: 3, width: 2, height: 1, signal: controller.signal, drawFrame: () => controller.abort(),
  }), { name: 'AbortError' })
  assert.equal(canvas.width, 0)
})

test('MP4 retries an empty first recording once and releases both capture streams', async t => {
  let attempts = 0
  let released = 0
  class Canvas {
    captureStream() {
      const track = { stop() { released++ } }
      return { getVideoTracks: () => [track], getTracks: () => [track] }
    }
    getContext() {
      return { canvas: this, clearRect() {}, save() {}, restore() {}, fillRect() {} }
    }
  }
  class Recorder {
    static isTypeSupported(type) { return type === 'video/mp4' }
    start() { attempts++ }
    stop() {
      this.ondataavailable({ data: new Blob(attempts === 2 ? ['0000ftypisom'] : []) })
      this.onstop()
    }
  }
  const canvas = new Canvas()
  const mocks = { document: { createElement: () => canvas }, HTMLCanvasElement: Canvas, MediaRecorder: Recorder }
  for (const [name, value] of Object.entries(mocks)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else delete globalThis[name]
    })
    globalThis[name] = value
  }
  assert.equal(canRecordMp4(), true)
  const output = await encodeAnimation({
    type: 'video/mp4', duration: 1 / 30, fps: 30, width: 2, height: 2, drawFrame() {},
  })
  assert.equal(output.type, 'video/mp4')
  assert.equal(await output.slice(4, 8).text(), 'ftyp')
  assert.equal(attempts, 2)
  assert.equal(released, 2)
  assert.equal(canvas.width, 0)
})
