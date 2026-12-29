import { providerFlags } from './server/feed/providers.js'
import { endpoint } from './server/feed/handler.js'
import { maintenance } from './server/feed/maintenance.js'
import { asset } from './server/feed/asset.js'
import express, { type Request, type Response } from 'express'
import compression from 'compression'
import fs from 'node:fs'
import path from 'node:path'
import { listMemes, proxyMemeImage } from './server/meme-api.js'
import { listVideoMemes, proxyMemeVideo } from './server/video-meme-api.js'
import { listSoundFx, proxySoundFxAudio } from './server/sound-fx-api.js'
import { handleFetchMeme } from './server/url-fetcher.js'
import {
  handleFreesoundApi,
  handleImgflipApi,
  handleMemeApiRoute,
  handleMemegenApi,
  handleProviderStatus,
  handleStreamDirectUpload,
  handleStreamWebhook,
  handleWikimediaApi,
} from './server/providers/routes.js'

const PORT = Number(process.env.PORT) || 3000
const IS_PROD = process.env.NODE_ENV === 'production'

async function startServer() {
  const app = express()
  app.disable('x-powered-by')
  // Compress text and the feed. Leave byte range and binary media responses intact.
  app.use(compression({
    level: 5,
    threshold: 768,
    filter: (req: Request, res: Response) =>
      !req.headers.range && !/^\/api\/(?:meme-image|meme-video|sound-fx-audio|fetch-meme)\b/.test(req.path) &&
      compression.filter(req, res),
  }))
  if (IS_PROD) app.use('/assets', express.static(path.resolve('dist/assets'), {
    immutable: true, maxAge: '1y', index: false,
    setHeaders(res, file) {
      if (!/-[\w-]{8,}\.(js|css|woff2?|webp|png|svg)$/.test(file)) res.setHeader('Cache-Control', 'public, max-age=3600')
    },
  }))
  app.use('/api/fetch-meme', express.json({ limit: '16kb' }))
  app.use('/api/memes', express.json({ limit: '128kb' }))
  app.use('/api/video-memes', express.json({ limit: '128kb' }))
  app.use('/api/sound-fx', express.json({ limit: '128kb' }))
  app.use('/api/stream/direct-upload', express.json({ limit: '8kb' }))
  app.use('/api/stream/webhook', express.raw({ type: '*/*', limit: '64kb' }))

  for(const name of ['feed','feed-controls','feed-events','feed-reports']){
    app.post('/api/'+name, express.json({ limit:name==='feed-events'?'32kb':'64kb' }), endpoint(name))
  }
  app.get('/api/feed-providers', providerFlags)
  app.get('/api/feed-jobs', maintenance)
  app.get('/api/feed-asset', asset)
  app.get('/api/providers/status', handleProviderStatus)
  app.get('/api/providers/imgflip', handleImgflipApi)
  app.get('/api/providers/memegen', handleMemegenApi)
  app.get('/api/providers/meme-api', handleMemeApiRoute)
  app.get('/api/providers/wikimedia', handleWikimediaApi)
  app.get('/api/providers/freesound', handleFreesoundApi)
  app.post('/api/stream/direct-upload', handleStreamDirectUpload)
  app.post('/api/stream/webhook', handleStreamWebhook)
  app.get('/api/memes', listMemes)
  app.post('/api/memes', listMemes)
  app.get('/api/meme-image', proxyMemeImage)
  app.get('/api/video-memes', listVideoMemes)
  app.post('/api/video-memes', listVideoMemes)
  app.get('/api/meme-video', proxyMemeVideo)
  app.get('/api/sound-fx', listSoundFx)
  app.post('/api/sound-fx', listSoundFx)
  app.get('/api/sound-fx-audio', proxySoundFxAudio)
  app.post('/api/fetch-meme', handleFetchMeme)

  if (!IS_PROD) {
    const { createServer } = await import('vite')
    const vite = await createServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else {
    const distDir = path.resolve(process.cwd(), 'dist')
    app.use(express.static(distDir, { extensions: ['html'] }))
    app.use((_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html')
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile)
      } else {
        res.status(404).send('Build not found. Run npm run build first.')
      }
    })
  }

  const host=process.env.HOST||'0.0.0.0'
  app.listen(PORT, host, () => {
    console.log(`Server listening on http://${host}:${PORT}`)
  })
}

startServer().catch(err => {
  console.error('Server startup failed:', err)
  process.exit(1)
})
