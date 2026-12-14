import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Instagram, LoaderCircle } from 'lucide-react'
import { prepareExport, renderExport } from '../../services/exportOps'
import { canEncodeWebp, convertImage } from '../../services/imageOps'
import { canRecordMp4 } from '../../services/videoOps'
import { PRESETS, presetSummary } from '../../data/presets'
import { downloadPrepared, formatSize } from '../../utils/archive'
import OutlineEditor, { ColorField } from '../editors/OutlineEditor'
import Panel from '../dialogs/Panel'
import InstagramExportDialog from '../dialogs/InstagramExportDialog'

const motionTypes = ['image/gif', 'video/mp4']

function FrameChoice({ item, frame, set }) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    import('../../services/tgsOps').then(({ readTgs }) => readTgs(item.blob, controller.signal))
      .then(data => {
        if (!controller.signal.aborted) setCount(Math.floor(data.op - data.ip))
      }).catch(() => {})
    return () => controller.abort()
  }, [item])
  return count > 1 ? <label className="slider-field">Frame
    <input aria-label="Frame" type="range" min="0" max={count - 1} value={frame}
      onChange={event => set({ frame: Number(event.target.value) })} />
    <span>{frame + 1}/{count}</span>
  </label> : null
}

function ExportPreview({ item, options, active }) {
  const motion = motionTypes.includes(options.type)
  const json = options.type === 'application/json'
  const [preview, setPreview] = useState(null)
  useEffect(() => {
    if (!active) {
      setPreview(null)
      return
    }
    const controller = new AbortController()
    let url
    const timeout = setTimeout(async () => {
      let notice
      try {
        const blob = motion || json
          ? await convertImage(item.blob, { maxSize: 224, background: options.background, signal: controller.signal })
          : await renderExport(item.blob, { ...options, signal: controller.signal, onNotice: text => { notice = text } })
        if (controller.signal.aborted) return
        url = URL.createObjectURL(blob)
        setPreview({ item, options, url, bytes: blob.size, notice })
      } catch (err) {
        if (!controller.signal.aborted) setPreview({ item, options, error: err.message })
      }
    }, 180)
    return () => {
      clearTimeout(timeout)
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [item, options, active, motion, json])

  const current = preview?.item === item && preview?.options === options && active
  return <div className="export-sample">
    <div className="checker">{!current ? <LoaderCircle size={22} className="spin" /> :
      !preview.error && <img src={preview.url} alt="Export preview" />}</div>
    <div>
      <strong dir="auto">{item.exportName ?? item.name}</strong>
      <p role="status">{!current ? 'Preparing preview…' : preview.error ||
        (motion || json ? 'First frame preview' : formatSize(item.size) + ' → ' + formatSize(preview.bytes))}</p>
      {current && !motion && !json && preview.bytes > item.size && <p>Larger than the original.</p>}
      {current && preview.notice && <p>{preview.notice}</p>}
    </div>
  </div>
}

function Settings({ options, set, items }) {
  const { instagram, type, quality, trim, maxSize, padding, outline, color, matte, preset,
    animationWidth, fps, solid, frame } = options
  const [webp] = useState(canEncodeWebp)
  const [mp4] = useState(canRecordMp4)
  const motion = motionTypes.includes(type)
  const json = type === 'application/json'
  const target = PRESETS[preset]
  const still = !motion && !json
  const framePicker = !instagram && still && items.length === 1 && items[0].type === 'tgs'
  const platform = !instagram && <label>Static preset
    <select value={preset} aria-label="Static preset" onChange={event => {
      const key = event.target.value
      set({ preset: key, type: PRESETS[key].type || 'image/png' })
    }}>
      <option value="original">Custom</option>
      {Object.entries(PRESETS).filter(([, value]) => value.type && (webp || value.type !== 'image/webp'))
        .map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
    </select>
  </label>
  const picker = framePicker && <FrameChoice key={items[0].id} item={items[0]} frame={frame} set={set} />
  if (target?.type) return <>
    {platform}
    <p className="field-hint">{presetSummary(target)} · Still image</p>
    {picker}
  </>
  return <>
    {platform}
    <div className="setting-pair">
      {instagram ? <label>Padding
        <select value={padding} onChange={event => set({ padding: Number(event.target.value) })}>
          <option value="0">None</option><option value="8">Small</option><option value="24">Medium</option>
        </select>
      </label> : <label>Format
        <select aria-label="Format" value={type} onChange={event => set({ type: event.target.value })}>
          <option value="image/png">PNG</option><option value="image/jpeg">JPG</option>
          {webp && <option value="image/webp">WebP</option>}
          {items.every(s => s.type === 'video' || s.type === 'tgs') && <>
            <option value="image/gif">GIF</option>
            {mp4 && <option value="video/mp4">MP4</option>}
          </>}
          {items.every(s => s.type === 'tgs') && <option value="application/json">Lottie JSON</option>}
        </select>
      </label>}
      {motion && <label>Width
        <select value={animationWidth} onChange={event => set({ animationWidth: Number(event.target.value) })}>
          {[240, 320, 480].map(size => <option key={size} value={size}>{size} px</option>)}
        </select>
      </label>}
      {still && <label>Max size
        <select aria-label="Max size" value={maxSize} onChange={event => set({ maxSize: Number(event.target.value) })}>
          <option value="0">Original</option>
          {(instagram ? [512, 1024] : [128, 256, 512, 1024, 2048]).map(size =>
            <option value={size} key={size}>{size} px</option>)}
        </select>
      </label>}
    </div>
    {picker}
    {motion && <>
      <label className="slider-field">Frame rate
        <input type="range" min="5" max="30" value={fps} onChange={event => set({ fps: Number(event.target.value) })} />
        <span>{fps} fps</span>
      </label>
      {type === 'image/gif' && <label className="trim-field"><input type="checkbox" checked={solid}
        onChange={event => set({ solid: event.target.checked })} /> Use a solid background</label>}
      {(type === 'video/mp4' || solid) && <ColorField label="Background" value={matte} onChange={value => set({ matte: value })} />}
      <p className="field-hint">Exports the first 3 seconds without sound. {type === 'image/gif'
        ? 'GIF edges may appear jagged. Some browsers flatten transparent video.'
        : 'MP4 uses your browser’s real-time recorder. Keep this tab visible.'}</p>
    </>}
    {json && <p className="field-hint">Saves the unpacked Lottie animation for use in a design app.</p>}
    {still && type !== 'image/png' && <label className="slider-field">Quality
      <input type="range" min="10" max="100" value={Math.round(quality * 100)}
        onChange={event => set({ quality: Number(event.target.value) / 100 })} />
      <span>{Math.round(quality * 100)}%</span>
    </label>}
    {type === 'image/jpeg' && <>
      <ColorField label="Background" value={matte} onChange={value => set({ matte: value })} />
      <p className="field-hint">JPG replaces transparent areas with this color.</p>
    </>}
    {still && !instagram && <label className="trim-field"><input type="checkbox" checked={trim}
      onChange={event => set({ trim: event.target.checked })} /> Trim transparent edges</label>}
    {still && <OutlineEditor outline={outline} color={color} set={set} />}
  </>
}

export default function ConvertDrawer({ tool, item, instagram, fix, onClose, preset = 'original' }) {
  const { pack, view } = tool
  const [scope, setScope] = useState(item ? 'one' : view.selection?.size ? 'selected' : 'all')
  const [settings, setSettings] = useState({
    type: PRESETS[preset]?.type || 'image/png', quality: 0.92, maxSize: instagram || fix === 'resize' ? 1024 : 0,
    preset, animationWidth: 320, fps: 15, solid: false, frame: 0,
    matte: '#ffffff', trim: fix === 'trim', outline: 0, color: '#ffffff', padding: instagram ? 8 : 0,
  })
  const options = useMemo(() => ({
    ...settings, instagram, size: settings.maxSize,
    background: ['image/jpeg', 'video/mp4'].includes(settings.type) ||
      (settings.type === 'image/gif' && settings.solid) ? settings.matte : undefined,
  }), [settings, instagram])
  const [ready, setReady] = useState(null)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const job = useRef(null)
  const clips = useMemo(() => pack.stickers.filter(s => s.type === 'video' || s.type === 'tgs'), [pack])
  const animations = useMemo(() => clips.filter(s => s.type === 'tgs'), [clips])
  const items = useMemo(() => {
    if (scope === 'one') return [item]
    if (scope === 'selected') return pack.stickers.filter(sticker => view.selection.has(sticker.id))
    if (scope === 'clips') return clips
    if (scope === 'tgs') return animations
    return pack.stickers
  }, [scope, item, pack, view.selection, clips, animations])
  const animated = items.some(s => s.type !== 'image' || ['gif', 'webp', 'png'].includes(s.ext))
  const motion = motionTypes.includes(options.type)
  const json = options.type === 'application/json'
  const isZip = items.length > 1
  useEffect(() => () => job.current?.abort(), [])

  function clear() {
    setReady(null)
    setStatus('')
    setError('')
  }

  async function run(zip, existing = null) {
    if (job.current) return
    const controller = new AbortController()
    const signal = controller.signal
    job.current = controller
    setError('')
    setStatus('')
    const report = label => (done, total) => setProgress({ label, done, total })
    try {
      const result = existing || await prepareExport(items, {
        ...options, progress: report('Converting'), signal,
        onFrame: (done, total, index, count) => setProgress({ label: 'Sticker ' + index + '/' + count + ' · Frame', done, total }),
      })
      if (instagram && !existing) {
        setReady(result)
        return
      }
      const name = await downloadPrepared(result.files, { zip, signal, onProgress: report('Saving') })
      const larger = result.larger ? ' ' + result.larger + ' larger than the original.' : ''
      const unchanged = result.unchanged ? ' Trim skipped for ' + result.unchanged + '.' : ''
      setStatus('Saved ' + name + '.' + larger + unchanged)
    } catch (err) {
      if (signal.aborted) setStatus('Export cancelled.')
      else setError(err.name === 'Error' || err.name === 'ArchiveError' ? err.message : 'Couldn’t export. Try a smaller size or another format.')
    } finally {
      setProgress(null)
      job.current = null
    }
  }

  function close() {
    job.current?.abort()
    onClose()
  }

  return <Panel title={instagram ? 'Instagram PNGs' : 'Convert stickers'} onClose={close} side>
    {!ready ? <>
      <label>Apply to
        <select value={scope} disabled={!!progress} onChange={event => {
          clear()
          setSettings({ ...settings, frame: 0, type: motion || json ? 'image/png' : settings.type })
          setScope(event.target.value)
        }}>
          {item && <option value="one">This sticker</option>}
          {!!view.selection?.size && <option value="selected">Selected ({view.selection.size})</option>}
          <option value="all">Entire pack ({pack.stickers.length})</option>
          {!instagram && clips.length > 0 && clips.length < pack.stickers.length &&
            <option value="clips">All videos and TGS ({clips.length})</option>}
          {!instagram && animations.length > 0 && animations.length < clips.length &&
            <option value="tgs">All TGS animations ({animations.length})</option>}
        </select>
      </label>
      <ExportPreview item={items[0]} options={options} active={!progress} />
      <fieldset disabled={!!progress} className="settings">
        <legend className="sr-only">Export settings</legend>
        <Settings options={options} items={items} set={values => { clear(); setSettings({ ...settings, ...values }) }} />
      </fieldset>
      {!motion && !json && <p className="field-hint">{instagram && 'Transparent edges are trimmed before padding. '}
        {settings.preset === 'original' && 'Smaller images keep their size. '}
        {animated && (items.length === 1 && items[0].type === 'tgs' && !instagram
          ? 'Exports the selected frame.' : 'Videos and animations use the first frame.')}
        {!instagram && items.some(s => s.type === 'image') && items.some(s => s.type !== 'image') &&
          ' Choose only videos and TGS to export animations.'}</p>}
      {!progress && <div className="panel-actions">
        <button className="secondary" onClick={close}>Cancel</button>
        <button className="primary" onClick={() => run(isZip)}>
          {instagram ? <><Instagram size={18} />Prepare PNGs</> :
            <><Download size={18} />{isZip ? 'Download ZIP' : json ? 'Download JSON' :
              motion ? options.type === 'image/gif' ? 'Download GIF' : 'Download MP4' : 'Download image'}</>}
        </button>
      </div>}
    </> : <>
      <p role="status">{ready.files.length} {ready.files.length === 1 ? 'PNG' : 'PNGs'} ready · {formatSize(ready.bytes)}
        {!!ready.larger && ' · ' + ready.larger + ' larger than the original'}
        {!!ready.unchanged && ' · Trim skipped for ' + ready.unchanged}</p>
      <InstagramExportDialog files={ready.files} download={zip => run(zip, ready)} busy={!!progress} />
      <button className="secondary" onClick={clear} disabled={!!progress}>Change settings</button>
    </>}
    {progress && <div className="export-progress">
      <p role="status">{progress.label} {progress.done} of {progress.total}</p>
      <progress max={progress.total} value={progress.done} aria-label={progress.label} />
      <button className="secondary" onClick={() => job.current?.abort()}>Cancel export</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    {status && <p role="status" className="export-status">{status}</p>}
  </Panel>
}
