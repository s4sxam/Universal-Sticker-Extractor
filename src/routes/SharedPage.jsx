import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { listSavedMemeIds } from '../db/collections'
import VisitBoundary from '../components/memes/VisitBoundary'
import KlipyPicker from '../components/memes/KlipyPicker'
import GiphyPicker from '../components/memes/GiphyPicker'
import WikimediaPicker from '../components/memes/WikimediaPicker'
import FreesoundPicker from '../components/memes/FreesoundPicker'
import { serverMode, galleryPage } from '../services/feedV3'
import { FeedEnd } from '../components/memes/FeedControls'
import { changeControl, canonical, scopeKey } from '../services/feedVisit'
import { recordEvent } from '../services/feedEvents'
import useMemeFeed from '../hooks/useMemeFeed'
import usePullRefresh from '../hooks/usePullRefresh'
import ClipFeed from '../components/memes/ClipFeed'
import MemeViewer from '../components/memes/MemeViewer'
import {
  ArrowLeft, ArrowUp, Bookmark, Check, Copy, Download, Flame, Globe, Heart, Link2, LoaderCircle, Lock, Pencil, Search,
  RefreshCw, Share2, SlidersHorizontal, Sparkles, Trash2, Trophy, Upload,
  Clapperboard, Images, Grid2x2, Layers, Plus, Palette, Volume2,
  UserCheck, UserPen, UserPlus, Users, X,
} from 'lucide-react'
import Avatar from '../components/community/Avatar'
import BrandLoader from '../components/community/BrandLoader'
import ProfileDialog from '../components/dialogs/ProfileDialog'
import ShareCloudDialog from '../components/dialogs/ShareCloudDialog'
import CollectionPicker from '../components/memes/CollectionPicker'
import DualSearchBar from '../components/memes/DualSearchBar'
import MemeCard from '../components/memes/MemeCard'
import MemeSkeletonGrid from '../components/memes/MemeSkeletonGrid'
import MemeUrlFetcher from '../components/memes/MemeUrlFetcher'
import RegionOnboarding from '../components/memes/RegionOnboarding'
import SavedCollectionsTab from '../components/memes/SavedCollectionsTab'
import SoundFxTab from '../components/memes/SoundFxTab'
import LibraryFilters from '../components/memes/LibraryFilters'
import { LANGUAGES, MOODS, parseLocale } from '../data/library'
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
  toggleFollowCreator,
} from '../services/creatorOps'
import { convertImage } from '../services/imageOps'
import { outputName } from '../services/renameOps'
import { canCopyPng, copyPng } from '../services/shareOps'
import { saveFile } from '../services/sheetOps'
import '../styles/shared.css'
import '../styles/discover.css'
import '../styles/media-library.css'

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
        <BrandLoader compact label="Loading shared sticker…" />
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

const VALID_TABS = new Set(['community', 'memes', 'sfx', 'saved', 'creators', 'following', 'mine'])
function VirtualizedMemeGrid({ items, busyId, likedMemeIds, ...actions }) {
  const listRef = useRef(null)
  const impressions = useRef(new Set())
  const [layout, setLayout] = useState({ columns: 2, top: 0, width: 0 })
  useLayoutEffect(() => {
    const el = listRef.current
    let frame = 0
    const update = () => {
      const width = el.clientWidth
      const columns = width >= 980 ? 4 : width >= 735 ? 3 : width >= 325 ? 2 : 1
      const top = Math.round(el.getBoundingClientRect().top + window.scrollY)
      setLayout(prev => prev.width === width && prev.top === top ? prev : { columns, top, width })
    }
    update()
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
    observer?.observe(el)
    for (const child of el.parentElement.children) {
      if (child === el) break
      observer?.observe(child)
    }
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      observer?.disconnect()
    }
  }, [actions.expanded])
  const { columns, top, width } = layout
  const gap = width < 735 ? 12 : 18
  const cell = (width - gap * (columns - 1)) / columns
  const rowHeight = Math.max(0, cell) + (cell < 210 ? 115 : 132) + gap
  const rows = useWindowVirtualizer({
    count: Math.ceil(items.length / columns),
    estimateSize: () => rowHeight,
    overscan: 3,
    scrollMargin: top,
  })
  useLayoutEffect(() => { rows.measure() }, [rows, rowHeight, columns])

  return (
    <div ref={listRef} className="discover-grid" style={{ height: rows.getTotalSize(), '--feed-gap': gap + 'px', '--body-size': (cell < 210 ? 115 : 132) + 'px' }}>
      {rows.getVirtualItems().map(row => {
        const start = row.index * columns
        return (
          <ul key={row.key} data-index={row.index} className="meme-feed-grid"
            style={{ '--columns': columns, transform: 'translateY(' + (row.start - top) + 'px)' }}>
            {items.slice(start, start + columns).map((meme, offset) => (
              <MemeCard key={meme.id} meme={meme} impressions={impressions.current} index={start + offset}
                busy={busyId === meme.id} liked={likedMemeIds.has(meme.id)} {...actions} />
            ))}
          </ul>
        )
      })}
    </div>
  )
}

export default function SharedPage(props) {
  const {shareId}=useParams()
  if(shareId)return <SharedStickerDetail shareId={shareId} notify={props.tool?.notify}/>
  return <VisitBoundary notify={props.tool?.notify}>{v=><Community key={v.id} {...props}/>}</VisitBoundary>
}
function Community({ tool, uiLang = 'en', onUiLangChange }) {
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

  const tab = VALID_TABS.has(searchParams.get('tab')) ? searchParams.get('tab') : 'memes'
  const [communitySort, setCommunitySort] = useState('trending')
  const rawCategory = searchParams.get('category') || 'all'
  const legacy = ['images','videos'].includes(rawCategory)
  const media = legacy ? rawCategory.slice(0,-1) : (['image','video'].includes(searchParams.get('media')) ? searchParams.get('media') : 'mixed')
  const memeCategory = legacy ? 'all' : rawCategory
  const langParam = searchParams.get('language') || searchParams.get('lang')
  const language = ['in','global'].includes(langParam) ? langParam : parseLocale(langParam, LANGUAGES)
  const mood = parseLocale(searchParams.get('mood'), MOODS)
  function filterLibrary(field, value) {
    const next = new URLSearchParams(searchParams)
    if (legacy) {
      next.set('media', media)
      next.delete('category')
    }
    if (field === 'clear') {
      for (const key of ['language','lang','mood','category','q']) next.delete(key)
      setMemeQuery('')
      setDebouncedMemeQuery('')
    } else {
      if (field === 'language') {
        next.delete('lang')
        next.delete('category')
      }
      if (!value || value === 'all') next.delete(field)
      else next.set(field,value)
    }
    setSearchParams(next, { replace: true })
  }
  const [items, setItems] = useState([])
  const [creators, setCreators] = useState([])
  const [viewer, setViewer] = useState(null)
  const [communityError, setCommunityError] = useState(false)
  const [searchMode, setSearchMode] = useState('auto')
  const [memePrefs, setMemePrefs] = useState(() => loadMemePrefs())
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [showUrlModal, setShowUrlModal] = useState(false)
  const [quickUrl, setQuickUrl] = useState('')
  const [fetchInitialUrl, setFetchInitialUrl] = useState('')
  const [likedMemeIds, setLikedMemeIds] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(scopeKey('sticker-liked-memes')) || '[]')
      return new Set(Array.isArray(raw) ? raw.slice(-500) : [])
    } catch {
      return new Set()
    }
  })
  const [followingIds, setFollowingIds] = useState(() => new Set())
  const [likedIds, setLikedIds] = useState(() => new Set())
  const [loading, setLoading] = useState(true)
  const [memeQuery, setMemeQuery] = useState(() => searchParams.get('q') || '')
  const [debouncedMemeQuery, setDebouncedMemeQuery] = useState(() => searchParams.get('q') || '')
  const [communityQuery, setCommunityQuery] = useState('')
  const [showQuickUrlBar, setShowQuickUrlBar] = useState(false)
  const [memeViewMode, setMemeViewMode] = useState('grid')
  const [moreClipFilters, setMoreClipFilters] = useState(false)
  const [savedClipIds, setSavedClipIds] = useState(() => new Set())
  const clipsMode = tab === 'memes' && media === 'video'
  useEffect(() => {
    if (!clipsMode) return
    let cancelled = false
    listSavedMemeIds().then(ids => {
      if (!cancelled) setSavedClipIds(ids)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [clipsMode])
  const [showGacha, setShowGacha] = useState(false)
  const [showBackTop, setShowBackTop] = useState(false)
  const [savingPayload, setSavingPayload] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [uploadItem, setUploadItem] = useState(null)
  const [showProfileModal, setShowProfileModal] = useState(false)
  const uploadInput = useRef(null)
  const sentinelRef = useRef(null)
  const communityRequest = useRef(0)
  const communityCacheRef = useRef({ loadedAt: 0, tab: '', uid: '' })
  const [showTools, setShowTools] = useState(false)

  const {
    items: apiMemes, end:feedEnd, refresh: refreshMemes, loadMore: loadMoreMemes, hasMore: memeHasMore,
    status: feedStatus, error: memesError, detectedMode, counts: memeCounts, moodCounts: memeMoods, margin: feedMargin, offline: feedOffline, total: feedTotal, feedId,
  } = useMemeFeed({
    active: !shareId && tab === 'memes', category: memeCategory, query: debouncedMemeQuery,
    media, language, mood, mode: searchMode, prefs: memePrefs, notify: tool?.notify,
  })
  const memesLoading = feedStatus === 'loading'
  const memeRefreshing = feedStatus === 'refresh'
  const memeLoadingMore = feedStatus === 'more'
  const memeLoadMoreError = feedStatus === 'retry'

  useEffect(() => () => { if (uploadItem?.url) URL.revokeObjectURL(uploadItem.url) }, [uploadItem])

  // Track scroll position for floating Back-to-Top pill
  useEffect(() => {
    if (typeof window === 'undefined' || shareId) return
    const onScroll = () => setShowBackTop(window.scrollY > 900)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [shareId])

  // Debounce meme search input so typing never spams /api/memes
  useEffect(() => {
    const t = setTimeout(() => setDebouncedMemeQuery(memeQuery.trim()), memeQuery.trim() ? 200 : 0)
    return () => clearTimeout(t)
  }, [memeQuery])

  const routeQuery = searchParams.get('q') || ''
  useEffect(() => {
    setMemeQuery(routeQuery)
    setDebouncedMemeQuery(routeQuery.trim())
  }, [routeQuery])

  function selectTab(nextTab) {
    const next = new URLSearchParams(searchParams)
    const visual = ['memes','image','video'].includes(nextTab)
    next.set('tab', visual ? 'memes' : nextTab)
    if (visual) {
      if (nextTab === 'memes') next.delete('media')
      else next.set('media',nextTab)
    }
    if (nextTab === 'sfx') next.delete('media')
    next.delete('category')
    next.delete('q')
    setMemeQuery('')
    setDebouncedMemeQuery('')
    setViewer(null)
    setMoreClipFilters(false)
    setMemeViewMode('grid')
    setSearchParams(next, { replace: true })
    window.scrollTo({ top:0, behavior:'instant' })
  }

  const sharedGallery=serverMode && (tab==='community'||tab==='following')
  const [gallery,setGallery]=useState(null)
  const [paging,setPaging]=useState(false)
  const galleryAbort=useRef(null)
  const search=sharedGallery?communityQuery.trim().slice(0,120):''
  const sort=sharedGallery&&tab==='community'?communitySort:'newest'
  const loadCommunityData = useCallback(async (force = false) => {
    if (shareId || tab === 'memes' || tab === 'sfx' || tab === 'saved') return
    const cache = communityCacheRef.current
    const bucket = sharedGallery?JSON.stringify([tab,sort,search]):tab
    const uid = user?.uid || ''
    if (!force && cache.loadedAt && Date.now() - cache.loadedAt < 60_000 && cache.tab === bucket && cache.uid === uid) {
      setLoading(false)
      setCommunityError(false)
      return
    }
    const request = ++communityRequest.current
    galleryAbort.current?.abort()
    const controller=galleryAbort.current=new AbortController()
    setPaging(false)
    setGallery(null)
    setLoading(true)
    setCommunityError(false)
    if (cache.tab !== bucket || cache.uid !== uid) {
      cache.loadedAt = 0
      setItems([])
      setLikedIds(new Set())
      setFollowingIds(new Set())
    }
    try {
      if (tab === 'mine') {
        if (!user) {
          setItems([])
          communityCacheRef.current = { loadedAt: 0, tab: 'mine', uid: '' }
          return
        }
        const myItems = await fetchMySharedStickers(user.uid)
        const likes = await fetchUserLikedIds(myItems.map(s => s.id), user.uid)
        if (communityRequest.current !== request) return
        setItems(myItems)
        setLikedIds(likes)
        communityCacheRef.current = { loadedAt: Date.now(), tab: 'mine', uid }
      } else {
        if(tab==='following'&&!uid){setItems([]);return}
        const followFilter=tab==='following'&&!sharedGallery?await fetchFollowingIds(uid):null
        const page=sharedGallery?await galleryPage(tab,sort,search,null,controller.signal):null
        const publicStickers=page?page.items:await fetchPublicStickers(60,followFilter?[...followFilter]:undefined)
        if (communityRequest.current !== request) return
        setGallery(page)
        setItems(publicStickers)
        const [dir, fIds, lIds] = await Promise.all([
          tab==='creators'?fetchCreatorDirectory(publicStickers):[],
          followFilter||(user?.uid ? fetchFollowingIds(user.uid) : Promise.resolve(new Set())),
          user?.uid ? fetchUserLikedIds(publicStickers.map(s => s.id), user.uid) : Promise.resolve(new Set()),
        ])
        if (communityRequest.current !== request) return
        setCreators(dir)
        setFollowingIds(fIds)
        setLikedIds(lIds)
        communityCacheRef.current = { loadedAt: Date.now(), tab: bucket, uid }
      }
    } catch {
      if (request === communityRequest.current) setCommunityError(true)
    } finally {
      if (request === communityRequest.current) setLoading(false)
    }
  }, [shareId, tab, user?.uid,sharedGallery,sort,search])

  async function moreGallery(){
    if(paging||!gallery?.nextCursor||!sharedGallery)return
    const request=++communityRequest.current
    const controller=galleryAbort.current=new AbortController()
    setPaging(true)
    try{
      const page=await galleryPage(tab,sort,search,gallery,controller.signal)
      const added=page.items.slice(gallery.items.length)
      const ids=user?.uid?await fetchUserLikedIds(added.map(x=>x.id),user.uid):new Set()
      if(request!==communityRequest.current)return
      setGallery(page)
      setItems(old=>old.concat(added))
      setLikedIds(prev=>new Set([...prev,...ids]))
    }catch(error){
      if(request===communityRequest.current)tool?.notify?.(error.status===410?'Refresh the gallery to continue.':'Could not load more posts. Try again.',true)
    }finally{if(request===communityRequest.current)setPaging(false)}
  }

  useEffect(() => {
    if (shareId || tab === 'memes' || tab === 'sfx' || tab === 'saved') return
    if(!authReady && !['community','creators'].includes(tab))return
    const timer=setTimeout(()=>loadCommunityData(),search?220:0)
    return () => {clearTimeout(timer);communityRequest.current++;galleryAbort.current?.abort()}
  }, [authReady, shareId, tab, loadCommunityData,search])

  const refreshing = tab === 'memes' ? memeRefreshing || memesLoading : loading
  const refresh = tab === 'memes' ? refreshMemes : () => loadCommunityData(true)
  const canRefresh = !shareId && tab !== 'saved' && tab !== 'sfx' && (user || !['mine', 'following'].includes(tab))
  const pull = usePullRefresh(Boolean(canRefresh && !refreshing && !viewer), refresh)

  useEffect(() => {
    const node = sentinelRef.current
    if (viewer || !node || !memeHasMore || feedStatus !== 'ready' || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting) loadMoreMemes()
    }, { rootMargin: feedMargin+'px 0px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [tab, shareId, viewer, memeViewMode, feedStatus, memeHasMore, loadMoreMemes, apiMemes.length, feedMargin])

  const filteredCommunity = useMemo(() => {
    const q = communityQuery.trim().toLowerCase()
    let list = items
    if (tab === 'following') {
      list = list.filter(item => followingIds.has(item.ownerId))
    }
    if(sharedGallery)return list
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
  }, [items, tab, followingIds, communityQuery, communitySort,sharedGallery])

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

  function openMeme(meme) {
    setViewer(meme.id)
    if(!meme.videoUrl)recordEvent(meme,'open')
  }

  async function downloadApiMeme(meme) {
    if(!meme.permissions?.download || !meme.downloadUrl)return
    setBusyId(meme.id)
    try {
      const response=await fetch(meme.downloadUrl)
      if(!response.ok)throw Error()
      const blob=await response.blob()
      if(!blob.size||!/^video\/mp4|^image\/png/.test(blob.type))throw Error()
      saveFile(blob,outputName(meme.title,meme.videoUrl?'mp4':'png'))
      recordEvent(meme,'download')
      tool?.notify?.('Download prepared.')
    } catch {
      tool?.notify?.('Could not download meme right now.', true)
    } finally {
      setBusyId('')
    }
  }

  async function openApiMemeInStudio(meme) {
    if (meme.videoUrl) return openMeme(meme)
    if (!meme.permissions?.remix)return
    setBusyId(meme.id)
    try {
      const blob = await fetchMemeImageBlob({...meme,proxyUrl:meme.imageUrl.replace('action=preview','action=remix'),previewProxyUrl:null})
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Could not read meme.'))
        reader.readAsDataURL(blob)
      })
      navigate('/studio', {
        state: {
          sharedSticker: {
            name: outputName(meme.title, 'png'), feedSource:meme,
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

  async function shareMeme(meme) {
    if(!meme.permissions?.shareLink)return
    const onShared = action => recordEvent(meme,action==='copy'?'copy':'share')
    const source = meme.postUrl || meme.videoUrl || meme.imageUrl
    const sourceUrl = source && new URL(source, window.location.href).href
    if ((!meme.permissions.download || meme.sourceOnly) && sourceUrl) {
      try {
        if (navigator.share) await navigator.share({ title:meme.title, url:sourceUrl })
        else {
          await navigator.clipboard.writeText(sourceUrl)
          tool?.notify?.('Clip link copied.')
        }
        onShared(navigator.share?'share':'copy')
      } catch (error) {
        if (error.name !== 'AbortError') tool?.notify?.('Unable to share the link.', true)
      }
      return
    }
    setBusyId(meme.id)
    try {
      let blob
      if (meme.videoUrl) {
        if (!meme.videoUrl.startsWith('/')) {
          setUploadItem({ name: meme.title, url: meme.videoUrl, sourceUrl, type: 'video', onShared })
          return
        }
        const response = await fetch(meme.videoUrl)
        if (!response.ok) throw new Error()
        blob = await response.blob()
      } else {
        blob = await fetchMemeImageBlob(meme)
      }
      const ext = blob.type.split('/')[1] || 'png'
      setUploadItem({
        blob, name: outputName(meme.title, ext), url: URL.createObjectURL(blob),
        ext, type: meme.videoUrl ? 'video' : 'image', sourceUrl, onShared,
      })
    } catch {
      if (sourceUrl) setUploadItem({ name: meme.title, url: meme.videoUrl || meme.imageUrl || meme.previewProxyUrl, sourceUrl, onShared, type: meme.videoUrl ? 'video' : 'image' })
      else tool?.notify?.('Could not prepare meme for sharing.', true)
    } finally {
      setBusyId('')
    }
  }

  function toggleLikeMeme(meme) {
    const next = new Set(likedMemeIds)
    const nowLiked = !next.has(meme.id)
    if (nowLiked) next.add(meme.id)
    else next.delete(meme.id)
    setLikedMemeIds(next)
    try { localStorage.setItem(scopeKey('sticker-liked-memes'), JSON.stringify([...next].slice(-500))) } catch { /* Optional */ }
    recordEvent(meme,nowLiked?'like':'unlike')
  }

  function dismissApiMeme(meme) {
    recordEvent(meme,'dismiss')
    changeControl('hidden',canonical(meme))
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
      communityCacheRef.current.loadedAt=0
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

  const pageHeader = (
    <div className="shared-header">
        <h1>{clipsMode?'Clips':'Community'}</h1>
        <div className="discover-actions">
          {canRefresh && (
            <button type="button" className="feed-refresh" onClick={refresh} disabled={refreshing} aria-label="Refresh feed">
              <RefreshCw size={18} className={refreshing ? 'spin' : ''} /><span>{refreshing ? 'Refreshing' : 'Refresh'}</span>
            </button>
          )}
          {user && (
            <button type="button" className="profile-action" aria-label="Edit profile" onClick={() => setShowProfileModal(true)}>
              <UserPen size={18} /><span>{profile?.username ? '@' + profile.username : 'Edit profile'}</span>
            </button>
          )}
          <button type="button" className="primary" onClick={() => uploadInput.current?.click()}>
            <Plus size={19} /> Upload
          </button>
        </div>
      </div>
  )

  return (
    <div className="shared-page wide discover" data-tab={tab} data-clips={clipsMode?'true':undefined}>
      {pull > 0 && <div className="pull-feedback" role="status" style={{ height: pull }}>
        <RefreshCw size={18} style={{ transform: 'rotate(' + pull * 3 + 'deg)' }} />
        {pull >= 65 ? 'Release to refresh' : 'Pull to refresh'}
      </div>}
      <input
        ref={uploadInput}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml"
        aria-label="Upload meme or sticker to share"
        onChange={pickUpload}
      />

      {!clipsMode && pageHeader}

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
            ['memes', 'For you', Flame],
            ['image', 'Images', Images],
            ['video', 'Clips', Clapperboard],
            ['sfx', 'Sound FX', Volume2],
            ['community', 'Gallery', Images],
            ['saved', 'Saved', Bookmark],
            ['creators', 'Creators', Trophy],
            ['following', 'Following', Users],
            ['mine', 'My uploads', Upload],
          ].map(([id, label, Icon]) => {
            const active = (tab === 'memes' && media !== 'mixed' ? media : tab) === id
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

        {tab !== 'memes' && tab !== 'sfx' && tab !== 'saved' && (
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
        <div className={clipsMode?'clip-workspace':'library-workspace'}>
          <div className={clipsMode?'clip-tools'+(moreClipFilters?' expanded':''):'library-tools'}>
          {clipsMode && pageHeader}
          {clipsMode && <button type="button" className={'clip-search-toggle'+(memeQuery || memeCategory!=='all'?' active':'')}
            aria-label={moreClipFilters?'Hide clip search and filters':'Search and filter clips'}
            aria-expanded={moreClipFilters} onClick={()=>setMoreClipFilters(v=>!v)}>
            {moreClipFilters ? <X size={18}/> : <Search size={18}/>}
          </button>}
          <div className="discover-toolbar">
            <DualSearchBar value={memeQuery} onChange={setMemeQuery}
              mode={searchMode} onModeChange={setSearchMode} detectedMode={detectedMode}
              onClear={() => { setMemeQuery(''); setDebouncedMemeQuery('') }} />
            <button className="filter-action" type="button" onClick={() => setShowOnboarding(true)}
              title={formatPrefsBadge(memePrefs)} aria-label="Customize regions, languages and topics">
              <SlidersHorizontal size={17} /><span>Preferences</span>
            </button>
            <button type="button" className="filter-action" aria-expanded={showTools}
              onClick={() => setShowTools(prev => !prev)} aria-label="Meme tools">
              <Layers size={17} /><span>Tools</span>
            </button>
          </div>
          {showTools && (
            <div className="discover-tools">
              {import.meta.env.VITE_KLIPY_APP_KEY&&<KlipyPicker/>}
              <GiphyPicker/>
              <WikimediaPicker defaultType={clipsMode ? 'video' : 'image'}/>
              <FreesoundPicker/>
              <button type="button" aria-pressed={memeViewMode === 'deck'}
                onClick={() => setMemeViewMode(m => m === 'grid' ? 'deck' : 'grid')}>
                <Grid2x2 size={16} /> {memeViewMode === 'deck' ? (clipsMode?'Clips view':'Grid view') : 'Deck mode'}
              </button>
              <button type="button" disabled={!apiMemes.length} onClick={() => setShowGacha(true)}>
                <Sparkles size={16} /> Surprise me
              </button>
              <button type="button" aria-pressed={showQuickUrlBar} onClick={() => setShowQuickUrlBar(prev => !prev)}>
                <Link2 size={16} /> Paste meme URL
              </button>
              <Link to="/studio"><Palette size={16} /> Create in Studio</Link>
            </div>
          )}

          <AnimatePresence initial={false}>
            {showTools && showQuickUrlBar && (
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

          <LibraryFilters language={language} mood={mood} onFilter={filterLibrary}
            category={memeCategory} onCategory={value=>filterLibrary('category',value)}
            counts={memeCounts} moodCounts={memeMoods} topics={[
              ['trending','Trending'], ['templates','Templates'], ['reactions','Reactions'],
              ['gaming','Gaming'], ['animals','Animals'], ['bollywood','Bollywood'],
              ['exam','Exams'], ['friends','Friends'], ['cricket','Cricket'], ['anime','Anime'], ['coding','Coding'], ['wholesome','Wholesome'],
            ]} />

          </div>
          {feedOffline && <p className="feed-offline" role="status">Offline · Showing the last available results. <button onClick={refreshMemes} type="button">Retry</button></p>}
          {memesLoading ? (
            clipsMode ? (
              <div className="clip-loading" role="status" aria-label="Loading clips">
                <BrandLoader compact label="Loading clips…" />
              </div>
            ) : <MemeSkeletonGrid count={12} label="Loading personalized meme feed…" />
          ) : memesError ? (
            <div className="shared-empty">
              <h2>Could not load popular memes</h2>
              <p>{memesError}</p>
              <button type="button" className="primary" onClick={refreshMemes}>
                Retry
              </button>
            </div>
          ) : apiMemes.length === 0 && (feedEnd?.caughtUp||feedEnd?.paused) ? null : apiMemes.length === 0 ? (
            <div className="shared-empty">
              <h2>No matching memes</h2>
              <p>Try describing what happens in it, switching to Global, or pasting a meme URL.</p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="secondary" onClick={() => { filterLibrary('clear') }}>
                  Reset filters
                </button>
                <button type="button" className="secondary" onClick={refreshMemes}>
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
              hasMore={memeHasMore && !memeLoadMoreError}
              onOpen={openMeme}
              onNeedMore={loadMoreMemes}
              onDownload={downloadApiMeme}
              onStudio={openApiMemeInStudio}
              onSaveToDeck={m => {
                setSavingPayload({ meme: m, blob: null })
              }}
            />
          ) : clipsMode ? (
            <ClipFeed key={feedId} anchor={feedId} items={apiMemes} status={feedStatus} total={feedTotal} hasMore={memeHasMore}
              onMore={loadMoreMemes} onRefresh={refreshMemes} onOpen={openMeme} likedIds={likedMemeIds} savedIds={savedClipIds} busyId={busyId}
              safeMode={memePrefs.safeMode} onLike={toggleLikeMeme} onDismiss={dismissApiMeme}
              onDownload={downloadApiMeme} onShare={shareMeme} onSave={meme=>setSavingPayload({meme,blob:null})}
              blocked={Boolean(viewer||showOnboarding||showUrlModal||uploadItem||savingPayload||showGacha||showProfileModal)} />
          ) : (
            <>
              {showTools && apiMemes.some(item=>!item.videoUrl) && <MysteryMemeCard
                onOpen={openMeme}
                items={apiMemes.filter(m => !m.videoUrl)}
                onDownload={downloadApiMeme}
                onStudio={openApiMemeInStudio}
              />}
              <VirtualizedMemeGrid
                expanded={showTools + '-' + showQuickUrlBar}
                onOpen={openMeme}
                items={apiMemes}
                busyId={busyId}
                likedMemeIds={likedMemeIds}
                safeMode={memePrefs.safeMode}
                onLike={toggleLikeMeme}
                onDownload={downloadApiMeme}
                onStudio={openApiMemeInStudio}
                onShare={shareMeme}
                onSave={m => {
                  setSavingPayload({ meme: m, blob: null })
                }}
                onDismiss={dismissApiMeme}
              />

              <div ref={sentinelRef} className="feed-sentinel">
                {memeLoadMoreError ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                    <span>Could not load more memes.</span>
                    <button type="button" className="secondary" onClick={loadMoreMemes}>
                      <RefreshCw size={15} /> Retry
                    </button>
                  </div>
                ) : memeHasMore ? (
                  <button className="text-link" type="button" onClick={loadMoreMemes} disabled={memeLoadingMore}>
                    {memeLoadingMore ? 'Loading more…' : 'Load more'}
                  </button>
                ) : apiMemes.length > 0 ? (
                  <button type="button" className="secondary" disabled={refreshing}
                    onClick={() => { window.scrollTo(0, 0); refreshMemes() }}>
                    <RefreshCw size={16} /> Refresh feed
                  </button>
                ) : null}
              </div>
            </>
          )}
          <FeedEnd state={feedEnd} onClear={()=>filterLibrary('clear')}/>
        </div>
      )}

      {tab === 'sfx' && (
        <SoundFxTab routeQuery={routeQuery} prefs={memePrefs} notify={tool?.notify} onOpenPrefs={() => setShowOnboarding(true)}
          language={language} mood={mood} onFilter={filterLibrary}
          category={memeCategory} onCategory={value=>filterLibrary('category',value)} />
      )}

      {tab === 'saved' && (
        <SavedCollectionsTab notify={tool?.notify} />
      )}

      {communityError && !['memes', 'sfx', 'saved'].includes(tab) && (
        <div className="shared-empty" role="alert">
          <h2>Couldn’t load community posts</h2>
          <button type="button" className="secondary" onClick={refresh}>Try again</button>
          <button type="button" className="text-link" onClick={() => selectTab('memes')}>Explore memes</button>
        </div>
      )}
      {tab === 'creators' && !communityError && (
        loading ? (
          <BrandLoader compact label="Loading top creators…" />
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

      {!communityError && (tab === 'community' || tab === 'following' || tab === 'mine') && (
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
            <BrandLoader compact label="Loading stickers…" />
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

      {sharedGallery&&!loading&&!communityError&&gallery?.nextCursor&&(
        <div className="feed-end"><button type="button" className="secondary" disabled={paging} onClick={moreGallery}>
          {paging?'Loading…':'Load more stickers'}
        </button></div>
      )}
      {viewer && (
        <MemeViewer items={apiMemes} initialId={viewer}
          onNeedMore={memeHasMore && !memeLoadMoreError ? loadMoreMemes : undefined} onClose={() => setViewer(null)}
          safeMode={memePrefs.safeMode} onDownload={downloadApiMeme} onStudio={openApiMemeInStudio}
          onShare={shareMeme} />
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
          onReset={()=>setShowOnboarding(false)}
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
              name: outputName('fetched-meme', blob.type.split('/')[1]),
              url: URL.createObjectURL(blob),
              ext: blob.type.split('/')[1],
              type: blob.type.startsWith('video/') ? 'video' : 'image',
            })
          }}
          notify={tool?.notify}
        />
      )}

      {savingPayload && (
        <CollectionPicker
          onSaved={id=>setSavedClipIds(prev=>new Set(prev).add(id))}
          meme={savingPayload.meme}
          blob={savingPayload.blob}
          onClose={() => setSavingPayload(null)}
          notify={tool?.notify}
        />
      )}

      {showGacha && (
        <GachaModal
          onOpen={meme => { setShowGacha(false); openMeme(meme) }}
          items={apiMemes}
          onClose={() => setShowGacha(false)}
          onStudio={openApiMemeInStudio}
          onSave={m => {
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
