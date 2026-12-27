import { PassThrough } from 'node:stream'
import { renderToPipeableStream, renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server.js'
import App from './App'
import { getOrigin, pages } from './data/pages'
import { metaTags, pageSchema } from './data/schema'

function renderBody(path) {
  return new Promise((resolve, reject) => {
    const output = new PassThrough()
    let html = ''
    output.setEncoding('utf8')
    output.on('data', chunk => { html += chunk })
    output.on('end', () => resolve(html))
    output.on('error', reject)

    // Wait for lazy guide routes before flushing HTML so hydration sees the final content.
    const stream = renderToPipeableStream(
      <StaticRouter location={path}><App /></StaticRouter>,
      { onAllReady: () => stream.pipe(output), onError: reject, onShellError: reject },
    )
  })
}

export async function render(path) {
  const siteOrigin = getOrigin()
  // The tab, category, search, and local preferences determine the first feed.
  // Only its metadata is static, as on individual share and creator pages.
  const isDynamicRoute = path === '/shared' || path === '/share' || path === '/creator'
  const [body, schema] = await Promise.all([
    isDynamicRoute ? '' : renderBody(path),
    pageSchema(path, siteOrigin),
  ])
  const head = renderToStaticMarkup(<>
    <title>{pages[path].title}</title>
    <link rel="canonical" href={siteOrigin + path} />
    {metaTags(path, siteOrigin).map(tag => <meta key={tag.name || tag.property} {...tag} />)}
    {schema && <script type="application/ld+json" data-schema={path}
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replaceAll('<', '\\u003c') }} />}
  </>)
  return { head, body }
}
