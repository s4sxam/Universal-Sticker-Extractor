import { useEffect, useState } from 'react'
import { findDuplicates } from '../../services/hashOps'
import Panel from './Panel'

export default function DuplicateDialog({ tool, onClose }) {
  const { pack, removeItems, notify } = tool
  const [groups, setGroups] = useState(null)
  const [done, setDone] = useState(0)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    findDuplicates(pack.stickers, controller.signal, setDone).then(setGroups).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [pack.stickers])
  const byId = new Map(pack.stickers.map(item => [item.id, item]))
  const redundant = groups?.flatMap(g => g.slice(1))
  return <Panel title="Find duplicates" onClose={onClose}>
    {error ? <p role="alert">Couldn’t compare these files. Try a smaller ZIP.</p> :
      !groups ? <p role="status">Comparing files… {done} / {pack.stickers.length}</p> :
        groups.length === 0 ? <p role="status">No exact duplicates found.</p> : <>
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
