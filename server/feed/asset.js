export async function asset(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).end()
  // The bundled AI-generated starter pack (Pocket Reactions) has been removed.
  return res.status(404).end()
}
