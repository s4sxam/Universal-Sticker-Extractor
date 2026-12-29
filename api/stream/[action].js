import { handleStreamDirectUpload, handleStreamWebhook } from '../../server/providers/routes.js'

export default function handle(req, res) {
  const action = new URL(req.url || '/', 'https://localhost').pathname.split('/').pop()
  if (action === 'direct-upload') return handleStreamDirectUpload(req, res)
  if (action === 'webhook') return handleStreamWebhook(req, res)
  return res.status(404).json({ error: 'Unknown stream route.' })
}
