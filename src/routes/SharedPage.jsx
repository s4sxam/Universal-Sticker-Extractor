import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Check, Copy, Download, Flame, Globe, Heart, LoaderCircle, Lock,
  Search, Share2, Sparkles, Trash2, Trophy, Upload, UserCheck, UserPen, UserPlus, Users,
} from 'lucide-react'
import Avatar from '../components/community/Avatar'
import ProfileDialog from '../components/dialogs/ProfileDialog'
import ShareCloudDialog from '../components/dialogs/ShareCloudDialog'
import { siteName } from '../data/pages'
import { useAuth } from '../firebase/auth'
import {
  dataUrlToBlob,
  deleteSharedSticker,
  fetchMySharedStickers,
  fetchPublicStickers,
  fetchSharedSticker,
  fetchStickerLikeState,
  recordStickerDownload,
  toggleStickerLike,
  updateSharedSticker,
} from '../services/cloudShareOps'
import {
  fetchCreatorDirectory,
  fetchCreatorProfile,
  fetchFollowingIds,
  fetchMemeImageBlob,
  fetchPopularMemesApi,
  toggleFollowCreator,
} from '../services/creatorOps'
import { convertImage } from '../services/imageOps'
import { outputName } from '../services/renameOps'
import { canCopyPng, copyPng } from '../services/shareOps'
import { saveFile } from '../services/sheetOps'
import '../styles/shared.css'

function creatorUrl(ownerId, ownerUsername) {
  return ownerUsername ? '/creator/@' + ownerUsername : '/creator/' + ownerId
}

function SharedStickerDetail({ shareId, notify }) {
  const { user, profile, signingIn, signInWithGoogle, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [sticker, setSticker] = useState(null)
  const [creatorProfile, setCreatorProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [likeState, setLikeState] = useState({ count: 0, liked: false })
  const [following, setFollowing] = useState(false)
  const [followBusy, setFollowBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const canCopy = canCopyPng()

  const load = useCallback(async () => {
    setLoading(true)
    setNotFound(false)
    try {
      const data = await fetchSharedSticker(shareId)
      if (!data) {
        setNotFound(true)
        setSticker(null)
      } else {
        setSticker(data)
        const [likes, authorDoc, followingSet] = await Promise.all([
          fetchStickerLikeState(shareId, user?.uid),
          data.ownerId ? fetchCreatorProfile(data.ownerId).catch(() => null) : Promise.resolve(null),
          user?.uid && data.ownerId && data.ownerId !== user.uid
            ? fetchFollowingIds(user.uid).catch(() => new Set())
            : Promise.resolve(new Set()),
        ])
        setLikeState({
          count: Math.max(Number(data.likesCount) || 0, likes.count),
          liked: likes.liked,
        })
        setCreatorProfile(authorDoc)
        setFollowing(followingSet.has(data.ownerId))
      }
    } catch {
      notify?.('Could not load this shared sticker.', true)
    } finally {
      setLoading(false)
    }
  }, [shareId, user?.uid, notify])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!sticker) return
    const author = creatorProfile?.displayName || sticker.ownerName || 'a creator'
    const nextTitle = sticker.title + ' | ' + siteName
    const nextDesc = sticker.caption
      ? sticker.caption + ' — Shared by ' + author + ' on ' + siteName + '.'
      : 'Preview, download PNG/WebP, or open "' + sticker.title + '" by ' + author + ' in Sticker Studio.'
    document.title = nextTitle
    const setMeta = (selector, value) => {
      const node = document.head.querySelector(selector)
      if (node) node.content = value
    }
    setMeta('meta[name="description"]', nextDesc)
    setMeta('meta[property="og:title"]', nextTitle)
    setMeta('meta[property="og:description"]', nextDesc)
    setMeta('meta[name="twitter:title"]', nextTitle)
    setMeta('meta[name="twitter:description"]', nextDesc)
  }, [sticker, creatorProfile])

  const isOwner = !!user && sticker?.ownerId === user.uid

  async function downloadAs(format) {
    if (!sticker) return
    setBusy(true)
    try {
      const source = dataUrlToBlob(sticker.previewDataUrl)
      if (format === 'png' && source.type !== 'image/png') {
        const png = await convertImage(source, { type: 'image/png' })
        saveFile(png, outputName(sticker.title, 'png'))
      } else {
        const ext = source.type === 'image/png' ? 'png' : 'webp'
        saveFile(source, outputName(sticker.title, ext))
      }
      setSticker(prev => prev ? { ...prev, downloadsCount: (Number(prev.downloadsCount) || 0) + 1 } : prev)
      recordStickerDownload(sticker.id, user)
      notify?.('Sticker downloaded.')
    } catch {
      notify?.('Could not download this sticker.', true)
    } finally {
      setBusy(false)
    }
  }

  async function copyAsPng() {
    if (!sticker) return
    try {
      const source = dataUrlToBlob(sticker.previewDataUrl)
      await copyPng(source, blob => convertImage(blob, { type: 'image/png' }))
      notify?.('Copied as PNG.')
    } catch {
      notify?.('Could not copy this sticker.', true)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin + '/share/' + shareId)
      setCopiedLink(true)
      notify?.('Share link copied.')
      setTimeout(() => setCopiedLink(false), 2000)
    } catch {
      notify?.('Could not copy the link.', true)
    }
  }

  async function handleLike() {
    if (!user) {
      await signInWithGoogle()
      return
    }
    try {
      const liked = await toggleStickerLike(shareId, user.uid, likeState.liked)
      setLikeState(prev => ({
        liked,
        count: Math.max(0, prev.count + (liked ? 1 : -1)),
      }))
    } catch {
      notify?.('Could not update like.', true)
    }
  }

  async function handleFollow() {
    if (!sticker?.ownerId || isOwner || followBusy) return
    if (!user) {
      await signInWithGoogle()
      return
    }
    if (!creatorProfile) return
    setFollowBusy(true)
    try {
      const next = await toggleFollowCreator({
        user,
        myProfile: profile,
        targetCreatorId: sticker.ownerId,
        currentlyFollowing: following,
      })
      setFollowing(next)
      setCreatorProfile(prev => prev ? {
        ...prev,
        followersCount: Math.max(0, (Number(prev.followersCount) || 0) + (next ? 1 : -1)),
      } : prev)
      await refreshProfile()
      notify?.(next ? `Following ${creatorProfile.displayName}.` : `Unfollowed ${creatorProfile.displayName}.`)
    } catch {
      notify?.('Could not update follow state.', true)
    } finally {
      setFollowBusy(false)
    }
  }

  async function toggleVisibility() {
    if (!sticker || !isOwner) return
    const next = sticker.visibility === 'public' ? 'unlisted' : 'public'
    setBusy(true)
    try {
      await updateSharedSticker(sticker.id, user, { visibility: next })
      setSticker(prev => ({ ...prev, visibility: next }))
      notify?.(next === 'public' ? 'Sticker is now public.' : 'Sticker set to unlisted.')
    } catch {
      notify?.('Could not update visibility.', true)
    } finally {
      setBusy(false)
    }
  }

  async function removeSticker() {
    if (!sticker || !isOwner) return
    setBusy(true)
    try {
      await deleteSharedSticker(sticker.id)
      notify?.('Shared sticker removed.')
      navigate('/shared')
    } catch {
      notify?.('Could not delete this sticker.', true)
      setBusy(false)
    }
  }

  function openInStudio() {
    if (!sticker) return
    const ext = sticker.mimeType === 'image/png' ? 'png' : 'webp'
    navigate('/studio', {
      state: {
        sharedSticker: {
          name: outputName(sticker.title, ext),
          dataUrl: sticker.previewDataUrl,
        },
      },
    })
  }

  if (loading) {
    return (
      <div className="shared-detail wide">
        <p role="status"><LoaderCircle size={18} className="spin" /> Loading shared sticker…</p>
      </div>
    )
  }

  if (notFound || !sticker) {
    return (
      <div className="shared-detail wide">
        <div className="shared-empty">
          <h1>Sticker not found</h1>
          <p>This shared sticker may have been removed or the link is incorrect.</p>
          <Link className="primary" to="/shared">Browse community &amp; stickers</Link>
        </div>
      </div>
    )
  }

  const authorName = creatorProfile?.displayName || sticker.ownerName
  const authorHandle = creatorProfile?.username || sticker.ownerUsername
  const authorAvatar = creatorProfile?.avatarUrl ?? sticker.ownerPhoto
  const authorHref = creatorUrl(sticker.ownerId, authorHandle)

  return (
    <div className="shared-detail wide">
      <div>
        <Link className="text-link" to="/shared"><ArrowLeft size={17} /> Community &amp; memes</Link>
      </div>
      <div className="shared-detail-card">
        <div className="shared-detail-stage">
          <img src={sticker.previewDataUrl} alt={sticker.title} referrerPolicy="no-referrer" />
        </div>
        <div className="shared-detail-info">
          <div className="shared-card-meta">
            <Link to={authorHref} className="shared-author">
              <Avatar name={authorName} photo={authorAvatar} size={32} />
              <div>
                <strong dir="auto">{authorName}</strong>
                {authorHandle && <span className="creator-inline-handle">@{authorHandle}</span>}
              </div>
            </Link>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {!isOwner && creatorProfile && (
                <button
                  type="button"
                  className={following ? 'creator-follow-btn active' : 'creator-follow-btn'}
                  disabled={followBusy || signingIn}
                  onClick={handleFollow}
                >
                  {following ? <><UserCheck size={14} /> Following</> : <><UserPlus size={14} /> Follow</>}
                </button>
              )}
              <span>{sticker.visibility === 'public' ? 'Public' : 'Unlisted'}</span>
            </div>
          </div>

          <h1 dir="auto">{sticker.title}</h1>
          {sticker.caption && <p dir="auto">{sticker.caption}</p>}

          {sticker.tags?.length > 0 && (
            <ul className="shared-tag-list">
              {sticker.tags.map(tag => <li key={tag} dir="auto">#{tag}</li>)}
            </ul>
          )}

          <dl className="details-list">
            <div><dt>Dimensions</dt><dd>{sticker.width} × {sticker.height} px</dd></div>
            <div><dt>Source format</dt><dd>{String(sticker.originalFormat || 'webp').toUpperCase()}</dd></div>
            <div><dt>Likes</dt><dd>{likeState.count.toLocaleString()}</dd></div>
            <div><dt>Downloads</dt><dd>{Number(sticker.downloadsCount || 0).toLocaleString()}</dd></div>
          </dl>

          <div className="panel-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="primary" disabled={busy} onClick={() => downloadAs('png')}>
              <Download size={17} /> Download PNG
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => downloadAs('original')}>
              Download WebP
            </button>
            {canCopy && (
              <button type="button" className="secondary" disabled={busy} onClick={copyAsPng}>
                <Copy size={16} /> Copy PNG
              </button>
            )}
            <button type="button" className="secondary" disabled={busy} onClick={openInStudio}>
              <Sparkles size={16} /> Edit in Studio
            </button>
            <button type="button" className="secondary" onClick={copyLink}>
              {copiedLink ? <><Check size={16} /> Copied</> : <><Share2 size={16} /> Copy link</>}
            </button>
            <button type="button" className="secondary" disabled={signingIn} onClick={handleLike} aria-pressed={likeState.liked}>
              <Heart size={16} fill={likeState.liked ? 'currentColor' : 'none'} /> {likeState.count}
            </button>
          </div>

          {isOwner && (
            <div className="panel-actions" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="secondary" disabled={busy} onClick={toggleVisibility}>
                {sticker.visibility === 'public' ? <><Lock size={16} /> Make unlisted</> : <><Globe size={16} /> Make public</>}
              </button>
              <button type="button" className="secondary" style={{ color: 'var(--error)' }} disabled={busy} onClick={removeSticker}>
                <Trash2 size={16} /> Delete
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

const VALID_TABS = new Set(['community', 'memes', 'creators', 'following', 'mine'])

export default function SharedPage({ tool }) {
  const { shareId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const {
    user,
    profile,
    needsProfileSetup,
    authReady,
    signingIn,
    signInWithGoogle,
    refreshProfile,
    dismissProfileSetup,
  } = useAuth()

  const initialTab = VALID_TABS.has(searchParams.get('tab')) ? searchParams.get('tab') : 'community'
  const [tab, setTab] = useState(initialTab)
  const [communitySort, setCommunitySort] = useState('trending')
  const [memeCategory, setMemeCategory] = useState('all')
  const [items, setItems] = useState([])
  const [creators, setCreators] = useState([])
  const [apiMemes, setApiMemes] = useState([])
  const [followingIds, setFollowingIds] = useState(() => new Set())
  const [likedIds, setLikedIds] = useState(() => new Set())
  const [loading, setLoading] = useState(true)
  const [memesLoading, setMemesLoading] = useState(false)
  const [memesError, setMemesError] = useState('')
  const [queryText, setQueryText] = useState(() => searchParams.get('q') || '')
  const [busyId, setBusyId] = useState('')
  const [uploadItem, setUploadItem] = useState(null)
  const [showProfileModal, setShowProfileModal] = useState(false)
  const uploadInput = useRef(null)
  const notifyRef = useRef(tool?.notify)
  notifyRef.current = tool?.notify

  useEffect(() => () => { if (uploadItem?.url) URL.revokeObjectURL(uploadItem.url) }, [uploadItem])

  useEffect(() => {
    const paramTab = searchParams.get('tab')
    if (paramTab && VALID_TABS.has(paramTab) && paramTab !== tab) {
      setTab(paramTab)
    }
  }, [searchParams, tab])

  function selectTab(nextTab) {
    setTab(nextTab)
    const next = new URLSearchParams(searchParams)
    next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
  }

  const loadCommunityData = useCallback(async () => {
    if (shareId) return
    setLoading(true)
    try {
      if (tab === 'mine') {
        if (!user) {
          setItems([])
          return
        }
        setItems(await fetchMySharedStickers(user.uid))
      } else {
        const publicStickers = await fetchPublicStickers(60)
        setItems(publicStickers)
        const [dir, fIds] = await Promise.all([
          fetchCreatorDirectory(publicStickers),
          user?.uid ? fetchFollowingIds(user.uid) : Promise.resolve(new Set()),
        ])
        setCreators(dir)
        setFollowingIds(fIds)
      }
    } catch {
      notifyRef.current?.('Could not load community feed.', true)
    } finally {
      setLoading(false)
    }
  }, [shareId, tab, user?.uid])

  useEffect(() => {
    if (authReady || tab === 'community' || tab === 'creators') {
      loadCommunityData()
    }
  }, [authReady, tab, loadCommunityData])

  useEffect(() => {
    if (shareId || tab !== 'memes') return
    const controller = new AbortController()
    setMemesLoading(true)
    setMemesError('')
    fetchPopularMemesApi({ category: memeCategory, q: queryText }, controller.signal)
      .then(list => setApiMemes(list))
      .catch(err => {
        if (err?.name !== 'AbortError') {
          setMemesError(err?.message || 'Popular memes feed is unavailable.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setMemesLoading(false)
      })
    return () => controller.abort()
  }, [shareId, tab, memeCategory, queryText])

  const filteredCommunity = useMemo(() => {
    const q = queryText.trim().toLowerCase()
    let list = items
    if (tab === 'following') {
      list = list.filter(item => followingIds.has(item.ownerId))
    }
    if (q) {
      list = list.filter(item =>
        item.title?.toLowerCase().includes(q) ||
        item.ownerName?.toLowerCase().includes(q) ||
        item.ownerUsername?.toLowerCase().includes(q) ||
        item.tags?.some(tag => tag.toLowerCase().includes(q))
      )
    }
    const sorted = [...list]
    if (communitySort === 'liked') {
      sorted.sort((a, b) => (Number(b.likesCount) || 0) - (Number(a.likesCount) || 0))
    } else if (communitySort === 'downloaded') {
      sorted.sort((a, b) => (Number(b.downloadsCount) || 0) - (Number(a.downloadsCount) || 0))
    } else if (communitySort === 'trending') {
      sorted.sort((a, b) => {
        const sa = (Number(a.likesCount) || 0) * 2 + (Number(a.downloadsCount) || 0)
        const sb = (Number(b.likesCount) || 0) * 2 + (Number(b.downloadsCount) || 0)
        if (sb !== sa) return sb - sa
        return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
      })
    }
    return sorted
  }, [items, tab, followingIds, queryText, communitySort])

  const filteredCreators = useMemo(() => {
    const q = queryText.trim().toLowerCase()
    if (!q) return creators
    return creators.filter(c =>
      c.displayName?.toLowerCase().includes(q) ||
      c.username?.toLowerCase().includes(q) ||
      c.specialty?.toLowerCase().includes(q) ||
      c.bio?.toLowerCase().includes(q)
    )
  }, [creators, queryText])

  if (shareId) {
    return <SharedStickerDetail shareId={shareId} notify={tool?.notify} />
  }

  async function downloadCommunityItem(item) {
    setBusyId(item.id)
    try {
      const source = dataUrlToBlob(item.previewDataUrl)
      const png = source.type === 'image/png' ? source : await convertImage(source, { type: 'image/png' })
      saveFile(png, outputName(item.title, 'png'))
      setItems(prev => prev.map(s => s.id === item.id ? {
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

  async function downloadApiMeme(meme) {
    setBusyId(meme.id)
    try {
      const blob = await fetchMemeImageBlob(meme)
      const png = blob.type === 'image/png' ? blob : await convertImage(blob, { type: 'image/png' })
      saveFile(png, outputName(meme.title, 'png'))
      tool?.notify?.('Meme downloaded as PNG.')
    } catch {
      tool?.notify?.('Could not download meme right now.', true)
    } finally {
      setBusyId('')
    }
  }

  async function openApiMemeInStudio(meme) {
    setBusyId(meme.id)
    try {
      const blob = await fetchMemeImageBlob(meme)
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Could not read meme.'))
        reader.readAsDataURL(blob)
      })
      navigate('/studio', {
        state: {
          sharedSticker: {
            name: outputName(meme.title, 'png'),
            dataUrl,
          },
        },
      })
    } catch {
      tool?.notify?.('Could not open meme in Studio.', true)
    } finally {
      setBusyId('')
    }
  }

  async function shareApiMemeRemix(meme) {
    setBusyId(meme.id)
    try {
      const blob = await fetchMemeImageBlob(meme)
      setUploadItem({
        blob,
        name: outputName(meme.title, 'png'),
        url: URL.createObjectURL(blob),
        ext: 'png',
        type: 'image',
      })
    } catch {
      tool?.notify?.('Could not prepare meme for sharing.', true)
    } finally {
      setBusyId('')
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
      setItems(prev => prev.map(s => s.id === item.id ? {
        ...s,
        likesCount: Math.max(0, (Number(s.likesCount) || 0) + (nowLiked ? 1 : -1)),
      } : s))
    } catch {
      tool?.notify?.('Could not update like.', true)
    }
  }

  async function handleFollow(targetUid, targetName) {
    if (!user) {
      await signInWithGoogle()
      return
    }
    if (!targetUid || targetUid === user.uid) return
    setBusyId('follow_' + targetUid)
    try {
      const currentlyFollowing = followingIds.has(targetUid)
      const nowFollowing = await toggleFollowCreator({
        user,
        myProfile: profile,
        targetCreatorId: targetUid,
        currentlyFollowing,
      })
      setFollowingIds(prev => {
        const next = new Set(prev)
        if (nowFollowing) next.add(targetUid)
        else next.delete(targetUid)
        return next
      })
      setCreators(prev => prev.map(c => c.uid === targetUid ? {
        ...c,
        followersCount: Math.max(0, (Number(c.followersCount) || 0) + (nowFollowing ? 1 : -1)),
      } : c))
      await refreshProfile()
      tool?.notify?.(nowFollowing ? `Following ${targetName || 'creator'}.` : `Unfollowed ${targetName || 'creator'}.`)
    } catch (err) {
      tool?.notify?.(err?.message || 'Could not update follow state.', true)
    } finally {
      setBusyId('')
    }
  }

  function openStickerInStudio(item) {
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

  async function copyItemLink(id) {
    try {
      await navigator.clipboard.writeText(window.location.origin + '/share/' + id)
      tool?.notify?.('Share link copied.')
    } catch {
      tool?.notify?.('Could not copy link.', true)
    }
  }

  async function deleteItem(id) {
    setBusyId(id)
    try {
      await deleteSharedSticker(id)
      setItems(prev => prev.filter(item => item.id !== id))
      tool?.notify?.('Shared sticker deleted.')
    } catch {
      tool?.notify?.('Could not delete sticker.', true)
    } finally {
      setBusyId('')
    }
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

      <div className="shared-header">
        <div>
          <h1>Community &amp; popular memes</h1>
          <p>Browse live popular memes, follow top creators, like or download community drops, and customize your own creator profile.</p>
        </div>
        <div className="pack-actions">
          <button type="button" className="primary" onClick={() => uploadInput.current?.click()}>
            <Upload size={17} /> Upload meme / sticker
          </button>
          {user ? (
            <button type="button" className="secondary" onClick={() => setShowProfileModal(true)}>
              <UserPen size={16} /> {profile?.username ? '@' + profile.username : 'Edit profile'}
            </button>
          ) : (
            <button type="button" className="secondary" disabled={signingIn} onClick={signInWithGoogle}>
              {signingIn ? <><LoaderCircle size={17} className="spin" /> Signing in…</> : 'Sign in with Google'}
            </button>
          )}
          <Link className="secondary" to="/studio">Create in Studio</Link>
        </div>
      </div>

      {user && needsProfileSetup && (
        <div className="profile-setup-banner">
          <div>
            <strong>Finish your creator identity</strong>
            <span>Set a custom display name, @username, profile picture (PFP), and bio so others can follow your drops.</span>
          </div>
          <div className="profile-setup-actions">
            <button type="button" className="primary" onClick={() => setShowProfileModal(true)}>
              <UserPen size={15} /> Customize profile
            </button>
            <button type="button" className="secondary" onClick={dismissProfileSetup}>Later</button>
          </div>
        </div>
      )}

      <div className="shared-controls">
        <div className="shared-tabs" role="tablist" aria-label="Community sections">
          <button type="button" role="tab" aria-selected={tab === 'community'} aria-pressed={tab === 'community'} onClick={() => selectTab('community')}>
            Community gallery
          </button>
          <button type="button" role="tab" aria-selected={tab === 'memes'} aria-pressed={tab === 'memes'} onClick={() => selectTab('memes')}>
            <Flame size={15} /> Popular memes
          </button>
          <button type="button" role="tab" aria-selected={tab === 'creators'} aria-pressed={tab === 'creators'} onClick={() => selectTab('creators')}>
            <Trophy size={15} /> Top creators
          </button>
          <button type="button" role="tab" aria-selected={tab === 'following'} aria-pressed={tab === 'following'} onClick={() => selectTab('following')}>
            <Users size={15} /> Following
          </button>
          <button type="button" role="tab" aria-selected={tab === 'mine'} aria-pressed={tab === 'mine'} onClick={() => selectTab('mine')}>
            My uploads
          </button>
        </div>

        <label className="shared-search">
          <Search size={18} />
          <input
            type="search"
            value={queryText}
            onChange={e => setQueryText(e.target.value)}
            placeholder={
              tab === 'creators'
                ? 'Search creators by name, @username, or role'
                : tab === 'memes'
                  ? 'Search popular memes and templates'
                  : 'Search stickers, @creators, or tags'
            }
            aria-label="Search community"
          />
        </label>
      </div>

      {tab === 'memes' && (
        <>
          <div className="subfilter-bar">
            <div className="shared-tabs" role="group" aria-label="Meme categories">
              {[
                ['all', 'All popular'],
                ['trending', 'Trending'],
                ['templates', 'Classic templates'],
                ['wholesome', 'Wholesome'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={memeCategory === id}
                  onClick={() => setMemeCategory(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="subfilter-note">Powered by Imgflip, Reddit Meme Feed &amp; Memegen</span>
          </div>

          {memesLoading ? (
            <p role="status"><LoaderCircle size={18} className="spin" /> Loading live popular memes…</p>
          ) : memesError ? (
            <div className="shared-empty">
              <h2>Could not load popular memes</h2>
              <p>{memesError}</p>
            </div>
          ) : apiMemes.length === 0 ? (
            <div className="shared-empty">
              <h2>No matching memes</h2>
              <p>Try clearing your search or switching meme categories.</p>
            </div>
          ) : (
            <ul className="shared-grid">
              {apiMemes.map(meme => (
                <li key={meme.id} className="shared-card">
                  <div className="shared-card-media meme-api-media">
                    <img src={meme.previewProxyUrl || meme.proxyUrl} alt={meme.title} loading="lazy" referrerPolicy="no-referrer" />
                  </div>
                  <div className="shared-card-body">
                    <strong className="shared-card-title" dir="auto">{meme.title}</strong>
                    <div className="shared-card-stats">
                      <span>{meme.source}</span>
                      {meme.likes > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{meme.likes.toLocaleString()} upvotes</span>
                        </>
                      )}
                    </div>
                    <div className="shared-card-actions">
                      <button type="button" disabled={busyId === meme.id} onClick={() => downloadApiMeme(meme)} title="Download PNG">
                        <Download size={15} /> PNG
                      </button>
                      <button type="button" disabled={busyId === meme.id} onClick={() => openApiMemeInStudio(meme)} title="Edit in Studio">
                        <Sparkles size={15} /> Studio
                      </button>
                      <button type="button" disabled={busyId === meme.id} onClick={() => shareApiMemeRemix(meme)} title="Share to community">
                        <Share2 size={15} /> Share
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'creators' && (
        loading ? (
          <p role="status"><LoaderCircle size={18} className="spin" /> Loading top creators…</p>
        ) : filteredCreators.length === 0 ? (
          <div className="shared-empty">
            <h2>No creators found</h2>
            <p>Sign in with Google to set up your creator profile and publish your first sticker or meme.</p>
            {!user && (
              <button type="button" className="primary" onClick={signInWithGoogle}>Sign in with Google</button>
            )}
          </div>
        ) : (
          <ul className="leaderboard-grid">
            {filteredCreators.map((c, idx) => {
              const isMe = user?.uid === c.uid
              const isFollowing = followingIds.has(c.uid)
              const profilePath = creatorUrl(c.uid, c.username)
              return (
                <li key={c.uid} className="leaderboard-card">
                  <div className="leaderboard-top">
                    <span className="creator-rank">#{idx + 1}</span>
                    <Link to={profilePath} className="leaderboard-identity">
                      <Avatar name={c.displayName} photo={c.avatarUrl} size={54} />
                      <div>
                        <strong dir="auto">{c.displayName}</strong>
                        <span className="creator-sub">
                          {c.username ? '@' + c.username : 'Creator'}
                          {c.specialty ? ' · ' + c.specialty : ''}
                        </span>
                      </div>
                    </Link>
                    {!isMe && !c.profileOnlyMissing && (
                      <button
                        type="button"
                        className={isFollowing ? 'creator-follow-btn active' : 'creator-follow-btn'}
                        disabled={busyId === 'follow_' + c.uid}
                        onClick={() => handleFollow(c.uid, c.displayName)}
                      >
                        {isFollowing ? <><UserCheck size={14} /> Following</> : <><UserPlus size={14} /> Follow</>}
                      </button>
                    )}
                    {isMe && (
                      <button type="button" className="creator-follow-btn" onClick={() => setShowProfileModal(true)}>
                        <UserPen size={14} /> Edit
                      </button>
                    )}
                  </div>

                  {c.bio && <p className="leaderboard-bio" dir="auto">{c.bio}</p>}

                  <div className="creator-card-stats">
                    <span>{Number(c.followersCount || 0).toLocaleString()} followers</span>
                    <span aria-hidden="true">·</span>
                    <span>{Number(c.stickersCount || 0)} works</span>
                    <span aria-hidden="true">·</span>
                    <span>{Number(c.likesCount || 0).toLocaleString()} likes</span>
                    <span aria-hidden="true">·</span>
                    <span>{Number(c.downloadsCount || 0).toLocaleString()} downloads</span>
                  </div>

                  {c.previews?.length > 0 && (
                    <div className="leaderboard-previews">
                      {c.previews.map(p => (
                        <Link key={p.id} to={'/share/' + p.id} className="leaderboard-thumb" title={p.title}>
                          <img src={p.previewDataUrl} alt={p.title} loading="lazy" />
                        </Link>
                      ))}
                    </div>
                  )}

                  <div className="leaderboard-footer">
                    <Link className="text-link" to={profilePath}>View creator portfolio</Link>
                  </div>
                </li>
              )
            })}
          </ul>
        )
      )}

      {(tab === 'community' || tab === 'following' || tab === 'mine') && (
        <>
          {tab === 'mine' && user && profile && (
            <div className="my-profile-summary">
              <div className="my-profile-left">
                <Avatar name={profile.displayName} photo={profile.avatarUrl} size={62} />
                <div>
                  <strong dir="auto">{profile.displayName}</strong>
                  <span className="creator-sub">@{profile.username} · {profile.specialty || 'Creator'}</span>
                  {profile.bio && <p dir="auto">{profile.bio}</p>}
                </div>
              </div>
              <div className="my-profile-right">
                <div className="creator-card-stats">
                  <span>{Number(profile.followersCount || 0)} followers</span>
                  <span aria-hidden="true">·</span>
                  <span>{Number(profile.followingCount || 0)} following</span>
                  <span aria-hidden="true">·</span>
                  <span>{items.length} uploads</span>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" className="secondary" onClick={() => setShowProfileModal(true)}>
                    <UserPen size={15} /> Edit profile
                  </button>
                  <Link className="secondary" to={creatorUrl(user.uid, profile.username)}>
                    Public profile
                  </Link>
                </div>
              </div>
            </div>
          )}

          {tab === 'community' && (
            <div className="subfilter-bar">
              <div className="shared-tabs" role="group" aria-label="Sort community gallery">
                {[
                  ['trending', 'Trending'],
                  ['newest', 'Newest'],
                  ['liked', 'Most liked'],
                  ['downloaded', 'Most downloaded'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={communitySort === id}
                    onClick={() => setCommunitySort(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {creators.length > 0 && (
                <button type="button" className="text-link" onClick={() => selectTab('creators')}>
                  Top creator: {creators[0].displayName} (#1)
                </button>
              )}
            </div>
          )}

          {(tab === 'mine' || tab === 'following') && !user ? (
            <div className="shared-empty">
              <h2>{tab === 'mine' ? 'Sign in to view your uploads' : 'Sign in to see creators you follow'}</h2>
              <p>Sign in with Google to customize your creator profile, follow artists, and sync your shared stickers.</p>
              <button type="button" className="primary" disabled={signingIn} onClick={signInWithGoogle}>
                {signingIn ? 'Signing in…' : 'Continue with Google'}
              </button>
            </div>
          ) : loading ? (
            <p role="status"><LoaderCircle size={18} className="spin" /> Loading stickers…</p>
          ) : filteredCommunity.length === 0 ? (
            <div className="shared-empty">
              <h2>
                {queryText.trim()
                  ? 'No matching stickers or memes'
                  : tab === 'following'
                    ? 'No drops from followed creators yet'
                    : tab === 'mine'
                      ? 'You have not shared any stickers yet'
                      : 'No community stickers yet'}
              </h2>
              <p>
                {tab === 'following'
                  ? 'Discover and follow meme & sticker artists on the Top Creators leaderboard.'
                  : 'Upload a meme, extract a sticker ZIP, or design one in Sticker Studio to share online.'}
              </p>
              {tab === 'following' ? (
                <button type="button" className="primary" onClick={() => selectTab('creators')}>
                  Browse top creators
                </button>
              ) : (
                <button type="button" className="primary" onClick={() => uploadInput.current?.click()}>
                  <Upload size={16} /> Upload meme / sticker
                </button>
              )}
            </div>
          ) : (
            <ul className="shared-grid">
              {filteredCommunity.map(item => {
                const isMine = user?.uid === item.ownerId
                const isFollowing = followingIds.has(item.ownerId)
                const authorHref = creatorUrl(item.ownerId, item.ownerUsername)
                return (
                  <li key={item.id} className="shared-card">
                    <Link to={'/share/' + item.id} className="shared-card-media">
                      <img src={item.previewDataUrl} alt={item.title} loading="lazy" referrerPolicy="no-referrer" />
                      {tab === 'mine' && (
                        <span className="shared-visibility">
                          {item.visibility === 'public' ? 'Public' : 'Unlisted'}
                        </span>
                      )}
                    </Link>
                    <div className="shared-card-body">
                      <Link to={'/share/' + item.id} className="shared-card-title" dir="auto">{item.title}</Link>
                      <div className="shared-card-meta">
                        <Link to={authorHref} className="shared-author">
                          <Avatar name={item.ownerName} photo={item.ownerPhoto} size={22} />
                          <span dir="auto">{item.ownerUsername ? '@' + item.ownerUsername : item.ownerName}</span>
                        </Link>
                        {!isMine && tab !== 'mine' && (
                          <button
                            type="button"
                            className={isFollowing ? 'mini-follow-btn active' : 'mini-follow-btn'}
                            disabled={busyId === 'follow_' + item.ownerId}
                            onClick={() => handleFollow(item.ownerId, item.ownerName)}
                          >
                            {isFollowing ? 'Following' : 'Follow'}
                          </button>
                        )}
                      </div>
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
                        <button type="button" disabled={busyId === item.id} onClick={() => downloadCommunityItem(item)} title="Download PNG">
                          <Download size={15} /> PNG
                        </button>
                        <button type="button" onClick={() => openStickerInStudio(item)} title="Open in Studio">
                          <Sparkles size={15} /> Studio
                        </button>
                        <button type="button" onClick={() => copyItemLink(item.id)} title="Copy share link" aria-label={'Copy share link for ' + item.title}>
                          <Copy size={15} />
                        </button>
                        {isMine && (
                          <button type="button" className="danger-btn" disabled={busyId === item.id} onClick={() => deleteItem(item.id)} aria-label={'Delete ' + item.title}>
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}

      {uploadItem && (
        <ShareCloudDialog
          item={uploadItem}
          onClose={() => { setUploadItem(null); loadCommunityData() }}
          notify={tool?.notify}
        />
      )}

      {showProfileModal && (
        <ProfileDialog
          onClose={() => { setShowProfileModal(false); loadCommunityData() }}
          notify={tool?.notify}
        />
      )}
    </div>
  )
}
