export function applyView(stickers, { filter = 'all', query = '', sort = 'name' }) {
  const q = query.trim().toLowerCase()
  const result = stickers.filter(item =>
    (filter === 'all' || item.type === filter) &&
    (!q || item.name.toLowerCase().includes(q) || item.exportName?.toLowerCase().includes(q)))
  if (sort === 'size') result.sort((a, b) => b.size - a.size)
  if (sort === 'type') result.sort((a, b) => a.type.localeCompare(b.type))
  return result
}

export function rangeIds(filtered, fromId, toId) {
  const a = filtered.findIndex(item => item.id === fromId)
  const b = filtered.findIndex(item => item.id === toId)
  if (a < 0 || b < 0) return []
  return filtered.slice(Math.min(a, b), Math.max(a, b) + 1).map(item => item.id)
}

export function toggleMatches(selection, matches) {
  const next = new Set(selection)
  const remove = matches.every(item => next.has(item.id))
  for (const { id } of matches) {
    if (remove) next.delete(id)
    else next.add(id)
  }
  return next
}

export function withExportNames(pack, names) {
  if (!pack || !names.size) return pack
  return { ...pack, stickers: pack.stickers.map(item => names.has(item.id)
    ? { ...item, exportName: names.get(item.id) } : item) }
}
