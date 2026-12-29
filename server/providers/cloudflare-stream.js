import { createHmac, timingSafeEqual } from 'node:crypto'
import { readBoundedJson } from './http.js'

export function isStreamConfigured(env = process.env) {
  return Boolean(String(env.CF_ACCOUNT_ID || '').trim() && String(env.CF_STREAM_API_TOKEN || '').trim())
}

export async function createDirectUpload({
  maxDurationSeconds = 60,
  creatorId = '',
  env = process.env,
  request = fetch,
  timeoutMs = 8000,
} = {}) {
  const accountId = String(env.CF_ACCOUNT_ID || '').trim()
  const token = String(env.CF_STREAM_API_TOKEN || '').trim()
  if (!accountId || !token) {
    throw Object.assign(new Error('Cloudflare Stream is not configured.'), { status: 503 })
  }
  if (!/^[a-f0-9]{32}$/i.test(accountId)) {
    throw Object.assign(new Error('Invalid Cloudflare account ID format.'), { status: 500 })
  }
  const safeDuration = Math.max(5, Math.min(180, Math.trunc(Number(maxDurationSeconds) || 60)))
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/stream/direct_upload`
  const response = await request(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      maxDurationSeconds: safeDuration,
      requireSignedURLs: true,
      meta: creatorId ? { creatorId: String(creatorId).slice(0, 64) } : undefined,
    }),
  })
  if (!response.ok) throw Object.assign(new Error(`Cloudflare Stream HTTP ${response.status}`), { status: 502 })
  const data = await readBoundedJson(response)
  if (!data?.success || !data?.result?.uploadURL || !data?.result?.uid) {
    throw Object.assign(new Error('Invalid Cloudflare Stream response.'), { status: 502 })
  }
  return { uid: data.result.uid, uploadURL: data.result.uploadURL }
}

export function verifyStreamWebhookSignature(rawBody, signatureHeader, secret = process.env.CF_STREAM_WEBHOOK_SECRET) {
  if (!secret || !signatureHeader || typeof rawBody !== 'string') return false
  const parts = Object.fromEntries(
    String(signatureHeader)
      .split(',')
      .map((pair) => pair.trim().split('=', 2)),
  )
  const timestamp = parts.time
  const sig = parts.sig1
  if (!timestamp || !sig || !/^\d+$/.test(timestamp) || !/^[a-f0-9]+$/i.test(sig)) return false
  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex')
  const a = Buffer.from(sig, 'hex')
  const b = Buffer.from(expected, 'hex')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
