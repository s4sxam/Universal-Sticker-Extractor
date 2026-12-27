import { useState } from 'react'
import { Download, Share2 } from 'lucide-react'
import { chunk, shareBatch } from '../../instagram/saveToGallery'
import InstagramWizard from '../../instagram/InstagramWizard'
import StoryShare from '../../native/StoryShare'

export default function InstagramExportDialog({ files, download, busy }) {
  const [batch, setBatch] = useState(0)
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState('')
  const batches = chunk(files, 10)
  const current = batches[batch]
  let supported = false
  try {
    supported = current && navigator.share && navigator.canShare?.({ files: current })
  } catch { /* Use the regular download buttons. */ }

  async function share() {
    setSharing(true)
    setError('')
    try {
      await shareBatch(current)
      setBatch(batch + 1)
    } catch (err) {
      if (err.name !== 'AbortError') setError('Couldn’t share these files. Try downloading the ZIP instead.')
    } finally {
      setSharing(false)
    }
  }

  return <>
    <StoryShare file={files.length === 1 ? files[0] : null} disabled={busy || sharing} />
    {supported && <button className="primary" disabled={busy || sharing} onClick={share}>
      <Share2 size={18} /> Save or share batch {batch + 1} of {batches.length}
    </button>}
    {!current && <p role="status">All batches shared. Check your photo library before continuing.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="panel-actions">
      {files.length === 1 && <button className="primary" disabled={busy || sharing} onClick={() => download(false)}>
        <Download size={17} />Download PNG</button>}
      <button className={supported || files.length === 1 ? 'secondary' : 'primary'}
        disabled={busy || sharing} onClick={() => download(true)}><Download size={17} />Download ZIP</button>
    </div>
    <p className="field-hint">Look in Downloads for your files. On a phone, you can also use the share sheet if your browser supports it.</p>
    <InstagramWizard />
  </>
}
