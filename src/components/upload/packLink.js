import { MAX_BYTES } from '../../services/limits.js'

export function packName(input) {
  if (typeof input !== 'string') return null
  const value = input.trim().match(/^(?:(?:https?:\/\/)?t\.me\/addstickers\/)?([a-z0-9_]{1,64})\/?$/i)
  return value?.[1] ?? null
}

export async function fetchPack(input, signal, progress, request = fetch) {
  const name = packName(input)
  if (!name) throw new Error('Enter a public t.me/addstickers link or a pack name.')
  const response = await request('/api/pack?name=' + encodeURIComponent(name), {
    signal, mode: 'same-origin', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/zip' },
  })
  const errors = {
    400: 'Check the pack name and try again.',
    404: 'Pack unavailable. Check the link or choose a ZIP.',
    413: 'This pack exceeds the import limit. Try a smaller pack or a local ZIP.',
    429: 'Too many imports. Wait a minute and try again.',
  }
  if (!response.ok) throw new Error(errors[response.status] || 'Pack import failed. Try again later or choose a ZIP.')
  if (response.headers.get('content-type')?.split(';')[0] !== 'application/zip' || !response.body) {
    throw new Error('Pack import is unavailable here. Choose a ZIP instead.')
  }
  const total = Number(response.headers.get('content-length')) || 0
  const chunks = []
  let bytes = 0
  const reader = response.body.getReader()
  try {
    while (true) {
      signal?.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_BYTES || total > MAX_BYTES) throw new Error(errors[413])
      chunks.push(value)
      progress?.(bytes, total)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  signal?.throwIfAborted()
  return new File(chunks, name + '.zip', { type: 'application/zip' })
}
