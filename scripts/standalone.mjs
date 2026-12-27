import { build } from 'vite'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

// A separate, file://-ready build. Keep the ordinary website code-split.
const { output } = await build({
  mode: 'standalone',
  publicDir: false,
  build: {
    write: false,
    cssCodeSplit: false,
    // Include the 173 KB demo ZIP so the sample works without a network connection.
    assetsInlineLimit: 200000,
    modulePreload: false,
    rollupOptions: {
      input: 'src/main.jsx',
      output: { inlineDynamicImports: true },
    },
  },
})
const js = output.find(asset => asset.type === 'chunk' && asset.isEntry).code
const css = output.find(asset => asset.fileName.endsWith('.css')).source
let html = (await readFile('index.html', 'utf8'))
  .replace(/^ *<link rel="(?:apple-touch-icon|manifest)"[^>]*>\r?\n/gm, '')
  .replace(/<!--page-head-->[\s\S]*?<!--\/page-head-->|<!--page-head-->/, () => '<title>Universal Sticker Extractor</title><style>' + css + '</style>')
  .replace('<!--page-body-->', '')
  .replace('<script type="module" src="/src/main.jsx"></script>', () =>
    '<script type="module">' + js.replace(/<\/script/gi, tag => tag.replace('/', '\\/')) + '</script>')

// Inline every illustration and guide screenshot used by the interface.
const images = ['mark.svg', 'happy.svg', 'plane.svg', 'ghost.svg', 'heart.svg', 'folder.svg',
  'select-stickers.png', 'save-sticker.png']
for (const name of images) {
  const content = await readFile('public/' + name)
  const url = 'data:image/' + (name.endsWith('.svg') ? 'svg+xml' : 'png') + ';base64,' + content.toString('base64')
  html = html.replaceAll('"/' + name + '"', '"' + url + '"')
}
const licenses = await readFile('public/third-party-licenses.txt', 'utf8')
// Dependencies can contain HTML snippets. Only insert notices after the app module.
const bodyEnd = html.lastIndexOf('</body>')
if (bodyEnd < html.lastIndexOf('</script>') || /<\/script/i.test(licenses)) throw new Error('Unsafe standalone template')
html = html.slice(0, bodyEnd) + '<script type="text/plain" id="licenses">' + licenses + '</script>' + html.slice(bodyEnd)
await mkdir('standalone', { recursive: true })
await writeFile('standalone/Universal-Sticker-Extractor.html', html)
console.log('Created standalone/Universal-Sticker-Extractor.html')
