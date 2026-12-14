export function duplicateGroups(items) {
  const matches = new Map()
  for (const { id, hash } of items) {
    if (!hash) continue
    if (!matches.has(hash)) matches.set(hash, [])
    matches.get(hash).push(id)
  }
  return [...matches.values()].filter(group => group.length > 1)
}

const cache = new WeakMap()
export async function findDuplicates(items, signal, progress) {
  const hashed = []
  for (let index = 0; index < items.length; index += 4) {
    signal.throwIfAborted()
    const batch = await Promise.all(items.slice(index, index + 4).map(async ({ id, blob }) => {
      let hash = cache.get(blob)
      if (!hash) {
        const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
        hash = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
        cache.set(blob, hash)
      }
      return { id, hash }
    }))
    hashed.push(...batch)
    progress(hashed.length)
  }
  signal.throwIfAborted()
  return duplicateGroups(hashed)
}
