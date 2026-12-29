import ClipPlayer from '../memes/ClipPlayer'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, ExternalLink, Globe, LoaderCircle, Lock, Share2 } from 'lucide-react'
import { useAuth } from '../../firebase/auth'
import { BLUEPRINT_LIMITS, publishSharedSticker } from '../../services/cloudShareOps'
import { canCopyPng, copyPng, shareableFile } from '../../services/shareOps'
import { convertImage } from '../../services/imageOps'
import { saveFile } from '../../services/sheetOps'
import { celebrateStickers } from '../../utils/celebrate'
import Panel from './Panel'
import '../../styles/shared.css'

function defaultTitle(name) {
  return String(name || 'Sticker')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.TITLE_MAX) || 'My Sticker'
}

export default function ShareCloudDialog({ item, onClose, notify }) {
  const { user, profile, authReady, signingIn, authError, signInWithGoogle } = useAuth()
  const [title, setTitle] = useState(() => defaultTitle(item?.exportName || item?.name))
  const [caption, setCaption] = useState('')
  const [tags, setTags] = useState('')
  const [visibility, setVisibility] = useState('public')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [shared, setShared] = useState(null)
  const [copied, setCopied] = useState(false)
  const job = useRef(null)

  useEffect(() => () => job.current?.abort(), [])

  const shareUrl = shared ? window.location.origin + '/share/' + shared.id : ''
  const previewSrc = shared?.previewDataUrl || item?.url || ''

  const file = item?.blob && shareableFile(item)
  const isVideo = item?.type === 'video'
  const canPublish = item?.blob && !isVideo
  const link = item?.sourceUrl

  async function send(action) {
    setError('')
    try {
      if (action === 'copy') {
        await navigator.clipboard.writeText(link)
        notify?.('Original link copied.')
      } else if (action === 'image') {
        await copyPng(item.blob, blob => convertImage(blob, { type: 'image/png' }))
        notify?.('Image copied.')
      } else {
        await navigator.share(file ? { files: [file], title } : { url: link, title })
      }
      if(action!=='image')item.onShared?.(action)
    } catch (err) {
      if (err.name !== 'AbortError') setError('Couldn’t share directly. Save the file or copy the link below.')
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || !user || !item?.blob) return
    const controller = new AbortController()
    job.current = controller
    setBusy(true)
    setError('')
    try {
      const result = await publishSharedSticker({
        user,
        profile,
        blob: item.blob,
        title,
        caption,
        visibility,
        tags,
        originalFormat: item.ext || item.blob.type?.split('/')[1] || 'webp',
        signal: controller.signal,
      })
      if (!controller.signal.aborted) {
        setShared(result)
        item.onShared?.()
        celebrateStickers()
        notify?.('Published to the community.')
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err?.message || 'Couldn’t share this sticker right now.')
      }
    } finally {
      job.current = null
      setBusy(false)
    }
  }

  async function copyLink() {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      notify?.('Share link copied.')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      notify?.('Select and copy the link manually.', true)
    }
  }

  return (
    <Panel title={isVideo ? 'Share video' : 'Share'} onClose={onClose}>
      {previewSrc && (
        <div className="inspect-preview checker">
          {item?.type === 'video' && !shared ? (
            <ClipPlayer key={previewSrc} src={previewSrc} title={title || 'Video preview'} />
          ) : (
            <img src={previewSrc} alt={title || 'Sticker preview'} />
          )}
        </div>
      )}

      {!shared && <>
        <div className="guest-share">
          {navigator.share && (file || link) && <button type="button" className="primary" onClick={() => send('native')}>
            <Share2 size={16} /> Share to apps
          </button>}
          {link && <button type="button" className="secondary" onClick={() => send('copy')}>
            <Copy size={16} /> Copy link
          </button>}
          {!isVideo && item?.blob && canCopyPng() && <button type="button" className="secondary" onClick={() => send('image')}>
            <Copy size={16} /> Copy image
          </button>}
          {item?.blob && <button type="button" className="secondary" onClick={() => saveFile(item.blob, item.name)}>
            Save file
          </button>}
        </div>
        {error && <p role="alert" className="share-error">{error}</p>}
        {error && link && <input aria-label="Original link" readOnly value={link} onFocus={e => e.target.select()} />}
      </>}
      {!canPublish ? null : !authReady ? (
        <p role="status">Checking account…</p>
      ) : !user ? (
        <div className="share-signin-card">
          <h3>Publish to the community</h3>
          <p>Sign in to publish an image or create an unlisted link.</p>
          <button type="button" className="primary" disabled={signingIn} onClick={signInWithGoogle}>
            {signingIn ? <><LoaderCircle size={17} className="spin" /> Signing in…</> : 'Continue with Google'}
          </button>
          {authError && <p role="alert">{authError}</p>}
        </div>
      ) : shared ? (
        <div className="share-link-box">
          <h3>Your post is live</h3>
          <p>
            {shared.visibility === 'public'
              ? 'Anyone can view it in the community gallery or via your link.'
              : 'Only people with this link can view it.'}
          </p>
          <div className="share-link-row">
            <input type="text" readOnly value={shareUrl} aria-label="Shareable link" onFocus={e => e.target.select()} />
            <button type="button" className="primary" onClick={copyLink}>
              {copied ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy</>}
            </button>
          </div>
          <div className="panel-actions">
            <Link className="secondary" to={'/share/' + shared.id} onClick={onClose}>
              <ExternalLink size={16} /> Open page
            </Link>
            <Link className="secondary" to="/shared?tab=community" onClick={onClose}>
              View shared stickers
            </Link>
          </div>
        </div>
      ) : (
        <form className="share-box" onSubmit={submit}>
          <div className="share-user-pill">
            {user.photoURL ? (
              <img className="auth-avatar" src={user.photoURL} alt="" referrerPolicy="no-referrer" />
            ) : (
              <span className="auth-avatar-fallback" aria-hidden="true">
                {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
              </span>
            )}
            <div>
              <strong dir="auto">{user.displayName || 'Google User'}</strong>
              <span dir="auto">{user.email}</span>
            </div>
          </div>

          <label>
            Title
            <input
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.TITLE_MAX}
              value={title}
              disabled={busy}
              onChange={e => setTitle(e.target.value)}
              placeholder="Give your sticker a name"
            />
          </label>

          <label>
            Caption (optional)
            <input
              type="text"
              maxLength={BLUEPRINT_LIMITS.CAPTION_MAX}
              value={caption}
              disabled={busy}
              onChange={e => setCaption(e.target.value)}
              placeholder="Add a short note or reaction"
            />
          </label>

          <label>
            Tags (optional)
            <input
              type="text"
              maxLength={140}
              value={tags}
              disabled={busy}
              onChange={e => setTags(e.target.value)}
              placeholder="funny, cat, reaction"
            />
            <span className="share-tags-hint">Up to 5 comma-separated tags.</span>
          </label>

          <label>
            Visibility
            <select value={visibility} disabled={busy} onChange={e => setVisibility(e.target.value)}>
              <option value="public">Public · Listed in community gallery</option>
              <option value="unlisted">Unlisted · Only people with the link</option>
            </select>
          </label>

          <div className="panel-actions">
            <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
            <button type="submit" className="primary" disabled={busy || !title.trim()}>
              {busy ? (
                <><LoaderCircle size={17} className="spin" /> Publishing…</>
              ) : (
                <>{visibility === 'public' ? <Globe size={17} /> : <Lock size={17} />} <Share2 size={16} /> Publish &amp; get link</>
              )}
            </button>
          </div>
        </form>
      )}
    </Panel>
  )
}
