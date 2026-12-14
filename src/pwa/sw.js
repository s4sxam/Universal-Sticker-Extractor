const assets = __ASSETS__
const shell = 'sticker-shell-__VERSION__'
const transfer = 'sticker-inbox-v1'
const models = 'sticker-cutout-v1'
const maxBytes = __BYTES__

self.addEventListener('install', event => {
  event.waitUntil(caches.open(shell).then(cache => cache.addAll(assets)))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('sticker-shell-') && key !== shell) await caches.delete(key)
    }
    await discardExpired()
    await self.clients.claim()
  })())
})

async function discardExpired() {
  const cache = await caches.open(transfer)
  for (const key of await cache.keys()) {
    const stamp = Number(new URL(key.url).searchParams.get('t'))
    if (!stamp || Date.now() - stamp > 120000) await cache.delete(key)
  }
}

async function acceptShare(request) {
  const home = new URL('/', self.location.origin)
  try {
    await discardExpired()
    const file = (await request.formData()).get('pack')
    if (!(file instanceof File) || !/\.zip$/i.test(file.name) || file.size > maxBytes) throw new Error()
    const token = crypto.randomUUID()
    const now = Date.now()
    const key = '/__sticker-inbox/' + token + '?t=' + now
    const cache = await caches.open(transfer)
    await cache.put(key, new Response(file, { headers: { 'X-Name': encodeURIComponent(file.name) } }))
    home.searchParams.set('shared', token)
    home.searchParams.set('t', now)
  } catch {
    home.searchParams.set('shared', 'invalid')
  }
  return Response.redirect(home.href, 303)
}

async function load(url, request) {
  const cache = await caches.open(shell)
  const page = url.pathname === '/' ? '/index.html' : url.pathname.replace(/\/$/, '') + '.html'
  const key = assets.includes(page) ? page : url.pathname
  if (request.mode === 'navigate') {
    try {
      const response = await fetch(request)
      if (response.ok && assets.includes(key)) {
        await cache.put(key, response.clone()).catch(() => {})
      }
      return response
    } catch {
      return (await cache.match(key)) || (await cache.match('/index.html')) || Response.error()
    }
  }
  if (assets.includes(key)) {
    const saved = await cache.match(key)
    if (saved) return saved
  }
  if (url.pathname === '/ai/u2netp.onnx' || /^\/assets\/ort-wasm-[\w.-]+\.wasm$/.test(url.pathname)) {
    const runtime = await caches.open(models)
    const hit = await runtime.match(request)
    if (hit) return hit
    const result = await fetch(request)
    if (result.ok) await runtime.put(request, result.clone()).catch(() => {})
    return result
  }
  return fetch(request)
}

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/__/')) return
  if (request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(acceptShare(request))
  } else if (request.method === 'GET') {
    if (request.mode === 'navigate') event.waitUntil(discardExpired())
    event.respondWith(load(url, request))
  }
})
