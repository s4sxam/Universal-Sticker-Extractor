import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { MAX_BYTES } from '../src/services/limits.js'

const source = await readFile('src/pwa/sw.js', 'utf8')
const assets = []
const hash = createHash('sha256').update(source)
for (const entry of (await readdir('dist', { recursive: true, withFileTypes: true }))) {
  if (!entry.isFile() || entry.name === 'sw.js') continue
  const path = (entry.parentPath + '/' + entry.name).replaceAll('\\', '/').replace(/^.*?dist\//, '')
  if (path.startsWith('ai/') || /\.wasm$/.test(path) || path.startsWith('google')) continue
  hash.update(path).update(await readFile('dist/' + path))
  assets.push('/' + path)
}
const version = hash.digest('hex').slice(0, 14)
await writeFile('dist/sw.js', source.replace('__ASSETS__', JSON.stringify(assets)).replace('__VERSION__', version).replace('__BYTES__', MAX_BYTES))
console.log('Offline shell', version, assets.length, 'files')
