import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'

const root = new URL('./', import.meta.url)
const source = await readFile(new URL('../standalone/Universal-Sticker-Extractor.html', root), 'utf8')
const marker = '<script type="module">'
if (!source.includes(marker)) throw new Error('Run npm run standalone from the web project before preparing the native wrapper.')
await mkdir(new URL('www/', root), { recursive: true })
const files = [
  ['node_modules/@capacitor/core/dist/index.js', 'capacitor-core.js'],
  ['node_modules/@capacitor/core/LICENSE', 'capacitor-license.txt'],
  ['plugin/bridge.js', 'bridge.js'],
]
for (const [from, to] of files) {
  await copyFile(new URL(from, root), new URL('www/' + to, root))
}
const html = source.replace(marker, '<script type="module" src="./bridge.js"></script>\n' + marker)
const license = await readFile(new URL('www/capacitor-license.txt', root), 'utf8')
await writeFile(new URL('www/index.html', root), html.replace('id="licenses">', () => 'id="licenses">Capacitor\n' + license + '\n'))
console.log('Created native/www with the offline web bundle and the Story bridge.')
