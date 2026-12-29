import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as loader from '../src/services/feedLoader.js'
import { fixture } from './fixtures/feed.js'

test('returning after three seconds does not reuse the first page', async t => {
  const key = loader.feedKey({ media: 'video', language: 'bn', prefs: {} })
  const rows = fixture(80)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const body = JSON.parse(init.body || '{}')
    calls.push(body)
    const items = rows.filter(x => !body.recentIds?.includes(x.canonicalId)).slice(0,20)
    return Response.json({ items, version: 2, hasMore: false })
  })
  const visit = loader.beginVisit?.({ viewer: 'guest', personalized: true, now: 10000 })
  const first = await loader.firstPage(key)
  loader.commitOpening?.(first)
  const next = loader.beginVisit?.({ viewer: 'guest', personalized: true, now: 13000 })
  const second = loader.readFeed(key) || await loader.firstPage(key)
  assert.equal(calls.length, 2, 'reload must perform a fresh lookup')
  assert.notEqual(visit.id, next.id)
  assert.equal(second.items.length, 20)
  assert.equal(calls[1].language,'bn')
  assert.deepEqual(calls[1].recentIds, first.items.map(x=>x.canonicalId))
  assert.ok(second.items.every(x=>!first.items.some(y=>x.canonicalId===y.canonicalId)))
})
