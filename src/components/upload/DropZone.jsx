import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CircleAlert, FolderOpen, Link2, LoaderCircle, Upload } from 'lucide-react'
import { exportPath } from '../../data/pages'
import MemeUrlFetcher from '../memes/MemeUrlFetcher'
import ZipperOverlay from '../fx/ZipperOverlay'

export default function DropZone({ tool: { openZip, loading, error, cancel, notify } }) {
  const input = useRef(null)
  const zone = useRef(null)
  const [dragging, setDragging] = useState(false)
  const [urlOpen, setUrlOpen] = useState(false)

  useEffect(() => {
    function over(event) {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      if (loading) return
      event.dataTransfer.dropEffect = 'copy'
      setDragging(true)
      const bounds = zone.current.getBoundingClientRect()
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) zone.current.scrollIntoView({ block: 'center' })
    }
    function leave(event) {
      if (!event.relatedTarget) setDragging(false)
    }
    function drop(event) {
      event.preventDefault()
      setDragging(false)
      if (!loading && event.dataTransfer.files.length) openZip(event.dataTransfer.files[0])
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [loading, openZip])

  const state = loading ? 'loading' : dragging ? 'dragging' : error ? 'error' : 'idle'
  return <div className="drop-wrap" id="upload">
    <input hidden type="file" accept=".zip,application/zip,application/x-zip-compressed" ref={input}
      aria-label="Sticker ZIP archive"
      onChange={event => {
        openZip(event.target.files[0])
        event.target.value = ''
      }} />
    <button id="choose-zip" ref={zone} className={'drop-zone ' + state + (dragging ? ' border-beam' : '')}
      disabled={Boolean(loading)} onClick={() => input.current.click()}
      aria-label="Choose ZIP file" aria-describedby="file-types zip-status" aria-busy={Boolean(loading)}>
      <ZipperOverlay open={dragging && !loading} />
      <span className="drop-content">
        {loading ? <>
          <LoaderCircle className="spin" size={48} />
          <span className="drop-title">Extracting stickers…</span>
          {loading.total > 0 && <>
            <progress max={loading.total} value={loading.done} aria-label="Files extracted" />
            <span>{loading.done} / {loading.total}</span>
          </>}
        </> : <>
          {dragging ? <FolderOpen size={78} /> : <img src="/folder.svg" alt="" width="110" height="86" />}
          <span className="drop-title">{dragging ? 'Drop it!' : 'Drop your ZIP file here'}</span>
          <span className="primary choose"><Upload size={19} strokeWidth={2.4} />Choose ZIP file</span>
          <span id="file-types">PNG, JPG, WebP, GIF, MP4, MOV, WebM &amp; TGS</span>
        </>}
      </span>
    </button>
    <div id="zip-status" role="status" aria-live="polite" aria-atomic="true">
      {loading && <span className="sr-only">Extracting stickers… {loading.total > 0 && loading.done + ' of ' + loading.total}</span>}
      {error && !dragging && <p className="error-message"><CircleAlert size={18} />{error}</p>}
    </div>
    {loading ? <button className="text-link" onClick={cancel}>Cancel extraction</button>
      : <p className="export-hint">
        <button className="text-link" onClick={() => setUrlOpen(true)}><Link2 size={15} /> Paste meme URL</button>
        <span aria-hidden="true">·</span>
        <button className="text-link" onClick={() => openZip('sample')}>Try sample pack</button>
        <span aria-hidden="true">·</span>
        <Link to={exportPath}>Export Telegram stickers <ArrowUpRight size={16} /></Link>
      </p>}
    {urlOpen && <MemeUrlFetcher onClose={() => setUrlOpen(false)} notify={notify} />}
  </div>
}
