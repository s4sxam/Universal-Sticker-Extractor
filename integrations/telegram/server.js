import { createServer } from 'node:http'
import bot from './api/bot.js'
import pack from './api/pack.js'
import { end } from './service.js'

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path === '/api/bot') await bot(req, res)
    else if (path === '/api/pack') await pack(req, res)
    else end(res, 404)
  } catch {
    end(res, 500)
  }
})
server.requestTimeout = 20_000
server.headersTimeout = 10_000
server.listen(Number(process.env.PORT || 8787), process.env.HOST || '127.0.0.1')
