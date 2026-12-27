import express, { type Request, type Response } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { listMemes, proxyMemeImage, warmMemeCache } from './server/meme-api.js'
import { listVideoMemes, proxyMemeVideo, warmVideoMemeCache } from './server/video-meme-api.js'
import { listSoundFx, proxySoundFxAudio, warmSoundFxCache } from './server/sound-fx-api.js'
import { handleFetchMeme } from './server/url-fetcher.js'

const PORT = Number(process.env.PORT) || 3000
const IS_PROD = process.env.NODE_ENV === 'production'

async function startServer() {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api/fetch-meme', express.json({ limit: '16kb' }))
  app.use('/api/memes', express.json({ limit: '128kb' }))
  app.use('/api/video-memes', express.json({ limit: '128kb' }))
  app.use('/api/sound-fx', express.json({ limit: '128kb' }))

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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`)
    warmMemeCache()
    warmVideoMemeCache()
    warmSoundFxCache()
  })
}

startServer().catch(err => {
  console.error('Server startup failed:', err)
  process.exit(1)
})
