// Run from the project directory after npm ci. Only the pinned upstream
// notices absent from the npm packages are downloaded. Builds use the checked-in file.
import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'

const read = name => readFile(name, 'utf8')
const lock = JSON.parse(await read('package-lock.json')).packages
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
async function upstream(path, expected) {
  const response = await fetch('https://raw.githubusercontent.com/' + path, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error('Could not read ' + path)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (sha256(bytes) !== expected) throw new Error('Review changed upstream notice in ' + path)
  return bytes.toString('utf8')
}

const ortVersion = lock['node_modules/onnxruntime-web'].version
if (ortVersion !== '1.31.1' || lock['node_modules/onnxruntime-common'].version !== ortVersion) {
  throw new Error('Review the ONNX Runtime license and notice hashes for this version.')
}
const ort = 'microsoft/onnxruntime/v' + ortVersion + '/'
const [ortLicense, ortNotices, feather] = await Promise.all([
  upstream(ort + 'LICENSE', '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c'),
  upstream(ort + 'ThirdPartyNotices.txt', '143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3'),
  upstream('feathericons/feather/v4.29.2/LICENSE', '308028e93fcf84972523cdf6e616f73168546b4953895f516d01287f16fe7bee'),
])

async function packageText(dir, pkg) {
  if (pkg.name === 'onnxruntime-common' || pkg.name === 'onnxruntime-web') return ortLicense
  if (pkg.name === 'isarray') {
    return (await read(dir + '/README.md')).split('## License')[1].replaceAll('&lt;', '<').replaceAll('&gt;', '>')
  }
  if (pkg.name === 'guid-typescript') {
    // 1.0.9 publishes just the author and ISC identifier in package.json.
    if (pkg.version !== '1.0.9' || pkg.license !== 'ISC') throw new Error('Review guid-typescript')
    return [
      'Author as listed in package.json: ' + pkg.author,
      'https://github.com/NicolasDeveloper/guid-typescript',
      'ISC license',
      'Permission to use, copy, modify, and/or distribute this software for any',
      'purpose with or without fee is hereby granted, provided that the above',
      'copyright notice and this permission notice appear in all copies.',
      '',
      'THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES',
      'WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF',
      'MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR',
      'ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES',
      'WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN',
      'ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF',
      'OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.',
    ].join('\n')
  }
  const files = (await readdir(dir)).filter(f => /^(?:licen[cs]e(?:-mit)?|notice|copying)(?:\.(?:md|markdown|txt))?$/i.test(f))
  if (!files.length) throw new Error('Missing license for ' + dir)
  let text = (await Promise.all(files.map(name => read(dir + '/' + name)))).join('\n\n')
  if (pkg.name === 'jszip') text = text.split('GPL version 3')[0]
  if (pkg.name === 'pako') {
    const header = (await read(dir + '/lib/zlib/zstream.js')).match(/^\/\/ \(C\) 1995[\s\S]*?source distribution\./m)
    if (!header) throw new Error('Review the zlib attribution in ' + dir)
    text += '\n\n' + header[0].replace(/^\/\/ ?/gm, '')
  }
  return text
}

const sections = new Map()
function add(title, contents) {
  const body = contents.replace(/\r\n?/g, '\n').trimEnd()
  if (!body.trim()) throw new Error('Empty notice for ' + title)
  if (!sections.has(body)) sections.set(body, [])
  sections.get(body).push(title)
}
add('Universal Sticker Extractor ' + lock[''].version, await read('LICENSE'))
const choices = { jszip: 'MIT', dompurify: 'Apache-2.0', rgbcolor: 'MIT' }
let count = 0
for (const [dir, entry] of Object.entries(lock)) {
  if (!dir || entry.dev) continue
  const pkg = JSON.parse(await read(dir + '/package.json'))
  if (pkg.version !== entry.version || !entry.license) throw new Error('Review installed package ' + dir)
  const choice = Object.hasOwn(choices, pkg.name) ? choices[pkg.name] : entry.license
  if (!entry.license.includes(choice)) throw new Error('Review license for ' + pkg.name)
  add(pkg.name + ' ' + entry.version + ' | ' + choice, await packageText(dir, pkg))
  count++
}
add('Feather icons credited by lucide-react | MIT', feather)
const model = await readFile('public/ai/u2netp.onnx')
if (sha256(model) !== '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8') {
  throw new Error('Review the model provenance before updating notices.')
}
add([
  'U²-Net compact model (u2netp.onnx) | Apache-2.0 upstream project',
  'Xuebin Qin, Zhao Zhang, Chenyang Huang, Masood Dehghan, Osmar R. Zaiane and Martin Jagersand',
  'https://github.com/xuebinqin/U-2-Net',
  'ONNX file from https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx',
  'SHA-256 ' + sha256(model),
].join('\n'), await read('public/ai/LICENSE-U2NET.txt'))
add('ONNX Runtime ' + ortVersion + ' upstream third-party notices | https://raw.githubusercontent.com/' + ort + 'ThirdPartyNotices.txt', ortNotices)
const result = [
  'Universal Sticker Extractor | Software, font and model notices',
  'The project code uses MIT. Third-party materials retain their own terms.',
  'This inventory covers the locked production packages, including transitive',
  'and optional dependencies, and the web model. Individual builds use a subset.',
  'Identical notices are grouped under a shared heading.',
  ...[...sections].map(([body, titles]) => '\n' + '='.repeat(76) + '\n' + titles.join('\n') + '\n\n' + body),
  '',
].join('\n')
// The standalone build embeds these bytes in an inert script text block.
if (/<\/?script|<!--|\0/i.test(result)) throw new Error('Review unsafe HTML in the notices before inlining.')
await writeFile('public/third-party-licenses.txt', result)
console.log('Wrote ' + count + ' package notices plus project and upstream materials.')
