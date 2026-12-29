import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixtures/feed.js'
import { eligible, permitted, approvedProvider } from '../server/library/policy.js'
const sources = { fixture: {mode:'rankable', reviewed:true} }
test('eligibility and individual grants fail closed', () => {
  const [row] = fixture(1)
  assert.equal(eligible(row), false)
  assert.ok(eligible(row, Date.now(), sources))
  for (const patch of [{state:undefined},{visibility:'unlisted'},{revokedAt:1},{expiresAt:'bad'},{expiresAt:'2020-01-01'},{permissions:{preview:true}},{sensitive:true},{videoUrl:''}]) {
    assert.equal(eligible({...row,...patch}, Date.now(), sources), false)
  }
  assert.equal(permitted({...row,sourceOnly:true,permissions:{download:true}}, 'download', Date.now(), sources),false)
  for (const key of ['reddit','bcat','klipy','constructor','youtube']) assert.equal(approvedProvider(key),false)
})
