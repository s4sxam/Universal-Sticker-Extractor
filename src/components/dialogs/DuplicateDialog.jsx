import { useEffect, useState } from 'react'
import { findDuplicates } from '../../services/hashOps'
import { computeImageDHash, hammingDistance } from '../../services/dhash'
import Panel from './Panel'

async function findPerceptualDuplicates(stickers, signal, onProgress, threshold = 6) {
  const hashed = []
  let count = 0
  for (const s of stickers) {
    signal?.throwIfAborted()
    count++
    onProgress?.(count)
    if (s.type !== 'image') continue
    try {
      const hash = await computeImageDHash(s.blob)
      if (hash && hash.length === 16) hashed.push({ id: s.id, hash })
    } catch {
      // Skip unreadable images
    }
  }
  const visited = new Set()
  const groups = []
  for (let i = 0; i < hashed.length; i++) {
    if (visited.has(hashed[i].id)) continue
    const group = [hashed[i].id]
    for (let j = i + 1; j < hashed.length; j++) {
      if (visited.has(hashed[j].id)) continue
      if (hammingDistance(hashed[i].hash, hashed[j].hash) <= threshold) {
        visited.add(hashed[j].id)
        group.push(hashed[j].id)
      }
    }
    if (group.length > 1) {
      visited.add(hashed[i].id)
      groups.push(group)
    }
  }
  return groups
}

export default function DuplicateDialog({ tool, onClose }) {
  const { pack, removeItems, notify } = tool
  const [mode, setMode] = useState('exact')
  const [groups, setGroups] = useState(null)
  const [done, setDone] = useState(0)
  const [error, setError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setGroups(null)
    setDone(0)
    setError(false)
    const job = mode === 'perceptual'
      ? findPerceptualDuplicates(pack.stickers, controller.signal, setDone)
      : findDuplicates(pack.stickers, controller.signal, setDone)
    job.then(setGroups).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [pack.stickers, mode])

  const byId = new Map(pack.stickers.map(item => [item.id, item]))
  const redundant = groups?.flatMap(g => g.slice(1))

  return <Panel title="Find duplicates" onClose={onClose}>
    <label className="trim-field" style={{ marginBottom: 10 }}>
      <input
        type="checkbox"
        checked={mode === 'perceptual'}
        onChange={e => setMode(e.target.checked ? 'perceptual' : 'exact')}
      />
      Near-duplicates (visual match)
    </label>
    {error ? <p role="alert">Couldn’t compare these files. Try a smaller ZIP.</p> :
      !groups ? <p role="status">Comparing files… {done} / {pack.stickers.length}</p> :
        groups.length === 0 ? <p role="status">{mode === 'perceptual' ? 'No near-duplicates found.' : 'No exact duplicates found.'}</p> : <>
          <p>Keep the first sticker in each group and remove the remaining copies from this preview. Your original ZIP stays untouched.</p>
          <div className="duplicate-list">{groups.map(group => <details key={group[0]}>
            <summary><span dir="auto">{byId.get(group[0]).name}</span> × {group.length}</summary>
            {group.slice(1).map(id => <p dir="auto" key={id}>{byId.get(id).name}</p>)}
          </details>)}</div>
          <button className="primary" onClick={() => {
            removeItems(new Set(redundant))
            notify('Removed ' + redundant.length + ' duplicate files.')
            onClose()
          }}>Keep one of each · Remove {redundant.length}</button>
        </>}
    <button className="secondary" onClick={onClose}>{groups || error ? 'Close' : 'Cancel'}</button>
  </Panel>
}
