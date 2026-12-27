import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { androidConfig, iosConfig, validAppId } from '../configure.mjs'

const id = '123456789'
function template(name, file) {
  const archive = fileURLToPath(new URL('../node_modules/@capacitor/cli/assets/' + name + '-template.tar.gz', import.meta.url))
  return execFileSync('tar', ['-xOf', archive, file], { encoding: 'utf8' })
}

test('reject settings that could introduce markup into a generated host', () => {
  for (const value of [null, '', '0', '1234<', 'a1234', '1'.repeat(100)]) assert.equal(validAppId(value), false)
  assert.ok(validAppId(id))
})

test('Android integration matches installed Capacitor sources and runs repeatedly', () => {
  const activity = template('android', 'app/src/main/java/com/getcapacitor/myapp/MainActivity.java')
  const manifest = template('android', 'app/src/main/AndroidManifest.xml')
  const next = androidConfig(activity, manifest, id)
  assert.ok(next.activity.indexOf('registerPlugin(') < next.activity.indexOf('super.onCreate'))
  assert.match(next.manifest, /com.instagram.android/)
  assert.match(next.paths, /path="sticker-stories\/"/)
  assert.doesNotMatch(next.paths, /external-path/)
  assert.deepEqual(androidConfig(next.activity, next.manifest, id), next)
  assert.throws(() => androidConfig('', '', id), /template/)
})

test('iOS integration binds the current SwiftUI template and registers the Instagram scheme once', () => {
  const view = template('ios-spm', 'App/App/CapacitorView.swift')
  const plist = template('ios-spm', 'App/App/Info.plist')
  const plugin = readFileSync(new URL('../plugin/StickerStoryPlugin.swift', import.meta.url), 'utf8')
  const next = iosConfig(view, plist, plugin, id)
  assert.match(next.view, /StickerBridgeController\(\)/)
  assert.match(next.view, /registerPluginInstance/)
  assert.match(next.plist, /instagram-stories/)
  assert.deepEqual(iosConfig(next.view, next.plist, plugin, id), next)
  const changed = iosConfig(next.view, next.plist, plugin, '654321')
  assert.match(changed.plist, /654321/)
  assert.ok(!changed.plist.includes(id))
})
