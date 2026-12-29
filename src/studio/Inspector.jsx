import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Copy, Eye, EyeOff, Lock, PanelRightClose, Trash2, Unlock } from 'lucide-react'
import { useStudio } from './store'
import { layoutSelection, uid } from './model'
import { fonts, paintSignature, raster } from './render'
import { captionModes, shapes, stamps, resizeDoc } from './templates'
import { filterCategories, filterPatch, filterZero, memeFilters } from './filters'
import { TYPOGRAPHY_PRESETS } from './typographyPresets'
import { REGIONAL_FONT_OPTIONS, getRegionalLangForFamily, loadRegionalFont } from './regionalFonts'
import CutoutCompare from '../components/ui/CutoutCompare'

function Choice({ label, value, choices, onChange }) {
  return <label className="st-field">{label}<select value={value} onChange={e => onChange(e.target.value)}>
    {choices.map(c => Array.isArray(c) ? <option value={c[0]} key={c[0]}>{c[1]}</option> : <option value={c} key={c}>{c}</option>)}
  </select></label>
}

function Color({ label, value, change }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return <div className="st-color">
    <label>{label}<input type="color" value={value} onChange={e => change(e.target.value)}/></label>
    <input aria-label={label + ' hex'} type="text" value={draft} maxLength={7} spellCheck="false"
      onBlur={() => setDraft(value)} onChange={e => {
        setDraft(e.target.value)
        if (/^#[0-9a-f]{6}$/i.test(e.target.value)) change(e.target.value)
      }} />
  </div>
}

function Slider({ label, value, change, min = 0, max = 100, step = 1 }) {
  const [draft, setDraft] = useState(null)
  const raf = useRef(0)
  const nextVal = useRef(value)
  const latestChange = useRef(change)
  latestChange.current = change

  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current) }, [])

  const shown = draft ?? value
  const flushChange = val => {
    nextVal.current = val
    if (raf.current) return
    raf.current = requestAnimationFrame(() => {
      raf.current = 0
      latestChange.current(nextVal.current)
    })
  }
  const finish = () => {
    if (raf.current) {
      cancelAnimationFrame(raf.current)
      raf.current = 0
      latestChange.current(nextVal.current)
    }
    setDraft(null)
  }

  return <label className="st-range">{label}<output>{Number(shown.toFixed(2))}</output>
    <input
      type="range"
      value={shown}
      min={min}
      max={max}
      step={step}
      onChange={e => {
        const v = Number(e.target.value)
        setDraft(v)
        flushChange(v)
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onKeyUp={finish}
      onBlur={finish}
    />
  </label>
}

function NumberField({ label, value, change, min = -8192, max = 8192, step = 1 }) {
  const [draft, setDraft] = useState(null)
  return <label className="st-num">{label}
    <input type="number" step={step} min={min} max={max} value={draft ?? Number(value.toFixed(2))}
      onChange={e => {
        setDraft(e.target.value)
        if (e.target.value && e.target.validity.valid) change(+e.target.value)
      }} onBlur={() => setDraft(null)}/>
  </label>
}

function Toggle({ label, value, change }) {
  return <label className="st-check"><input type="checkbox" checked={!!value} onChange={e => change(e.target.checked)} />{label}</label>
}

const Thumbnail = memo(function Thumbnail({ n, asset, maskAsset }) {
  const ref = useRef(null)
  const assets = useMemo(() => {
    const map = {}
    if (n.assetId && asset) map[n.assetId] = asset
    if (n.maskAssetId && maskAsset) map[n.maskAssetId] = maskAsset
    return map
  }, [n.assetId, asset, n.maskAssetId, maskAsset])
  const sig = useMemo(() => paintSignature(n, assets), [n, assets])
  const nodeRef = useRef(n)
  nodeRef.current = n

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => raster(nodeRef.current, assets, 60, false, { fast: true }).then(({ image }) => {
      if (!current || !ref.current) return
      const ctx = ref.current.getContext('2d')
      if (!ctx) return
      const size = 48 / Math.max(image.width, image.height)
      const w = image.width * size, h = image.height * size
      ctx.clearRect(0, 0, 48, 48)
      ctx.drawImage(image, (48 - w) / 2, (48 - h) / 2, w, h)
    }).catch(() => {}), 80)
    return () => { current = false; clearTimeout(timer) }
  }, [sig, assets])
  return <canvas ref={ref} width="48" height="48" aria-hidden="true"/>
})

function Layers({ doc, selected, setTab }) {
  const commit = useStudio(s => s.commit)
  const patch = useStudio(s => s.patch)
  const selection = useStudio(s => s.selection)
  const select = useStudio(s => s.select)
  const duplicate = useStudio(s => s.duplicate)
  const remove = useStudio(s => s.remove)
  const [multi, setMulti] = useState(false)
  const drag = useRef(null)
  const reorder = (from, to) => commit('Reorder layers', d => {
    const nodes = d.nodes.slice()
    const [item] = nodes.splice(from, 1)
    nodes.splice(to, 0, item)
    return { ...d, nodes }
  })
  const i = doc.nodes.indexOf(selected)
  const grouped = !!selected?.group
  const group = () => {
    const key = uid()
    const ids = grouped ? doc.nodes.filter(n => n.group === selected.group).map(n => n.id) : selection
    patch(ids, { group: grouped ? undefined : key }, grouped ? 'Ungroup' : 'Group')
  }
  const pick = (n, shift) => {
    const ids = n.group ? doc.nodes.filter(s => s.group === n.group).map(s => s.id) : [n.id]
    if (multi || shift) select(selection.includes(n.id) ? selection.filter(id => !ids.includes(id)) : [...new Set([...selection, ...ids])])
    else select(ids)
  }
  return <>
    {!doc.nodes.length && <p className="st-muted-note">Add a photo, shape or text to create a layer.</p>}
    <Toggle label="Select multiple" value={multi} change={setMulti}/>
    <div className="st-stack">{doc.nodes.slice().reverse().map((n, ix) => {
      const index = doc.nodes.length - ix - 1
      return <div key={n.id} className="st-layer" draggable onDragStart={() => { drag.current = index }}
        onDragOver={e => e.preventDefault()} onDrop={e => {
          e.preventDefault()
          if (drag.current != null) reorder(drag.current, index)
          drag.current = null
        }} onDragEnd={() => { drag.current = null }}>
        <button aria-current={selection.includes(n.id)} onClick={e => pick(n, e.shiftKey)} onDoubleClick={() => document.getElementById('layer-name')?.focus()}>
          <Thumbnail n={n} asset={n.assetId ? doc.assets[n.assetId] : undefined} maskAsset={n.maskAssetId ? doc.assets[n.maskAssetId] : undefined}/>
          <span dir="auto">{n.group ? '↳ ' : ''}{n.name || 'Layer'}</span>
        </button>
        <button aria-label={(n.visible ? 'Hide ' : 'Show ') + n.name} aria-pressed={!n.visible}
          onClick={() => patch([n.id], { visible: !n.visible }, 'Toggle visibility')}>{n.visible ? <Eye size={16}/> : <EyeOff size={16}/>}</button>
        <button aria-label={(n.locked ? 'Unlock ' : 'Lock ') + n.name} aria-pressed={n.locked}
          onClick={() => patch([n.id], { locked: !n.locked }, 'Toggle lock')}>{n.locked ? <Lock size={16}/> : <Unlock size={16}/>}</button>
      </div>
    })}</div>
    {selected && <>
      <label className="st-field">Layer name<input id="layer-name" type="text" dir="auto" disabled={selected.locked} maxLength={96} value={selected.name}
        onChange={e => patch([selected.id], { name: e.target.value }, 'Rename layer', true)}/></label>
      <div className="st-actions">
        <button title="Move up" aria-label="Move up" disabled={i === doc.nodes.length - 1} onClick={() => reorder(i, i + 1)}><ArrowUp size={16}/></button>
        <button title="Move down" aria-label="Move down" disabled={i < 1} onClick={() => reorder(i, i - 1)}><ArrowDown size={16}/></button>
        <button title="Duplicate" aria-label="Duplicate" onClick={duplicate}><Copy size={16}/></button>
        <button title="Delete" aria-label="Delete" onClick={remove}><Trash2 size={16}/></button>
      </div>
      <div className="st-actions">
        <button onClick={() => setTab('design')}>Edit</button>
        <button disabled={(!grouped && selection.length < 2) || selected.locked} onClick={group}>{grouped ? 'Ungroup' : 'Group'}</button>
      </div>
    </>}
  </>
}

function CanvasPanel({ doc, view, setView, fillSlot }) {
  const commit = useStudio(s => s.commit)
  const stage = doc.stage
  const resize = (w, h) => commit('Resize canvas', d => resizeDoc(d, w, h))
  const bg = color => commit('Change background', d => ({ ...d, stage: { ...d.stage, background: color } }), 'bg')
  return <>
    <h3>Canvas</h3>
    <div className="st-actions">
      <button onClick={() => resize(512, 512)}>512</button>
      <button onClick={() => resize(1024, 1024)}>1024</button>
      <button onClick={() => { resize(1080, 1920); setView({ ...view, safe: true }) }}>Story</button>
    </div>
    <div className="st-pair">
      <NumberField label="Width" value={stage.width} min={32} max={4096} change={w => resize(w, stage.height)}/>
      <NumberField label="Height" value={stage.height} min={32} max={4096} change={h => resize(stage.width, h)}/>
    </div>
    <Toggle label="Transparent" value={stage.background === 'transparent'} change={v => bg(v ? 'transparent' : '#ffffff')}/>
    {stage.background !== 'transparent' && <Color label="Background" value={stage.background} change={bg}/>}
    <Toggle label="Grid" value={view.grid} change={grid => setView({ ...view, grid })}/>
    <Toggle label="Story safe zones" value={view.safe} change={safe => setView({ ...view, safe })}/>
    {doc.nodes.some(n => n.slot) && <h3>Panel photos</h3>}
    {doc.nodes.filter(n => n.slot).map(n => <button className="secondary" key={n.id} onClick={() => fillSlot(n)}>Replace photo {n.slot}</button>)}
  </>
}

function CutoutComparePreview({ node, assets }) {
  const [urls, setUrls] = useState(null)

  useEffect(() => {
    const srcAsset = assets?.[node?.assetId]
    const maskAsset = assets?.[node?.maskAssetId]
    if (!srcAsset?.blob || !maskAsset?.blob) {
      setUrls(null)
      return
    }
    let alive = true
    let origUrl = ''
    let cutUrl = ''
    const run = async () => {
      origUrl = URL.createObjectURL(srcAsset.blob)
      const [origBmp, maskBmp] = await Promise.all([
        createImageBitmap(srcAsset.blob),
        createImageBitmap(maskAsset.blob),
      ])
      if (!alive) {
        origBmp.close()
        maskBmp.close()
        URL.revokeObjectURL(origUrl)
        return
      }
      const scale = Math.min(1, 640 / Math.max(origBmp.width, origBmp.height))
      const cw = Math.max(1, Math.round(origBmp.width * scale))
      const ch = Math.max(1, Math.round(origBmp.height * scale))
      const c = document.createElement('canvas')
      c.width = cw
      c.height = ch
      const ctx = c.getContext('2d')
      ctx.drawImage(origBmp, 0, 0, cw, ch)
      ctx.globalCompositeOperation = 'destination-in'
      ctx.drawImage(maskBmp, 0, 0, cw, ch)
      origBmp.close()
      maskBmp.close()
      const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png'))
      if (!alive || !blob) {
        URL.revokeObjectURL(origUrl)
        return
      }
      cutUrl = URL.createObjectURL(blob)
      setUrls({ origUrl, cutUrl })
    }
    run().catch(() => {
      if (alive) setUrls(null)
    })
    return () => {
      alive = false
      if (origUrl) URL.revokeObjectURL(origUrl)
      if (cutUrl) URL.revokeObjectURL(cutUrl)
    }
  }, [node?.assetId, node?.maskAssetId, assets])

  if (!urls) return null
  return <CutoutCompare originalUrl={urls.origUrl} cutoutUrl={urls.cutUrl} />
}

function TextControls({ n, prop, set, toggle, slider }) {
  const [composing, draft] = useState(null)
  const [loadingFont, setLoadingFont] = useState(false)
  const changeText = value => set({ text: value, name: value.slice(0, 60) || 'Text' }, 'Edit text', true)
  const fontChoices = [
    ...fonts.map(f => [f, f]),
    ...REGIONAL_FONT_OPTIONS.map(o => [o.family, o.label]),
  ]
  const pickFont = async value => {
    const lang = getRegionalLangForFamily(value)
    if (lang) {
      setLoadingFont(true)
      try {
        await loadRegionalFont(lang)
      } finally {
        setLoadingFont(false)
      }
    }
    prop('font', value)
  }
  return <>
    <label className="st-field">Text<textarea id="studio-text" value={composing ?? n.text} maxLength={200} dir="auto"
      onCompositionStart={() => draft(n.text)} onCompositionEnd={e => { draft(null); changeText(e.target.value) }}
      onKeyDown={e => {
        if (!e.nativeEvent.isComposing && e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur() }
      }}
      onBlur={e => {
        if (composing !== null || e.target.value.trim()) return
        useStudio.getState().commit('Delete empty text', doc => ({ ...doc, nodes: doc.nodes.filter(item => item.id !== n.id) }))
      }}
      onChange={e => composing !== null ? draft(e.target.value) : changeText(e.target.value)} /></label>
    <span className="st-presets-label">Typography presets</span>
    <div className="typo-preset-grid" role="group" aria-label="Typography presets">
      {TYPOGRAPHY_PRESETS.map(preset => (
        <button
          key={preset.id}
          type="button"
          onClick={() => set(preset.patch, 'Apply ' + preset.label + ' preset')}
        >
          {preset.label}
        </button>
      ))}
    </div>
    <Choice label={loadingFont ? 'Font (loading…)' : 'Font'} choices={fontChoices} value={n.font} onChange={pickFont}/>
    {slider('Font size', 'fontSize', 14, 480, 88)}
    <div className="st-pair">{toggle('Auto-fit', 'fit')}{toggle('Uppercase', 'uppercase')}{toggle('Bold', 'bold')}{toggle('Italic', 'italic')}</div>
    <Choice label="Alignment" value={n.align} choices={['left', 'center', 'right']} onChange={v => prop('align', v)}/>
    {slider('Line height', 'leading', .7, 2, 1.1, .05)}
    {slider('Letter spacing', 'spacing', -4, 40)}
    {slider('Curve', 'curve', -180, 180)}
    {toggle('Background pill', 'pill')}
    {n.pill && <Color label="Pill color" value={n.pillColor || '#ffffff'} change={v => prop('pillColor', v)}/>}
  </>
}

function QuickMemeEditor({ doc, fillSlot, editText, open }) {
  const patch = useStudio(s => s.patch)
  const slots = doc.nodes.filter(n => n.slot)
  const texts = doc.nodes.filter(n => n.type === 'text' && !n.locked)
  const images = doc.nodes.filter(n => n.type === 'image' && !n.locked)
  if (!slots.length && !texts.length && !images.length) return null
  const activeFilter = images[0]?.filterName || 'Normal'
  return <details className="st-fold st-meme-editor" open={open}>
    <summary>Edit meme text &amp; photos</summary>
    {slots.length > 0 && <div className="st-meme-slots">
      {slots.map(s => <button type="button" className="secondary" key={s.id} onClick={() => fillSlot(s)}>
        {s.type === 'image' ? 'Replace photo ' + s.slot : 'Upload photo ' + s.slot}
      </button>)}
    </div>}
    {images.length > 0 && <label className="st-field">
      <span>Meme filter ({images.length > 1 ? 'all photos' : 'photo'})</span>
      <select value={memeFilters.some(f => f.name === activeFilter) ? activeFilter : 'Custom'} onChange={e => {
        const preset = memeFilters.find(f => f.name === e.target.value)
        if (preset) patch(images.map(i => i.id), filterPatch(preset), 'Apply ' + preset.name + ' filter')
      }}>
        {!memeFilters.some(f => f.name === activeFilter) && <option value="Custom">Custom</option>}
        {memeFilters.map(f => <option key={f.name} value={f.name}>{f.name}</option>)}
      </select>
    </label>}
    {texts.map((t, idx) => <div className="st-meme-text-row" key={t.id}>
      <label className="st-field">
        <span>Caption {texts.length > 1 ? idx + 1 : ''}</span>
        <input
          type="text"
          dir="auto"
          maxLength={200}
          value={t.text}
          placeholder="Type caption…"
          onChange={e => patch([t.id], { text: e.target.value, name: e.target.value.slice(0, 60) || 'Text' }, 'Edit text', true)}
        />
      </label>
      <button type="button" className="st-link" onClick={() => editText?.(t)}>Style</button>
    </div>)}
  </details>
}

function FilterPanel({ n, doc, set, slider, toggle, color }) {
  const patch = useStudio(s => s.patch)
  const [category, setCategory] = useState('All')
  const list = category === 'All' ? memeFilters : memeFilters.filter(f => f.category === category)
  const otherImages = doc.nodes.filter(item => item.type === 'image' && !item.locked)
  const currentFilterValues = Object.fromEntries(Object.keys(filterZero).map(k => [k, n[k] ?? filterZero[k]]))
  return <details className="st-fold st-filters" open>
    <summary>Meme filters ({memeFilters.length})</summary>
    <div className="st-actions st-filter-cats">
      {filterCategories.map(cat => (
        <button key={cat} type="button" aria-pressed={category === cat} onClick={() => setCategory(cat)}>{cat}</button>
      ))}
    </div>
    <div className="st-filter-grid">
      {list.map(preset => (
        <button
          key={preset.name}
          type="button"
          aria-pressed={(n.filterName || 'Normal') === preset.name}
          onClick={() => set(filterPatch(preset), 'Apply ' + preset.name + ' filter')}
        >
          {preset.name}
        </button>
      ))}
    </div>
    {otherImages.length > 1 && (
      <button type="button" className="secondary" onClick={() => patch(otherImages.map(i => i.id), currentFilterValues, 'Apply filter to all photos')}>
        Apply to all photos
      </button>
    )}
    <details className="st-fold">
      <summary>Fine-tune filter</summary>
      {slider('Brightness', 'brightness', -100, 150)}
      {slider('Contrast', 'contrast', -100, 200)}
      {slider('Saturation', 'saturation', -100, 250)}
      {slider('Hue rotate', 'hue', -180, 180)}
      {slider('Sepia', 'sepia', 0, 100)}
      {slider('Invert', 'invert', 0, 100)}
      {slider('Pixelate', 'pixelate', 0, 32)}
      {slider('Posterize', 'posterize', 0, 12)}
      {slider('Vignette', 'vignette', 0, 100)}
      {slider('Blur', 'blur', 0, 20)}
      {toggle('VHS scanlines', 'scanlines')}
      {slider('Tint strength', 'tintOpacity', 0, .85, 0, .05)}
      {(n.tintOpacity > 0) && color('Tint color', 'tint', '#ff1f3d')}
      <button type="button" className="st-link" onClick={() => set(filterZero, 'Reset filter')}>Reset all filters</button>
    </details>
  </details>
}

function Properties({ n, doc, fillSlot, editText, activate, setTab, applyCurve }) {
  const patch = useStudio(s => s.patch)
  const selection = useStudio(s => s.selection)
  const remove = useStudio(s => s.remove)
  const duplicate = useStudio(s => s.duplicate)
  const set = (changes, label, merge) => patch([n.id], changes, label, merge)
  const prop = (key, value) => set({ [key]: value }, 'Change ' + key, true)
  const toggle = (label, key) => <Toggle label={label} value={n[key]} change={v => prop(key, v)}/>
  const slider = (label, key, min, max, fallback = 0, step = 1) => <Slider label={label}
    value={n[key] ?? fallback} change={v => prop(key, v)} min={min} max={max} step={step}/>
  const color = (label, key, fallback) => <Color label={label} value={n[key] || fallback} change={v => prop(key, v)}/>
  const align = action => {
    const layout = layoutSelection(doc.nodes.filter(layer => selection.includes(layer.id)), doc.stage, action)
    patch(selection, layer => layout.find(v => v.id === layer.id), 'Align layers')
  }
  const slotTarget = n.slot ? n : n.placeholder ? doc.nodes.find(item => item.slot === n.placeholder) : null
  const groupText = n.type !== 'text' && n.group ? doc.nodes.find(item => item.group === n.group && item.type === 'text') : null
  if (n.locked) return <><p>This layer is locked.</p><button className="secondary" onClick={() => prop('locked', false)}>Unlock</button></>
  return <>
    <div className="st-summary"><h3 dir="auto">{n.name || 'Layer'}</h3>
      <button onClick={duplicate} title="Duplicate" aria-label="Duplicate layer"><Copy size={16}/></button>
      <button onClick={remove} title="Delete" aria-label="Delete layer"><Trash2 size={16}/></button>
    </div>
    {slotTarget && <button className="primary" onClick={() => fillSlot(slotTarget)}>
      {slotTarget.type === 'image' ? 'Replace photo ' : 'Upload photo '}{slotTarget.slot}
    </button>}
    {groupText && <button className="secondary" onClick={() => editText?.(groupText)}>Edit caption text</button>}
    {n.type === 'text' && <TextControls {...{ n, prop, set, toggle, slider }}/>}
    {n.type === 'text' && !!n.curve && <button className="secondary" onClick={() => applyCurve(n)}>Apply curve as image</button>}
    {n.type === 'image' && <>
      <button className="secondary" onClick={() => activate('cutout')}>Edit cutout</button>
      <Choice label="Shape crop" value={n.crop || 'None'} choices={['None', ...shapes]}
        onChange={v => prop('crop', v === 'None' ? '' : v)}/>
      <FilterPanel {...{ n, doc, set, slider, toggle, color }} />
    </>}
    {n.type !== 'image' && <>
      {color('Color', 'fill', '#ffcf48')}
      {n.type !== 'drawing' ? <>
        {toggle('Gradient', 'gradient')}
        {n.gradient && color('Second color', 'gradientColor', '#ff6688')}
        {slider('Stroke', 'strokeWidth', 0, 60)}
        {n.strokeWidth > 0 && color('Stroke color', 'stroke', '#191919')}
        {(n.shape === 'Rectangle' || n.pill) && slider('Corner radius', 'corner', 0, 150)}
      </> : slider('Brush size', 'weight', 1, 140)}
    </>}
    {slider('Opacity', 'opacity', 0, 1, 1, .01)}
    <Choice label="Blend mode" value={n.blend} choices={[[ 'source-over', 'Normal' ], 'multiply', 'screen', 'overlay', 'destination-out']} onChange={v => prop('blend', v)}/>
    <details className="st-fold">
      <summary>Outline &amp; shadow</summary>
      {slider('Outline', 'outline', 0, 40)}
      {color('Outline color', 'outlineColor', '#ffffff')}
      <Choice label="Outline style" value={n.borderStyle || 'Classic'} choices={['Classic', 'Double', 'Gradient', 'Glow']} onChange={v => prop('borderStyle', v)}/>
      {['Double', 'Gradient'].includes(n.borderStyle) && color('Outer color', 'edgeColor', '#191919')}
      {toggle('Drop shadow', 'shadow')}
      {n.shadow && <>{color('Shadow color', 'shadowColor', '#101012')}{slider('Blur radius', 'softness', 0, 80)}{slider('Offset', 'offset', -60, 60)}</>}
    </details>
    <details className="st-fold">
      <summary>Transform &amp; align</summary>
      <div className="st-pair">
        {['x', 'y', 'scaleX', 'scaleY', 'rotation'].map(key => <NumberField key={key} label={key} value={n[key]}
          step={key.startsWith('scale') ? .01 : 1} change={v => { if (!key.startsWith('scale') || Math.abs(v) > .001) prop(key, v) }}/>)}
      </div>
      <div className="st-actions"><button onClick={() => prop('scaleX', -n.scaleX)}>Flip X</button><button onClick={() => prop('scaleY', -n.scaleY)}>Flip Y</button></div>
      <div className="st-actions">{['left', 'center', 'right', 'top', 'middle', 'bottom', 'spaceX', 'spaceY'].map(v =>
        <button key={v} onClick={() => align(v)} disabled={v.startsWith('space') && selection.length < 2}>{v}</button>)}</div>
      <button className="st-link" onClick={() => setTab('layers')}>Select multiple layers</button>
    </details>
    <Choice label="Motion" value={n.animation || 'None'} choices={['None', 'Bounce', 'Shake', 'Spin', 'Float', 'Pulse', 'PeelIn', 'ZoomSlam', 'Wobble', 'Glitch', 'VHSJitter', 'PopReveal']}
      onChange={v => prop('animation', v)}/>
  </>
}

export default function Inspector({
  doc, tab, setTab, activate, settings: s, option, view, setView, addText, addShape,
  insertCaption, fillSlot, editText, applyMask, applyCurve, makeSticker, busy,
  collapsed, onToggleCollapse,
}) {
  const selection = useStudio(st => st.selection)
  const tool = useStudio(st => st.tool)
  const patch = useStudio(st => st.patch)
  const switchTool = useStudio(st => st.switchTool)

  const selected = doc.nodes.find(n => n.id === selection.at(-1))
  const choose = (label, key, choices) => <Choice label={label} value={s[key]} choices={choices} onChange={v => option({ [key]: v })}/>
  const slide = (label, key, min, max, step) => <Slider label={label} value={s[key]} min={min} max={max} step={step} change={v => option({ [key]: v })}/>
  const toggle = (label, key) => <Toggle label={label} value={s[key]} change={v => option({ [key]: v })}/>
  const body = useRef(null)
  const dragStart = useRef(null)
  const [sheet, setSheet] = useState('mid')

  useEffect(() => { if (body.current) body.current.scrollTop = 0 }, [tool, tab, selected?.id])

  const cycleSheet = () => setSheet(prev => prev === 'mid' ? 'full' : prev === 'full' ? 'min' : 'mid')
  const sheetLabel = sheet === 'full' ? 'Collapse properties panel' : sheet === 'min' ? 'Restore properties panel' : 'Expand properties panel'

  // Touch/pointer vertical drag snapping for mobile bottom sheet
  const onHandleDown = e => {
    dragStart.current = { y: e.clientY, sheet }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onHandleUp = e => {
    if (!dragStart.current) return
    const dy = e.clientY - dragStart.current.y
    const from = dragStart.current.sheet
    dragStart.current = null
    if (Math.abs(dy) < 18) {
      cycleSheet()
      return
    }
    if (dy < -36) setSheet(from === 'min' ? 'mid' : 'full')
    else if (dy > 36) setSheet(from === 'full' ? 'mid' : 'min')
  }

  return (
    <aside
      className="st-inspect"
      data-sheet={sheet}
      data-collapsed={collapsed ? 'true' : 'false'}
      aria-label="Studio properties"
      aria-hidden={collapsed ? 'true' : undefined}
    >
      <div
        className="st-sheet-handle"
        role="button"
        tabIndex={0}
        aria-label={sheetLabel}
        onPointerDown={onHandleDown}
        onPointerUp={onHandleUp}
        onPointerCancel={() => { dragStart.current = null }}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cycleSheet() }
        }}
      >
        <span className="st-sheet-pill" aria-hidden="true" />
      </div>
      <div className="st-tabs" role="tablist" aria-label="Inspector sections">
        {['design', 'layers', 'canvas'].map(name => (
          <button
            key={name}
            role="tab"
            aria-selected={tab === name}
            aria-pressed={tab === name}
            onClick={() => {
              setTab(name)
              if (name !== 'design') switchTool('move')
              if (sheet === 'min') setSheet('mid')
            }}
          >
            {name === 'design' ? 'Edit' : name === 'layers' ? 'Layers' : 'Canvas'}
          </button>
        ))}
        <button
          type="button"
          className="st-sheet-toggle"
          aria-label={sheetLabel}
          title={sheetLabel}
          onClick={cycleSheet}
        >
          {sheet === 'full' ? <ChevronDown size={18}/> : <ChevronUp size={18}/>}
        </button>
        {onToggleCollapse && (
          <button
            type="button"
            className="st-collapse-btn"
            aria-label="Collapse inspector"
            title="Collapse inspector"
            onClick={onToggleCollapse}
          >
            <PanelRightClose size={17}/>
          </button>
        )}
      </div>
      <fieldset disabled={!!busy} ref={body} className="st-fields">
        {tab === 'design' && tool === 'move' && <QuickMemeEditor doc={doc} fillSlot={fillSlot} editText={editText} open={!selected} />}
        {(tab === 'canvas' || (tab === 'design' && tool === 'move' && !selected)) && doc.nodes.some(n => n.slot || n.type === 'text') &&
          <><button className="primary" onClick={makeSticker}>Meme to sticker</button>
            <p className="st-muted-note">Remove plain backgrounds and add a white outline to an Instagram PNG copy.</p></>}
        {tab === 'layers' ? <Layers {...{ doc, selected, setTab }}/>
        : tab === 'canvas' ? <CanvasPanel {...{ doc, view, setView, fillSlot }}/>
        : tool === 'draw' ? <>
          <h3>Draw</h3>
          {choose('Brush', 'brush', ['Pen', 'Marker', 'Highlighter', 'Neon', 'Spray', 'Eraser'])}
          <Color label="Ink" value={s.color} change={color => option({ color })}/>
          {slide('Size', 'weight', 1, 170)}{slide('Opacity', 'opacity', .05, 1, .05)}{slide('Stabilizer', 'stabilizer', 0, 10)}
          <button className="secondary" onClick={() => activate('move')}>Finish drawing</button>
        </> : tool === 'cutout' ? selected?.type !== 'image' || selected.locked ? <>
          <p className="st-muted-note">Choose an unlocked photo in Layers or add an image.</p>
          <button className="secondary" onClick={() => activate('photo')}>Add photo</button>
        </> : <>
          <h3>Cutout</h3>
          {selected.maskAssetId && <CutoutComparePreview node={selected} assets={doc.assets} />}
          <div className="st-actions">
            {import.meta.env.MODE !== 'standalone' && <button onClick={() => applyMask([], 'Auto')}>Auto cutout</button>}
            <button onClick={() => applyMask([], 'Plain')}>Plain background</button>
          </div>
          {import.meta.env.MODE !== 'standalone' && <p className="st-muted-note">Auto cutout loads about 19 MB once. The photo stays on this device.</p>}
          {choose('Tool', 'mode', ['Brush', 'Lasso', 'Wand'])}
          {s.mode === 'Brush' && <>{slide('Size', 'size', 4, 200)}{slide('Hardness', 'hardness', 0, 100)}</>}
          {s.mode === 'Wand' && <>{slide('Tolerance', 'tolerance', 0, 100)}{toggle('Contiguous', 'contiguous')}</>}
          {s.mode === 'Lasso' && <>{slide('Feather', 'feather', 0, 50)}{toggle('Keep inside', 'inside')}</>}
          {!(s.mode === 'Lasso' && s.inside) && <div className="st-actions">
            <button aria-pressed={!s.restore} onClick={() => option({ restore: false })}>Erase</button>
            <button aria-pressed={s.restore} onClick={() => option({ restore: true })}>Restore</button>
          </div>}
          {toggle('Show mask', 'showMask')}
          {slide('Smoothing', 'smooth', 1, 3)}
          <div className="st-actions">
            <button onClick={() => applyMask([], 'Smooth')}>Smooth edges</button>
            <button onClick={() => patch([selected.id], { maskAssetId: undefined, crop: '' }, 'Reset cutout')}>Reset</button>
          </div>
          <button className="secondary" onClick={() => activate('move')}>Done</button>
        </> : tool === 'shape' ? <>
          <h3>Shapes</h3>
          {choose('Shape to draw', 'shape', shapes)}
          <Color label="Fill" value={s.fill} change={fill => option({ fill })}/>
          <p className="st-muted-note">Drag on the canvas or add a centered shape below.</p>
          <div className="st-actions">{shapes.map(type => <button key={type} onClick={() => addShape({}, type)}>{type}</button>)}</div>
          <h3>Stamps</h3>
          <div className="st-actions">{stamps.map(type => <button key={type} onClick={() => addShape({ strokeWidth: 8 }, type)}>{type}</button>)}</div>
        </> : <>
          {tool === 'text' && <>
            <button className="secondary" onClick={() => addText()}>Add text</button>
            <details className="st-fold" open={selected?.type !== 'text'}>
              <summary>Meme captions</summary>
              <div className="st-actions">{captionModes.map(mode =>
                <button key={mode} onClick={() => insertCaption(mode)}>{mode}</button>)}</div>
            </details>
          </>}
          {selected && (tool !== 'text' || selected.type === 'text') ? <Properties key={selected.id} n={selected} {...{ doc, fillSlot, editText, activate, setTab, applyCurve }}/>
            : tool !== 'text' && <CanvasPanel {...{ doc, view, setView, fillSlot }}/>}
        </>}
      </fieldset>
    </aside>
  )
}
