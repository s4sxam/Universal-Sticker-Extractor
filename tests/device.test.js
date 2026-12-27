import test from 'node:test'
import assert from 'node:assert/strict'
import { detectOs } from '../src/data/instagramSteps.js'

test('Instagram instructions distinguish phones, iPads in desktop mode and desktop browsers', () => {
  assert.equal(detectOs({ userAgent: 'iPhone' }), 'ios')
  assert.equal(detectOs({ userAgent: 'Macintosh', maxTouchPoints: 5 }), 'ios')
  assert.equal(detectOs({ userAgent: 'Macintosh', maxTouchPoints: 0 }), 'desktop')
  assert.equal(detectOs({ userAgent: 'Android 15' }), 'android')
  assert.equal(detectOs(), 'desktop')
})
