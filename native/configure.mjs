import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./', import.meta.url))

function replaceRequired(text, from, to) {
  const result = text.replace(from, () => to)
  if (result === text) throw new Error('Unexpected Capacitor template. Check your generated project before applying the Story plugin.')
  return result
}

export function validAppId(value) {
  return typeof value === 'string' && /^[1-9][0-9]{3,24}$/.test(value)
}

export function androidConfig(activity, manifest, appId) {
  if (!validAppId(appId)) throw new Error('Set META_APP_ID to your numeric Facebook App ID.')
  const statement = 'registerPlugin(StickerStoryPlugin.class);'
  if (!activity.includes(statement)) {
    activity = replaceRequired(activity, 'super.onCreate(savedInstanceState);',
      statement + '\n        super.onCreate(savedInstanceState);')
  }
  if (!manifest.includes('android:name="com.instagram.android"')) {
    const query = '<package android:name="com.instagram.android" />'
    manifest = manifest.includes('</queries>')
      ? replaceRequired(manifest, '</queries>', '    ' + query + '\n    </queries>')
      : replaceRequired(manifest, '<application', '<queries>\n        ' + query + '\n    </queries>\n\n    <application')
  }
  if (!manifest.includes('android:resource="@xml/file_paths"') ||
    !manifest.includes('android:name="androidx.core.content.FileProvider"')) throw new Error('FileProvider missing.')
  const strings = '<resources><string name="sticker_story_app_id" translatable="false">' + appId + '</string></resources>\n'
  const paths = '<paths><cache-path name="story_assets" path="sticker-stories/" /></paths>\n'
  return { activity, manifest, strings, paths }
}

export function iosConfig(view, plist, plugin, appId) {
  if (!validAppId(appId)) throw new Error('Set META_APP_ID to your numeric Facebook App ID.')
  if (!view.includes('StickerBridgeController()')) {
    view = replaceRequired(view, 'CAPBridgeViewController()', 'StickerBridgeController()')
  }
  const start = '// BEGIN Universal Sticker Story'
  const end = '// END Universal Sticker Story'
  const pluginCode = start + '\n' + plugin.trimEnd() + '\n' + end
  if (view.includes(start)) {
    const last = view.indexOf(end, view.indexOf(start))
    if (last < 0) throw new Error('Incomplete Story plugin marker.')
    view = view.slice(0, view.indexOf(start)) + pluginCode + view.slice(last + end.length)
  } else {
    view = view.trimEnd() + '\n\n' + pluginCode + '\n'
  }
  const key = '<key>StickerStoryAppID</key>'
  if (plist.includes(key)) {
    plist = plist.replace(/<key>StickerStoryAppID<\/key>\s*<string>[^<]*<\/string>/,
      key + '\n\t<string>' + appId + '</string>')
  } else {
    plist = replaceRequired(plist, '<dict>', '<dict>\n\t' + key + '\n\t<string>' + appId + '</string>')
  }
  if (!plist.includes('<string>instagram-stories</string>')) {
    const list = '<key>LSApplicationQueriesSchemes</key>'
    const item = '<string>instagram-stories</string>'
    plist = plist.includes(list)
      ? replaceRequired(plist, /<key>LSApplicationQueriesSchemes<\/key>\s*<array>/, list + '\n\t<array>\n\t\t' + item)
      : replaceRequired(plist, '<dict>', '<dict>\n\t' + list + '\n\t<array>\n\t\t' + item + '\n\t</array>')
  }
  return { view, plist }
}

export async function configure(platform, appId, directory = root) {
  if (!validAppId(appId)) throw new Error('Set META_APP_ID to your numeric Facebook App ID.')
  const read = path => readFile(join(directory, path), 'utf8')
  const write = (path, source) => writeFile(join(directory, path), source)
  if (platform === 'android') {
    const { appId: pkg } = JSON.parse(await read('capacitor.config.json'))
    if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(pkg)) throw new Error('Use a valid Android package name.')
    const main = 'android/app/src/main/'
    const src = main + 'java/' + pkg.replaceAll('.', '/') + '/'
    const plugin = await read('plugin/StickerStoryPlugin.kt')
    const update = androidConfig(await read(src + 'MainActivity.java'), await read(main + 'AndroidManifest.xml'), appId)
    await mkdir(join(directory, main + 'res/values'), { recursive: true })
    await write(src + 'StickerStoryPlugin.kt', plugin.replace('package app.universal.stickers', 'package ' + pkg))
    await write(src + 'MainActivity.java', update.activity)
    await write(main + 'AndroidManifest.xml', update.manifest)
    await write(main + 'res/values/sticker_story.xml', update.strings)
    await write(main + 'res/xml/file_paths.xml', update.paths)
  } else if (platform === 'ios') {
    const base = 'ios/App/App/'
    const update = iosConfig(await read(base + 'CapacitorView.swift'), await read(base + 'Info.plist'),
      await read('plugin/StickerStoryPlugin.swift'), appId)
    await write(base + 'CapacitorView.swift', update.view)
    await write(base + 'Info.plist', update.plist)
  } else throw new Error('Specify android or ios.')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await configure(process.argv[2], process.env.META_APP_ID)
  console.log('Configured Story sharing for ' + process.argv[2] + '. Run npx cap sync ' + process.argv[2] + '.')
}
