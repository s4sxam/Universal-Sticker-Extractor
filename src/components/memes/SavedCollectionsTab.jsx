import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import JSZip from 'jszip'
import {
  Bookmark, Download, FolderPlus, LoaderCircle, Pencil, Search, Sparkles, Trash2, Check, X,
} from 'lucide-react'
import {
  createCollection,
  deleteCollection,
  listCollections,
  listSavedMemes,
  removeSavedMeme,
  renameCollection,
} from '../../db/collections'
import { fetchMemeImageBlob } from '../../services/creatorOps'
import { outputName } from '../../services/renameOps'
import { saveFile } from '../../services/sheetOps'
import { celebrateStickers } from '../../utils/celebrate'
import MemeViewer from './MemeViewer'
import FridgeWall from './FridgeWall'
import BrandLoader from '../community/BrandLoader'

function SavedItemCard({ item, onRemove, onOpenStudio, busy }) {
  const [viewing, setViewing] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')

  useEffect(() => {
    if (item.previewBlob instanceof Blob) {
      const url = URL.createObjectURL(item.previewBlob)
      setPreviewUrl(url)
      return () => URL.revokeObjectURL(url)
    }
    setPreviewUrl(item.permissions?.preview ? item.sourceUrl : '')
  }, [item.previewBlob, item.sourceUrl])

  return (
    <li className="shared-card saved-item-card">
      {viewing && <MemeViewer items={[{ ...item, proxyUrl: previewUrl }]} initialId={item.id} onClose={() => setViewing(false)} />}
      <button type="button" className="shared-card-media" aria-label={'View ' + item.title} onClick={() => setViewing(true)}>
        {previewUrl ? (
          <img src={previewUrl} alt={item.title} loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <Bookmark size={28} />
        )}
      </button>
      <div className="shared-card-body">
        <strong className="shared-card-title" dir="auto">{item.title}</strong>
        <div className="saved-item-meta">
          {item.region && <span>{item.region.toUpperCase()}</span>}
          {item.language && <><span>·</span><span>{item.language.toUpperCase()}</span></>}
          {item.tags?.length > 0 && <><span>·</span><span dir="auto">#{item.tags[0]}</span></>}
        </div>
        <div className="shared-card-actions">
          {item.videoUrl
            ? <button type="button" onClick={() => setViewing(true)}>Play video</button>
            : <button type="button" disabled={busy} onClick={() => onOpenStudio(item)}><Sparkles size={15} /> Studio</button>}
          <button
            type="button"
            className="danger-btn"
            disabled={busy}
            onClick={() => onRemove(item)}
            aria-label={'Remove ' + item.title}
          >
            <Trash2 size={15} /> Remove
          </button>
        </div>
      </div>
    </li>
  )
}

export default function SavedCollectionsTab({ notify }) {
  const navigate = useNavigate()
  const [collections, setCollections] = useState([])
  const [activeId, setActiveId] = useState('col_favorites')
  const [items, setItems] = useState([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameDraft, setRenameDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [viewMode, setViewMode] = useState('grid')

  const loadAll = useCallback(async (preferredId) => {
    setLoading(true)
    try {
      const cols = await listCollections()
      setCollections(cols)
      const target = preferredId && cols.some(c => c.id === preferredId)
        ? preferredId
        : cols.some(c => c.id === activeId)
          ? activeId
          : (cols[0]?.id || 'col_favorites')
      setActiveId(target)
      const saved = await listSavedMemes(target)
      setItems(saved)
    } catch {
      notify?.('Could not load saved collections.', true)
    } finally {
      setLoading(false)
    }
  }, [activeId, notify])

  useEffect(() => {
    loadAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function selectBoard(id) {
    setActiveId(id)
    setRenaming(false)
    try {
      setItems(await listSavedMemes(id))
    } catch {
      notify?.('Could not open board.', true)
    }
  }

  async function handleCreateBoard(e) {
    e.preventDefault()
    if (!newName.trim()) return
    setBusy(true)
    try {
      const created = await createCollection(newName)
      setNewName('')
      await loadAll(created.id)
      notify?.(`Created board “${created.name}”.`)
    } catch (err) {
      notify?.(err?.message || 'Could not create board.', true)
    } finally {
      setBusy(false)
    }
  }

  async function handleRenameBoard(e) {
    e.preventDefault()
    if (!activeBoard || !renameDraft.trim()) return
    setBusy(true)
    try {
      await renameCollection(activeBoard.id, renameDraft)
      setRenaming(false)
      await loadAll(activeBoard.id)
      notify?.('Board renamed.')
    } catch (err) {
      notify?.(err?.message || 'Could not rename board.', true)
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteBoard() {
    if (!activeBoard || activeBoard.id === 'col_favorites') return
    setBusy(true)
    try {
      await deleteCollection(activeBoard.id)
      setRenaming(false)
      await loadAll('col_favorites')
      notify?.(`Deleted board “${activeBoard.name}”.`)
    } catch (err) {
      notify?.(err?.message || 'Could not delete board.', true)
    } finally {
      setBusy(false)
    }
  }

  async function handleRemoveItem(item) {
    setBusy(true)
    try {
      await removeSavedMeme(item.id)
      await loadAll(activeId)
      notify?.('Removed from board.')
    } catch {
      notify?.('Could not remove item.', true)
    } finally {
      setBusy(false)
    }
  }

  async function resolveItemBlob(item, action='download') {
    if(item.permissions){
      if(!item.permissions[action] || !item.downloadUrl)throw Error('This action is unavailable.')
      const response=await fetch(item.downloadUrl.replace('action=download','action='+action))
      if(!response.ok)throw Error('This saved reference is unavailable.')
      return response.blob()
    }
    if(!item.previewBlob)throw Error('This source is no longer available.')
    if (item.previewBlob instanceof Blob) return item.previewBlob
    if (item.videoUrl) {
      if (item.sourceOnly) throw new Error('Use the provider page for this clip.')
      const response = await fetch(item.proxyVideoUrl || item.videoUrl)
      if (!response.ok) throw new Error('Video is unavailable.')
      return response.blob()
    }
    return fetchMemeImageBlob({
      id: item.memeId || item.id,
      imageUrl: item.sourceUrl,
      proxyUrl: item.sourceUrl?.startsWith('/api/') ? item.sourceUrl : '',
      title: item.title,
    })
  }

  async function handleOpenStudio(item) {
    setBusy(true)
    try {
      const blob = await resolveItemBlob(item,'remix')
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Could not read saved image.'))
        reader.readAsDataURL(blob)
      })
      navigate('/studio', {
        state: {
          sharedSticker: {
            name: outputName(item.title, blob.type === 'image/webp' ? 'webp' : 'png'),
            dataUrl,
          },
        },
      })
    } catch {
      notify?.('Could not open this saved meme in Studio.', true)
    } finally {
      setBusy(false)
    }
  }

  async function handleExportZip() {
    if (!filteredItems.length) return
    setExporting(true)
    try {
      const zip = new JSZip()
      let added = 0
      const used = new Set()
      const links = []
      for (const item of filteredItems) {
        if (item.sourceOnly && item.permissions?.shareLink && item.postUrl) {
          links.push(item.title + '\n' + item.postUrl)
          continue
        }
        try {
          const blob = await resolveItemBlob(item)
          const ext = blob.type.startsWith('video/') ? 'mp4' : blob.type.includes('webp') ? 'webp' : blob.type.includes('jpeg') ? 'jpg' : 'png'
          let name = outputName(item.title || `meme-${added + 1}`, ext)
          let idx = 2
          while (used.has(name)) {
            name = outputName(`${item.title || 'meme'}-${idx++}`, ext)
          }
          used.add(name)
          zip.file(name, blob)
          added++
        } catch {
          // Skip unreachable remote images while keeping local ones
        }
      }
      if (links.length) zip.file('Source links.txt', links.join('\n\n'))
      if (!added && !links.length) throw new Error('Could not fetch media for export.')
      const zipBlob = await zip.generateAsync({ type: 'blob' })
      saveFile(zipBlob, 'universal-stickers.zip')
      celebrateStickers()
      notify?.(`Exported ${added} media files and ${links.length} source links.`)
    } catch (err) {
      notify?.(err?.message || 'Could not export board.', true)
    } finally {
      setExporting(false)
    }
  }

  const activeBoard = collections.find(c => c.id === activeId) || null
  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(it =>
      it.title?.toLowerCase().includes(q) ||
      it.region?.toLowerCase().includes(q) ||
      it.language?.toLowerCase().includes(q) ||
      it.tags?.some(tag => tag.toLowerCase().includes(q))
    )
  }, [items, query])

  if (loading && !collections.length) {
    return <BrandLoader compact label="Loading saved collections…" />
  }

  return (
    <div className="saved-wrap">
      <div className="saved-toolbar">
        <div className="saved-boards-row" role="group" aria-label="Saved boards">
          {collections.map(col => (
            <button
              key={col.id}
              type="button"
              className="saved-board-chip"
              aria-pressed={activeId === col.id}
              onClick={() => selectBoard(col.id)}
            >
              <Bookmark size={14} />
              <span dir="auto">{col.name}</span>
              <span className="count">{col.count || 0}</span>
            </button>
          ))}
        </div>

        <form className="saved-create-form" onSubmit={handleCreateBoard}>
          <input
            type="text"
            value={newName}
            maxLength={48}
            placeholder="New board name…"
            aria-label="New board name"
            onChange={e => setNewName(e.target.value)}
          />
          <button type="submit" className="secondary" disabled={busy || !newName.trim()}>
            <FolderPlus size={15} /> Create board
          </button>
        </form>
      </div>

      {activeBoard && (
        <div className="saved-board-header">
          <div className="saved-board-title">
            {renaming ? (
              <form className="saved-board-rename" onSubmit={handleRenameBoard}>
                <input
                  type="text"
                  value={renameDraft}
                  maxLength={48}
                  autoFocus
                  aria-label="Rename board"
                  onChange={e => setRenameDraft(e.target.value)}
                />
                <button type="submit" className="primary" disabled={busy || !renameDraft.trim()}>
                  <Check size={15} /> Save
                </button>
                <button type="button" className="secondary" onClick={() => setRenaming(false)}>
                  <X size={15} /> Cancel
                </button>
              </form>
            ) : (
              <>
                <h2 dir="auto">{activeBoard.name}</h2>
                <span className="meta-chip">{filteredItems.length} saved</span>
              </>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <label className="shared-search" style={{ minWidth: 200 }}>
              <Search size={16} />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Filter saved items"
                aria-label="Filter saved items"
              />
            </label>
            <button
              type="button"
              className="secondary"
              aria-pressed={viewMode === 'fridge'}
              onClick={() => setViewMode(m => (m === 'grid' ? 'fridge' : 'grid'))}
            >
              {viewMode === 'fridge' ? 'Grid view' : 'Fridge wall'}
            </button>
            <button
              type="button"
              className="primary"
              disabled={exporting || !filteredItems.length}
              onClick={handleExportZip}
            >
              {exporting ? <><LoaderCircle size={15} className="spin" /> Packing…</> : <><Download size={15} /> Export ZIP</>}
            </button>
            {!renaming && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => { setRenameDraft(activeBoard.name); setRenaming(true) }}
              >
                <Pencil size={15} /> Rename
              </button>
            )}
            {activeBoard.id !== 'col_favorites' && (
              <button type="button" className="secondary" style={{ color: 'var(--error)' }} disabled={busy} onClick={handleDeleteBoard}>
                <Trash2 size={15} /> Delete board
              </button>
            )}
          </div>
        </div>
      )}

      {filteredItems.length === 0 ? (
        <div className="shared-empty">
          <h2>{query.trim() ? 'No matching saved memes' : 'This board is empty'}</h2>
          <p>Bookmark any meme from Popular Memes or paste a URL to save it locally in this browser.</p>
        </div>
      ) : viewMode === 'fridge' ? (
        <FridgeWall
          items={filteredItems}
          onOpenStudio={handleOpenStudio}
          onRemove={handleRemoveItem}
        />
      ) : (
        <ul className="shared-grid">
          {filteredItems.map(item => (
            <SavedItemCard
              key={item.id}
              item={item}
              busy={busy || exporting}
              onRemove={handleRemoveItem}
              onOpenStudio={handleOpenStudio}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
