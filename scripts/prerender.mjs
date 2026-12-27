import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { pages } from '../src/data/pages.js'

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
    const html = template.replace(headPattern, () => head)
      .replace('<!--page-body-->', () => body)
    await writeFile('dist/' + file + '.html', html)
  }
  console.log('Prerendered ' + Object.keys(pages).length + ' pages, including 404.html.')
} finally {
  await vite.close()
}
