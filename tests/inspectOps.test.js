import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import { PRESETS } from '../src/data/presets.js'
import { inspect, platformFit } from '../src/services/inspectOps.js'
import { checkForInstagram } from '../src/instagram/instagramChecker.js'

const png = {
  name: 'flower.png', ext: 'png', mime: 'image/png', bytes: 5 * 1024 * 1024,
  width: 400, height: 300, hasAlpha: true, opaqueRatio: 0.6,
}

test('static targets check format, dimensions and inclusive byte limits', () => {
  const webp = { mime: 'image/webp', width: 512, height: 512, bytes: 100_000 }
  assert.ok(platformFit(webp, PRESETS.whatsapp))
  assert.ok(!platformFit({ ...webp, height: 511 }, PRESETS.whatsapp))
  assert.ok(!platformFit({ ...webp, bytes: 100_001 }, PRESETS.whatsapp))
  assert.ok(platformFit({ ...webp, bytes: 102_400 }, PRESETS.signal))
  assert.ok(!platformFit({ ...webp, bytes: 102_401 }, PRESETS.signal))
  assert.ok(!platformFit(webp, PRESETS.instagram))
  assert.ok(platformFit({ ...png, width: 1024 }, PRESETS.instagram))
  assert.ok(!platformFit({ ...png, height: 1025 }, PRESETS.instagram))
  assert.ok(platformFit({ ...png, width: 128, height: 128, bytes: 256_000 }, PRESETS.discordEmoji))
  assert.ok(platformFit({ ...png, width: 320, height: 320, bytes: 512_000 }, PRESETS.discordSticker))
  assert.ok(!platformFit({ ...png, width: 319, height: 320, bytes: 512_000 }, PRESETS.discordSticker))
  assert.ok(!platformFit({ unavailable: true }, PRESETS.original))
})

test('Instagram suggestions use independent checks and only suggest relevant actions', () => {
  const normal = checkForInstagram(png)
  assert.equal(normal.length, 5)
  assert.ok(normal.every(check => check.level === 'ok' && check.message && !check.fix))
  assert.deepEqual(checkForInstagram({ unavailable: true }), [])
  for (const [id, changes, fix] of [
    ['transparency', { hasAlpha: false }],
    ['resolution', { width: 399 }],
    ['format', { mime: 'video/webm', ext: 'webm' }, 'png'],
    ['format', { mime: 'image/webp', ext: undefined }, 'png'],
    ['format', { mime: 'application/gzip', ext: 'tgs' }, 'png'],
    ['weight', { bytes: png.bytes + 1 }, 'resize'],
    ['padding', { opaqueRatio: 0.599 }, 'trim'],
  ]) {
    const warnings = checkForInstagram({ ...png, ...changes }).filter(item => item.level === 'warn')
    assert.deepEqual(warnings.map(item => item.id), [id])
    assert.equal(warnings[0].fix, fix)
    assert.ok(warnings[0].message)
    assert.equal(warnings[0].messageKey, 'instagram.' + id + '.warn')
  }
})

function mockCanvas(t, pixels) {
  const canvas = {
    getContext: () => ({
      drawImage: (_, x, y, w, h) => { canvas.drawn = [x, y, w, h] },
      getImageData: () => ({ data: pixels }),
    }),
  }
  const original = globalThis.document
  globalThis.document = { createElement: () => canvas }
  t.after(() => { globalThis.document = original })
  return canvas
}

test('inspection limits the alpha sample, retains source dimensions and releases temporary objects', async t => {
  const pixels = new Uint8ClampedArray(256 * 128 * 4).fill(255)
  pixels[3] = 254
  const canvas = mockCanvas(t, pixels)
  const original = globalThis.createImageBitmap
  let closed = false
  globalThis.createImageBitmap = async () => ({ width: 1024, height: 512, close() { closed = true } })
  t.after(() => { globalThis.createImageBitmap = original })
  const blob = new Blob(['demo'], { type: png.mime })
  const sticker = Object.freeze({ name: png.name, ext: 'png', blob, size: blob.size })
  const info = await inspect(sticker)
  assert.deepEqual([info.width, info.height, info.bytes], [1024, 512, 4])
  assert.deepEqual(canvas.drawn, [0, 0, 256, 128])
  assert.equal(info.hasAlpha, true)
  assert.equal(info.opaqueRatio, 1 - 1 / (256 * 128))
  assert.deepEqual(info.platformFit.filter(row => row.fits), [{ label: 'Instagram', fits: true }])
  assert.ok(closed)
  assert.equal(canvas.width, 0)
})

test('video inspection reads duration, samples a paused frame and revokes the temporary URL', async t => {
  const canvas = mockCanvas(t, new Uint8ClampedArray([0, 0, 0, 255]))
  let url
  const video = {
    videoWidth: 1, videoHeight: 1, duration: 1.25,
    set src(value) {
      url = value
      this.onloadeddata()
    },
    removeAttribute() {},
    load() {},
  }
  globalThis.document.createElement = tag => tag === 'video' ? video : canvas
  const blob = new Blob(['clip'], { type: 'video/webm' })
  const info = await inspect({ name: 'clip.webm', ext: 'webm', blob, size: blob.size })
  assert.equal(info.durationSec, 1.25)
  assert.equal(info.hasAlpha, false)
  assert.ok(info.platformFit.every(row => !row.fits))
  assert.ok(url.startsWith('blob:'))
  assert.equal(resolveObjectURL(url), undefined)
})

test('broken media keeps basic metadata and cancellation remains distinct from a decode failure', async t => {
  const original = globalThis.createImageBitmap
  globalThis.createImageBitmap = async () => { throw new Error('Decode failed') }
  t.after(() => { globalThis.createImageBitmap = original })
  const blob = new Blob(['broken'], { type: png.mime })
  const sticker = { name: png.name, ext: 'png', blob, size: blob.size }
  assert.deepEqual(await inspect(sticker), {
    name: png.name, ext: 'png', mime: png.mime, bytes: 6, unavailable: true, platformFit: [],
  })
  await assert.rejects(inspect(sticker, AbortSignal.abort()), { name: 'AbortError' })
})
