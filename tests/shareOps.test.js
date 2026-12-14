import assert from 'node:assert/strict'
import test from 'node:test'
import { canCopyPng, copyPng } from '../src/services/shareOps.js'
import { sanitizeUsernameInput, suggestUsername, CREATOR_LIMITS } from '../src/services/creatorOps.js'
import { buildSharedStickerPayload } from '../src/services/cloudShareOps.js'

function install(t, key, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, value })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, key, previous)
    else delete globalThis[key]
  })
}

test('copy is hidden when the browser cannot write PNGs', t => {
  install(t, 'navigator', {})
  install(t, 'ClipboardItem', { supports: () => false })
  assert.equal(canCopyPng(), false)
  navigator.clipboard = { write() {} }
  assert.equal(canCopyPng(), false)
})

test('write starts in the click gesture, before non-PNG encoding completes', async t => {
  const calls = []
  install(t, 'navigator', { clipboard: { write: ([item]) => { calls.push(item.data) } } })
  install(t, 'ClipboardItem', class {
    constructor(data) { this.data = data }
  })
  assert.equal(canCopyPng(), true)
  const png = new Blob(['png'], { type: 'image/png' })
  const other = new Blob(['gif'], { type: 'image/gif' })
  const deferred = Promise.withResolvers()
  const result = copyPng(other, () => deferred.promise)
  assert.equal(calls.length, 1)
  assert.equal(calls[0]['image/png'], deferred.promise)
  deferred.resolve(png)
  await result
  assert.equal(await calls[0]['image/png'], png)
  await copyPng(png, () => assert.fail('A PNG should pass through unchanged'))
  assert.equal(await calls[1]['image/png'], png)
})

test('creator username helpers enforce safe handle constraints and payload attribution', () => {
  assert.equal(sanitizeUsernameInput('@@Meme_King!99'), 'Meme_King99')
  const suggested = suggestUsername('Cool Guy!', 'abc123456')
  assert.ok(suggested.length >= CREATOR_LIMITS.USERNAME_MIN && suggested.length <= CREATOR_LIMITS.USERNAME_MAX)
  assert.match(suggested, CREATOR_LIMITS.USERNAME_PATTERN)

  const payload = buildSharedStickerPayload({
    id: 'stk_test123',
    user: { uid: 'uid_abc123', emailVerified: true, displayName: 'Google Name', email: 'a@b.com' },
    profile: { displayName: 'Meme Boss', username: 'meme_boss', avatarUrl: 'data:image/png;base64,iVBORw0KGgo=' },
    title: 'Funny Cat',
    visibility: 'public',
    originalFormat: 'png',
    preview: {
      mimeType: 'image/png',
      previewDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      width: 512,
      height: 512,
    },
    tags: ['funny', 'cat'],
  })
  assert.equal(payload.ownerName, 'Meme Boss')
  assert.equal(payload.ownerUsername, 'meme_boss')
  assert.equal(payload.likesCount, 0)
  assert.equal(payload.downloadsCount, 0)
})

