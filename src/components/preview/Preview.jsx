import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, ArrowDownWideNarrow, Check, CheckCircle2, Download, Grid2x2, CopyCheck, ScanLine, Sparkles,
  Film, FolderPlus, Images, Instagram, Keyboard, LoaderCircle, PencilLine, RefreshCw, Search, Share2,
  SquareCheck, X,
} from 'lucide-react'
import { formatSize } from '../../utils/archive'
import { applyView, rangeIds, toggleMatches } from '../../services/listOps'
import { canCopyPng, copyPng, shareableFile } from '../../services/shareOps'
import { shortcuts, shouldHandleKey } from '../../data/shortcuts'
import Panel from '../dialogs/Panel'
import StickerCard from './StickerCard'
import '../../styles/preview.css'
import '../../styles/panels.css'

const RenameDialog = lazy(() => import('../dialogs/RenameDialog'))
const ConvertDrawer = lazy(() => import('../panels/ConvertDrawer'))
const Inspector = lazy(() => import('../panels/Inspector'))
const PackChecker = lazy(() => import('../panels/PackChecker'))
const DuplicateDialog = lazy(() => import('../dialogs/DuplicateDialog'))
const ContactSheetDialog = lazy(() => import('../dialogs/ContactSheetDialog'))
const ShareCloudDialog = lazy(() => import('../dialogs/ShareCloudDialog'))
const FoilPackDialog = lazy(() => import('../fx/FoilPackDialog'))

const pageSize = 100

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => setReduced(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return reduced
}

function PackActions({ tool: { view, pack, saving, saved, reset, save, cancel } }) {
  const confirm = useRef(null)
  const count = view.selection?.size ?? pack.stickers.length
  const progress = saving && !saving.single
  return <>
    <div className="pack-actions">
      {saving ? <button className="secondary" onClick={cancel}><X size={16} /> Cancel</button> : <button className="secondary"
        onClick={() => view.selection?.size || view.names.size ? confirm.current.showModal() : reset()}>
        <FolderPlus size={18} /> New ZIP
      </button>}
      <button className="primary" onClick={() => save()} disabled={!!saving || !count}>
        {progress ? <><LoaderCircle className="spin" size={18} /> Preparing {saving.total > 0 ? saving.done + '/' + saving.total : '…'}</>
          : saved ? <><Check size={19} />{view.selection ? 'Selection saved!' : 'All saved!'}</>
          : <><Download size={18} />
            {view.selection ? <span>Download <span className="desktop-only">selected </span>({count})</span>
              : <span>Download all <span className="mobile-only">({count})</span></span>}</>}
      </button>
    </div>
    <span role="status" className="sr-only">{progress && 'Preparing ZIP. ' + saving.done + ' of ' + saving.total}</span>
    <dialog className="confirm" ref={confirm} aria-labelledby="confirm-title" aria-describedby="confirm-copy">
      <h2 id="confirm-title">Open a new ZIP?</h2>
      <p id="confirm-copy">This will clear your previews and any selections or download names.</p>
      <div>
        <button className="secondary" onClick={() => confirm.current.close()}>Cancel</button>
        <button className="primary" onClick={() => { confirm.current.close(); reset() }}>New ZIP</button>
      </div>
    </dialog>
  </>
}

function ResultsHeader({ tool, images, videos, animations }) {
  const { stickers } = tool.pack
  const bytes = stickers.reduce((s, item) => s + item.size, 0)
  return <div className="results-header">
    <div>
      <h1 tabIndex={-1} id="result-title"><CheckCircle2 />
        {stickers.length} {stickers.length === 1 ? 'sticker' : 'stickers'} extracted
      </h1>
      <p className="stats">
        <span><Images size={16} />{images} {images === 1 ? 'image' : 'images'}</span>
        <span><Film size={16} />{videos} {videos === 1 ? 'video' : 'videos'}</span>
        {animations > 0 && <span>{animations} TGS</span>}
        <span>{formatSize(bytes)} total</span>
      </p>
    </div>
    <PackActions tool={tool} />
  </div>
}

function Toolbar({ tool: { view, update, saving, pack }, filtered, open, select, search, edit }) {
  const { filter, selection, query, sort } = view
  const allSelected = selection && filtered.length > 0 && filtered.every(s => selection.has(s.id))
  const disabled = !!saving || selection?.size === 0
  return <>
    <div className="find-row" id="toolbar" tabIndex={-1}>
      <label className="search-field"><Search size={18} />
        <input type="search" ref={search} placeholder="Search stickers" aria-label="Search stickers" value={query}
          onChange={event => update({ query: event.target.value, page: 1 })} />
      </label>
      <label className="sort-field"><ArrowDownWideNarrow size={18} />
        <select aria-label="Sort stickers" value={sort} onChange={event => update({ sort: event.target.value, page: 1 })}>
          <option value="name">Name</option><option value="size">Largest first</option><option value="type">Type</option>
        </select>
      </label>
      <div className="filters" role="group" aria-label="Filter stickers">
        {[['all', 'All'], ['image', 'Images'], ['video', 'Videos'], ...(pack.stickers.some(s => s.type === 'tgs') ? [['tgs', 'Animated']] : [])].map(([type, label]) =>
          <button key={type} aria-pressed={filter === type} onClick={() => update({ filter: type, page: 1 })}>
            {label}
          </button>)}
      </div>
      <button className="select-toggle" aria-pressed={!!selection} disabled={!!saving}
        onClick={() => select(selection ? null : new Set())}>
        {selection ? <><X size={17} /> Cancel</> : <><SquareCheck size={17} /> Select</>}
      </button>
    </div>
    <div className="tool-row">
      <button className="secondary" disabled={disabled} onClick={() => open({ type: 'convert' })}>
        <RefreshCw size={17} />Convert</button>
      <button className="secondary" disabled={disabled} onClick={() => open({ type: 'rename' })}>
        <PencilLine size={17} />Rename</button>
      <button className="secondary story" disabled={disabled} onClick={() => open({ type: 'instagram' })}>
        <Instagram size={17} />Instagram</button>
      <button className="secondary" disabled={disabled} onClick={() => edit(pack.stickers.find(s => selection?.has(s.id)) || filtered[0] || pack.stickers[0])}>
        <Sparkles size={17} />Studio</button>
      <button className="secondary" disabled={disabled} onClick={() => open({ type: 'share-cloud', item: pack.stickers.find(s => selection?.has(s.id)) || filtered[0] || pack.stickers[0] })}>
        <Share2 size={17} />Share online</button>
      <button className="secondary" disabled={disabled} onClick={() => open({ type: 'sheet' })}>
        <Grid2x2 size={17} />Contact sheet</button>
      {window.isSecureContext && window.crypto?.subtle && <button className="secondary" disabled={!!saving}
        onClick={() => open({ type: 'duplicates' })}><CopyCheck size={17} />Duplicates</button>}
      <button className="secondary" disabled={!!saving} onClick={() => open({ type: 'checker' })}>
        <ScanLine size={17} />Check pack</button>
      {pack.stickers.some(s => s.type === 'image') && <button className="secondary" disabled={!!saving} onClick={() => open({ type: 'foil-pack' })}>
        <Sparkles size={17} />Open as pack</button>}
      <button className="icon-button shortcut-button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => open({ type: 'help' })}>
        <Keyboard size={20} /></button>
    </div>
    {selection && <div className="selection-line">
      <span role="status">{selection.size} selected</span>
      <button onClick={() => select(toggleMatches(selection, filtered))} disabled={!filtered.length || !!saving}>
        {allSelected ? 'Deselect' : 'Select'} {query.trim() ? 'matches' : filter === 'all' ? 'all' : filter === 'tgs' ? 'TGS' : filter + 's'}
      </button>
    </div>}
  </>
}

export default function Preview({ tool }) {
  const { pack: { stickers }, view, update, save, saving, focusNext, notify } = tool
  const navigate = useNavigate()
  const edit = item => navigate('/studio?sticker=' + encodeURIComponent(item.id))
  const { filter, query, sort, page, selection } = view
  const [paused, setPaused] = useState(false)
  const [panel, open] = useState(null)
  const [checks, setChecks] = useState(new Map())
  const anchor = useRef(null)
  const search = useRef(null)
  const reduced = useReducedMotion()
  const canCopy = canCopyPng()
  const filtered = useMemo(() => applyView(stickers, { filter, query, sort }), [stickers, filter, query, sort])
  const images = stickers.filter(s => s.type === 'image').length
  const animations = stickers.filter(s => s.type === 'tgs').length
  const shareFile = useMemo(() => shareableFile(panel?.item), [panel?.item])
  async function share() {
    try {
      await navigator.share({ files: [shareFile], title: 'Stickers' })
    } catch (err) {
      if (err.name !== 'AbortError') {
        open(null)
        notify('Couldn’t share. Try downloading the sticker instead.', true)
      }
    }
  }
  const pages = Math.ceil(filtered.length / pageSize)
  const hasMotion = !reduced && filtered.some(s => s.type !== 'image' || ['gif', 'webp'].includes(s.ext))
  const close = () => open(null)

  useEffect(() => {
    if (!focusNext.current) return
    focusNext.current = false
    document.getElementById('result-title')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [focusNext])

  function select(next, last = null) {
    anchor.current = last
    update({ selection: next })
  }

  function clickSticker(sticker, shift, hold = false) {
    if (saving) return
    if (!selection && !hold) return save(sticker)
    const next = new Set(selection)
    const range = shift ? rangeIds(filtered, anchor.current, sticker.id) : []
    if (range.length) range.forEach(id => next.add(id))
    else if (hold || !next.has(sticker.id)) next.add(sticker.id)
    else next.delete(sticker.id)
    select(next, sticker.id)
  }

  async function copy(sticker) {
    try {
      await copyPng(sticker.blob, blob => import('../../services/imageOps').then(m => m.convertImage(blob)))
      notify('Copied as PNG.')
    } catch {
      notify('Couldn’t copy this image. Try downloading it instead.', true)
    }
  }

  useEffect(() => {
    function keydown(event) {
      if (panel || saving || document.querySelector('dialog[open]') || !shouldHandleKey(event)) return
      const key = event.key.toLowerCase()
      const card = event.target.closest?.('[data-sticker]')
      const item = card && stickers.find(s => s.id === card.dataset.sticker)
      if (key === 'a' && filtered.length) select(new Set(filtered.map(s => s.id)))
      else if (key === 'escape' && selection) select(null)
      else if (key === 'd' && selection?.size !== 0) save()
      else if (key === 'c' && canCopy && item && item.type !== 'video') copy(item)
      else if (key === 'i' && item) open({ type: 'inspect', item })
      else if (key === '/') search.current.focus()
      else if (key === '?') open({ type: 'help' })
      else return
      event.preventDefault()
    }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  })

  function changePage(n) {
    update({ page: n })
    const target = document.getElementById('toolbar')
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'start' })
  }

  return <div className="results wide">
    <ResultsHeader tool={tool} images={images} videos={stickers.length - images - animations} animations={animations} />
    <Toolbar tool={tool} filtered={filtered} open={open} select={select} search={search} edit={edit} />
    {filtered.length ? <>
      <div className="grid-note">
        <span role="status">
          {filtered.length} {filtered.length === 1 ? 'result' : 'results'}
          {pages > 1 && ' · Page ' + page + ' of ' + pages}
          <span className="desktop-only">{selection ? ' · Shift-click to select a range' : ' · Click a sticker to download'}</span>
        </span>
        {hasMotion && <button onClick={() => setPaused(p => !p)}>{paused ? 'Play animations' : 'Pause animations'}</button>}
      </div>
      <ul className="sticker-grid">
        {filtered.slice((page - 1) * pageSize, page * pageSize).map((sticker, index) =>
          <StickerCard key={sticker.id} sticker={sticker} index={index} reduced={reduced || paused}
            selected={selection?.has(sticker.id)} onClick={shift => clickSticker(sticker, shift)}
            onHold={() => clickSticker(sticker, false, true)} onInspect={() => open({ type: 'inspect', item: sticker })}
            onCopy={canCopy ? () => copy(sticker) : undefined} disabled={!!saving} warnings={checks.get(sticker.id)?.warnings} />)}
      </ul>
      {pages > 1 && <nav className="pagination" aria-label="Sticker pages">
        <button className="secondary" disabled={page === 1} onClick={() => changePage(page - 1)}><ArrowLeft size={17} />Previous</button>
        <span>{page} / {pages}</span>
        <button className="secondary" disabled={page === pages} onClick={() => changePage(page + 1)}>Next<ArrowRight size={17} /></button>
      </nav>}
    </> : <div className="empty-filter"><p role="status">{query.trim() ? 'No stickers match your search.' : 'No ' + filter + 's in this pack.'}</p>
      <button className="text-link" onClick={() => update({ filter: 'all', query: '', page: 1 })}>Show all stickers</button>
    </div>}
    {panel && <Suspense fallback={<p role="status" className="toast">Opening tools…</p>}>
      {panel.type === 'rename' && <RenameDialog tool={tool} onClose={close} />}
      {panel.type === 'duplicates' && <DuplicateDialog tool={tool} onClose={close} />}
      {panel.type === 'checker' && <PackChecker tool={tool} onClose={close} open={open} />}
      {panel.type === 'sheet' && <ContactSheetDialog tool={tool} onClose={close} />}
      {panel.type === 'share-cloud' && <ShareCloudDialog item={panel.item} onClose={close} notify={notify} />}
      {panel.type === 'foil-pack' && <FoilPackDialog stickers={stickers.filter(s => s.type === 'image')} onClose={close} />}
      {panel.type === 'inspect' && <Inspector item={panel.item} onClose={close} open={open}
        onEdit={edit} onShare={shareFile ? share : null}
        checks={checks} setChecks={setChecks} reduced={reduced || paused} />}
      {['convert', 'instagram'].includes(panel.type) && <ConvertDrawer tool={tool} onClose={close}
        item={panel.item} instagram={panel.type === 'instagram'} fix={panel.fix} preset={panel.preset} />}
      {panel.type === 'help' && <Panel title="Keyboard shortcuts" onClose={close}>
        <dl className="shortcuts">{shortcuts.filter(([key]) => canCopy || key !== 'C').map(([key, action]) =>
          <div key={key}><dt><kbd>{key}</kbd></dt><dd>{action}</dd></div>)}</dl>
        <p>On touchscreens, press and hold a sticker to select it.</p>
      </Panel>}
    </Suspense>}
  </div>
}
