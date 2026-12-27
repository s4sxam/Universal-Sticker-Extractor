import { Api } from 'grammy'
import JSZip from 'jszip'
import { clientIp, downloadSticker, end, limiter, MAX_PACK, MAX_STICKER, noStore, telegramClient } from '../service.js'

export function createPackHandler(env, request = fetch) {
  const token = env.TELEGRAM_BOT_TOKEN
  const enabled = env.ENABLE_PACK_IMPORT === '1' && token
  const api = enabled ? new Api(token, telegramClient(request)) : null
  const maxBytes = env.VERCEL === '1' ? 4 * 1024 * 1024 : MAX_PACK
  const allow = limiter(3)
  let active = 0

  return async function pack(req, res) {
    noStore(res)
    if (!api) return end(res, 404)
    if (req.method !== 'GET') return end(res, 405)
    if (req.headers['sec-fetch-site'] === 'cross-site') return end(res, 403)
    const query = new URL(req.url, 'https://localhost').searchParams
    const name = query.get('name')
    if (query.size !== 1 || !name || !/^[a-z0-9_]{1,64}$/i.test(name)) return end(res, 400)
    if (active >= 3 || !allow(clientIp(req, env))) return end(res, 429)

    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(50_000)])
    const abort = () => controller.abort()
    res.once('close', abort)
    active++
    try {
      const { stickers } = await api.getStickerSet(name, signal)
      if (!Array.isArray(stickers) || !stickers.length) return end(res, 404)
      if (stickers.length > 120 || stickers.some(s => s.file_size > MAX_STICKER) ||
        stickers.reduce((sum, s) => sum + (s.file_size ?? 0), 0) > maxBytes) return end(res, 413)
      const zip = new JSZip()
      let bytes = 0
      for (let i = 0; i < stickers.length; i += 4) {
        signal.throwIfAborted()
        const group = await Promise.all(stickers.slice(i, i + 4).map(s => downloadSticker(api, s, token, request, signal)))
        for (const [offset, { data, ext }] of group.entries()) {
          bytes += data.length
          if (bytes > maxBytes) return end(res, 413)
          zip.file(String(i + offset + 1).padStart(3, '0') + '.' + ext, data)
        }
      }
      const output = await zip.generateAsync({ type: 'nodebuffer', streamFiles: true })
      signal.throwIfAborted()
      if (output.length > maxBytes) return end(res, 413)
      res.setHeader('Content-Type', 'application/zip')
      res.setHeader('Content-Length', output.length)
      res.setHeader('Content-Disposition', 'attachment; filename="' + name + '.zip"')
      res.end(output)
    } catch (error) {
      if (error instanceof RangeError) return end(res, 413)
      if (error.error_code === 400) return end(res, 404)
      if (error.error_code === 429) return end(res, 429)
      end(res, signal.aborted ? 504 : 502)
    } finally {
      res.off('close', abort)
      controller.abort()
      active--
    }
  }
}

export default createPackHandler(process.env)
