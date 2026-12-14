import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import JSZip from 'jszip'
import sharp from 'sharp'
import { createPackHandler } from '../api/pack.js'
import { createBotHandler } from '../api/bot.js'
import { limiter, clientIp, boundedBytes, MAX_STICKER } from '../service.js'

const env = {
  TELEGRAM_BOT_TOKEN: '123:LOCAL_TEST_ONLY',
  TELEGRAM_WEBHOOK_SECRET: 'test_only_secret_abc123',
  ENABLE_STICKER_BOT: '1',
  ENABLE_PACK_IMPORT: '1',
}
const sticker = { file_id: 'example', type: 'regular', is_animated: false, is_video: false }
const video = { ...sticker, file_id: 'video', is_video: true }
const animation = { ...sticker, file_id: 'animated', is_animated: true }
const source = await sharp({ create: { width: 14, height: 20, channels: 4, background: '#00ff0066' } }).webp().toBuffer()

function fakeApi(options = {}) {
  const calls = []
  const request = async (url, config) => {
    const method = new URL(url).pathname.split('/').pop()
    assert.equal(config.redirect, 'error')
    const callspec = { method }
    calls.push(callspec)
    if (method.endsWith('.bin')) {
      const bytes = method === 'video.bin' ? Buffer.from('1a45dfa3', 'hex') :
        method === 'animated.bin' ? Buffer.from('1f8b', 'hex') : source
      return new Response(bytes)
    }
    const payload = await new Request(url, config).arrayBuffer()
    if (method === 'sendDocument') callspec.data = Buffer.from(payload)
    else callspec.data = JSON.parse(Buffer.from(payload).toString() || '{}')
    const results = {
      getMe: { id: 123, first_name: 'Local', username: 'LocalBot', is_bot: true },
      getStickerSet: { stickers: options.stickers ?? [sticker, video, animation] },
      getFile: { file_path: options.path ?? ('stickers/' + callspec.data.file_id + '.bin') },
      sendMessage: { message_id: 140 },
      sendDocument: { message_id: 141 },
    }
    if (!(method in results)) throw new Error('Unexpected method')
    return Response.json({ ok: true, result: results[method] })
  }
  return { calls, request }
}

async function run(handler, { url = '/api/pack?name=Happy', method = 'GET', headers = {}, json, raw } = {}) {
  const req = Readable.from(raw ? [Buffer.from(raw)] : [])
  Object.assign(req, { url, method, headers, body: json, socket: { remoteAddress: '127.0.0.1' } })
  const response = new EventEmitter()
  response.statusCode = 200
  response.headers = {}
  response.setHeader = (key, value) => { response.headers[key] = value }
  response.writeHead = status => { response.statusCode = status; return response }
  response.end = data => { response.writableEnded = true; response.data = data }
  await handler(req, response)
  assert.equal(response.writableEnded, true)
  assert.equal(response.headers['Cache-Control'], 'private, no-store')
  return response
}

function update(id = 10, attachment = sticker) {
  return {
    method: 'POST',
    url: '/api/bot',
    headers: { 'x-telegram-bot-api-secret-token': env.TELEGRAM_WEBHOOK_SECRET, 'content-type': 'application/json' },
    json: { update_id: id, message: { message_id: 55, chat: { id: 123, type: 'private' }, sticker: attachment } },
  }
}

test('both endpoints are off without server settings', async () => {
  assert.equal((await run(createPackHandler({}))).statusCode, 404)
  assert.equal((await run(createBotHandler({}), update())).statusCode, 404)
})

test('public pack import produces a checked ZIP in source order, then rate limits the same IP', async () => {
  const mock = fakeApi()
  const pack = createPackHandler(env, mock.request)
  const response = await run(pack)
  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['Content-Type'], 'application/zip')
  assert.equal(mock.calls[0].data.name, 'Happy')
  const archive = await JSZip.loadAsync(response.data, { checkCRC32: true })
  assert.deepEqual(Object.keys(archive.files), ['001.webp', '002.webm', '003.tgs'])
  assert.deepEqual(await archive.file('001.webp').async('nodebuffer'), source)
  await run(pack)
  await run(pack)
  assert.equal((await run(pack)).statusCode, 429)
})

test('malformed names, excess size, upstream paths, foreign origins and duplicate query keys fail closed', async () => {
  const mock = fakeApi({ stickers: [{ ...sticker, file_size: MAX_STICKER + 1 }] })
  const pack = createPackHandler(env, mock.request)
  for (const name of ['bad%20name', 'wrong%2Fid', 'A&name=B', '']) {
    assert.equal((await run(pack, { url: '/api/pack?name=' + name })).statusCode, 400)
  }
  assert.equal((await run(pack, { headers: { 'sec-fetch-site': 'cross-site' } })).statusCode, 403)
  assert.equal(mock.calls.length, 0)
  assert.equal((await run(pack)).statusCode, 413)
  const malformed = fakeApi({ path: '../unsafe' })
  assert.equal((await run(createPackHandler(env, malformed.request))).statusCode, 502)
  assert.ok(malformed.calls.every(c => !c.method.endsWith('.bin')))
})

test('bot ignores unauthenticated, duplicate, non-private and oversized updates', async () => {
  const mock = fakeApi()
  const bot = createBotHandler(env, mock.request)
  const bad = update()
  bad.headers['x-telegram-bot-api-secret-token'] = 'wrong'
  assert.equal((await run(bot, bad)).statusCode, 401)
  const group = update()
  group.json.message.chat.type = 'group'
  assert.equal((await run(bot, group)).statusCode, 204)
  assert.equal((await run(bot, { ...update(), json: { text: 'a'.repeat(70000) } })).statusCode, 413)
  assert.equal(mock.calls.length, 0)
  const valid = update(9, animation)
  assert.equal((await run(bot, valid)).statusCode, 200)
  assert.equal((await run(bot, valid)).statusCode, 204)
  assert.deepEqual(mock.calls.map(c => c.method), ['getMe', 'sendMessage'])
  assert.match(mock.calls[1].data.text, /animated/)
})

test('static sticker webhook converts a real WebP into a PNG document with transparency', async () => {
  const mock = fakeApi()
  const bot = createBotHandler(env, mock.request)
  const payload = update()
  payload.raw = JSON.stringify(payload.json)
  delete payload.json
  const response = await run(bot, payload)
  assert.equal(response.statusCode, 200)
  assert.deepEqual(mock.calls.map(c => c.method), ['getMe', 'getFile', 'example.bin', 'sendDocument'])
  const body = mock.calls.at(-1).data
  const start = body.indexOf(Buffer.from('89504e470d0a1a0a', 'hex'))
  assert.ok(start > 0)
  const info = await sharp(body.subarray(start)).metadata()
  assert.deepEqual([info.format, info.width, info.height, info.hasAlpha], ['png', 14, 20, true])
})

test('limiter expires, forwarded IP is opt-in and streaming bounds work on chunks', async () => {
  const allow = limiter(1, 5, 1)
  assert.ok(allow('a', 0))
  assert.ok(!allow('a', 2))
  assert.ok(!allow('b', 2))
  assert.ok(allow('b', 5))
  const req = { headers: { 'x-real-ip': '192.0.2.2' }, socket: { remoteAddress: '127.0.0.1' } }
  assert.equal(clientIp(req, {}), '127.0.0.1')
  assert.equal(clientIp(req, { TRUST_PROXY: '1' }), '192.0.2.2')
  await assert.rejects(boundedBytes([Buffer.alloc(2), Buffer.alloc(4)], 4), RangeError)
})
