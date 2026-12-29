import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  ArrowDownToLine, Brush, ChevronDown, Download, FilePlus2, FolderOpen, Globe, ImagePlus,
  Layers, Maximize, Minus, MousePointer2, PanelRightClose, PanelRightOpen, Pause, Play, Plus,
  Redo2, Scissors, Shapes, Sticker, Type, Undo2, X,
} from 'lucide-react'
import Board from './Board'
import Inspector from './Inspector'
import QuickActionBar from './QuickActionBar'
import StudioDialogs from './StudioDialogs'
import StudioExport from './StudioExport'
import BrandLoader from '../components/community/BrandLoader'
import ShareCloudDialog from '../components/dialogs/ShareCloudDialog'
import MemeUrlFetcher from '../components/memes/MemeUrlFetcher'
import { blank, clamp, nodeFor, uid } from './model'
import { useStudio } from './store'
import { addCaption, textNode } from './templates'
import { canvas, decode, editMask, encode, placeImage, raster, renderStill } from './render'
import { flush, persistent, useAutosave } from './persistence'
import { removeBackground } from '../services/bgRemoval'
import { backup } from '../db/projects'
import { outputName } from '../services/renameOps'
import { dataUrlToBlob } from '../services/cloudShareOps'
import '../styles/panels.css'

const tools = [
  ['move', MousePointer2, 'Move'], ['photo', ImagePlus, 'Upload'], ['text', Type, 'Text'],
  ['shape', Shapes, 'Shapes'], ['draw', Brush, 'Draw'], ['cutout', Scissors, 'Cutout'],
  ['templates', Sticker, 'Memes'], ['layers', Layers, 'Layers'],
]
const initial = {
  zoom: 1, x: 0, y: 0, grid: false, safe: false,
}
const defaults = {
  brush: 'Pen', weight: 16, opacity: 1, color: '#6849ca', stabilizer: 2, shape: 'Star',
  mode: 'Brush', restore: false, size: 45, tolerance: 25, hardness: 85, contiguous: true,
  smooth: 2, feather: 0, inside: false, showMask: false, fill: '#ffcf48',
}

function readInspectorPref() {
  try {
    return localStorage.getItem('sticker-studio-inspector-collapsed') === '1'
  } catch {
    return false
  }
}

export default function Studio({ mode, tool }) {
  const location = useLocation()
  const doc = useStudio(s => s.history.present)
  const canUndo = useStudio(s => s.history.past.length > 0)
  const canRedo = useStudio(s => s.history.future.length > 0)
  const selection = useStudio(s => s.selection)
  const active = useStudio(s => s.tool)
  const saveState = useStudio(s => s.saveState)
  const message = useStudio(s => s.message)
  const select = useStudio(s => s.select)
  const switchTool = useStudio(s => s.switchTool)
  const commit = useStudio(s => s.commit)
  const patch = useStudio(s => s.patch)
  const add = useStudio(s => s.add)
  const step = useStudio(s => s.step)
  const reset = useStudio(s => s.reset)

  const [settings, setSettings] = useState(defaults)
  const [view, setView] = useState({ ...initial, safe: mode === 'story' })
  const [playing, play] = useState(false)
  const [panel, setPanel] = useState(mode === 'templates' || mode === 'library' ? mode : null)
  const [tab, setTab] = useState('design')
  const [busy, setBusy] = useState('')
  const [progress, report] = useState(0)
  const [pan, setPan] = useState(false)
  const [collapsed, setCollapsed] = useState(readInspectorPref)
  const [selectionRect, setSelectionRect] = useState(null)
  const [gestureActive, setGestureActive] = useState(false)
  const [hint, setHint] = useState(() => {
    try {
      return localStorage.getItem('sticker-studio-hint-dismissed') === '1' ? 3 : 0
    } catch {
      return 0
    }
  })
  const [slot, setSlot] = useState(null)
  const [sticker, setSticker] = useState(null)
  const [cloudItem, setCloudItem] = useState(null)
  const picker = useRef(null)
  const camera = useRef(null)
  const restore = useRef(null)
  const controller = useRef(null)
  const lastEntry = useRef(null)
  const workRef = useRef(null)
  const selected = doc?.nodes.find(n => n.id === selection.at(-1))
  useAutosave()

  useEffect(() => () => { if (cloudItem?.url) URL.revokeObjectURL(cloudItem.url) }, [cloudItem])

  useEffect(() => {
    const el = workRef.current
    if (!el || typeof window === 'undefined' || !window.visualViewport) return
    const vv = window.visualViewport
    const sync = () => {
      el.style.setProperty('--vvh', `${Math.round(vv.height)}px`)
    }
    sync()
    vv.addEventListener('resize', sync)
    vv.addEventListener('scroll', sync)
    return () => {
      vv.removeEventListener('resize', sync)
      vv.removeEventListener('scroll', sync)
      el.style.removeProperty('--vvh')
    }
  }, [Boolean(doc)])

  const toggleInspector = useCallback(() => {
    setCollapsed(prev => {
      const next = !prev
      try { localStorage.setItem('sticker-studio-inspector-collapsed', next ? '1' : '0') } catch {}
      return next
    })
  }, [])

  function announce(msg) { useStudio.setState({ message: msg }) }
  function option(values) { setSettings(previous => ({ ...previous, ...values })) }
  function show(name) { play(false); setPan(false); setPanel(name) }
  function focusText() {
    requestAnimationFrame(() => {
      setTimeout(() => {
        const field = document.getElementById('studio-text')
        if (field) { field.focus({ preventScroll: true }); field.select() }
      }, 20)
    })
  }
  function editText(node) {
    if (!node) return
    select([node.id])
    setCollapsed(false)
    setTab('design')
    switchTool('text')
    focusText()
  }
  function activate(name) {
    if (busy) return
    play(false)
    if (name === 'photo') { setSlot(null); show('photo'); return }
    if (name === 'templates') { show('templates'); return }
    if (name === 'layers' || name === 'text' || name === 'cutout' || name === 'shape' || name === 'draw') {
      setCollapsed(false)
    }
    setTab(name === 'layers' ? 'layers' : 'design')
    switchTool(name === 'layers' ? 'move' : name)
    if (name === 'text' && selected?.type === 'text') focusText()
  }
  async function run(label, action) {
    if (controller.current) return
    const job = new AbortController()
    controller.current = job
    report(0)
    setBusy(label)
    try { return await action(job.signal) }
    catch (error) {
      announce(job.signal.aborted ? 'Cancelled.' : error.message || 'Couldn’t complete this action.')
      return false
    } finally {
      controller.current = null
      setBusy('')
    }
  }
  async function openDoc(next, saved = false, imported = false, force = false) {
    const prior = useStudio.getState()
    if (!force && prior.history.present && prior.revision && persistent && !await flush()) {
      throw new Error('Save failed. Download a backup before starting a new project.')
    }
    reset(next, saved)
    if (imported) useStudio.setState({ revision: 1, saveState: 'pending', message: 'Opened ' + next.name + '.' })
    setView({ ...initial, safe: next.stage.height / next.stage.width > 1.6 })
    setSlot(null)
    setTab('design')
    show(null)
  }
  async function addPhoto(file, target = null, newDoc = false) {
    if (!file) return
    await addPhotos([file], target, newDoc)
  }
  async function addPhotos(files, target = null, newDoc = false) {
    const list = Array.from(files || []).filter(Boolean)
    if (!list.length) return
    show(null)
    await run(list.length > 1 ? 'Opening ' + list.length + ' files…' : 'Opening image…', async signal => {
      const current = newDoc ? blank() : useStudio.getState().history.present
      if (!current) return
      if (newDoc) await openDoc(current)
      let activeTarget = target
      let workingDoc = useStudio.getState().history.present
      const addedNodes = []
      const addedAssets = {}
      let animatedWarn = false

      for (let i = 0; i < list.length; i++) {
        const file = list[i]
        const { node, assets } = await placeImage(workingDoc, file.blob || file, file.name || 'Photo', activeTarget)
        signal.throwIfAborted()
        if (/\.(gif|webp|mov|webm|mp4|tgs)$/i.test(file.name || '')) animatedWarn = true

        if (activeTarget) {
          const id = activeTarget.slot
          const replacement = { ...node, slot: id, rotation: activeTarget.rotation, scaleX: activeTarget.scaleX, scaleY: activeTarget.scaleY }
          const ok = commit('Fill panel', d => ({
            ...d,
            assets: { ...d.assets, ...assets },
            nodes: d.nodes.filter(n => n.placeholder !== id).map(n => n.id === activeTarget.id ? replacement : n),
          }))
          if (ok) select([node.id])
          activeTarget = null
          workingDoc = useStudio.getState().history.present
        } else {
          const offset = addedNodes.length * 28
          addedNodes.push({ ...node, x: node.x + offset, y: node.y + offset })
          Object.assign(addedAssets, assets)
        }
      }

      if (addedNodes.length) {
        add(addedNodes, addedAssets, addedNodes.length > 1 ? 'Add ' + addedNodes.length + ' photos' : 'Add photo')
      }
      setSlot(null)
      activateAfterPhoto()
      if (animatedWarn) announce('Animated stickers import as a still image.')
    })
  }
  function activateAfterPhoto() { setTab('design'); switchTool('move') }
  function fillSlot(n) { setSlot(n); show('photo') }

  async function shareOnline() {
    if (!doc?.nodes.length) return
    await run('Preparing meme to share…', async signal => {
      await document.fonts?.ready
      const size = Math.max(doc.stage.width, doc.stage.height)
      const blob = await renderStill(doc, Math.min(1, 1536 / size), signal)
      signal.throwIfAborted()
      const file = new File([blob], outputName(doc.name || 'sticker', 'png'), { type: blob.type })
      setCloudItem({ blob: file, name: file.name, url: URL.createObjectURL(file), ext: 'png', type: 'image' })
    })
  }

  async function applyCurve(n) {
    await run('Applying curve…', async signal => {
      const { image, width, height } = await raster({ ...n, outline: 0 }, doc.assets)
      const assetId = uid()
      const asset = { blob: await encode(image), w: image.width, h: image.height }
      signal.throwIfAborted()
      commit('Apply curved text', previous => ({ ...previous, assets: { ...previous.assets, [assetId]: asset },
        nodes: previous.nodes.map(item => item.id !== n.id ? item : {
          ...n, type: 'image', assetId, width, height, strokeWidth: 0, curve: 0, gradient: false,
        }) }))
      switchTool('move')
    })
  }

  async function makeSticker() {
    await run('Turning the meme into a sticker…', async signal => {
      const copy = { ...doc, stage: { ...doc.stage, background: 'transparent' }, nodes: [], assets: { ...doc.assets } }
      for (const n of doc.nodes) {
        if (!n.visible || (n.slot && n.type === 'shape')) continue
        if (n.type === 'image' && !n.maskAssetId) {
          const asset = doc.assets[n.assetId]
          const maskAssetId = uid()
          const blob = await removeBackground(asset.blob, { simple: true, signal })
          copy.assets[maskAssetId] = { ...asset, blob }
          copy.nodes.push({ ...n, maskAssetId })
        } else copy.nodes.push(n)
      }
      const size = Math.max(doc.stage.width, doc.stage.height)
      const flat = await renderStill(copy, Math.min(1, 1536 / size), signal)
      const result = blank(1024, 1024, doc.name)
      const { node, assets } = await placeImage(result, flat, doc.name)
      signal.throwIfAborted()
      setSticker({ ...result, nodes: [{ ...node, outline: 16, outlineColor: '#ffffff' }], assets })
      show('export')
    })
  }

  useEffect(() => {
    if (lastEntry.current === location.key) return
    lastEntry.current = location.key
    const query = new URLSearchParams(location.search)
    const item = tool.pack?.stickers.find(s => s.id === query.get('sticker'))
    const shared = location.state?.sharedSticker
    const start = async () => {
      const current = useStudio.getState().history.present
      if (!current) reset(mode === 'story' ? blank(1080, 1920, 'My story') : blank())
      else if (mode === 'story' && current.stage.height !== 1920) await openDoc(blank(1080, 1920, 'My story'))
      if (item) await addPhoto(item, null, true)
      else if (shared?.dataUrl) {
        const blob = shared.dataUrl.startsWith('data:image/webp') || shared.dataUrl.startsWith('data:image/png')
          ? dataUrlToBlob(shared.dataUrl)
          : await (await fetch(shared.dataUrl)).blob()
        await addPhoto({ blob, name: shared.name || 'shared-sticker.webp' }, null, true)
      }
      else if (query.get('start') === 'photo') activate('photo')
      else if (mode === 'library' || mode === 'templates') show(mode)
    }
    start().catch(error => announce(error.message))
  }, [location.key])

  function addText(point) {
    const node = textNode(doc, 'Your text', point ? { x: point[0], y: point[1] } : {})
    add([node], {}, 'Add text')
    setCollapsed(false)
    setTab('design')
    switchTool('text')
    focusText()
  }
  function insertCaption(captionMode) {
    const result = addCaption(doc, captionMode)
    if (commit('Add caption', () => result)) {
      select([result.nodes.at(-1).id])
      setCollapsed(false)
      switchTool('text')
      setTab('design')
      focusText()
    }
  }
  function addShape(geometry = {}, type = settings.shape) {
    add([nodeFor(doc, 'shape', type, { shape: type, fill: settings.fill, ...geometry })], {}, 'Add shape')
    setTab('design')
  }
  async function applyMask(points, maskMode = settings.mode, pressure = 1) {
    const n = selected
    if (n?.type !== 'image' || n.locked) return
    await run(maskMode === 'Auto' ? 'Removing background…' : 'Updating cutout…', async signal => {
      const { blob, w, h } = doc.assets[n.assetId]
      let mask
      if (maskMode === 'Auto' || maskMode === 'Plain') {
        const result = await removeBackground(blob, { signal, simple: maskMode === 'Plain', onProgress: report })
        const surface = canvas(w, h)
        surface.getContext('2d').drawImage(await decode(result), 0, 0, w, h)
        mask = await encode(surface)
      } else mask = await editMask(n, doc.assets, points, { ...settings, mode: maskMode, size: settings.size * pressure })
      signal.throwIfAborted()
      const id = uid()
      commit('Edit cutout', prev => ({ ...prev, assets: { ...prev.assets, [id]: { w, h, blob: mask } },
        nodes: prev.nodes.map(node => node.id === n.id ? { ...node, maskAssetId: id } : node) }))
    })
  }
  async function saveBackup(current = doc) {
    await run('Preparing backup…', async () => {
      const zip = await backup(current)
      const url = URL.createObjectURL(zip)
      const a = document.createElement('a')
      a.href = url
      a.download = outputName(current.name + '-backup', 'zip')
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      announce('Backup downloaded.')
    })
  }

  function adjustZoom(delta) {
    setView(v => delta ? { ...v, zoom: clamp(v.zoom + delta, .25, 4) } : { ...v, x: 0, y: 0, zoom: 1 })
  }

  useEffect(() => {
    if (!doc || panel || cloudItem || busy) return
    function keydown(event) {
      if (event.isComposing || event.defaultPrevented || event.target.isContentEditable ||
        event.target.closest('input,textarea,select,dialog') || document.querySelector('dialog[open]')) return
      const key = event.key.toLowerCase()
      const mod = event.ctrlKey || event.metaKey
      if (event.altKey) return
      const store = useStudio.getState()
      const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key]
      if (mod && key === 'z') step(event.shiftKey ? 'redo' : 'undo')
      else if (mod && key === 'y') step('redo')
      else if (mod && key === 'd') store.duplicate()
      else if (mod && ['+', '=', '-', '0'].includes(key)) adjustZoom(key === '0' ? 0 : key === '-' ? -.2 : .2)
      else if (mod) return
      else if ((event.code === 'Space' || key === ' ') && !event.target.closest('button')) {
        if (!event.repeat) setPan(true)
      }
      else if (key === 'delete' || key === 'backspace') store.remove()
      else if (key === 'escape') { activate('move'); select([]) }
      else if (key === '?') show('help')
      else if (key === 'f2' && selected) {
        activate('layers')
        requestAnimationFrame(() => document.getElementById('layer-name')?.focus())
      } else if (arrow && selection.length) {
        const d = event.shiftKey ? 10 : 1
        patch(selection, n => ({ x: n.x + arrow[0] * d, y: n.y + arrow[1] * d }), 'Nudge layer', true)
      } else if (key === 'x' && active === 'cutout') option({ restore: !settings.restore })
      else if (['[', ']'].includes(key) && active === 'cutout') option({ size: clamp(settings.size + (key === '[' ? -4 : 4), 4, 200) })
      else if (['[', ']'].includes(key) && selected) {
        const index = doc.nodes.indexOf(selected)
        const to = index + (key === '[' ? -1 : 1)
        if (to >= 0 && to < doc.nodes.length) commit('Reorder layers', current => {
          const nodes = current.nodes.slice()
          nodes.splice(to, 0, ...nodes.splice(index, 1))
          return { ...current, nodes }
        })
      }
      else if (['+', '=', '-', '0'].includes(key)) adjustZoom(key === '0' ? 0 : key === '-' ? -.2 : .2)
      else {
        const target = { v: 'move', t: 'text', s: 'shape', p: 'draw', b: 'cutout' }[key]
        if (!target) return
        activate(target)
      }
      event.preventDefault()
    }
    function release(event) {
      if (!event || event.type === 'blur' || event.code === 'Space' || event.key === ' ') {
        setPan(false)
      }
    }
    function paste(event) {
      if (event.target.closest?.('textarea,input') || document.querySelector('dialog[open]')) return
      const files = Array.from(event.clipboardData.files).filter(f => f.type.startsWith('image/'))
      if (files.length) { event.preventDefault(); addPhotos(files) }
    }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', release)
    window.addEventListener('blur', release)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', release)
      window.removeEventListener('paste', paste)
    }
  })

  if (!doc) {
    return (
      <div className="st-splash">
        <BrandLoader label="Opening Studio…" />
      </div>
    )
  }

  const hints = [
    'Click any meme panel or text to edit it, or drop photos right onto the canvas.',
    'Select a layer for quick actions or open the inspector for fonts, colors, and cutouts.',
    'Hold Space or middle-drag to pan, Ctrl/⌘ + scroll to zoom.',
  ]
  const load = event => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (files.length) addPhotos(files, slot)
  }
  const statusText = !persistent
    ? 'Session only'
    : { pending: 'Unsaved', saving: 'Saving…', saved: 'Saved', error: 'Save failed', idle: 'Ready' }[saveState]
  const zoomPct = Math.round(view.zoom * 100)

  return (
    <section
      ref={workRef}
      className="studio-work"
      data-inspector={collapsed ? 'collapsed' : 'open'}
      aria-label="Sticker Studio"
    >
      <h1 className="sr-only">Sticker Studio</h1>
      <input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml" multiple={!slot} aria-label="Upload meme or sticker" hidden ref={picker} onChange={load} />
      <input type="file" capture="environment" accept="image/*" aria-label="Take photo" hidden ref={camera} onChange={load} />
      <header className="st-bar">
        <button className="st-file" disabled={!!busy} onClick={() => show('file')}>
          <FilePlus2 size={18}/><span>File</span><ChevronDown size={14}/>
        </button>
        <input
          className="st-name"
          aria-label="Project name"
          maxLength={100}
          dir="auto"
          value={doc.name}
          onChange={e => commit('Rename project', d => ({ ...d, name: e.target.value }), 'name')}
        />
        <span className="st-status" data-state={persistent ? saveState : 'session'} role="status" title={statusText}>
          <span className="st-save-dot" aria-hidden="true" />
          <span className="st-save-text">{statusText}</span>
        </span>
        <div className="st-bar-group" role="group" aria-label="History">
          <button disabled={!!busy || !canUndo} title="Undo (Ctrl/⌘+Z)" aria-label="Undo" onClick={() => step('undo')}><Undo2 size={18}/></button>
          <button disabled={!!busy || !canRedo} title="Redo (Ctrl/⌘+Shift+Z or Ctrl/⌘+Y)" aria-label="Redo" onClick={() => step('redo')}><Redo2 size={18}/></button>
        </div>
        <div className="st-bar-zoom" role="group" aria-label="Canvas zoom">
          <button aria-label="Zoom out" title="Zoom out (-)" onClick={() => adjustZoom(-.2)}><Minus size={15}/></button>
          <button className="st-zoom-pct" onClick={() => adjustZoom(0)} title="Fit canvas (0)">{zoomPct}%</button>
          <button aria-label="Zoom in" title="Zoom in (+)" onClick={() => adjustZoom(.2)}><Plus size={15}/></button>
          <button aria-label="Fit canvas" title="Fit canvas (Ctrl/⌘+0)" onClick={() => adjustZoom(0)}><Maximize size={15}/></button>
        </div>
        <button disabled={!!busy} title="My stickers" aria-label="My stickers" onClick={() => show('library')}><FolderOpen size={18}/></button>
        <button aria-label={playing ? 'Pause preview' : 'Play preview'} aria-pressed={playing} title="Preview motion" onClick={() => play(!playing)}>
          {playing ? <Pause size={17}/> : <Play size={17}/>}
        </button>
        <button
          className="st-inspector-toggle"
          aria-label={collapsed ? 'Show inspector panel' : 'Hide inspector panel'}
          aria-pressed={!collapsed}
          title={collapsed ? 'Show inspector' : 'Hide inspector'}
          onClick={toggleInspector}
        >
          {collapsed ? <PanelRightOpen size={18}/> : <PanelRightClose size={18}/>}
        </button>
        <button className="st-share-btn" disabled={!!busy || !doc.nodes.length} title="Upload & share meme or sticker" onClick={shareOnline}>
          <Globe size={16}/><span>Share</span>
        </button>
        <button className="primary st-export-btn" disabled={!!busy} onClick={() => show('export')}>
          <Download size={16}/><span>Export</span>
        </button>
      </header>
      <div className="st-grid">
        <nav className="st-rail" aria-label="Studio tools">
          {tools.map(([name, Icon, label]) => (
            <button
              key={name}
              disabled={!!busy}
              aria-pressed={tab === 'layers' ? name === 'layers' : active === name}
              onClick={() => activate(name)}
              title={label}
            >
              <Icon size={20}/><span>{label}</span>
            </button>
          ))}
        </nav>
        <div
          className="st-workspace"
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault()
            if (busy) return
            const dropped = Array.from(e.dataTransfer.files || [])
            const zip = dropped.find(f => /\.zip$/i.test(f.name) || f.type === 'application/zip')
            if (zip) {
              tool.openZip(zip, true).then(() => show('photo')).catch(() => {})
              return
            }
            const images = dropped.filter(f => f.type.startsWith('image/'))
            if (images.length) addPhotos(images)
          }}
        >
          <Board
            {...{ doc, settings, applyMask, addText, addShape, addPhoto, fillSlot, editText, playing, view, setView, pan, busy }}
            onSelectionRectChange={setSelectionRect}
            onGestureChange={setGestureActive}
          />
          <QuickActionBar
            rect={selectionRect}
            node={selection.length === 1 ? selected : null}
            doc={doc}
            editText={editText}
            activate={activate}
            hidden={gestureActive || playing || !!busy || active !== 'move' || !!panel || !!cloudItem}
          />
          {!doc.nodes.length && active === 'move' && !playing && (
            <div className="st-empty">
              <span className="st-launch-icon"><ImagePlus size={26}/></span>
              <h2>Start a meme or sticker</h2>
              <p>Upload your meme or sticker images, import a ZIP pack, or pick a template.</p>
              <button className="primary" onClick={() => activate('photo')}>Upload meme / sticker</button>
              <button className="st-link" onClick={() => show('templates')}>Browse meme templates</button>
              <button className="st-link" onClick={() => show('library')}>My stickers &amp; ZIP</button>
            </div>
          )}
          {hint < hints.length && !playing && doc.nodes.length > 0 && (
            <div className="st-hint">
              <span>{hints[hint]}</span>
              <button onClick={() => {
                const next = hint + 1
                setHint(next)
                if (next >= hints.length) {
                  try { localStorage.setItem('sticker-studio-hint-dismissed', '1') } catch {}
                }
              }}>{hint === 2 ? 'Done' : 'Next'}</button>
              <button aria-label="Dismiss tips" onClick={() => {
                setHint(3)
                try { localStorage.setItem('sticker-studio-hint-dismissed', '1') } catch {}
              }}><X size={15}/></button>
            </div>
          )}
          <div className="st-view">
            <button aria-label="Zoom out" onClick={() => adjustZoom(-.2)}><Minus size={15}/></button>
            <button className="st-zoom-pct" onClick={() => adjustZoom(0)} title="Fit canvas">{zoomPct}%</button>
            <button aria-label="Zoom in" onClick={() => adjustZoom(.2)}><Plus size={15}/></button>
            <button aria-label="Fit canvas" onClick={() => adjustZoom(0)}><Maximize size={15}/></button>
            <span className="st-dims">{doc.stage.width} × {doc.stage.height}</span>
            <button onClick={() => show('help')} aria-label="Studio shortcuts" title="Shortcuts (?)">?</button>
          </div>
        </div>
        <Inspector
          {...{ doc, tab, setTab, activate, settings, option, view, setView, addText, addShape,
            insertCaption, fillSlot, editText, applyMask, applyCurve, makeSticker, busy, show, collapsed }}
          onToggleCollapse={toggleInspector}
        />
      </div>
      <div className="st-message" role="status">
        <span>{busy || message || (persistent ? `${doc.stage.width} × ${doc.stage.height} px · Stored locally` : 'Download a backup before closing this tab.')}</span>
        {busy && <><progress max={1} value={progress || undefined}/><button onClick={() => controller.current?.abort()}>Cancel</button></>}
        {saveState === 'error' && <button onClick={() => saveBackup()}><ArrowDownToLine size={15}/>Download backup</button>}
      </div>
      {cloudItem && (
        <ShareCloudDialog
          item={cloudItem}
          onClose={() => setCloudItem(null)}
          notify={msg => announce(msg)}
        />
      )}
      {panel === 'export' ? (
        <StudioExport
          feedSource={location.state?.sharedSticker?.feedSource}
          doc={sticker || doc}
          initialFormat={sticker ? 'instagram' : 'png'}
          onClose={() => { setSticker(null); show(null) }}
        />
      ) : panel === 'url' ? (
        <MemeUrlFetcher
          onClose={() => show('photo')}
          onStudioImport={(blob, name) => addPhoto({ blob, name }, slot)}
          notify={tool.notify}
        />
      ) : panel && (
        <StudioDialogs {...{ panel, show, openDoc, doc, addPhoto, addPhotos, fillSlot, slot, picker, camera, restore, saveBackup, tool }} />
      )}
    </section>
  )
}
