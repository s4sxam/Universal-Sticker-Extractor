import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, Check, Copy, Download, Heart, LoaderCircle, Share2, Sparkles, Upload, UserCheck, UserPen, UserPlus,
} from 'lucide-react'
import Avatar from '../components/community/Avatar'
import BrandLoader from '../components/community/BrandLoader'
import ProfileDialog from '../components/dialogs/ProfileDialog'
import ShareCloudDialog from '../components/dialogs/ShareCloudDialog'
import { siteName } from '../data/pages'
import { useAuth } from '../firebase/auth'
import {
  dataUrlToBlob,
  fetchUserLikedIds,
  recordStickerDownload,
  toggleStickerLike,
} from '../services/cloudShareOps'
import {
  ensureCreatorProfile,
  fetchCreatorByHandleOrId,
  fetchCreatorPublicStickers,
  fetchFollowingIds,
  toggleFollowCreator,
} from '../services/creatorOps'
import { convertImage } from '../services/imageOps'
import { outputName } from '../services/renameOps'
import { saveFile } from '../services/sheetOps'
import '../styles/shared.css'

export default function CreatorPage({ tool }) {
  const { creatorId } = useParams()
  const navigate = useNavigate()
  const { user, profile, authReady, signingIn, signInWithGoogle, refreshProfile } = useAuth()
  const [creator, setCreator] = useState(null)
  const [stickers, setStickers] = useState([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [following, setFollowing] = useState(false)
  const [followBusy, setFollowBusy] = useState(false)
  const [likedIds, setLikedIds] = useState(() => new Set())
  const [busyId, setBusyId] = useState('')
  const [copiedProfile, setCopiedProfile] = useState(false)
  const [showEditProfile, setShowEditProfile] = useState(false)
  const [uploadItem, setUploadItem] = useState(null)
  const uploadInput = useRef(null)
  const notifyRef = useRef(tool?.notify)
  notifyRef.current = tool?.notify

  useEffect(() => () => { if (uploadItem?.url) URL.revokeObjectURL(uploadItem.url) }, [uploadItem])

  const loadCreator = useCallback(async () => {
    setLoading(true)
    setNotFound(false)
    setLoadError('')
    try {
      let found = await fetchCreatorByHandleOrId(creatorId)
      const normalizedParam = String(creatorId || '').replace(/^@+/, '').toLowerCase()
      const matchesMe = !!user?.uid && (
        creatorId === user.uid ||
        (!!profile?.usernameLower && normalizedParam === profile.usernameLower)
      )
      if (!found && matchesMe && user.emailVerified) {
        const ensured = await ensureCreatorProfile(user)
        if (ensured?.profile) {
          found = ensured.profile
          refreshProfile().catch(() => {})
        }
      }
      if (!found) {
        setNotFound(true)
        setCreator(null)
        setStickers([])
        return
      }
      setCreator(found)
      const isMe = !!user?.uid && found.uid === user.uid
      const [works, followingSet] = await Promise.all([
        fetchCreatorPublicStickers(found.uid, isMe).catch(() => []),
        user?.uid && !isMe ? fetchFollowingIds(user.uid).catch(() => new Set()) : Promise.resolve(new Set()),
      ])
      setStickers(works)
      setFollowing(followingSet.has(found.uid))
      if (user?.uid && works.length) {
        setLikedIds(await fetchUserLikedIds(works.map(w => w.id), user.uid))
      } else {
        setLikedIds(new Set())
      }
    } catch (err) {
      setLoadError(err?.message || 'Could not load creator profile.')
      notifyRef.current?.('Could not load creator profile.', true)
    } finally {
      setLoading(false)
    }
  }, [creatorId, user?.uid, user?.emailVerified, profile?.usernameLower, refreshProfile])

  useEffect(() => {
    if (authReady) loadCreator()
  }, [authReady, loadCreator])

  useEffect(() => {
    if (!creator) return
    const handle = creator.username ? '@' + creator.username : creator.displayName
    document.title = `${creator.displayName} (${handle}) | ${siteName}`
  }, [creator])

  const stats = useMemo(() => {
    let likes = 0
    let downloads = 0
    for (const s of stickers) {
      if (s.visibility === 'public') {
        likes += Number(s.likesCount) || 0
        downloads += Number(s.downloadsCount) || 0
      }
    }
    return {
      works: stickers.filter(s => s.visibility === 'public').length,
      likes,
      downloads,
    }
  }, [stickers])

  const isMe = !!user?.uid && creator?.uid === user.uid

  async function handleFollow() {
    if (!creator || isMe || followBusy) return
    if (!user) {
      await signInWithGoogle()
      return
    }
    setFollowBusy(true)
    try {
      const next = await toggleFollowCreator({
        user,
        myProfile: profile,
        targetCreatorId: creator.uid,
        currentlyFollowing: following,
      })
      setFollowing(next)
      setCreator(prev => prev ? {
        ...prev,
        followersCount: Math.max(0, (Number(prev.followersCount) || 0) + (next ? 1 : -1)),
      } : prev)
      await refreshProfile()
      tool?.notify?.(next ? `Following ${creator.displayName}.` : `Unfollowed ${creator.displayName}.`)
    } catch (err) {
      tool?.notify?.(err?.message || 'Could not update follow state.', true)
    } finally {
      setFollowBusy(false)
    }
  }

  async function handleLike(item) {
    if (!user) {
      await signInWithGoogle()
      return
    }
    try {
      const currentlyLiked = likedIds.has(item.id)
      const nowLiked = await toggleStickerLike(item.id, user.uid, currentlyLiked)
      setLikedIds(prev => {
        const next = new Set(prev)
        if (nowLiked) next.add(item.id)
        else next.delete(item.id)
        return next
      })
      setStickers(prev => prev.map(s => s.id === item.id ? {
        ...s,
        likesCount: Math.max(0, (Number(s.likesCount) || 0) + (nowLiked ? 1 : -1)),
      } : s))
    } catch {
      tool?.notify?.('Could not update like.', true)
    }
  }

  async function downloadItem(item) {
    setBusyId(item.id)
    try {
      const source = dataUrlToBlob(item.previewDataUrl)
      const png = source.type === 'image/png' ? source : await convertImage(source, { type: 'image/png' })
      saveFile(png, outputName(item.title, 'png'))
      setStickers(prev => prev.map(s => s.id === item.id ? {
        ...s,
        downloadsCount: (Number(s.downloadsCount) || 0) + 1,
      } : s))
      recordStickerDownload(item.id, user)
      tool?.notify?.('Sticker downloaded as PNG.')
    } catch {
      tool?.notify?.('Could not download sticker.', true)
    } finally {
      setBusyId('')
    }
  }

  async function copyProfileLink() {
    if (!creator) return
    const path = creator.username ? '/creator/@' + creator.username : '/creator/' + creator.uid
    try {
      await navigator.clipboard.writeText(window.location.origin + path)
      setCopiedProfile(true)
      tool?.notify?.('Creator profile link copied.')
      setTimeout(() => setCopiedProfile(false), 2000)
    } catch {
      tool?.notify?.('Could not copy profile link.', true)
    }
  }

  function openInStudio(item) {
    const ext = item.mimeType === 'image/png' ? 'png' : 'webp'
    navigate('/studio', {
      state: {
        sharedSticker: {
          name: outputName(item.title, ext),
          dataUrl: item.previewDataUrl,
        },
      },
    })
  }

  function pickUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
    setUploadItem({
      blob: file,
      name: file.name,
      url: URL.createObjectURL(file),
      ext,
      type: 'image',
    })
  }

  if (loading) {
    return (
      <div className="shared-detail wide">
        <BrandLoader label="Loading creator profile…" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="shared-detail wide">
        <div className="shared-empty">
          <h1>Could not load creator profile</h1>
          <p>Check your connection or permissions and try again.</p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="primary" onClick={loadCreator}>Try again</button>
            <Link className="secondary" to="/shared">Browse community &amp; creators</Link>
          </div>
        </div>
      </div>
    )
  }

  if (notFound || !creator) {
    return (
      <div className="shared-detail wide">
        <div className="shared-empty">
          <h1>Creator not found</h1>
          <p>This creator profile does not exist or has not published yet.</p>
          <Link className="primary" to="/shared">Browse community &amp; creators</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="shared-page wide">
      <input
        ref={uploadInput}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml"
        aria-label="Upload meme or sticker to share"
        onChange={pickUpload}
      />

      <div style={{ marginBottom: '16px' }}>
        <Link className="text-link" to="/shared"><ArrowLeft size={17} /> Back to Community</Link>
      </div>

      <section className="creator-hero">
        <div className="creator-hero-identity">
          <Avatar name={creator.displayName} photo={creator.avatarUrl} size={88} />
          <div className="creator-hero-copy">
            <h1 dir="auto">{creator.displayName}</h1>
            <p className="creator-handle-line">
              {creator.username && <span>@{creator.username}</span>}
              {creator.username && creator.specialty && <span aria-hidden="true">·</span>}
              {creator.specialty && <span>{creator.specialty}</span>}
            </p>
            {creator.bio && <p className="creator-bio" dir="auto">{creator.bio}</p>}
          </div>
        </div>

        <div className="creator-hero-actions">
          {isMe ? (
            <>
              <button type="button" className="primary" onClick={() => setShowEditProfile(true)}>
                <UserPen size={16} /> Edit profile
              </button>
              <button type="button" className="secondary" onClick={() => uploadInput.current?.click()}>
                <Upload size={16} /> Upload meme / sticker
              </button>
              <Link className="secondary" to="/studio">
                <Sparkles size={16} /> Studio
              </Link>
            </>
          ) : (
            <button
              type="button"
              className={following ? 'secondary' : 'primary'}
              disabled={followBusy || signingIn}
              onClick={handleFollow}
            >
              {following ? <><UserCheck size={16} /> Following</> : <><UserPlus size={16} /> Follow creator</>}
            </button>
          )}
          <button type="button" className="secondary" onClick={copyProfileLink}>
            {copiedProfile ? <><Check size={16} /> Copied</> : <><Share2 size={16} /> Share profile</>}
          </button>
        </div>
      </section>

      <dl className="creator-kpi-strip">
        <div><dt>Followers</dt><dd>{Number(creator.followersCount || 0).toLocaleString()}</dd></div>
        <div><dt>Following</dt><dd>{Number(creator.followingCount || 0).toLocaleString()}</dd></div>
        <div><dt>Published works</dt><dd>{stats.works.toLocaleString()}</dd></div>
        <div><dt>Total likes</dt><dd>{stats.likes.toLocaleString()}</dd></div>
        <div><dt>Total downloads</dt><dd>{stats.downloads.toLocaleString()}</dd></div>
      </dl>

      <section style={{ marginTop: '28px' }}>
        <div className="shared-section-head">
          <h2>Works by {creator.displayName}</h2>
          <span>{stickers.length} {stickers.length === 1 ? 'item' : 'items'}</span>
        </div>

        {stickers.length === 0 ? (
          <div className="shared-empty">
            <h3>No public memes or stickers yet</h3>
            <p>{isMe ? 'Upload a meme or design a sticker in Studio to populate your creator portfolio.' : 'Check back soon for new drops from this creator.'}</p>
            {isMe && (
              <button type="button" className="primary" onClick={() => uploadInput.current?.click()}>
                <Upload size={16} /> Upload your first drop
              </button>
            )}
          </div>
        ) : (
          <ul className="shared-grid">
            {stickers.map(item => (
              <li key={item.id} className="shared-card">
                <Link to={'/share/' + item.id} className="shared-card-media">
                  <img src={item.previewDataUrl} alt={item.title} loading="lazy" referrerPolicy="no-referrer" />
                  {item.visibility === 'unlisted' && <span className="shared-visibility">Unlisted</span>}
                </Link>
                <div className="shared-card-body">
                  <Link to={'/share/' + item.id} className="shared-card-title" dir="auto">{item.title}</Link>
                  <div className="shared-card-stats">
                    <span>{Number(item.likesCount || 0).toLocaleString()} likes</span>
                    <span aria-hidden="true">·</span>
                    <span>{Number(item.downloadsCount || 0).toLocaleString()} downloads</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.width}×{item.height}</span>
                  </div>
                  <div className="shared-card-actions">
                    <button type="button" onClick={() => handleLike(item)} aria-pressed={likedIds.has(item.id)} title="Like">
                      <Heart size={15} fill={likedIds.has(item.id) ? 'currentColor' : 'none'} /> {Number(item.likesCount || 0)}
                    </button>
                    <button type="button" disabled={busyId === item.id} onClick={() => downloadItem(item)} title="Download PNG">
                      <Download size={15} /> PNG
                    </button>
                    <button type="button" onClick={() => openInStudio(item)} title="Open in Studio">
                      <Sparkles size={15} /> Studio
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(window.location.origin + '/share/' + item.id)
                          .then(() => tool?.notify?.('Share link copied.'))
                          .catch(() => {})
                      }}
                      title="Copy share link"
                      aria-label={'Copy link for ' + item.title}
                    >
                      <Copy size={15} />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {showEditProfile && (
        <ProfileDialog
          onSaved={updated => {
            if (updated?.username) {
              const target = '/creator/@' + updated.username
              if (decodeURIComponent(window.location.pathname) !== target) {
                navigate(target, { replace: true })
                return
              }
            }
            loadCreator()
          }}
          onClose={() => setShowEditProfile(false)}
          notify={tool?.notify}
        />
      )}

      {uploadItem && (
        <ShareCloudDialog
          item={uploadItem}
          onClose={() => { setUploadItem(null); loadCreator() }}
          notify={tool?.notify}
        />
      )}
    </div>
  )
}
