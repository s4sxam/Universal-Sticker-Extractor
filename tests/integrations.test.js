import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchPack, packName } from '../src/components/upload/packLink.js'
import { sendStorySticker, storyAvailable } from '../src/native/story.js'

test('pack import accepts only names or canonical Telegram sticker links', () => {
  for (const value of ['Birds_02', 'https://t.me/addstickers/Birds_02/', 't.me/addstickers/Birds_02']) {
    assert.equal(packName(value), 'Birds_02')
  }
  for (const value of ['', 'a'.repeat(65), 'https://other.test/birds', 'Birds_02?bad', null]) assert.equal(packName(value), null)
})

test('pack client sends only a name to the local endpoint and returns a bounded File', async () => {
  const progress = []
  const request = async (url, options) => {
    assert.equal(url, '/api/pack?name=Smile')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.mode, 'same-origin')
    return new Response('sample', { headers: { 'content-type': 'application/zip', 'content-length': '6' } })
  }
  const output = await fetchPack('t.me/addstickers/Smile', undefined, (...args) => progress.push(args), request)
  assert.equal(output.name, 'Smile.zip')
  assert.equal(await output.text(), 'sample')
  assert.deepEqual(progress, [[6, 6]])
  await assert.rejects(fetchPack('x', undefined, null, async () => new Response('other')), /unavailable/)
  await assert.rejects(fetchPack('x', undefined, null, async () => new Response('large', {
    headers: { 'content-type': 'application/zip', 'content-length': '500000000' },
  })), /limit/)
  await assert.rejects(fetchPack('x', AbortSignal.abort(), null, async () => new Response('abc', {
    headers: { 'content-type': 'application/zip' },
  })), { name: 'AbortError' })
})

test('native Story button requires a PNG and an installed Instagram handler', async () => {
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
  const file = new File([image], 'image.png', { type: 'image/png' })
  const sent = []
  const host = { isAvailable: async () => ({ installed: true }), shareSticker: async args => sent.push(args) }
  assert.equal(await storyAvailable(file, null), false)
  assert.equal(await storyAvailable(file, { isAvailable: async () => ({ installed: false }) }), false)
  assert.equal(await storyAvailable({ type: 'video/mp4' }, host), false)
  assert.equal(await storyAvailable({ type: 'image/png', size: 9 * 1024 * 1024 }, host), false)
  await sendStorySticker(file, host)
  assert.deepEqual(sent, [{ stickerBase64: image.toString('base64') }])
  await assert.rejects(sendStorySticker(new File(['bad'], 'bad.png', { type: 'image/png' }), host), /Invalid PNG/)
  assert.equal(sent.length, 1)
})
