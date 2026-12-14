import { timingSafeEqual } from 'node:crypto'
import { Readable } from 'node:stream'
import { Bot, InputFile, webhookCallback } from 'grammy'
import sharp from 'sharp'
import { boundedBytes, downloadSticker, end, limiter, MAX_UPDATE, noStore, telegramClient } from '../service.js'

function authentic(header, secret) {
  if (typeof header !== 'string') return false
  const value = Buffer.from(header)
  const expected = Buffer.from(secret)
  return value.length === expected.length && timingSafeEqual(value, expected)
}

async function readUpdate(req) {
  if (Number(req.headers['content-length']) > MAX_UPDATE) throw new RangeError('Update too large')
  // Vercel can provide parsed JSON while Node provides the original stream.
  let data = req.body
  if (data === undefined) data = await boundedBytes(req, MAX_UPDATE)
  else if (typeof data === 'string') data = Buffer.from(data)
  else if (!Buffer.isBuffer(data)) data = Buffer.from(JSON.stringify(data))
  if (data.length > MAX_UPDATE) throw new RangeError('Update too large')
  return JSON.parse(data.toString('utf8'))
}

export function createBotHandler(env, request = fetch) {
  const token = env.TELEGRAM_BOT_TOKEN
  const secret = env.TELEGRAM_WEBHOOK_SECRET
  const enabled = env.ENABLE_STICKER_BOT === '1' && token && typeof secret === 'string' && /^[a-zA-Z0-9_-]{16,256}$/.test(secret)
  const bot = enabled ? new Bot(token, { client: telegramClient(request) }) : null
  const site = env.EXTRACTOR_URL || 'https://telegram-sticker-extractor.vercel.app/'
  const allow = limiter(10)
  const unseen = limiter(1, 10 * 60_000, 8192)

  bot?.on('message', async ctx => {
    const sticker = ctx.msg.sticker
    if (!sticker) {
      if (ctx.msg.text?.startsWith('/start')) await ctx.reply('Send a static sticker to receive a PNG. This bot processes it on a server. For local conversion, use ' + site)
      return
    }
    if (sticker.is_animated || sticker.is_video) {
      await ctx.reply('Open an exported ZIP in the web tool to convert animated or video stickers. ' + site)
      return
    }
    let png
    try {
      const { data } = await downloadSticker(ctx.api, sticker, token, request, AbortSignal.timeout(15_000))
      png = await sharp(data, { limitInputPixels: 1024 * 1024, pages: 1, failOn: 'error' })
        .png().timeout({ seconds: 5 }).toBuffer()
    } catch {
      await ctx.reply('Couldn’t convert that sticker. Try another static sticker or open a ZIP at ' + site)
      return
    }
    await ctx.replyWithDocument(new InputFile(png, 'sticker.png'))
  })
  const handle = bot && webhookCallback(bot, 'https', { secretToken: secret, timeoutMilliseconds: 35_000 })

  return async function webhook(req, res) {
    noStore(res)
    if (!handle) return end(res, 404)
    if (req.method !== 'POST') return end(res, 405)
    if (!authentic(req.headers['x-telegram-bot-api-secret-token'], secret)) return end(res, 401)
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return end(res, 415)

    let update
    try {
      update = await readUpdate(req)
    } catch (error) {
      return end(res, error instanceof RangeError ? 413 : 400)
    }
    const chat = update?.message?.chat
    if (!Number.isSafeInteger(update?.update_id)) return end(res, 400)
    if (chat?.type !== 'private' || !Number.isSafeInteger(chat.id) || chat.id < 1) return end(res, 204)
    if (!allow(chat.id)) return end(res, 204)
    if (!bot.isInited()) {
      try {
        await bot.init(AbortSignal.timeout(10_000))
      } catch {
        return end(res, 503)
      }
    }
    if (!unseen(update.update_id)) return end(res, 204)

    // Recreate the bounded stream for grammY's Node HTTPS adapter.
    const stream = Readable.from([Buffer.from(JSON.stringify(update))])
    stream.headers = req.headers
    try {
      await handle(stream, res)
    } catch {
      // Avoid duplicate messages if the upstream accepted a request before disconnecting.
      end(res, 204)
    }
  }
}

export default createBotHandler(process.env)
