import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { getPost, listPosts, publishPost, resultOf, setRelation, supabase } from './supabase.js'
import { ensureCreatorProfile } from './creatorOps.js'
import { db } from '../firebase/config.js'
import { handleFirestoreError, OperationType } from '../firebase/errors.js'
import { canEncodeWebp, compressToLimit, convertImage, withFrame } from './imageOps.js'

export const BLUEPRINT_LIMITS = Object.freeze({
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  OWNER_NAME_MAX: 80,
  OWNER_USERNAME_MAX: 24,
  OWNER_PHOTO_MAX: 85000,
  TITLE_MIN: 1,
  TITLE_MAX: 80,
  CAPTION_MAX: 240,
  FORMAT_MAX: 24,
  WIDTH_MIN: 1,
  WIDTH_MAX: 4096,
  HEIGHT_MIN: 1,
  HEIGHT_MAX: 4096,
  PREVIEW_MAX_CHARS: 160000,
  PREVIEW_PATTERN: /^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/,
  TAGS_MAX_COUNT: 5,
  TAG_MAX_LENGTH: 24,
  VISIBILITIES: ['public', 'unlisted'],
  MIME_TYPES: ['image/webp', 'image/png'],
})

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Couldn’t encode sticker preview.'))
    reader.readAsDataURL(blob)
  })
}

export function dataUrlToBlob(dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/(?:webp|png));base64,([A-Za-z0-9+/=]+)$/)
  if (!match) throw new Error('Invalid shared sticker image format.')
  const [, mimeType, base64] = match
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mimeType })
}

export function sanitizeTags(raw) {
  const list = Array.isArray(raw)
    ? raw
    : String(raw || '')
        .split(',')
        .map(s => s.trim())
  const seen = new Set()
  const out = []
  for (const item of list) {
    const clean = String(item || '').trim().slice(0, BLUEPRINT_LIMITS.TAG_MAX_LENGTH)
    if (!clean || seen.has(clean.toLowerCase())) continue
    seen.add(clean.toLowerCase())
    out.push(clean)
    if (out.length >= BLUEPRINT_LIMITS.TAGS_MAX_COUNT) break
  }
  return out
}

export function generateShareId() {
  const raw = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '')
    : Math.random().toString(36).slice(2) + Date.now().toString(36)
  return ('stk_' + raw.slice(0, 18)).slice(0, BLUEPRINT_LIMITS.ID_MAX)
}

export async function prepareSharePreview(blob, signal) {
  const webp = canEncodeWebp()
  const targetType = webp ? 'image/webp' : 'image/png'
  const sides = webp ? [512, 384, 256, 192] : [320, 256, 192, 128]
  const maxBytes = 112 * 1024

  let encoded = null
  let dataUrl = ''

  for (const maxSide of sides) {
    signal?.throwIfAborted()
    try {
      const candidate = webp
        ? await compressToLimit(blob, { type: targetType, maxSide, maxBytes, signal })
        : await convertImage(blob, { type: targetType, maxSize: maxSide, signal })
      const url = await blobToDataUrl(candidate)
      if (url.length <= BLUEPRINT_LIMITS.PREVIEW_MAX_CHARS && BLUEPRINT_LIMITS.PREVIEW_PATTERN.test(url)) {
        encoded = candidate
        dataUrl = url
        break
      }
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') throw error
    }
  }

  if (!encoded || !dataUrl) {
    throw new Error('This sticker is too detailed to share online. Try a simpler image.')
  }

  const dims = await withFrame(encoded, signal, (_, width, height) => ({
    width: Math.max(BLUEPRINT_LIMITS.WIDTH_MIN, Math.min(BLUEPRINT_LIMITS.WIDTH_MAX, Math.round(width))),
    height: Math.max(BLUEPRINT_LIMITS.HEIGHT_MIN, Math.min(BLUEPRINT_LIMITS.HEIGHT_MAX, Math.round(height))),
  }))

  return {
    previewDataUrl: dataUrl,
    mimeType: encoded.type,
    width: dims.width,
    height: dims.height,
  }
}

export function buildSharedStickerPayload({
  id,
  user,
  profile = null,
  title,
  caption = '',
  visibility = 'public',
  originalFormat = 'webp',
  preview,
  tags = [],
}) {
  if (!user?.uid) throw new Error('Sign in with Google to share stickers.')
  if (!user.emailVerified) throw new Error('A verified Google email is required to share stickers.')
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(id) || id.length > BLUEPRINT_LIMITS.ID_MAX) {
    throw new Error('Invalid sticker ID.')
  }
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(user.uid) || user.uid.length > BLUEPRINT_LIMITS.ID_MAX) {
    throw new Error('Invalid user account ID.')
  }

  const cleanTitle = String(title || '').trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX)
  if (cleanTitle.length < BLUEPRINT_LIMITS.TITLE_MIN) {
    throw new Error('Enter a sticker title before sharing.')
  }

  const cleanCaption = String(caption || '').trim().slice(0, BLUEPRINT_LIMITS.CAPTION_MAX)
  const cleanOwnerName = String(profile?.displayName || user.displayName || user.email?.split('@')[0] || 'Sticker Creator')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.OWNER_NAME_MAX) || 'Sticker Creator'
  const cleanOwnerUsername = String(profile?.username || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, BLUEPRINT_LIMITS.OWNER_USERNAME_MAX)
  const cleanOwnerPhoto = String(profile?.avatarUrl ?? user.photoURL ?? '')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.OWNER_PHOTO_MAX)
  const cleanVisibility = BLUEPRINT_LIMITS.VISIBILITIES.includes(visibility) ? visibility : 'public'
  const cleanFormat = String(originalFormat || 'webp').trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.FORMAT_MAX) || 'webp'
  const cleanTags = sanitizeTags(tags)

  if (!BLUEPRINT_LIMITS.MIME_TYPES.includes(preview?.mimeType)) {
    throw new Error('Unsupported sticker preview format.')
  }
  if (
    typeof preview?.previewDataUrl !== 'string' ||
    preview.previewDataUrl.length < 32 ||
    preview.previewDataUrl.length > BLUEPRINT_LIMITS.PREVIEW_MAX_CHARS ||
    !BLUEPRINT_LIMITS.PREVIEW_PATTERN.test(preview.previewDataUrl)
  ) {
    throw new Error('Sticker preview exceeds the share limit.')
  }

  const width = Math.round(Number(preview.width) || 0)
  const height = Math.round(Number(preview.height) || 0)
  if (
    !Number.isInteger(width) || width < BLUEPRINT_LIMITS.WIDTH_MIN || width > BLUEPRINT_LIMITS.WIDTH_MAX ||
    !Number.isInteger(height) || height < BLUEPRINT_LIMITS.HEIGHT_MIN || height > BLUEPRINT_LIMITS.HEIGHT_MAX
  ) {
    throw new Error('Invalid sticker dimensions.')
  }

  return {
    id,
    ownerId: user.uid,
    ownerName: cleanOwnerName,
    ...(cleanOwnerUsername ? { ownerUsername: cleanOwnerUsername } : {}),
    ...(cleanOwnerPhoto ? { ownerPhoto: cleanOwnerPhoto } : {}),
    title: cleanTitle,
    ...(cleanCaption ? { caption: cleanCaption } : {}),
    visibility: cleanVisibility,
    mimeType: preview.mimeType,
    originalFormat: cleanFormat,
    width,
    height,
    previewDataUrl: preview.previewDataUrl,
    tags: cleanTags,
    likesCount: 0,
    downloadsCount: 0,
  }
}

export async function publishSharedSticker({ user, profile = null, blob, title, caption, visibility, tags, originalFormat, signal }) {
  const id = generateShareId()
  const preview = await prepareSharePreview(blob, signal)
  signal?.throwIfAborted()
  const basePayload = buildSharedStickerPayload({
    id,
    user,
    profile,
    title,
    caption,
    visibility,
    originalFormat,
    preview,
    tags,
  })
  if (supabase) {
    if (!profile) await ensureCreatorProfile(user)
    return publishPost(basePayload, signal)
  }
  const path = 'sharedStickers/' + id
  const docData = {
    ...basePayload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }
  try {
    await setDoc(doc(db, 'sharedStickers', id), docData)
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path)
  }
  return { ...basePayload, createdAtMs: Date.now() }
}

export async function fetchSharedSticker(stickerId) {
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(String(stickerId || '')) || String(stickerId).length > BLUEPRINT_LIMITS.ID_MAX) {
    return null
  }
  if (supabase) return getPost(stickerId)
  const path = 'sharedStickers/' + stickerId
  try {
    const snap = await getDoc(doc(db, 'sharedStickers', stickerId))
    if (!snap.exists()) return null
    return { ...snap.data(), id: snap.id }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path)
  }
}

function sortByNewest(docs) {
  return docs.sort((a, b) => {
    const ta = a.createdAt?.toMillis?.() ?? a.createdAtMs ?? 0
    const tb = b.createdAt?.toMillis?.() ?? b.createdAtMs ?? 0
    return tb - ta
  })
}

export async function fetchPublicStickers(maxItems = 36, owners) {
  if (supabase) return listPosts({ maxItems, owners })
  const path = 'sharedStickers'
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'public'),
      limit(Math.max(1, Math.min(60, maxItems)))
    )
    const snap = await getDocs(q)
    return sortByNewest(snap.docs.map(d => ({ ...d.data(), id: d.id })))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

export async function fetchMySharedStickers(uid, maxItems = 36) {
  if (!uid || !BLUEPRINT_LIMITS.ID_PATTERN.test(uid)) return []
  if (supabase) return listPosts({ owner: uid, includeUnlisted: true, maxItems })
  const path = 'sharedStickers'
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(Math.max(1, Math.min(60, maxItems)))
    )
    const snap = await getDocs(q)
    return sortByNewest(snap.docs.map(d => ({ ...d.data(), id: d.id })))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

export async function updateSharedSticker(stickerId, user, updates) {
  if (!user?.uid) throw new Error('Sign in with Google first.')
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(String(stickerId || ''))) throw new Error('Invalid sticker ID.')

  const patch = {}

  if (updates.title !== undefined) {
    const cleanTitle = String(updates.title || '').trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX)
    if (cleanTitle.length < BLUEPRINT_LIMITS.TITLE_MIN) throw new Error('Title cannot be empty.')
    patch.title = cleanTitle
  }
  if (updates.caption !== undefined) {
    patch.caption = String(updates.caption || '').trim().slice(0, BLUEPRINT_LIMITS.CAPTION_MAX)
  }
  if (updates.visibility !== undefined) {
    patch.visibility = BLUEPRINT_LIMITS.VISIBILITIES.includes(updates.visibility) ? updates.visibility : 'public'
  }
  if (updates.tags !== undefined) {
    patch.tags = sanitizeTags(updates.tags)
  }

  if (supabase) {
    return resultOf(supabase.from('sticker_posts').update(patch).eq('id', stickerId).select('id').single())
  }
  patch.updatedAt = serverTimestamp()
  const path = 'sharedStickers/' + stickerId
  try {
    await updateDoc(doc(db, 'sharedStickers', stickerId), patch)
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path)
  }
}

export async function deleteSharedSticker(stickerId) {
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(String(stickerId || ''))) throw new Error('Invalid sticker ID.')
  if (supabase) return resultOf(supabase.from('sticker_posts').delete().eq('id', stickerId).select('id').single())
  const path = 'sharedStickers/' + stickerId
  try {
    await deleteDoc(doc(db, 'sharedStickers', stickerId))
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path)
  }
}

export async function fetchStickerLikeState(stickerId, uid) {
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(String(stickerId || ''))) return { count: 0, liked: false }
  if (supabase) {
    const likes = await fetchUserLikedIds([stickerId], uid)
    return { count: 0, liked: likes.has(stickerId) }
  }
  const likesPath = 'sharedStickers/' + stickerId + '/likes'
  let count = 0
  try {
    const snapshot = await getCountFromServer(collection(db, 'sharedStickers', stickerId, 'likes'))
    count = snapshot.data().count
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, likesPath)
  }

  let liked = false
  if (uid && BLUEPRINT_LIMITS.ID_PATTERN.test(uid)) {
    const likeDocPath = likesPath + '/' + uid
    try {
      const snap = await getDoc(doc(db, 'sharedStickers', stickerId, 'likes', uid))
      liked = snap.exists()
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, likeDocPath)
    }
  }
  return { count, liked }
}

export async function fetchUserLikedIds(stickerIds, uid) {
  const liked = new Set()
  if (!uid || !BLUEPRINT_LIMITS.ID_PATTERN.test(uid) || !Array.isArray(stickerIds) || !stickerIds.length) {
    return liked
  }
  const uniqueIds = [...new Set(stickerIds)].filter(id => BLUEPRINT_LIMITS.ID_PATTERN.test(String(id || ''))).slice(0, 60)
  if (supabase) {
    const rows = await resultOf(supabase.from('sticker_likes').select('stickerId').eq('userId', uid).in('stickerId', uniqueIds))
    return new Set(rows.map(row => row.stickerId))
  }
  const results = await Promise.allSettled(
    uniqueIds.map(id => getDoc(doc(db, 'sharedStickers', id, 'likes', uid)).then(snap => (snap.exists() ? id : null)))
  )
  for (const res of results) {
    if (res.status === 'fulfilled' && res.value) liked.add(res.value)
  }
  return liked
}

export async function toggleStickerLike(stickerId, uid, currentlyLiked) {
  if (!uid) throw new Error('Sign in with Google to like stickers.')
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(String(stickerId || '')) || !BLUEPRINT_LIMITS.ID_PATTERN.test(uid)) {
    throw new Error('Invalid sticker or user ID.')
  }
  if (supabase) return setRelation('sticker_likes', 'stickerId', stickerId, !currentlyLiked)
  const path = 'sharedStickers/' + stickerId + '/likes/' + uid
  const likeRef = doc(db, 'sharedStickers', stickerId, 'likes', uid)
  const stickerRef = doc(db, 'sharedStickers', stickerId)

  let actuallyLiked = currentlyLiked
  try {
    const existingLike = await getDoc(likeRef)
    actuallyLiked = existingLike.exists()
  } catch {
    // Use caller hint
  }

  let currentLikes = 0
  try {
    const stickerSnap = await getDoc(stickerRef)
    currentLikes = Math.max(0, Number(stickerSnap.data()?.likesCount) || 0)
  } catch {
    currentLikes = actuallyLiked ? 1 : 0
  }

  const batch = writeBatch(db)
  if (actuallyLiked) {
    batch.delete(likeRef)
    batch.update(stickerRef, {
      likesCount: currentLikes > 0 ? increment(-1) : 0,
      updatedAt: serverTimestamp(),
    })
  } else {
    batch.set(likeRef, {
      userId: uid,
      stickerId,
      createdAt: serverTimestamp(),
    })
    batch.update(stickerRef, {
      likesCount: increment(1),
      updatedAt: serverTimestamp(),
    })
  }

  try {
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path)
  }
  return !actuallyLiked
}

export async function recordStickerDownload(stickerId, user) {
  if (!user?.uid || !user.emailVerified) return
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(String(stickerId || ''))) return
  if (supabase) {
    await supabase.rpc('record_sticker_download', { post_id: stickerId })
    return
  }
  try {
    await updateDoc(doc(db, 'sharedStickers', stickerId), {
      downloadsCount: increment(1),
      updatedAt: serverTimestamp(),
    })
  } catch {
    // Non-blocking counter update
  }
}
