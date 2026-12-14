import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { preferredLanguage, translate } from '../src/i18n/t.js'

const json = async name => JSON.parse(await readFile(new URL('../src/i18n/' + name + '.json', import.meta.url), 'utf8'))
const hi = Object.assign({}, ...await Promise.all(['hi','help-hi','media-hi'].map(json)))
const en = await json('en')

test('Hindi catalog covers the English keys and has nonblank labels', () => {
  assert.deepEqual(Object.keys(hi).sort(), Object.keys(en).sort())
  for (const key of Object.keys(en)) {
    assert.equal(en[key], key)
    assert.ok(hi[key]?.trim(), key)
  }
})

test('language preference overrides the browser locale', () => {
  assert.equal(preferredLanguage(null, 'hi-IN'), 'hi')
  assert.equal(preferredLanguage('en', 'hi'), 'en')
  assert.equal(preferredLanguage('hi', 'en-US'), 'hi')
  assert.equal(preferredLanguage('unknown', 'fr'), 'en')
})

test('labels retain padding and unknown values pass through', () => {
  assert.equal(translate(' Try sample pack ', hi), ' उदाहरण पैक आज़माएँ ')
  assert.equal(translate('toString', hi), 'toString')
  assert.equal(translate('pack-12.zip', hi), 'pack-12.zip')
  assert.equal(translate(false, hi), false)
  assert.equal(translate(0, hi), 0)
})
