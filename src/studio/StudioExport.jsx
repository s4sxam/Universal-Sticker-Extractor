import { useEffect, useRef, useState } from 'react'
import { Copy, Download, Globe, Share2 } from 'lucide-react'
import { compose, renderStill } from './render'
import { PRESETS } from '../data/presets'
import { outputName } from '../services/renameOps'
import { canEncodeWebp, compressToLimit, convertImage, withFrame } from '../services/imageOps'
import { canRecordMp4, encodeAnimation } from '../services/videoOps'
import { canCopyPng, copyPng } from '../services/shareOps'
import { recordEvent } from '../services/feedEvents'
import { saveFile } from '../services/sheetOps'
import { downloadPrepared, formatSize } from '../utils/archive'
import { toInstagramPng } from '../instagram/toInstagramPng'
import InstagramWizard from '../instagram/InstagramWizard'
import StoryShare from '../native/StoryShare'
import Panel from '../components/dialogs/Panel'
import ShareCloudDialog from '../components/dialogs/ShareCloudDialog'
import ChatPlatformPreview from '../components/ui/ChatPlatformPreview'

async function renderFile(doc, format, scale, trim, matte, signal, progress) {
  const { width, height } = doc.stage
  if (['gif', 'mp4'].includes(format)) {
    const mp4 = format === 'mp4'
    const ratio = Math.min(1, (mp4 ? 1920 : 512) / Math.max(width, height))
    const w = Math.max(2, Math.floor(width * ratio / 2) * 2)
    const h = Math.max(2, Math.floor(height * ratio / 2) * 2)
    const draw = await compose(doc, Math.max(w, h), signal)
    const blob = await encodeAnimation({
      type: mp4 ? 'video/mp4' : 'image/gif', width: w, height: h, signal, duration: 1.6, fps: 15,
      background: mp4 ? matte : undefined, onProgress: progress,
      drawFrame: (ctx, seconds, i, frames) => draw(ctx, i / frames),
    })
    return { blob, width: w, height: h }
  }
  const source = await renderStill(doc, scale, signal)
  signal.throwIfAborted()
  let blob
  if (format === 'instagram') blob = await toInstagramPng(source, { signal })
  else if (PRESETS[format]?.type) blob = await compressToLimit(source, { ...PRESETS[format], signal, trim })
  else if (format === 'story') {
    blob = await convertImage(source, { signal, type: 'image/jpeg', width: 1080, height: 1920, background: matte })
  } else if (format === 'png' && !trim) blob = source
  else {
    const type = format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png'
    blob = await convertImage(source, { type, trim, background: format === 'jpg' ? matte : undefined,
      outline: format === 'outline' ? 8 : 0, signal })
  }
  return withFrame(blob, signal, (_, width, height) => ({ blob, width, height }))
}

export default function StudioExport({ doc, feedSource, onClose, initialFormat = 'png' }) {
  const [format, setFormat] = useState(initialFormat)
  const [trim, setTrim] = useState(false)
  const [scale, setScale] = useState(1)
  const [matte, setMatte] = useState('#ffffff')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [result, ready] = useState(null)
  const [cloudShare, setCloudShare] = useState(false)
  const [webp] = useState(canEncodeWebp)
  const [mp4] = useState(canRecordMp4)
  const job = useRef(null)
  const animated = ['gif', 'mp4'].includes(format)
  const file = result?.file
  let canShare = false
  try { canShare = file && navigator.share && navigator.canShare?.({ files: [file] }) } catch { /* Download only */ }
  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url) }, [result])

  async function run(operation) {
    if (job.current) return
    const controller = new AbortController()
    job.current = controller
    setBusy('Preparing export…')
    setError('')
    setStatus('')
    try {
      await operation(controller.signal)
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.name === 'Error' ? err.message : 'Couldn’t export. Try a different format.')
    } finally {
      job.current = null
      setBusy('')
    }
  }

  async function prepare(signal) {
    await document.fonts?.ready
    const data = await renderFile(doc, format, scale, trim, matte, signal, (done, total) => setBusy('Frames ' + done + ' / ' + total))
    signal.throwIfAborted()
    const ext = data.blob.type.split('/')[1].replace('jpeg', 'jpg')
    const file = new File([data.blob], outputName(doc.name + '-1', ext), { type: data.blob.type })
    ready({ file, url: URL.createObjectURL(file), width: data.width, height: data.height })
  }

  if (cloudShare && result) {
    return (
      <ShareCloudDialog
        item={{
          blob: file,
          name: file.name,
          url: result.url,
          ext: format === 'outline' ? 'png' : format,
          type: file.type === 'video/mp4' ? 'video' : 'image',
        }}
        onClose={() => setCloudShare(false)}
        notify={msg => setStatus(msg)}
      />
    )
  }

  return <Panel title="Export project" onClose={onClose}>
    {!result ? <>
      <fieldset className="settings" disabled={!!busy}>
        <label>Format<select aria-label="Export format" value={format} onChange={e => setFormat(e.target.value)}>
          <option value="png">PNG</option>
          <option value="outline">PNG with white outline</option>
          <option value="jpg">JPG</option>
          {webp && <option value="webp">WebP</option>}
          <option value="story">Story JPG · 1080 × 1920</option>
          <option value="gif">Animated GIF</option>
          {mp4 && <option value="mp4">MP4</option>}
          {Object.entries(PRESETS).filter(([, p]) => p.type && (webp || p.type !== 'image/webp')).map(([key, p]) =>
            <option key={key} value={key}>{p.label}</option>)}
        </select></label>
        {animated ? <p>24 frames at 15 fps. Choose a motion effect on a layer to animate it.</p> :
          !['instagram', 'story'].includes(format) && <>
            {!PRESETS[format] && <label>Resolution<select value={scale} onChange={e => setScale(Number(e.target.value))}>
              <option value="1">Original · {doc.stage.width} × {doc.stage.height}</option>
              {doc.stage.width * doc.stage.height * 4 <= 16700000 && <option value="2">High quality · 2×</option>}
            </select></label>}
            <label className="trim-field"><input type="checkbox" checked={trim} onChange={e => setTrim(e.target.checked)} />Trim to content</label>
          </>}
        {['story', 'jpg', 'mp4'].includes(format) && <label>Background<input type="color" value={matte} onChange={e => setMatte(e.target.value)} /></label>}
        {format === 'story' && <p>The Story is one flat image. You can still edit layers in your project.</p>}
      </fieldset>
      {!busy && <button className="primary" onClick={() => run(prepare)}>Prepare export</button>}
    </> : <>
      <div className="inspect-preview checker">
        {file.type === 'video/mp4' ? <video src={result.url} playsInline muted controls /> : <img src={result.url} alt="Export preview" />}
      </div>
      {file.type !== 'video/mp4' && (
        <details className="targets">
          <summary>Preview in WhatsApp, Telegram, Discord &amp; IG Story</summary>
          <ChatPlatformPreview src={result.url} alt={doc.name || 'Sticker preview'} />
        </details>
      )}
      <strong dir="auto">{file.name}</strong>
      <p>{result.width} × {result.height} px · {formatSize(file.size)}</p>
      <div className="panel-actions">
        <button className="primary" disabled={!!busy} onClick={() => run(() => { saveFile(file, file.name); if(feedSource?.permissions?.remix)recordEvent(feedSource,'remix',feedSource.exposureId+':export'); setStatus('Saved ' + file.name) })}>
          <Download size={16} />Download</button>
        <button className="secondary" disabled={!!busy} onClick={() => run(async signal => {
          await downloadPrepared([file], { signal, zip: true })
          setStatus('ZIP saved.')
        })}>Download ZIP</button>
        {canShare && <button className="secondary" disabled={!!busy} onClick={() => run(() => navigator.share({ files: [file] }))}>
          <Share2 size={16} />Share</button>}
        {canCopyPng() && file.type === 'image/png' && <button className="secondary" disabled={!!busy}
          onClick={() => run(async () => { await copyPng(file); setStatus('Copied as PNG.') })}><Copy size={16} />Copy PNG</button>}
        <button className="secondary" disabled={!!busy} onClick={() => setCloudShare(true)}>
          <Globe size={16} />Share online</button>
        <StoryShare file={file} disabled={!!busy} />
      </div>
      {file.type === 'image/png' && <InstagramWizard />}
      <button className="secondary" disabled={!!busy} onClick={() => { ready(null); setStatus(''); setError('') }}>Change settings</button>
    </>}
    {busy && <div className="export-progress"><p role="status">{busy}</p>
      <button className="secondary" onClick={() => job.current?.abort()}>Cancel</button></div>}
    {error && <p role="alert">{error}</p>}
    {status && <p className="export-status" role="status">{status}</p>}
  </Panel>
}
