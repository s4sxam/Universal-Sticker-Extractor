import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bookmark, Check, Copy, Download, FolderArchive, Link2, LoaderCircle, Share2, Sparkles,
} from 'lucide-react'
import ClipPlayer from './ClipPlayer'
import Panel from '../dialogs/Panel'
import { convertImage } from '../../services/imageOps'
import { canCopyPng, copyPng } from '../../services/shareOps'
import { saveFile } from '../../services/sheetOps'
import { outputName } from '../../services/renameOps'
import { formatSize } from '../../utils/archive'
import { fetchMemeFromUrlApi } from '../../services/creatorOps'
import { computeImageDHash } from '../../services/dhash'

function isValidHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim())
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

async function applyOutlineToBlob(blob, format, outlinePx, matte) {
  const bitmap = await createImageBitmap(blob)
  try {
    const pad = Math.max(0, Math.min(24, Number(outlinePx) || 0))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width + pad * 2
    canvas.height = bitmap.height + pad * 2
    const ctx = canvas.getContext('2d')
    if (format === 'image/jpeg') {
      ctx.fillStyle = matte || '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    if (pad > 0) {
      const steps = 12
      ctx.save()
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2
        ctx.drawImage(bitmap, pad + Math.cos(a) * pad, pad + Math.sin(a) * pad)
      }
      ctx.globalCompositeOperation = 'source-in'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.restore()
    }
    ctx.drawImage(bitmap, pad, pad)
    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        out => (out ? resolve(out) : reject(new Error('Could not export image.'))),
        format,
        0.92
      )
    })
  } finally {
    bitmap.close()
  }
}

export default function MemeUrlFetcher({
  initialUrl = '',
  onClose,
  onSaveToCollection,
  onShareBlob,
  onStudioImport,
  notify,
}) {
  const navigate = useNavigate()
  const [tab, setTab] = useState('single')
  const [url, setUrl] = useState(initialUrl)
  const [batchText, setBatchText] = useState('')
  const [batchProgress, setBatchProgress] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [format, setFormat] = useState('image/png')
  const [outlinePx, setOutlinePx] = useState(0)
  const [matte, setMatte] = useState('#ffffff')
  const [copied, setCopied] = useState(false)
  const fetchAbortRef = useRef(null)
  const canCopy = canCopyPng()

  useEffect(() => {
    return () => {
      if (result?.previewUrl) URL.revokeObjectURL(result.previewUrl)
    }
  }, [result])

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (initialUrl && isValidHttpUrl(initialUrl)) {
      fetchSingle(initialUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl])

  async function fetchSingle(targetUrl) {
    const clean = String(targetUrl ?? url).trim()
    if (!isValidHttpUrl(clean)) {
      setError('Enter an https:// or http:// meme URL.')
      return
    }
    fetchAbortRef.current?.abort()
    const controller = new AbortController()
    fetchAbortRef.current = controller
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const fetched = await fetchMemeFromUrlApi(clean, controller.signal)
      if (controller.signal.aborted) return
      const previewUrl = URL.createObjectURL(fetched.blob)
      let dHash = ''
      if (!fetched.blob.type.startsWith('video/')) {
        dHash = await computeImageDHash(fetched.blob).catch(() => '')
      }
      if (controller.signal.aborted) {
        URL.revokeObjectURL(previewUrl)
        return
      }
      setResult({ ...fetched, previewUrl, sourceUrl: clean, dHash })
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Could not fetch that URL. Save the file locally & drop it into Studio.')
      }
    } finally {
      if (fetchAbortRef.current === controller) {
        setLoading(false)
      }
    }
  }

  async function buildOutputBlob() {
    if (!result?.blob) return null
    if (result.blob.type.startsWith('video/')) return result.blob
    if (outlinePx > 0 || format === 'image/jpeg') {
      return applyOutlineToBlob(result.blob, format, outlinePx, matte)
    }
    if (result.blob.type === format) return result.blob
    return convertImage(result.blob, { type: format })
  }

  async function handleDownload() {
    if (!result) return
    try {
      const out = await buildOutputBlob()
      const ext = out.type.startsWith('video/')
        ? result.format || 'mp4'
        : format === 'image/webp' ? 'webp' : format === 'image/jpeg' ? 'jpg' : 'png'
      saveFile(out, outputName('fetched-meme', ext))
      notify?.('Meme downloaded.')
    } catch {
      notify?.('Could not convert or download that meme.', true)
    }
  }

  async function handleCopy() {
    if (!result || result.blob.type.startsWith('video/')) return
    try {
      const out = await buildOutputBlob()
      await copyPng(out, blob => convertImage(blob, { type: 'image/png' }))
      setCopied(true)
      notify?.('Copied PNG to clipboard.')
      setTimeout(() => setCopied(false), 1800)
    } catch {
      notify?.('Could not copy image.', true)
    }
  }

  async function handleOpenStudio() {
    if (!result || result.blob.type.startsWith('video/')) return
    try {
      const out = await buildOutputBlob()
      if (onStudioImport) {
        onStudioImport(out, outputName('fetched-meme', 'png'))
        onClose?.()
        return
      }
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Read failed'))
        reader.readAsDataURL(out)
      })
      onClose?.()
      navigate('/studio', {
        state: { sharedSticker: { name: outputName('fetched-meme', 'png'), dataUrl } },
      })
    } catch {
      notify?.('Could not open meme in Studio.', true)
    }
  }

  async function handleBatchImport() {
    const lines = batchText
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(isValidHttpUrl)
      .slice(0, 10)
    if (!lines.length) {
      setError('Paste 1 to 10 valid http(s):// URLs, one per line.')
      return
    }
    setLoading(true)
    setError('')
    const { default: JSZip } = await import('jszip')
    const zip = new JSZip()
    let saved = 0
    for (let i = 0; i < lines.length; i++) {
      setBatchProgress(`Fetching ${i + 1} / ${lines.length}…`)
      try {
        const fetched = await fetchMemeFromUrlApi(lines[i])
        const ext = fetched.format || 'png'
        zip.file(`meme-${String(i + 1).padStart(2, '0')}.${ext}`, fetched.blob)
        saved++
      } catch { /* skip broken URL */ }
    }
    setBatchProgress('')
    setLoading(false)
    if (!saved) {
      setError('None of those URLs could be downloaded.')
      return
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' })
    saveFile(zipBlob, 'universal-stickers.zip')
    notify?.(`Saved ${saved} meme${saved === 1 ? '' : 's'} into universal-stickers.zip`)
  }

  const isVideo = result?.blob?.type?.startsWith('video/')

  return (
    <Panel title="Fetch meme from URL" onClose={onClose}>
      <div className="url-modal-body">
        <div className="shared-tabs" role="tablist" aria-label="Import mode">
          <button type="button" aria-pressed={tab === 'single'} onClick={() => { setTab('single'); setError('') }}>
            <Link2 size={14} /> Single URL
          </button>
          <button type="button" aria-pressed={tab === 'batch'} onClick={() => { setTab('batch'); setError('') }}>
            <FolderArchive size={14} /> Batch ZIP (up to 10)
          </button>
        </div>

        {tab === 'single' ? (
          <>
            <form
              className="url-fetch-bar"
              style={{ marginBottom: 0 }}
              onSubmit={e => { e.preventDefault(); fetchSingle(url) }}
            >
              <input
                type="url"
                value={url}
                onChange={e => setUrl(e.target.value)}
                placeholder="https://i.imgflip.com/... or meme page link"
                aria-label="Meme image or page URL"
                required
              />
              <button type="submit" className="primary" disabled={loading}>
                {loading ? <><LoaderCircle size={16} className="spin" /> Fetching</> : 'Fetch'}
              </button>
            </form>

            {error && <p role="alert" style={{ color: 'var(--error)', fontSize: '.88rem' }}>{error}</p>}

            {loading && (
              <div className="url-scan-box border-beam">
                <div className="url-scan-beam" aria-hidden="true" />
                <p role="status" style={{ position: 'relative', fontWeight: 680 }}>
                  Validating &amp; fetching meme safely…
                </p>
              </div>
            )}

            {result && !loading && (
              <>
                <div className="url-preview-stage checker-bg">
                  {isVideo ? (
                    <ClipPlayer key={result.previewUrl} src={result.previewUrl} title="Fetched meme preview" autoPlay={false} />
                  ) : (
                    <img src={result.previewUrl} alt="Fetched meme preview" />
                  )}
                </div>

                <div className="meta-chip-row">
                  <span className="meta-chip">{String(result.format || 'img').toUpperCase()}</span>
                  {result.width > 0 && result.height > 0 && (
                    <span className="meta-chip">{result.width} × {result.height} px</span>
                  )}
                  <span className="meta-chip">{formatSize(result.size)}</span>
                  <span className="meta-chip">{result.animated ? 'Animated' : 'Static'}</span>
                  <span className="meta-chip">Source: {result.sourceTier}</span>
                </div>

                {!isVideo && (
                  <div className="url-tweak-grid">
                    <label>
                      Output format
                      <select value={format} onChange={e => setFormat(e.target.value)}>
                        <option value="image/png">PNG (transparent)</option>
                        <option value="image/webp">WebP</option>
                        <option value="image/jpeg">JPG</option>
                      </select>
                    </label>
                    <label>
                      White sticker outline ({outlinePx} px)
                      <input
                        type="range"
                        min={0}
                        max={24}
                        value={outlinePx}
                        onChange={e => setOutlinePx(Number(e.target.value))}
                      />
                    </label>
                    {format === 'image/jpeg' && (
                      <label>
                        Matte color
                        <input type="color" value={matte} onChange={e => setMatte(e.target.value)} />
                      </label>
                    )}
                  </div>
                )}

                <div className="panel-actions" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
                  <button type="button" className="primary" onClick={handleDownload}>
                    <Download size={16} /> Download
                  </button>
                  {!isVideo && canCopy && (
                    <button type="button" className="secondary" onClick={handleCopy}>
                      {copied ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy PNG</>}
                    </button>
                  )}
                  {!isVideo && (
                    <button type="button" className="secondary" onClick={handleOpenStudio}>
                      <Sparkles size={15} /> Open in Studio
                    </button>
                  )}
                  {onSaveToCollection && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => onSaveToCollection({
                        id: 'url_' + Date.now(),
                        title: 'Fetched meme',
                        imageUrl: result.sourceUrl,
                        dHash: result.dHash,
                        region: 'global',
                        language: 'en',
                        tags: ['fetched'],
                      }, result.blob)}
                    >
                      <Bookmark size={15} /> Save
                    </button>
                  )}
                  {onShareBlob && (
                    <button type="button" className="secondary" onClick={() => onShareBlob(result.blob)}>
                      <Share2 size={15} /> Share
                    </button>
                  )}
                </div>
              </>
            )}

            <p style={{ fontSize: '.78rem', color: 'var(--dim)' }}>
              Only save or remix memes you have permission to use.
            </p>
          </>
        ) : (
          <>
            <p style={{ fontSize: '.88rem' }}>
              Paste up to 10 direct image/GIF URLs (one per line). Valid files are bundled into one ZIP archive.
            </p>
            <textarea
              className="batch-textarea"
              value={batchText}
              onChange={e => setBatchText(e.target.value)}
              placeholder={'https://i.imgflip.com/1g8my4.jpg\nhttps://i.imgflip.com/30b1gx.jpg'}
              aria-label="Batch meme URLs"
            />
            {error && <p role="alert" style={{ color: 'var(--error)', fontSize: '.88rem' }}>{error}</p>}
            {batchProgress && <p role="status" style={{ fontSize: '.88rem' }}>{batchProgress}</p>}
            <button type="button" className="primary" disabled={loading} onClick={handleBatchImport}>
              {loading ? <><LoaderCircle size={16} className="spin" /> Downloading…</> : 'Download as ZIP'}
            </button>
          </>
        )}
      </div>
    </Panel>
  )
}
