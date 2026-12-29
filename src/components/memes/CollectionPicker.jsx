import { useEffect, useState } from 'react'
import { FolderPlus, Star } from 'lucide-react'
import { recordEvent } from '../../services/feedEvents'
import Panel from '../dialogs/Panel'
import { createCollection, listCollections, saveMemeToCollection } from '../../db/collections'

export default function CollectionPicker({ meme, blob = null, onClose, notify, onSaved }) {
  const [collections, setCollections] = useState([])
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    listCollections().then(setCollections).catch(() => {})
  }, [])

  async function saveInto(col) {
    setBusy(true)
    try {
      const saved=await saveMemeToCollection(col.id, meme, blob)
      if(saved.firstMembership && meme.permissions?.saveReference) recordEvent(meme,'save')
      onSaved?.(meme.id)
      notify?.(`Saved to "${col.name}".`)
      onClose?.()
    } catch {
      notify?.('Could not save meme locally.', true)
    } finally {
      setBusy(false)
    }
  }

  async function addCollection(e) {
    e.preventDefault()
    if (!newName.trim()) return
    setBusy(true)
    try {
      const created = await createCollection(newName)
      setCollections(prev => [created, ...prev])
      setNewName('')
    } catch (err) {
      notify?.(err?.message || 'Could not create collection.', true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Save to collection" onClose={onClose}>
      <div className="url-modal-body">
        <p style={{ fontSize: '.86rem' }}>
          Collections stay stored privately on this device (offline-first).
        </p>

        <form className="collection-new-row" onSubmit={addCollection}>
          <input
            type="text"
            value={newName}
            maxLength={48}
            onChange={e => setNewName(e.target.value)}
            placeholder="New board (e.g., IPL Night, Office Slack)"
            aria-label="New collection name"
          />
          <button type="submit" className="secondary" disabled={busy || !newName.trim()}>
            <FolderPlus size={15} /> Add
          </button>
        </form>

        <div className="collection-list">
          {collections.map(col => (
            <button
              key={col.id}
              type="button"
              className="collection-row"
              disabled={busy}
              onClick={() => saveInto(col)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 660 }}>
                <Star size={15} color="var(--gold)" /> {col.name}
              </span>
              <span className="tabular" style={{ fontSize: '.8rem', color: 'var(--muted)' }}>
                {col.count} saved
              </span>
            </button>
          ))}
        </div>
      </div>
    </Panel>
  )
}
