import {
  handleFreesoundApi,
  handleImgflipApi,
  handleMemeApiRoute,
  handleMemegenApi,
  handleProviderStatus,
  handleWikimediaApi,
} from '../../server/providers/routes.js'

const ROUTES = {
  status: handleProviderStatus,
  imgflip: handleImgflipApi,
  memegen: handleMemegenApi,
  'meme-api': handleMemeApiRoute,
  wikimedia: handleWikimediaApi,
  freesound: handleFreesoundApi,
}

export default function handle(req, res) {
  const provider = new URL(req.url || '/', 'https://localhost').pathname.split('/').pop()
  const fn = Object.hasOwn(ROUTES, provider) && ROUTES[provider]
  if (!fn) return res.status(404).json({ error: 'Unknown provider route.' })
  return fn(req, res)
}
