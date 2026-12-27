import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  BLUEPRINT_LIMITS,
  buildSharedStickerPayload,
  dataUrlToBlob,
  generateShareId,
  sanitizeTags,
} from '../src/services/cloudShareOps.js'

const sampleWebpDataUrl = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='

test('sanitizeTags trims, deduplicates case-insensitively and caps at blueprint max', () => {
  const tags = sanitizeTags(' Cat , cat, Funny,  Reaction , Meme , Extra , Overflow ')
  assert.deepEqual(tags, ['Cat', 'Funny', 'Reaction', 'Meme', 'Extra'])
  assert.ok(tags.length <= BLUEPRINT_LIMITS.TAGS_MAX_COUNT)
})

test('generateShareId matches blueprint ID regex and length limit', () => {
  const id = generateShareId()
  assert.match(id, BLUEPRINT_LIMITS.ID_PATTERN)
  assert.ok(id.length >= 1 && id.length <= BLUEPRINT_LIMITS.ID_MAX)
})

test('buildSharedStickerPayload enforces blueprint schema and verified auth', () => {
  const validUser = {
    uid: 'user_123',
    emailVerified: true,
    displayName: 'Alex Creator',
    email: 'alex@example.com',
    photoURL: 'https://example.com/avatar.png',
  }
  const preview = {
    mimeType: 'image/webp',
    previewDataUrl: sampleWebpDataUrl,
    width: 512,
    height: 512,
  }

  const payload = buildSharedStickerPayload({
    id: 'stk_test123',
    user: validUser,
    title: 'Happy Cat',
    caption: 'Weekend mood',
    visibility: 'public',
    originalFormat: 'webp',
    preview,
    tags: ['cat', 'happy'],
  })

  assert.equal(payload.id, 'stk_test123')
  assert.equal(payload.ownerId, 'user_123')
  assert.equal('email' in payload, false)
  assert.equal(payload.visibility, 'public')
  assert.deepEqual(payload.tags, ['cat', 'happy'])

  assert.throws(() => buildSharedStickerPayload({
    id: 'stk_test123',
    user: { ...validUser, emailVerified: false },
    title: 'Happy Cat',
    preview,
  }), /verified/i)

  assert.throws(() => buildSharedStickerPayload({
    id: 'bad$id',
    user: validUser,
    title: 'Happy Cat',
    preview,
  }), /Invalid sticker ID/i)

  assert.throws(() => buildSharedStickerPayload({
    id: 'stk_test123',
    user: validUser,
    title: 'Happy Cat',
    preview: { ...preview, previewDataUrl: 'javascript:alert(1)' },
  }), /share limit/i)
})

test('dataUrlToBlob decodes valid image data URLs and rejects invalid URLs', async () => {
  const blob = dataUrlToBlob(sampleWebpDataUrl)
  assert.equal(blob.type, 'image/webp')
  assert.ok(blob.size > 0)
  assert.throws(() => dataUrlToBlob('https://example.com/evil.png'), /Invalid shared sticker/)
})

test('firebase-blueprint.json defines expected collections and no PII in SharedSticker', () => {
  const blueprint = JSON.parse(readFileSync(new URL('../firebase-blueprint.json', import.meta.url), 'utf8'))
  assert.ok(blueprint.entities.UserProfile)
  assert.ok(blueprint.entities.SharedSticker)
  assert.ok(blueprint.entities.StickerLike)
  assert.equal(blueprint.entities.SharedSticker.properties.email, undefined)
  assert.ok(blueprint.firestore['/users/{userId}'])
  assert.ok(blueprint.firestore['/sharedStickers/{stickerId}'])
  assert.ok(blueprint.firestore['/sharedStickers/{stickerId}/likes/{userId}'])
})
