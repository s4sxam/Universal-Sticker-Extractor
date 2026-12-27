import { useEffect, useRef, useState } from 'react'
import { Link2, LoaderCircle } from 'lucide-react'
import { formatSize } from '../../utils/archive'
import { fetchPack } from './packLink'
import './pack-import.css'

function LinkForm({ tool }) {
  const [link, setLink] = useState('')
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const job = useRef(null)

  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    if (tool.loading) job.current?.abort()
  }, [tool.loading])

  async function submit(event) {
    event.preventDefault()
    if (job.current || tool.loading) return
    const controller = new AbortController()
    job.current = controller
    setError('')
    setProgress('Fetching pack…')
    try {
      const file = await fetchPack(link, controller.signal, (bytes, total) => {
        setProgress(formatSize(bytes) + (total ? ' / ' + formatSize(total) : ' downloaded'))
      })
      if (!controller.signal.aborted) {
        job.current = null
        await tool.openZip(file)
      }
    } catch (err) {
      if (controller.signal.aborted) tool.notify('Import cancelled.')
      else setError(err.name === 'Error' ? err.message : 'Couldn’t reach the import service. Try a ZIP instead.')
    } finally {
      job.current = null
      setProgress(null)
    }
  }

  return <details className="pack-import">
    <summary><Link2 size={18} aria-hidden="true" />Import a Telegram pack</summary>
    <form onSubmit={submit}>
      <label htmlFor="pack-link">Public pack link or name</label>
      <div>
        <input id="pack-link" type="text" value={link} maxLength={110} autoComplete="off" spellCheck="false"
          placeholder="t.me/addstickers/…" disabled={!!progress || !!tool.loading}
          onChange={event => setLink(event.target.value)} />
        {progress ? <button type="button" className="secondary" onClick={() => job.current?.abort()}>Cancel</button> :
          <button className="primary" disabled={!link.trim() || !!tool.loading}>Import</button>}
      </div>
      <p>This request sends the pack name to this site’s import service and Telegram. Your local ZIP stays on this device.</p>
      {progress && <span role="status"><LoaderCircle size={16} className="spin" aria-hidden="true" /> {progress}</span>}
      {error && <p role="alert">{error}</p>}
    </form>
  </details>
}

export default function PackImport({ tool }) {
  if (import.meta.env.MODE === 'standalone' || import.meta.env.VITE_TELEGRAM_PACK_IMPORT !== '1') return null
  return <LinkForm tool={tool} />
}
