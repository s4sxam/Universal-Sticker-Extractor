import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { pages } from '../src/data/pages.js'

const files = await readdir('dist/assets')
const start = files.find((file) => /^feed-start-[\w-]+\.js$/.test(file))
const shared = files.find((file) => /^SharedPage-[\w-]+\.js$/.test(file))
const library = files.find((file) => /^library-[\w-]+\.js$/.test(file))
const sharedCSS = files.find((file) => /^SharedPage-[\w-]+\.css$/.test(file))
if (!start || !shared) throw new Error('Library entry missing from production build')
const feedHead = [
  '<script type="module" async crossorigin fetchpriority="high" src="/assets/' + start + '"></script>',
  library ? '<link rel="modulepreload" crossorigin href="/assets/' + library + '">' : '',
  '<link rel="modulepreload" crossorigin href="/assets/' + shared + '">',
  sharedCSS ? '<link rel="preload" as="style" href="/assets/' + sharedCSS + '">' : '',
].join('\n    ')
const template = await readFile('dist/index.html', 'utf8')
if (!template.includes('<!--page-head-->') || !template.includes('<!--page-body-->')) {
  throw new Error('Missing prerender slots in dist/index.html. Run vite build before prerendering.')
}

// Use the project's JSX transform without starting a network server or a file watcher.
const vite = await createServer({
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
try {
  const { render } = await vite.ssrLoadModule('/src/prerender.jsx')
  for (const path of Object.keys(pages)) {
    const { head, body } = await render(path)
    const file = path === '/' ? 'index' : path.slice(1)
    const headPattern = template.includes('<!--/page-head-->')
      ? /<!--page-head-->[\s\S]*?<!--\/page-head-->/
      : '<!--page-head-->'
    const pageTemplate = path === '/shared' ? template.replace('<head>', '<head>\n    ' + feedHead) : template
    const html = pageTemplate.replace(headPattern, () => head).replace('<!--page-body-->', () => body)
    await writeFile('dist/' + file + '.html', html)
  }
  console.log('Prerendered ' + Object.keys(pages).length + ' pages, including 404.html.')
} finally {
  await vite.close()
}
