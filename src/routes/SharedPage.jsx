import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowLeft, ArrowUp, Bookmark, Check, Copy, Download, Flame, Globe, Heart, Link2, LoaderCircle, Lock, Pencil,
  RefreshCw, Search, Share2, SlidersHorizontal, Sparkles, Trash2, TrendingUp, Trophy, Upload,
  UserCheck, UserPen, UserPlus, Users,
} from 'lucide-react'
import Avatar from '../components/community/Avatar'
import ProfileDialog from '../components/dialogs/ProfileDialog'
import ShareCloudDialog from '../components/dialogs/ShareCloudDialog'
import CollectionPicker from '../components/memes/CollectionPicker'
import DualSearchBar from '../components/memes/DualSearchBar'
import MemeCard from '../components/memes/MemeCard'
import MemeSkeletonGrid from '../components/memes/MemeSkeletonGrid'
import MemeUrlFetcher from '../components/memes/MemeUrlFetcher'
import RegionOnboarding from '../components/memes/RegionOnboarding'
import SavedCollectionsTab from '../components/memes/SavedCollectionsTab'
import MysteryMemeCard from '../components/memes/MysteryMemeCard'
import MemeDeck from '../components/memes/MemeDeck'
import GachaModal from '../components/memes/GachaModal'
import StickerPeel from '../components/fx/StickerPeel'
import LoupeLens from '../components/fx/LoupeLens'
import HoloStickerCard from '../components/ui/HoloStickerCard'
import { emit } from '../fx/fxBus'
import { burst } from '../fx/burst'
import { siteName } from '../data/pages'
import { useAuth } from '../firebase/auth'
import { formatPrefsBadge, loadMemePrefs } from '../services/regionMix'
import { loadTasteProfile, recordTasteEvent, serializeTasteWeights, TASTE_DELTAS } from '../services/tasteProfile'
import {
  dataUrlToBlob,
  deleteSharedSticker,
  fetchMySharedStickers,
  fetchPublicStickers,
  fetchSharedSticker,
  fetchStickerLikeState,
  fetchUserLikedIds,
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
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editCaption, setEditCaption] = useState('')
  const [editTags, setEditTags] = useState('')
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
      emit('download:done')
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

  async function handleLike(e) {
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
      if (liked) {
        emit('like:done')
        burst(e?.currentTarget)
      }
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

  function openEdit() {
    if (!sticker) return
    setEditTitle(sticker.title || '')
    setEditCaption(sticker.caption || '')
    setEditTags((sticker.tags || []).join(', '))
    setEditing(true)
  }

  async function saveMetadata(e) {
    e.preventDefault()
    if (!sticker || !isOwner || !editTitle.trim()) return
    setBusy(true)
    try {
      const nextTags = editTags
        .split(',')
        .map(t => t.trim().replace(/^#/, ''))
        .filter(Boolean)
        .slice(0, 5)
      await updateSharedSticker(sticker.id, user, {
        title: editTitle.trim(),
        caption: editCaption.trim(),
        tags: nextTags,
      })
      setSticker(prev => prev ? {
        ...prev,
        title: editTitle.trim(),
        caption: editCaption.trim(),
        tags: nextTags,
      } : prev)
      setEditing(false)
      notify?.('Sticker details updated.')
    } catch (err) {
      notify?.(err?.message || 'Could not update sticker details.', true)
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
        <HoloStickerCard className="shared-detail-stage" maxTilt={6}>
          <LoupeLens src={sticker.previewDataUrl} alt={sticker.title}>
            <StickerPeel src={sticker.previewDataUrl} alt={sticker.title}>
              <img src={sticker.previewDataUrl} alt={sticker.title} referrerPolicy="no-referrer" />
            </StickerPeel>
          </LoupeLens>
        </HoloStickerCard>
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
            {sticker.mimeType !== 'image/png' && (
              <button type="button" className="secondary" disabled={busy} onClick={() => downloadAs('original')}>
                Download WebP
              </button>
            )}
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
              <button type="button" className="secondary" disabled={busy} onClick={openEdit}>
                <Pencil size={16} /> Edit details
              </button>
              <button type="button" className="secondary" disabled={busy} onClick={toggleVisibility}>
                {sticker.visibility === 'public' ? <><Lock size={16} /> Make unlisted</> : <><Globe size={16} /> Make public</>}
              </button>
              <button type="button" className="secondary" style={{ color: 'var(--error)' }} disabled={busy} onClick={removeSticker}>
                <Trash2 size={16} /> Delete
              </button>
            </div>
          )}

          {isOwner && editing && (
            <form className="shared-edit-form" onSubmit={saveMetadata}>
              <label>
                <span>Title</span>
                <input
                  type="text"
                  value={editTitle}
                  maxLength={80}
                  required
                  onChange={e => setEditTitle(e.target.value)}
                />
              </label>
              <label>
                <span>Caption</span>
                <textarea
                  value={editCaption}
                  maxLength={240}
                  rows={2}
                  placeholder="Optional caption"
                  onChange={e => setEditCaption(e.target.value)}
                />
              </label>
              <label>
                <span>Tags (comma separated, up to 5)</span>
                <input
                  type="text"
                  value={editTags}
                  placeholder="funny, reaction, desi"
                  onChange={e => setEditTags(e.target.value)}
                />
              </label>
              <div className="panel-actions" style={{ justifyContent: 'flex-start' }}>
                <button type="submit" className="primary" disabled={busy || !editTitle.trim()}>
                  Save changes
                </button>
                <button type="button" className="secondary" disabled={busy} onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

const VALID_TABS = new Set(['community', 'memes', 'saved', 'creators', 'following', 'mine'])
const MEME_FEED_SNAP_KEY = 'sticker-meme-feed-snap-v1'

function computeColumns(width) {
  if (width >= 1120) return 4
  if (width >= 760) return 3
  if (width >= 480) return 2
  return 2
}

function VirtualizedMemeGrid({
  items,
  busyId,
  likedMemeIds,
  safeMode,
  onLike,
  onDownload,
  onStudio,
  onShare,
  onSave,
  onDismiss,
}) {
  const listRef = useRef(null)
  const [cols, setCols] = useState(4)

  useEffect(() => {
    const el = listRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () => setCols(computeColumns(el.clientWidth || window.innerWidth))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const rows = useMemo(() => {
    const out = []
    for (let i = 0; i < items.length; i += cols) {
      out.push(items.slice(i, i + cols))
    }
    return out
  }, [items, cols])

  const rowVirtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => 390,
    overscan: 3,
    scrollMargin: listRef.current?.offsetTop ?? 0,
  })

  if (items.length <= 100) {
    return (
      <ul className="meme-feed-grid" ref={listRef}>
        {items.map((meme, idx) => (
          <MemeCard
            key={meme._feedKey || meme.id}
            meme={meme}
            index={idx}
            busy={busyId === meme.id}
            liked={likedMemeIds.has(meme.id)}
            safeMode={safeMode}
            onLike={onLike}
            onDownload={onDownload}
            onStudio={onStudio}
            onShare={onShare}
            onSave={onSave}
            onDismiss={onDismiss}
          />
        ))}
      </ul>
    )
  }

  return (
    <div
      ref={listRef}
      style={{
        position: 'relative',
        width: '100%',
        height: `${rowVirtualizer.getTotalSize()}px`,
      }}
    >
      {rowVirtualizer.getVirtualItems().map(vRow => {
        const rowItems = rows[vRow.index] || []
        const baseIdx = vRow.index * cols
        return (
          <ul
            key={vRow.key}
            className="meme-feed-grid"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              margin: 0,
              paddingBottom: 16,
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              transform: `translateY(${vRow.start - rowVirtualizer.options.scrollMargin}px)`,
            }}
          >
            {rowItems.map((meme, offset) => (
              <MemeCard
                key={meme._feedKey || meme.id}
                meme={meme}
                index={baseIdx + offset}
                busy={busyId === meme.id}
                liked={likedMemeIds.has(meme.id)}
                safeMode={safeMode}
                onLike={onLike}
                onDownload={onDownload}
                onStudio={onStudio}
                onShare={onShare}
                onSave={onSave}
                onDismiss={onDismiss}
              />
            ))}
          </ul>
        )
      })}
    </div>
  )
}

export default function SharedPage({ tool, uiLang = 'en', onUiLangChange }) {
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
  const [memeCursor, setMemeCursor] = useState(null)
  const [memeHasMore, setMemeHasMore] = useState(false)
  const [memeLoadingMore, setMemeLoadingMore] = useState(false)
  const [searchMode, setSearchMode] = useState('auto')
  const [detectedMode, setDetectedMode] = useState('name')
  const [memePrefs, setMemePrefs] = useState(() => loadMemePrefs())
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [showUrlModal, setShowUrlModal] = useState(false)
  const [quickUrl, setQuickUrl] = useState('')
  const [fetchInitialUrl, setFetchInitialUrl] = useState('')
  const [hiddenMemeIds, setHiddenMemeIds] = useState(() => new Set(loadTasteProfile().hiddenIds || []))
  const [likedMemeIds, setLikedMemeIds] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('sticker-liked-memes') || '[]')
      return new Set(Array.isArray(raw) ? raw.slice(-500) : [])
    } catch {
      return new Set()
    }
  })
  const [followingIds, setFollowingIds] = useState(() => new Set())
  const [likedIds, setLikedIds] = useState(() => new Set())
  const [loading, setLoading] = useState(true)
  const [memesLoading, setMemesLoading] = useState(false)
  const [memeRefreshing, setMemeRefreshing] = useState(false)
  const [memesError, setMemesError] = useState('')
  const [memeLoadMoreError, setMemeLoadMoreError] = useState(false)
  const [memeRetryTick, setMemeRetryTick] = useState(0)
  const [memeQuery, setMemeQuery] = useState(() => searchParams.get('q') || '')
  const [debouncedMemeQuery, setDebouncedMemeQuery] = useState(() => searchParams.get('q') || '')
  const [communityQuery, setCommunityQuery] = useState('')
  const [showQuickUrlBar, setShowQuickUrlBar] = useState(false)
  const [memeViewMode, setMemeViewMode] = useState('grid')
  const [showGacha, setShowGacha] = useState(false)
  const [showBackTop, setShowBackTop] = useState(false)
  const [savingPayload, setSavingPayload] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [uploadItem, setUploadItem] = useState(null)
  const [showProfileModal, setShowProfileModal] = useState(false)
  const uploadInput = useRef(null)
  const sentinelRef = useRef(null)
  const skeletonTimerRef = useRef(null)
  const seedRef = useRef(new Date().toISOString().slice(0, 10))
  const memesCacheRef = useRef(new Map())
  const forceRefreshRef = useRef(false)
  const restoredScrollRef = useRef(null)
  const latestSnapRef = useRef(null)
  const allSeenIdsRef = useRef(new Set())
  const seenUrlsRef = useRef(new Set())
  const memeByIdRef = useRef(new Map())
  const dwellStartRef = useRef(new Map())
  const dwellRecordedRef = useRef(new Set())
  const communityCacheRef = useRef({ loadedAt: 0, tab: '', uid: '' })
  const hiddenIdsRef = useRef(hiddenMemeIds)
  hiddenIdsRef.current = hiddenMemeIds
  const notifyRef = useRef(tool?.notify)
  notifyRef.current = tool?.notify

  const regionsKey = (memePrefs.regions || []).join(',')
  const langsKey = (memePrefs.languages || []).join(',')

  useEffect(() => () => { if (uploadItem?.url) URL.revokeObjectURL(uploadItem.url) }, [uploadItem])
  useEffect(() => () => { if (skeletonTimerRef.current) clearTimeout(skeletonTimerRef.current) }, [])

  // Track scroll position for floating Back-to-Top pill
  useEffect(() => {
    if (typeof window === 'undefined' || shareId) return
    const onScroll = () => setShowBackTop(window.scrollY > 900)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [shareId])

  // Keep live snapshot ref updated and persist on unmount for Back navigation
  useEffect(() => {
    if (tab !== 'memes' || !apiMemes.length) return
    const cacheKey = `${memeCategory}|${debouncedMemeQuery}|${searchMode}|${regionsKey}|${langsKey}|${memePrefs.includeInternational ? 1 : 0}|${memePrefs.intlRatio}`
    latestSnapRef.current = {
      cacheKey,
      items: apiMemes.slice(0, 120),
      nextCursor: memeCursor,
      hasMore: memeHasMore,
      detectedMode,
      savedAt: Date.now(),
    }
  }, [tab, apiMemes, memeCursor, memeHasMore, detectedMode, memeCategory, debouncedMemeQuery, searchMode, regionsKey, langsKey, memePrefs.includeInternational, memePrefs.intlRatio])

  useEffect(() => () => {
    if (typeof window === 'undefined' || !latestSnapRef.current) return
    try {
      sessionStorage.setItem(MEME_FEED_SNAP_KEY, JSON.stringify({
        ...latestSnapRef.current,
        scrollY: window.scrollY || 0,
      }))
    } catch { /* Quota or private mode */ }
  }, [])

  // Restore scroll position after restoring a cached feed snapshot
  useEffect(() => {
    if (restoredScrollRef.current == null || !apiMemes.length || memesLoading) return
    const y = restoredScrollRef.current
    restoredScrollRef.current = null
    requestAnimationFrame(() => window.scrollTo(0, y))
  }, [apiMemes.length, memesLoading])

  // Debounce meme search input so typing never spams /api/memes
  useEffect(() => {
    const t = setTimeout(() => setDebouncedMemeQuery(memeQuery.trim()), memeQuery.trim() ? 200 : 0)
    return () => clearTimeout(t)
  }, [memeQuery])

  // Sync URL ?q= when user navigates from CommandPalette
  useEffect(() => {
    const paramQ = searchParams.get('q')
    if (paramQ !== null && paramQ !== memeQuery && tab === 'memes') {
      setMemeQuery(paramQ)
      setDebouncedMemeQuery(paramQ.trim())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // Show OTT-style onboarding once on first client visit to Memes tab
  useEffect(() => {
    if (!shareId && tab === 'memes' && !memePrefs.onboardingComplete) {
      setShowOnboarding(true)
    }
  }, [shareId, tab, memePrefs.onboardingComplete])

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

  const loadCommunityData = useCallback(async (force = false) => {
    if (shareId || tab === 'memes' || tab === 'saved') return
    const cache = communityCacheRef.current
    const bucket = tab === 'mine' ? 'mine' : 'public'
    const uid = user?.uid || ''
    if (!force && cache.loadedAt && Date.now() - cache.loadedAt < 60_000 && cache.tab === bucket && cache.uid === uid) {
      return
    }
    setLoading(true)
    try {
      if (tab === 'mine') {
        if (!user) {
          setItems([])
          communityCacheRef.current = { loadedAt: 0, tab: 'mine', uid: '' }
          return
        }
        const myItems = await fetchMySharedStickers(user.uid)
        setItems(myItems)
        setLikedIds(await fetchUserLikedIds(myItems.map(s => s.id), user.uid))
        communityCacheRef.current = { loadedAt: Date.now(), tab: 'mine', uid }
      } else {
        const publicStickers = await fetchPublicStickers(60)
        setItems(publicStickers)
        const [dir, fIds, lIds] = await Promise.all([
          fetchCreatorDirectory(publicStickers),
          user?.uid ? fetchFollowingIds(user.uid) : Promise.resolve(new Set()),
          user?.uid ? fetchUserLikedIds(publicStickers.map(s => s.id), user.uid) : Promise.resolve(new Set()),
        ])
        setCreators(dir)
        setFollowingIds(fIds)
        setLikedIds(lIds)
        communityCacheRef.current = { loadedAt: Date.now(), tab: 'public', uid }
      }
    } catch {
      notifyRef.current?.('Could not load community feed.', true)
    } finally {
      setLoading(false)
    }
  }, [shareId, tab, user?.uid])

  // Only fetch Firestore when the active tab actually displays community/creators/mine
  useEffect(() => {
    if (shareId || tab === 'memes' || tab === 'saved') return
    if (authReady || tab === 'community' || tab === 'creators') {
      loadCommunityData()
    }
  }, [authReady, shareId, tab, loadCommunityData])

  // First page fetch with client cache & zero forced skeleton delay
  useEffect(() => {
    if (shareId || tab !== 'memes') return
    const cacheKey = `${memeCategory}|${debouncedMemeQuery}|${searchMode}|${regionsKey}|${langsKey}|${memePrefs.includeInternational ? 1 : 0}|${memePrefs.intlRatio}`
    const shouldForceRefresh = forceRefreshRef.current
    forceRefreshRef.current = false
    if (!shouldForceRefresh && typeof window !== 'undefined' && !memesCacheRef.current.has(cacheKey)) {
      try {
        const raw = sessionStorage.getItem(MEME_FEED_SNAP_KEY)
        if (raw) {
          const snap = JSON.parse(raw)
          if (snap?.cacheKey === cacheKey && Array.isArray(snap.items) && snap.items.length > 0 && Date.now() - snap.savedAt < 300_000) {
            memesCacheRef.current.set(cacheKey, snap)
            if (snap.scrollY > 120) restoredScrollRef.current = snap.scrollY
          }
          sessionStorage.removeItem(MEME_FEED_SNAP_KEY)
        }
      } catch { /* ignore */ }
    }
    const cached = memesCacheRef.current.get(cacheKey)
    if (cached && !shouldForceRefresh && Date.now() - cached.savedAt < 120_000) {
      clearTimeout(skeletonTimerRef.current)
      setMemesError('')
      const visibleCached = cached.items.filter(m => !hiddenIdsRef.current.has(m.id))
      allSeenIdsRef.current = new Set(visibleCached.map(m => m.id))
      seenUrlsRef.current = new Set(
        visibleCached.map(m => String(m.imageUrl || '').split('?')[0].toLowerCase()).filter(Boolean)
      )
      memeByIdRef.current = new Map(visibleCached.map(m => [m.id, m]))
      setApiMemes(visibleCached.map((m, i) => ({ ...m, _feedKey: `${m.id}_${i}` })))
      setMemeCursor(cached.nextCursor)
      setMemeHasMore(cached.hasMore)
      setDetectedMode(cached.detectedMode)
      setMemesLoading(false)
      setMemeRefreshing(false)
      return
    }

    const controller = new AbortController()
    setMemesError('')
    skeletonTimerRef.current = setTimeout(() => {
      setMemesLoading(true)
    }, 100)

    fetchPopularMemesApi({
      category: memeCategory,
      q: debouncedMemeQuery,
      mode: searchMode,
      limit: 20,
      regions: memePrefs.regions,
      langs: memePrefs.languages,
      includeInternational: memePrefs.includeInternational,
      intlRatio: memePrefs.intlRatio,
      seed: seedRef.current,
      refresh: shouldForceRefresh,
      taste: serializeTasteWeights(loadTasteProfile()),
    }, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return
        clearTimeout(skeletonTimerRef.current)
        memesCacheRef.current.set(cacheKey, {
          items: data.items,
          nextCursor: data.nextCursor,
          hasMore: data.hasMore,
          detectedMode: data.detectedMode,
          savedAt: Date.now(),
        })
        if (memesCacheRef.current.size > 24) {
          const oldest = memesCacheRef.current.keys().next().value
          memesCacheRef.current.delete(oldest)
        }
        const seenUrlBatch = new Set()
        const visible = data.items.filter(m => {
          if (hiddenIdsRef.current.has(m.id)) return false
          const urlKey = String(m.imageUrl || '').split('?')[0].toLowerCase()
          if (urlKey && seenUrlBatch.has(urlKey)) return false
          if (urlKey) seenUrlBatch.add(urlKey)
          return true
        })
        allSeenIdsRef.current = new Set(visible.map(m => m.id))
        seenUrlsRef.current = seenUrlBatch
        memeByIdRef.current = new Map(visible.map(m => [m.id, m]))
        dwellRecordedRef.current.clear()
        dwellStartRef.current.clear()
        setApiMemes(visible.map((m, i) => ({ ...m, _feedKey: `${m.id}_${i}` })))
        setMemeCursor(data.nextCursor)
        setMemeHasMore(data.hasMore)
        setDetectedMode(data.detectedMode)
        setMemesLoading(false)
        setMemeRefreshing(false)
      })
      .catch(err => {
        if (err?.name !== 'AbortError') {
          clearTimeout(skeletonTimerRef.current)
          setMemesLoading(false)
          setMemeRefreshing(false)
          setMemesError(err?.message || 'Popular memes feed is unavailable.')
        }
      })
    return () => {
      controller.abort()
      clearTimeout(skeletonTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    shareId,
    tab,
    memeCategory,
    debouncedMemeQuery,
    searchMode,
    regionsKey,
    langsKey,
    memePrefs.includeInternational,
    memePrefs.intlRatio,
    memeRetryTick,
  ])

  const loadMoreMemes = useCallback(async () => {
    if (!memeHasMore || !memeCursor || memeLoadingMore || memesLoading) return
    setMemeLoadingMore(true)
    setMemeLoadMoreError(false)
    try {
      const excludeIds = debouncedMemeQuery ? [] : [...allSeenIdsRef.current]
      const data = await fetchPopularMemesApi({
        category: memeCategory,
        q: debouncedMemeQuery,
        mode: searchMode,
        cursor: memeCursor,
        limit: 20,
        regions: memePrefs.regions,
        langs: memePrefs.languages,
        includeInternational: memePrefs.includeInternational,
        intlRatio: memePrefs.intlRatio,
        seed: seedRef.current,
        taste: serializeTasteWeights(loadTasteProfile()),
        excludeIds,
      })
      const incoming = data.items.filter(m => !hiddenIdsRef.current.has(m.id))
      for (const m of incoming) {
        memeByIdRef.current.set(m.id, m)
      }
      if (data.recycled) {
        allSeenIdsRef.current = new Set()
        seenUrlsRef.current = new Set()
        notifyRef.current?.('Fresh cycle — you saw every meme in this mix!')
      }
      const toAppend = []
      for (const m of incoming) {
        const urlKey = String(m.imageUrl || '').split('?')[0].toLowerCase()
        if (!data.recycled && (allSeenIdsRef.current.has(m.id) || (urlKey && seenUrlsRef.current.has(urlKey)))) {
          continue
        }
        allSeenIdsRef.current.add(m.id)
        if (urlKey) seenUrlsRef.current.add(urlKey)
        toAppend.push(m)
      }
      if (toAppend.length > 0) {
        setApiMemes(prev => {
          const baseIdx = prev.length
          return [
            ...prev,
            ...toAppend.map((m, i) => ({ ...m, _feedKey: `${m.id}_${baseIdx + i}` })),
          ]
        })
      }
      setMemeCursor(data.nextCursor)
      setMemeHasMore(data.hasMore)
    } catch {
      setMemeLoadMoreError(true)
      notifyRef.current?.('Could not load more memes. Tap retry below.', true)
    } finally {
      setMemeLoadingMore(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    memeHasMore,
    memeCursor,
    memeLoadingMore,
    memesLoading,
    memeCategory,
    debouncedMemeQuery,
    searchMode,
    regionsKey,
    langsKey,
    memePrefs.includeInternational,
    memePrefs.intlRatio,
  ])

  // Endless scroll IntersectionObserver (prefetches well ahead, zero hard cap)
  useEffect(() => {
    if (shareId || tab !== 'memes' || !memeHasMore) return
    const node = sentinelRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) loadMoreMemes()
      },
      { rootMargin: '1200px 0px' }
    )
    obs.observe(node)
    return () => obs.disconnect()
  }, [shareId, tab, memeHasMore, loadMoreMemes])

  // Passive Reels-style dwell/skip taste observer (single shared observer)
  useEffect(() => {
    if (shareId || tab !== 'memes' || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      entries => {
        const now = performance.now()
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-meme-id')
          if (!id || dwellRecordedRef.current.has(id)) continue
          if (entry.isIntersecting) {
            if (!dwellStartRef.current.has(id)) dwellStartRef.current.set(id, now)
          } else {
            const entered = dwellStartRef.current.get(id)
            if (entered === undefined) continue
            dwellStartRef.current.delete(id)
            const elapsed = now - entered
            const meme = memeByIdRef.current.get(id)
            if (!meme?.tags?.length) continue
            if (elapsed >= 2500) {
              dwellRecordedRef.current.add(id)
              recordTasteEvent(meme.tags, TASTE_DELTAS.dwell)
            } else if (elapsed > 150 && elapsed < 700) {
              dwellRecordedRef.current.add(id)
              recordTasteEvent(meme.tags, TASTE_DELTAS.fastSkip)
            }
          }
        }
      },
      { threshold: 0.5 }
    )
    const cards = document.querySelectorAll('.meme-feed-grid .meme-v3-card[data-meme-id]')
    cards.forEach(el => obs.observe(el))
    return () => obs.disconnect()
  }, [shareId, tab, apiMemes.length])

  const filteredCommunity = useMemo(() => {
    const q = communityQuery.trim().toLowerCase()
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
  }, [items, tab, followingIds, communityQuery, communitySort])

  const filteredCreators = useMemo(() => {
    const q = communityQuery.trim().toLowerCase()
    if (!q) return creators
    return creators.filter(c =>
      c.displayName?.toLowerCase().includes(q) ||
      c.username?.toLowerCase().includes(q) ||
      c.specialty?.toLowerCase().includes(q) ||
      c.bio?.toLowerCase().includes(q)
    )
  }, [creators, communityQuery])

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
      recordTasteEvent(meme.tags || [], TASTE_DELTAS.download)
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
      recordTasteEvent(meme.tags || [], TASTE_DELTAS.remix)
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
      recordTasteEvent(meme.tags || [], TASTE_DELTAS.share)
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

  function toggleLikeMeme(meme) {
    setLikedMemeIds(prev => {
      const next = new Set(prev)
      const nowLiked = !next.has(meme.id)
      if (nowLiked) next.add(meme.id)
      else next.delete(meme.id)
      try {
        localStorage.setItem('sticker-liked-memes', JSON.stringify([...next].slice(-500)))
      } catch { /* ignore */ }
      recordTasteEvent(meme.tags || [], nowLiked ? TASTE_DELTAS.like : -TASTE_DELTAS.like * 0.5)
      if (nowLiked) tool?.notify?.('Liked — showing more like this.')
      return next
    })
  }

  function dismissApiMeme(meme) {
    recordTasteEvent(meme.tags || [], TASTE_DELTAS.dismiss, meme.id)
    setHiddenMemeIds(prev => {
      const next = new Set(prev)
      next.add(meme.id)
      return next
    })
    setApiMemes(prev => prev.filter(m => m.id !== meme.id))
    tool?.notify?.('Hidden — we’ll show fewer like this.')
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
          {[
            ['community', 'Community gallery', null],
            ['memes', 'Popular memes', Flame],
            ['saved', 'Saved', Bookmark],
            ['creators', 'Top creators', Trophy],
            ['following', 'Following', Users],
            ['mine', 'My uploads', null],
          ].map(([id, label, Icon]) => {
            const active = tab === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                className={active ? 'has-motion-pill' : undefined}
                aria-selected={active}
                aria-pressed={active}
                onClick={() => selectTab(id)}
              >
                {active && (
                  <motion.span
                    layoutId="shared-tab-pill"
                    className="tab-active-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    aria-hidden="true"
                  />
                )}
                {Icon && <Icon size={15} />} {label}
              </button>
            )
          })}
        </div>

        {tab !== 'memes' && tab !== 'saved' && (
          <label className="shared-search">
            <Search size={18} />
            <input
              type="search"
              value={communityQuery}
              onChange={e => setCommunityQuery(e.target.value)}
              placeholder={
                tab === 'creators'
                  ? 'Search creators by name, @username, or role'
                  : 'Search stickers, @creators, or tags'
              }
              aria-label="Search community"
            />
          </label>
        )}
      </div>

      {tab === 'memes' && (
        <>
          <div className="meme-toolbar-top">
            <button
              type="button"
              className="region-pill-btn"
              onClick={() => setShowOnboarding(true)}
              aria-label="Customize meme regions and languages"
            >
              <span className="region-pill-dot" aria-hidden="true" />
              <span>{formatPrefsBadge(memePrefs)}</span>
              <SlidersHorizontal size={14} />
            </button>

            <div className="toolbar-right-chips">
              <button
                type="button"
                className="chip-toggle-btn"
                disabled={memeRefreshing || memesLoading}
                onClick={() => {
                  memesCacheRef.current.clear()
                  forceRefreshRef.current = true
                  seedRef.current = `${Date.now()}`
                  setMemeRefreshing(true)
                  setMemeRetryTick(t => t + 1)
                }}
                aria-label="Fetch fresh memes"
              >
                <RefreshCw size={14} className={memeRefreshing ? 'spin' : ''} /> {memeRefreshing ? 'Refreshing…' : 'Fresh memes'}
              </button>
              <button
                type="button"
                className="chip-toggle-btn"
                aria-pressed={memeViewMode === 'deck'}
                onClick={() => setMemeViewMode(m => (m === 'grid' ? 'deck' : 'grid'))}
              >
                {memeViewMode === 'deck' ? 'Grid view' : 'Deck mode'}
              </button>
              <button
                type="button"
                className="chip-toggle-btn"
                disabled={!apiMemes.length}
                onClick={() => setShowGacha(true)}
              >
                <Sparkles size={14} /> Surprise me
              </button>
              <button
                type="button"
                className="chip-toggle-btn"
                aria-pressed={showQuickUrlBar}
                onClick={() => setShowQuickUrlBar(prev => !prev)}
              >
                <Link2 size={14} /> Paste meme URL
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {showQuickUrlBar && (
              <motion.form
                key="quick-url-bar"
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="url-fetch-bar"
                onSubmit={e => {
                  e.preventDefault()
                  if (!quickUrl.trim()) return
                  setFetchInitialUrl(quickUrl.trim())
                  setShowUrlModal(true)
                }}
              >
                <input
                  type="url"
                  autoFocus
                  value={quickUrl}
                  onChange={e => setQuickUrl(e.target.value)}
                  placeholder="Paste any meme image, GIF, video, or page URL…"
                  aria-label="Paste meme URL to download or edit"
                />
                <button type="submit" className="primary">
                  <Link2 size={15} /> Fetch URL
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          <DualSearchBar
            value={memeQuery}
            onChange={setMemeQuery}
            mode={searchMode}
            onModeChange={setSearchMode}
            detectedMode={detectedMode}
            onClear={() => { setMemeQuery(''); setDebouncedMemeQuery('') }}
          />

          <div className="trend-pulse-strip" aria-label="Trending searches">
            <span className="trend-pulse-label"><TrendingUp size={14} /> Pulse</span>
            {[
              ['bollywood', 'Bollywood'],
              ['cricket', 'Cricket'],
              ['anime', 'Anime'],
              ['coding', 'Coding'],
              ['cat', 'Cats'],
            ].map(([catOrTerm, label]) => (
              <button
                key={catOrTerm}
                type="button"
                className="trend-pulse-chip"
                onClick={() => {
                  if (['bollywood', 'cricket', 'anime', 'coding'].includes(catOrTerm)) {
                    setMemeCategory(catOrTerm)
                    setMemeQuery('')
                    setDebouncedMemeQuery('')
                  } else {
                    setMemeCategory('all')
                    setMemeQuery(catOrTerm)
                  }
                }}
              >
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="subfilter-bar">
            <div className="shared-tabs" role="group" aria-label="Meme categories">
              {[
                ['all', 'All'],
                ['trending', 'Trending'],
                ['templates', 'Templates'],
                ['bollywood', 'Bollywood'],
                ['cricket', 'Cricket'],
                ['anime', 'Anime'],
                ['coding', 'Coding'],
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
          </div>

          {memesLoading ? (
            <MemeSkeletonGrid count={12} label="Loading personalized meme feed…" />
          ) : memesError ? (
            <div className="shared-empty">
              <h2>Could not load popular memes</h2>
              <p>{memesError}</p>
              <button type="button" className="primary" onClick={() => setMemeRetryTick(t => t + 1)}>
                Retry
              </button>
            </div>
          ) : apiMemes.length === 0 ? (
            <div className="shared-empty">
              <h2>No matching memes</h2>
              <p>Try describing what happens in it, switching to Global, or pasting a meme URL.</p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="secondary" onClick={() => { setMemeCategory('all'); setMemeQuery(''); setDebouncedMemeQuery('') }}>
                  Reset filters
                </button>
                <button type="button" className="secondary" onClick={() => { memesCacheRef.current.clear(); forceRefreshRef.current = true; setMemeRefreshing(true); setMemeRetryTick(t => t + 1) }}>
                  <RefreshCw size={15} /> Fetch fresh
                </button>
                <button type="button" className="primary" onClick={() => { setFetchInitialUrl(''); setShowUrlModal(true) }}>
                  Paste a meme URL
                </button>
              </div>
            </div>
          ) : memeViewMode === 'deck' ? (
            <MemeDeck
              items={apiMemes}
              hasMore={memeHasMore}
              onNeedMore={loadMoreMemes}
              onDownload={downloadApiMeme}
              onStudio={openApiMemeInStudio}
              onSaveToDeck={m => {
                recordTasteEvent(m.tags || [], 1.2)
                setSavingPayload({ meme: m, blob: null })
              }}
            />
          ) : (
            <>
              <MysteryMemeCard
                items={apiMemes}
                onDownload={downloadApiMeme}
                onStudio={openApiMemeInStudio}
              />
              <VirtualizedMemeGrid
                items={apiMemes}
                busyId={busyId}
                likedMemeIds={likedMemeIds}
                safeMode={memePrefs.safeMode}
                onLike={toggleLikeMeme}
                onDownload={downloadApiMeme}
                onStudio={openApiMemeInStudio}
                onShare={shareApiMemeRemix}
                onSave={m => {
                  recordTasteEvent(m.tags || [], 1.2)
                  setSavingPayload({ meme: m, blob: null })
                }}
                onDismiss={dismissApiMeme}
              />

              {memeLoadingMore && (
                <div style={{ marginTop: 16 }}>
                  <MemeSkeletonGrid count={4} label="Loading more memes…" />
                </div>
              )}

              <div ref={sentinelRef} className="feed-sentinel">
                {memeLoadMoreError ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                    <span>Could not load more memes.</span>
                    <button type="button" className="secondary" onClick={loadMoreMemes}>
                      <RefreshCw size={15} /> Retry
                    </button>
                  </div>
                ) : memeHasMore ? (
                  <span style={{ opacity: 0.72 }}>
                    {memeLoadingMore ? 'Finding more memes for you…' : 'Scroll for more memes'}
                  </span>
                ) : apiMemes.length > 0 ? (
                  <span>No more exact search matches.</span>
                ) : null}
              </div>
            </>
          )}
        </>
      )}

      {tab === 'saved' && (
        <SavedCollectionsTab notify={tool?.notify} />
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
              const cardInner = (
                <div className="leaderboard-card">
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
                </div>
              )
              return (
                <li key={c.uid}>
                  {idx < 3 ? (
                    <HoloStickerCard className="leaderboard-card-holo" maxTilt={6}>
                      {cardInner}
                    </HoloStickerCard>
                  ) : cardInner}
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
                {communityQuery.trim()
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
          onClose={() => {
            setUploadItem(null)
            communityCacheRef.current.loadedAt = 0
            if (tab !== 'memes') loadCommunityData(true)
          }}
          notify={tool?.notify}
        />
      )}

      {showProfileModal && (
        <ProfileDialog
          onClose={() => {
            setShowProfileModal(false)
            communityCacheRef.current.loadedAt = 0
            if (tab !== 'memes') loadCommunityData(true)
          }}
          notify={tool?.notify}
        />
      )}

      {showOnboarding && (
        <RegionOnboarding
          initialPrefs={memePrefs}
          uiLang={uiLang}
          onUiLangChange={onUiLangChange}
          onSave={saved => { setMemePrefs(saved); setShowOnboarding(false) }}
          onClose={() => setShowOnboarding(false)}
          notify={tool?.notify}
        />
      )}

      {showUrlModal && (
        <MemeUrlFetcher
          initialUrl={fetchInitialUrl}
          onClose={() => { setShowUrlModal(false); setFetchInitialUrl('') }}
          onSaveToCollection={(m, blob) => {
            setShowUrlModal(false)
            setSavingPayload({ meme: m, blob: blob || null })
          }}
          onShareBlob={blob => {
            setShowUrlModal(false)
            setUploadItem({
              blob,
              name: outputName('fetched-meme', 'png'),
              url: URL.createObjectURL(blob),
              ext: 'png',
              type: 'image',
            })
          }}
          notify={tool?.notify}
        />
      )}

      {savingPayload && (
        <CollectionPicker
          meme={savingPayload.meme}
          blob={savingPayload.blob}
          onClose={() => setSavingPayload(null)}
          notify={tool?.notify}
        />
      )}

      {showGacha && (
        <GachaModal
          items={apiMemes}
          onClose={() => setShowGacha(false)}
          onStudio={openApiMemeInStudio}
          onSave={m => {
            recordTasteEvent(m.tags || [], 1.2)
            setSavingPayload({ meme: m, blob: null })
          }}
        />
      )}

      <AnimatePresence>
        {showBackTop && (
          <motion.button
            type="button"
            className="back-to-top-btn"
            initial={{ opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.94 }}
            transition={{ duration: 0.18 }}
            aria-label="Back to top"
            onClick={() => {
              const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
              window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
            }}
          >
            <ArrowUp size={15} /> Top
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}
