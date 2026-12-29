// Builds the first-page metadata index. No image, audio or video bytes are copied.
import { approvedProvider } from '../server/library/policy.js'
import { readFile, writeFile } from 'node:fs/promises'
import { providers, fetchProvider } from '../server/library/providers.js'

const file = new URL('../server/library/index.json', import.meta.url)
const index = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'))
const selected = process.argv.slice(2)
const queue = providers.filter((p) => approvedProvider(p.key) && !['imgflip','memegen','freesound'].includes(p.key) && selected.includes(p.key) && process.env.LIBRARY_NETWORK === 'on')
if (!queue.length) throw new Error('No reviewed provider selected for network ingest')

await Promise.all(
  [1, 2, 3].map(async () => {
    while (queue.length) {
      const p = queue.shift()
      try {
        const items = await fetchProvider(p, 12000)
        // Spread the first results across the catalogue and keep the server bundle small.
        const cap = p.type === 'image' ? 48 : 90
        index[p.key] =
          items.length <= cap
            ? items
            : Array.from({ length: cap }, (_, i) => items[Math.floor((i * items.length) / cap)])
        console.log(p.key, items.length, 'available,', index[p.key].length, 'indexed')
      } catch (error) {
        console.warn(p.key, error.message, 'retaining last successful index')
      }
    }
  }),
)
if (Object.keys(index).length === 0) throw new Error('No provider was reachable')
const ordered = Object.fromEntries(providers.filter((p) => index[p.key]).map((p) => [p.key, index[p.key]]))
await writeFile(file, JSON.stringify(ordered, null, 2) + '\n')
