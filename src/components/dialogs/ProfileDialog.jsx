import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ExternalLink, LoaderCircle, RotateCcw, Upload, X } from 'lucide-react'
import Avatar from '../community/Avatar'
import Panel from './Panel'
import { useAuth } from '../../firebase/auth'
import {
  checkUsernameAvailable,
  CREATOR_LIMITS,
  prepareAvatarDataUrl,
  sanitizeUsernameInput,
  SPECIALTY_OPTIONS,
} from '../../services/creatorOps'
import '../../styles/shared.css'

export default function ProfileDialog({ onClose, onSaved, notify }) {
  const { user, profile, updateCreatorProfile } = useAuth()
  const [displayName, setDisplayName] = useState(() => profile?.displayName || user?.displayName || '')
  const [username, setUsername] = useState(() => profile?.username || '')
  const [bio, setBio] = useState(() => profile?.bio || '')
  const [specialty, setSpecialty] = useState(() => profile?.specialty || SPECIALTY_OPTIONS[0])
  const [avatarUrl, setAvatarUrl] = useState(() => profile?.avatarUrl ?? user?.photoURL ?? '')
  const [usernameStatus, setUsernameStatus] = useState({ state: 'idle', message: '' })
  const [busy, setBusy] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [error, setError] = useState('')
  const fileInput = useRef(null)
  const syncedUid = useRef(profile?.uid || '')

  useEffect(() => {
    if (!profile?.uid || syncedUid.current === profile.uid) return
    syncedUid.current = profile.uid
    setDisplayName(profile.displayName || user?.displayName || '')
    setUsername(profile.username || '')
    setBio(profile.bio || '')
    setSpecialty(profile.specialty || SPECIALTY_OPTIONS[0])
    setAvatarUrl(profile.avatarUrl ?? user?.photoURL ?? '')
  }, [profile, user?.displayName, user?.photoURL])

  useEffect(() => {
    const clean = sanitizeUsernameInput(username)
    if (!clean || clean.length < CREATOR_LIMITS.USERNAME_MIN) {
      setUsernameStatus({
        state: 'invalid',
        message: 'Use 3–24 letters, numbers, or underscores.',
      })
      return
    }
    if (profile?.usernameLower && clean.toLowerCase() === profile.usernameLower) {
      setUsernameStatus({ state: 'ok', message: 'Your current handle' })
      return
    }
    let active = true
    setUsernameStatus({ state: 'checking', message: 'Checking availability…' })
    const timer = setTimeout(async () => {
      try {
        const res = await checkUsernameAvailable(clean, user?.uid)
        if (!active) return
        setUsernameStatus({
          state: res.available ? 'ok' : 'taken',
          message: res.available ? `@${clean} is available` : res.reason,
        })
      } catch {
        if (active) setUsernameStatus({ state: 'idle', message: '' })
      }
    }, 280)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [username, profile?.usernameLower, user?.uid])

  async function onPickAvatar(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setAvatarBusy(true)
    setError('')
    try {
      const dataUrl = await prepareAvatarDataUrl(file)
      setAvatarUrl(dataUrl)
    } catch (err) {
      setError(err?.message || 'Could not process profile picture.')
    } finally {
      setAvatarBusy(false)
    }
  }

  async function onSubmit(event) {
    event.preventDefault()
    if (busy || avatarBusy) return
    if (usernameStatus.state === 'taken' || usernameStatus.state === 'invalid') {
      setError(usernameStatus.message)
      return
    }
    setBusy(true)
    setError('')
    try {
      const updated = await updateCreatorProfile({
        displayName,
        username,
        bio,
        specialty,
        avatarUrl,
      })
      notify?.('Creator profile saved.')
      onSaved?.(updated)
      onClose()
    } catch (err) {
      setError(err?.message || 'Could not save profile right now.')
    } finally {
      setBusy(false)
    }
  }

  const publicPath = profile?.username ? '/creator/@' + profile.username : user?.uid ? '/creator/' + user.uid : ''

  return (
    <Panel title="Customize creator profile" onClose={onClose}>
      <input
        ref={fileInput}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,image/gif"
        aria-label="Upload profile picture"
        onChange={onPickAvatar}
      />
      <form className="share-box" onSubmit={onSubmit}>
        <div className="profile-avatar-editor">
          <Avatar name={displayName || user?.displayName} photo={avatarUrl} size={76} />
          <div className="profile-avatar-actions">
            <button
              type="button"
              className="secondary"
              disabled={avatarBusy || busy}
              onClick={() => fileInput.current?.click()}
            >
              {avatarBusy ? <><LoaderCircle size={15} className="spin" /> Optimizing…</> : <><Upload size={15} /> Upload PFP</>}
            </button>
            {user?.photoURL && avatarUrl !== user.photoURL && (
              <button
                type="button"
                className="secondary"
                disabled={avatarBusy || busy}
                onClick={() => setAvatarUrl(user.photoURL)}
              >
                <RotateCcw size={15} /> Google photo
              </button>
            )}
            {avatarUrl && (
              <button
                type="button"
                className="secondary"
                disabled={avatarBusy || busy}
                onClick={() => setAvatarUrl('')}
              >
                <X size={15} /> Initial badge
              </button>
            )}
          </div>
        </div>

        <label>
          Display name
          <input
            type="text"
            required
            maxLength={CREATOR_LIMITS.DISPLAY_NAME_MAX}
            value={displayName}
            disabled={busy}
            onChange={e => setDisplayName(e.target.value)}
            placeholder="Your creator name"
          />
        </label>

        <label>
          Username (@handle)
          <div className="handle-input-wrap">
            <span aria-hidden="true">@</span>
            <input
              type="text"
              required
              maxLength={CREATOR_LIMITS.USERNAME_MAX}
              value={username}
              disabled={busy}
              onChange={e => setUsername(sanitizeUsernameInput(e.target.value))}
              placeholder="meme_creator"
            />
          </div>
          {usernameStatus.message && (
            <span className={'handle-status ' + usernameStatus.state}>
              {usernameStatus.state === 'ok' && <Check size={13} />} {usernameStatus.message}
            </span>
          )}
        </label>

        <label>
          Creator role / specialty
          <select value={specialty} disabled={busy} onChange={e => setSpecialty(e.target.value)}>
            {SPECIALTY_OPTIONS.map(opt => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>

        <label>
          Bio
          <textarea
            rows={3}
            maxLength={CREATOR_LIMITS.BIO_MAX}
            value={bio}
            disabled={busy}
            onChange={e => setBio(e.target.value)}
            placeholder="Tell the community what kind of memes or stickers you make"
          />
          <span className="share-tags-hint">{bio.length}/{CREATOR_LIMITS.BIO_MAX} characters</span>
        </label>

        {error && <p role="alert">{error}</p>}

        <div className="panel-actions">
          {publicPath && (
            <Link className="secondary" to={publicPath} onClick={onClose}>
              <ExternalLink size={15} /> Public profile
            </Link>
          )}
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button
            type="submit"
            className="primary"
            disabled={busy || avatarBusy || !displayName.trim() || usernameStatus.state === 'taken' || usernameStatus.state === 'invalid'}
          >
            {busy ? <><LoaderCircle size={16} className="spin" /> Saving…</> : 'Save profile'}
          </button>
        </div>
      </form>
    </Panel>
  )
}
