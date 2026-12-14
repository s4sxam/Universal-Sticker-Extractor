import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import test from 'node:test'
import {
  addOutline, convertImage, extFor, fitBox, frameSize, outlineSteps, trimBounds, trimImage, withFrame,
} from '../src/services/imageOps.js'
import { MAX_BYTES } from '../src/services/limits.js'
import { toInstagramPng } from '../src/instagram/toInstagramPng.js'

test('contain, cover and stretch use the requested box and respect the enlargement flag', () => {
  assert.deepEqual(fitBox(400, 200, 100, 100), { x: 0, y: 25, w: 100, h: 50 })
  assert.deepEqual(fitBox(400, 200, 100, 100, 'cover'), { x: -50, y: 0, w: 200, h: 100 })
  assert.deepEqual(fitBox(400, 200, 100, 100, 'stretch'), { x: 0, y: 0, w: 100, h: 100 })
  assert.deepEqual(fitBox(20, 50, 100, 100, 'contain', false), { x: 40, y: 25, w: 20, h: 50 })
})

test('size caps include the outline and proportional padding without enlarging the source', () => {
  assert.deepEqual(frameSize(256, 90, { maxSize: 1024 }), { width: 256, height: 90, inset: 0, stroke: 0 })
  assert.deepEqual(frameSize(800, 1600, { maxSize: 512 }), { width: 256, height: 512, inset: 0, stroke: 0 })
  assert.deepEqual(frameSize(2048, 1024, { maxSize: 1024, padding: 8, outline: 8 }),
    { width: 1024, height: 528, inset: 16, stroke: 8 })
  assert.deepEqual(frameSize(1, 1, { padding: 24, outline: 24 }), { width: 1, height: 1, inset: 0, stroke: 0 })
  assert.equal(outlineSteps(1), 16)
  assert.equal(outlineSteps(8), 26)
  assert.equal(outlineSteps(24), 76)
})

test('trim uses inclusive pixel bounds and ignores alpha at or below the threshold', () => {
  const data = new Uint8ClampedArray(10 * 10 * 4)
  assert.equal(trimBounds(data, 10, 10), null)
  data[3] = 8
  data[(3 * 10 + 2) * 4 + 3] = 9
  data[(6 * 10 + 7) * 4 + 3] = 255
  assert.deepEqual(trimBounds(data, 10, 10), { x: 2, y: 3, width: 6, height: 4 })
  assert.deepEqual(trimBounds(data, 10, 10, 10), { x: 7, y: 6, width: 1, height: 1 })
})

const image = new Blob(['source'], { type: 'image/webp' })

function mockCanvas(t, width, height) {
  const state = { closed: 0, draws: [], fills: [], encodes: [], canvases: [], data: new Uint8Array(width * height * 4) }
  globalThis.createImageBitmap = async () => ({ width, height, close() { state.closed++ } })
  globalThis.OffscreenCanvas = class {
    constructor(w, h) {
      this.width = w
      this.height = h
      state.canvases.push(this)
    }
    getContext() {
      return {
        drawImage(...args) { state.draws.push(args.slice(1)) },
        fillRect() { state.fills.push(this.fillStyle) },
        clearRect() {},
        getImageData() { return { data: state.data } },
      }
    }
    async convertToBlob({ type, quality }) {
      state.encodes.push([this.width, this.height, type, quality])
      return new Blob(['encoded'], { type: state.override || type })
    }
  }
  t.after(() => {
    delete globalThis.createImageBitmap
    delete globalThis.OffscreenCanvas
    for (const canvas of state.canvases) assert.deepEqual([canvas.width, canvas.height], [0, 0])
  })
  return state
}

test('JPEG uses the chosen matte and quality, and silently substituted MIME types fail', async t => {
  const state = mockCanvas(t, 50, 100)
  assert.deepEqual(['image/png', 'image/jpeg', 'image/webp', 'image/gif'].map(extFor),
    ['png', 'jpg', 'webp', undefined])
  const jpeg = await convertImage(image, { type: 'image/jpeg', maxSize: 40, quality: 0.75, background: '#abc123' })
  assert.equal(jpeg.type, 'image/jpeg')
  assert.deepEqual(state.fills, ['#abc123'])
  assert.deepEqual(state.encodes, [[20, 40, 'image/jpeg', 0.75]])
  state.override = 'image/png'
  await assert.rejects(convertImage(image, { type: 'image/webp' }), /encode WEBP/)
  assert.equal(state.closed, 2)
})

test('trim keeps four pixels of margin, Instagram crops tightly and outline defaults off', async t => {
  const state = mockCanvas(t, 30, 30)
  state.data[(8 * 30 + 7) * 4 + 3] = 255
  state.data[(17 * 30 + 26) * 4 + 3] = 255
  await trimImage(image)
  assert.deepEqual(state.draws.at(-1).slice(0, 4), [3, 4, 27, 18])
  const result = await toInstagramPng(image, { size: 'original', padding: 0 })
  assert.equal(result.type, 'image/png')
  assert.deepEqual(state.draws.at(-1), [7, 8, 20, 10, 0, 0, 20, 10])
  assert.deepEqual(state.fills, [])
  const notices = []
  state.data.fill(0)
  await trimImage(image, { onNotice: message => notices.push(message) })
  state.data.fill(255)
  await trimImage(image, { onNotice: message => notices.push(message) })
  assert.match(notices[0], /image is transparent/)
  assert.match(notices[1], /No transparent edges/)
  assert.equal(state.closed, 4)
})

test('outline composites the original above the coloured mask', async t => {
  const state = mockCanvas(t, 256, 256)
  await addOutline(image, { size: 24, color: '#abcdef' })
  assert.ok(state.draws.length >= outlineSteps(24) + 1)
  assert.deepEqual(state.fills, ['#abcdef'])
  assert.deepEqual(state.draws.at(-1).slice(-4), [48, 48, 256, 256])
  assert.deepEqual(state.encodes[0].slice(0, 2), [352, 352])
  assert.equal(state.closed, 1)
})

test('invalid dimensions and pre-cancelled conversions allocate no canvas', async t => {
  const state = mockCanvas(t, 4, 4)
  await assert.rejects(convertImage(image, { width: MAX_BYTES / 4 + 1, height: 1 }), /too large/)
  await assert.rejects(convertImage(image, { width: 0 }), /dimensions/)
  await assert.rejects(convertImage(image, { signal: AbortSignal.abort() }), { name: 'AbortError' })
  assert.equal(state.closed, 2)
  assert.equal(state.canvases.length, 0)
})

test('video frame cleanup covers success, decode errors and cancellation', async t => {
  const clip = new Blob(['movie'], { type: 'video/webm' })
  let loads = 0, element
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'video')
      element = { videoWidth: 160, videoHeight: 90, duration: 2, removeAttribute() {}, load() { loads++ } }
      return element
    },
  }
  t.after(() => { delete globalThis.document })
  const read = withFrame(clip, undefined, (source, w, h) => [source.duration, w, h])
  assert.equal(resolveObjectURL(element.src).type, 'video/webm')
  element.onloadeddata()
  assert.deepEqual(await read, [2, 160, 90])
  assert.equal(resolveObjectURL(element.src), undefined)
  const fail = withFrame(clip, undefined, () => assert.fail())
  element.onerror()
  await assert.rejects(fail, /read this sticker/)
  assert.equal(resolveObjectURL(element.src), undefined)
  const controller = new AbortController()
  const cancel = withFrame(clip, controller.signal, () => assert.fail())
  controller.abort()
  await assert.rejects(cancel, { name: 'AbortError' })
  assert.equal(resolveObjectURL(element.src), undefined)
  assert.equal(loads, 3)
})
