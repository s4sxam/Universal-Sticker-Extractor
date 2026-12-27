import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, ExternalLink, Globe, LoaderCircle, Lock, Share2 } from 'lucide-react'
import { useAuth } from '../../firebase/auth'
import { BLUEPRINT_LIMITS, publishSharedSticker } from '../../services/cloudShareOps'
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
        celebrateStickers()
        notify?.('Sticker shared online.')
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
    <Panel title="Share sticker online" onClose={onClose}>
      {previewSrc && (
        <div className="inspect-preview checker">
          {item?.type === 'video' && !shared ? (
            <video src={previewSrc} muted playsInline autoPlay loop />
          ) : (
            <img src={previewSrc} alt={title || 'Sticker preview'} />
          )}
        </div>
      )}

      {!authReady ? (
        <p role="status">Checking account…</p>
      ) : !user ? (
        <div className="share-signin-card">
          <h3>Sign in with Google to share</h3>
          <p>Create a shareable link or publish your sticker to the community gallery. Your local files stay private unless you choose to publish.</p>
          <button type="button" className="primary" disabled={signingIn} onClick={signInWithGoogle}>
            {signingIn ? <><LoaderCircle size={17} className="spin" /> Signing in…</> : 'Continue with Google'}
          </button>
          {authError && <p role="alert">{authError}</p>}
        </div>
      ) : shared ? (
        <div className="share-link-box">
          <h3>Your sticker is live</h3>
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
            <Link className="secondary" to="/shared" onClick={onClose}>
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
            Sticker title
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

          {error && <p role="alert">{error}</p>}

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
