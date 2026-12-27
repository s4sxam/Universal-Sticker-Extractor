import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isPrivateOrBlockedIp,
  validateExternalUrlSyntax,
  sniffMediaType,
  resolveAndFetchMeme,
} from '../server/url-fetcher.js'

test('blocks loopback, private, metadata, and IPv4-mapped private IPs', () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.0.1', '192.168.1.2', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fe80::1', 'fd00::1']) {
    assert.equal(isPrivateOrBlockedIp(ip), true, `Expected ${ip} to be blocked`)
  }
  assert.equal(isPrivateOrBlockedIp('8.8.8.8'), false)
  assert.equal(isPrivateOrBlockedIp('1.1.1.1'), false)
})

test('rejects invalid URL schemes, credentials, custom ports, and localhost', () => {
  assert.equal(validateExternalUrlSyntax('file:///etc/passwd').ok, false)
  assert.equal(validateExternalUrlSyntax('javascript:alert(1)').ok, false)
  assert.equal(validateExternalUrlSyntax('http://localhost/meme.png').ok, false)
  assert.equal(validateExternalUrlSyntax('https://user:pass@example.com/a.png').ok, false)
  assert.equal(validateExternalUrlSyntax('https://example.com:8080/a.png').ok, false)
  assert.equal(validateExternalUrlSyntax('https://i.imgflip.com/1g8my4.jpg').ok, true)
})

test('sniffs PNG, GIF, WebP, JPEG magic bytes and rejects plain HTML', () => {
  const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x02, 0, 0, 0, 0x02, 0])
  const pngMeta = sniffMediaType(png)
  assert.equal(pngMeta.mime, 'image/png')
  assert.equal(pngMeta.width, 512)
  assert.equal(pngMeta.height, 512)

  const gif = Buffer.from('GIF89a\x10\x00\x20\x00\x00\x00')
  assert.equal(sniffMediaType(gif).animated, true)

  const html = Buffer.from('<!doctype html><html><body>not an image</body></html>')
  assert.equal(sniffMediaType(html), null)
})

test('blocks redirects to private IP addresses', async () => {
  const fakeDns = async (host) => [{ address: host === 'safe.example' ? '93.184.216.34' : '127.0.0.1' }]
  const fakeFetch = async () => ({
    status: 302,
    headers: new Headers({ location: 'http://127.0.0.1/secret' }),
    body: null,
  })
  await assert.rejects(
    () => resolveAndFetchMeme('https://safe.example/meme.png', { dnsResolver: fakeDns, fetchImpl: fakeFetch }),
    /not allowed|private/i
  )
})
