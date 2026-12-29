import { createDirectUpload, isStreamConfigured, verifyStreamWebhookSignature } from './cloudflare-stream.js'
import { searchFreesound } from './freesound.js'
import { cleanText, disabledList } from './http.js'
import { searchImgflipMemes } from './imgflip.js'
import { getLiveCatalogStats } from './live-catalog.js'
import { EXTRA_MEME_SUBREDDITS, fetchRandomMemeBatch } from './meme-api.js'
import { fetchMemegenTemplates } from './memegen.js'
import { searchWikimediaCommons } from './wikimedia.js'

function getParam(req, name) {
  if (req.query && typeof req.query[name] === 'string') return req.query[name]
  try {
    return new URL(req.url || '/', 'http://localhost').searchParams.get(name) || ''
  } catch {
    return ''
  }
}

export function handleProviderStatus(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).end()
  const disabled = disabledList(process.env)
  return res.json({
    imgflip: { enabled: !disabled.has('imgflip'), searchApi: Boolean(process.env.IMGFLIP_API_KEY?.trim()) },
    memegen: { enabled: !disabled.has('memegen') },
    wikimedia: { enabled: !disabled.has('wikimedia') },
    banglameme: { enabled: !disabled.has('banglameme') },
    soupup: { enabled: !disabled.has('soupup') },
    memeapi: { enabled: !disabled.has('memeapi'), extraSubreddits: EXTRA_MEME_SUBREDDITS.map((x) => x.subreddit) },
    memedesh: { enabled: !disabled.has('memedesh') },
    teluguadda: { enabled: !disabled.has('teluguadda') },
    myinstants: { enabled: !disabled.has('myinstants') },
    freesound: { enabled: !disabled.has('freesound') && Boolean(process.env.FREESOUND_API_KEY?.trim()), configured: Boolean(process.env.FREESOUND_API_KEY?.trim()) },
    klipy: { enabled: !disabled.has('klipy') && Boolean(process.env.VITE_KLIPY_APP_KEY?.trim()), configured: Boolean(process.env.VITE_KLIPY_APP_KEY?.trim()) },
    giphy: { enabled: !disabled.has('giphy') && Boolean(process.env.VITE_GIPHY_APP_KEY?.trim()), configured: Boolean(process.env.VITE_GIPHY_APP_KEY?.trim()) },
    cloudflareStream: { enabled: isStreamConfigured(process.env), configured: isStreamConfigured(process.env) },
    catalog: getLiveCatalogStats(),
  })
}

export async function handleMemeApiRoute(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).end()
  if (disabledList(process.env).has('memeapi')) return res.status(503).json({ error: 'Meme API provider disabled.' })
  try {
    const subreddit = getParam(req, 'sub') || getParam(req, 'subreddit') || 'memes'
    const count = Number(getParam(req, 'count')) || 25
    const lang = cleanText(getParam(req, 'lang'), 8) || 'en'
    const region = lang === 'en' ? 'global' : 'in'
    const items = await fetchRandomMemeBatch({ subreddit, count, language: lang, region })
    return res.json({ provider: 'memeapi', subreddit, items, hasMore: true })
  } catch (err) {
    if (err?.status === 400) return res.status(400).json({ error: err.message })
    return res.status(502).json({ error: 'Meme API unavailable right now.' })
  }
}

export async function handleImgflipApi(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=300')
  if (req.method !== 'GET') return res.status(405).end()
  if (disabledList(process.env).has('imgflip')) return res.status(503).json({ error: 'Imgflip provider disabled.' })
  try {
    const q = getParam(req, 'q')
    const result = await searchImgflipMemes(q)
    return res.json({ provider: 'imgflip', ...result })
  } catch {
    return res.status(502).json({ error: 'Imgflip unavailable right now.' })
  }
}

export async function handleMemegenApi(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=300')
  if (req.method !== 'GET') return res.status(405).end()
  if (disabledList(process.env).has('memegen')) return res.status(503).json({ error: 'Memegen provider disabled.' })
  try {
    const q = cleanText(getParam(req, 'q'), 100).toLowerCase()
    const items = await fetchMemegenTemplates()
    const filtered = q
      ? items.filter((item) => item.title.toLowerCase().includes(q) || item.aliases?.some((a) => a.includes(q)))
      : items
    return res.json({ provider: 'memegen', items: filtered })
  } catch {
    return res.status(502).json({ error: 'Memegen unavailable right now.' })
  }
}

export async function handleWikimediaApi(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=180')
  if (req.method !== 'GET') return res.status(405).end()
  if (disabledList(process.env).has('wikimedia')) return res.status(503).json({ error: 'Wikimedia Commons provider disabled.' })
  try {
    const query = getParam(req, 'q')
    const type = getParam(req, 'type') || 'image'
    const offset = Number(getParam(req, 'offset')) || 0
    const limit = Number(getParam(req, 'limit')) || 16
    const result = await searchWikimediaCommons({ query, type, offset, limit })
    return res.json({ provider: 'wikimedia', type, ...result })
  } catch {
    return res.status(502).json({ error: 'Wikimedia Commons unavailable right now.' })
  }
}

export async function handleFreesoundApi(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.status(405).end()
  if (disabledList(process.env).has('freesound')) return res.status(503).json({ error: 'Freesound provider disabled.' })
  try {
    const query = getParam(req, 'q') || 'crowd gasp'
    const page = Number(getParam(req, 'page')) || 1
    const result = await searchFreesound({ query, page })
    if (!result.configured) {
      return res.status(503).json({ configured: false, items: [], error: 'FREESOUND_API_KEY is not configured on the server.' })
    }
    return res.json({ provider: 'freesound', ...result })
  } catch {
    return res.status(502).json({ error: 'Freesound unavailable right now.' })
  }
}

export async function handleStreamDirectUpload(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.status(405).end()
  if (!isStreamConfigured(process.env)) {
    return res.status(503).json({ configured: false, error: 'Cloudflare Stream credentials are not configured on the server.' })
  }
  const authHeader = String(req.headers.authorization || '')
  if (!authHeader.startsWith('Bearer ') || authHeader.length < 20) {
    return res.status(401).json({ error: 'Authentication required to request a creator upload URL.' })
  }
  try {
    const maxDurationSeconds = Number(req.body?.maxDurationSeconds) || 60
    const result = await createDirectUpload({ maxDurationSeconds })
    return res.json(result)
  } catch (err) {
    const status = err?.status || 502
    return res.status(status).json({ error: err?.message || 'Could not initialize upload.' })
  }
}

export async function handleStreamWebhook(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).end()
  const rawBody = typeof req.rawBody === 'string'
    ? req.rawBody
    : Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : JSON.stringify(req.body || {})
  const signature = req.headers['webhook-signature'] || ''
  if (!verifyStreamWebhookSignature(rawBody, signature)) {
    return res.status(401).json({ error: 'Invalid webhook signature.' })
  }
  let payload = {}
  try { payload = JSON.parse(rawBody) } catch { return res.status(400).json({ error: 'Invalid JSON.' }) }
  const uid = String(payload?.uid || '')
  const state = payload?.status?.state || 'unknown'
  return res.json({ accepted: true, uid, state })
}
