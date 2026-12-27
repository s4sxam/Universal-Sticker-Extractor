import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { createSheets, saveFile, sheetLayout } from '../../services/sheetOps'
import { downloadPrepared } from '../../utils/archive'
import Panel from './Panel'

export default function ContactSheetDialog({ tool, onClose }) {
  const [columns, setColumns] = useState(5)
  const [names, setNames] = useState(true)
  const [background, setBackground] = useState('light')
  const [pdf, setPdf] = useState(false)
  const [done, setDone] = useState(null)
  const [error, setError] = useState('')
  const job = useRef(null)
  const { view, pack } = tool
  const items = view.selection ? pack.stickers.filter(s => view.selection.has(s.id)) : pack.stickers
  const layout = sheetLayout(items.length, columns)
  useEffect(() => () => job.current?.abort(), [])
  async function save() {
    const controller = new AbortController()
    job.current = controller
    setError('')
    setDone(0)
    try {
      const { files, missed } = await createSheets(items, { columns, names, background, pdf, signal: controller.signal, progress: setDone })
      controller.signal.throwIfAborted()
      if (files.length === 1) saveFile(files[0].blob, files[0].name)
      else await downloadPrepared(files, { signal: controller.signal })
      tool.notify(missed ? 'Saved with ' + missed + ' unavailable previews.' : 'Contact sheet saved.')
      onClose()
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message)
    } finally {
      job.current = null
      setDone(null)
    }
  }
  return <Panel title="Contact sheet" onClose={onClose}>
    <p>{items.length} stickers · {layout.pages} {layout.pages === 1 ? 'page' : 'pages'}. Animations use the first frame.</p>
    <fieldset className="settings" disabled={done !== null}>
      <label>Columns<select value={columns} onChange={event => setColumns(Number(event.target.value))}>
        {[3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n}</option>)}
      </select></label>
      <div className="setting-pair">
        <label>Format<select value={pdf ? 'pdf' : 'png'} onChange={event => {
          setPdf(event.target.value === 'pdf')
          if (background === 'transparent') setBackground('light')
        }}><option value="png">PNG</option><option value="pdf">PDF</option></select></label>
        <label>Background<select value={background} onChange={event => setBackground(event.target.value)}>
          <option value="light">Light</option><option value="dark">Dark</option>
          {!pdf && <option value="transparent">Transparent</option>}
        </select></label>
      </div>
      <label className="trim-field"><input type="checkbox" checked={names} onChange={event => setNames(event.target.checked)} />Show filenames</label>
    </fieldset>
    {done !== null && <p role="status">Preparing {done} / {items.length}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="panel-actions">
      <button className="secondary" onClick={() => { job.current?.abort(); onClose() }}>Cancel</button>
      <button className="primary" disabled={done !== null} onClick={save}><Download size={17} />
        {pdf ? 'Download PDF' : layout.pages > 1 ? 'Download ZIP' : 'Download PNG'}</button>
    </div>
  </Panel>
}
