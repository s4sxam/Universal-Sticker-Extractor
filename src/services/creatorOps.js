import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore'
import { createProfile, getCreator, listPosts, resultOf, setRelation, supabase } from './supabase.js'
import { db } from '../firebase/config.js'
import { handleFirestoreError, OperationType } from '../firebase/errors.js'
import { canEncodeWebp, compressToLimit, convertImage } from './imageOps.js'

export const CREATOR_LIMITS = Object.freeze({
  USERNAME_MIN: 3,
  USERNAME_MAX: 24,
  USERNAME_PATTERN: /^[a-zA-Z0-9_]+$/,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 50,
  BIO_MAX: 160,
  SPECIALTY_MAX: 32,
  AVATAR_MAX_CHARS: 85000,
  AVATAR_PATTERN: /^(https:\/\/.*|data:image\/(webp|png);base64,[A-Za-z0-9+/=]+)$/,
})

export const SPECIALTY_OPTIONS = [
  'Meme Maker',
  'Sticker Artist',
  'Reaction Curator',
  'TGS Animator',
  'Pack Remix Studio',
]

export function sanitizeUsernameInput(raw) {
  return String(raw || '')
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, CREATOR_LIMITS.USERNAME_MAX)
}

export function suggestUsername(seed, uid = '') {
  const base = sanitizeUsernameInput(
    String(seed || 'creator').replace(/\s+/g, '_')
  ).toLowerCase()
  const clean = base.length >= 3 ? base.slice(0, 18) : ('user_' + base).slice(0, 18)
  const suffix = String(uid || '').replace(/[^a-z0-9]/gi, '').slice(0, 4).toLowerCase()
  const candidate = suffix ? `${clean}_${suffix}` : clean
  return candidate.slice(0, CREATOR_LIMITS.USERNAME_MAX)
}

export async function prepareAvatarDataUrl(file, signal) {
  const webp = canEncodeWebp()
  const type = webp ? 'image/webp' : 'image/png'
  const sides = webp ? [256, 192, 128] : [192, 128, 96]
  for (const side of sides) {
    signal?.throwIfAborted?.()
    const blob = webp
      ? await compressToLimit(file, { type, maxSide: side, maxBytes: 58 * 1024, signal })
      : await convertImage(file, { type, maxSize: side, signal })
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(new Error('Could not read avatar image.'))
      reader.readAsDataURL(blob)
    })
    if (dataUrl.length <= CREATOR_LIMITS.AVATAR_MAX_CHARS && CREATOR_LIMITS.AVATAR_PATTERN.test(dataUrl)) {
      return dataUrl
    }
  }
  throw new Error('Choose a simpler profile picture under 60 KB.')
}

export async function fetchCreatorProfile(uid) {
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return null
  if (supabase) return getCreator('uid', uid)
  const path = 'creators/' + uid
  try {
    const snap = await getDoc(doc(db, 'creators', uid))
    return snap.exists() ? { ...snap.data(), uid: snap.id } : null
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path)
  }
}

export async function fetchCreatorByHandleOrId(handleOrId) {
  const raw = String(handleOrId || '').trim()
  if (!raw) return null
  if (supabase) {
    const handle = raw.replace(/^@/, '').toLowerCase()
    if (/^[a-z0-9_]{3,24}$/.test(handle)) return getCreator('usernameLower', handle)
    return /^[a-f0-9-]{36}$/i.test(raw) ? fetchCreatorProfile(raw) : null
  }
  if (raw.startsWith('@') || (!raw.includes('-') && raw.length <= 24 && /^[a-zA-Z0-9_]+$/.test(raw))) {
    const lower = raw.replace(/^@+/, '').toLowerCase()
    if (/^[a-z0-9_]{3,24}$/.test(lower)) {
      try {
        const claimSnap = await getDoc(doc(db, 'usernames', lower))
        if (claimSnap.exists()) {
          const uid = claimSnap.data()?.uid
          if (uid) {
            const byHandle = await fetchCreatorProfile(uid)
            if (byHandle) return byHandle
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, 'usernames/' + lower)
      }
    }
  }
  return fetchCreatorProfile(raw)
}

export async function checkUsernameAvailable(username, currentUid) {
  const clean = sanitizeUsernameInput(username)
  if (clean.length < CREATOR_LIMITS.USERNAME_MIN) return { available: false, reason: 'Use at least 3 characters (letters, numbers, _).' }
  const lower = clean.toLowerCase()
  if (supabase) {
    const existing = await getCreator('usernameLower', lower)
    return !existing || existing.uid === currentUid
      ? { available: true, username: clean }
      : { available: false, reason: 'That @username is already taken.' }
  }
  const path = 'usernames/' + lower
  try {
    const snap = await getDoc(doc(db, 'usernames', lower))
    if (!snap.exists()) return { available: true, username: clean }
    if (snap.data()?.uid === currentUid) return { available: true, username: clean }
    return { available: false, reason: 'That @username is already taken.' }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path)
  }
}

export async function ensureCreatorProfile(firebaseUser) {
  if (!firebaseUser?.uid || !firebaseUser.emailVerified) return null
  const uid = firebaseUser.uid
  const existing = await fetchCreatorProfile(uid)
  if (existing) return { profile: existing, created: false }

  const displayName = String(firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Sticker Creator')
    .trim()
    .slice(0, CREATOR_LIMITS.DISPLAY_NAME_MAX) || 'Sticker Creator'
  const avatarUrl = String(firebaseUser.photoURL || '').trim().slice(0, 500)
  const validAvatar = avatarUrl && CREATOR_LIMITS.AVATAR_PATTERN.test(avatarUrl) ? avatarUrl : ''

  const baseSeed = suggestUsername(firebaseUser.email?.split('@')[0] || displayName, uid)
  if (supabase) return createProfile(firebaseUser, baseSeed, displayName, validAvatar)
  for (let attempt = 0; attempt < 4; attempt++) {
    const suffix = attempt === 0 ? '' : String(Math.floor(10 + Math.random() * 89))
    const username = (baseSeed.slice(0, CREATOR_LIMITS.USERNAME_MAX - suffix.length) + suffix)
    const usernameLower = username.toLowerCase()
    try {
      const claimSnap = await getDoc(doc(db, 'usernames', usernameLower))
      if (claimSnap.exists() && claimSnap.data()?.uid !== uid) continue

      const batch = writeBatch(db)
      if (!claimSnap.exists()) {
        batch.set(doc(db, 'usernames', usernameLower), {
          uid,
          username,
          createdAt: serverTimestamp(),
        })
      }
      const creatorData = {
        uid,
        username,
        usernameLower,
        displayName,
        bio: '',
        specialty: 'Meme Maker',
        ...(validAvatar ? { avatarUrl: validAvatar } : {}),
        visibility: 'public',
        followersCount: 0,
        followingCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }
      batch.set(doc(db, 'creators', uid), creatorData)
      await batch.commit()
      return {
        profile: { ...creatorData, followersCount: 0, followingCount: 0 },
        created: true,
      }
    } catch (error) {
      if (attempt === 3) {
        handleFirestoreError(error, OperationType.CREATE, 'creators/' + uid)
      }
    }
  }
  return null
}

export async function saveCreatorProfile({
  user,
  currentProfile,
  displayName,
  username,
  bio = '',
  specialty = 'Meme Maker',
  avatarUrl = '',
}) {
  if (!user?.uid || !user.emailVerified) {
    throw new Error('Sign in with a verified Google account first.')
  }
  const uid = user.uid
  const cleanName = String(displayName || '').trim().slice(0, CREATOR_LIMITS.DISPLAY_NAME_MAX)
  if (cleanName.length < CREATOR_LIMITS.DISPLAY_NAME_MIN) {
    throw new Error('Enter a display name.')
  }
  const cleanUsername = sanitizeUsernameInput(username)
  if (cleanUsername.length < CREATOR_LIMITS.USERNAME_MIN || !CREATOR_LIMITS.USERNAME_PATTERN.test(cleanUsername)) {
    throw new Error('Username must be 3–24 characters using letters, numbers, or underscores.')
  }
  const usernameLower = cleanUsername.toLowerCase()
  const cleanBio = String(bio || '').trim().slice(0, CREATOR_LIMITS.BIO_MAX)
  const cleanSpecialty = String(specialty || '').trim().slice(0, CREATOR_LIMITS.SPECIALTY_MAX)
  const cleanAvatar = String(avatarUrl || '').trim()
  if (cleanAvatar && !CREATOR_LIMITS.AVATAR_PATTERN.test(cleanAvatar)) {
    throw new Error('Invalid profile image format.')
  }
  if (cleanAvatar.length > CREATOR_LIMITS.AVATAR_MAX_CHARS) {
    throw new Error('Profile picture is too large.')
  }

  const existing = currentProfile || await fetchCreatorProfile(uid)
  if (supabase) {
    const values = { username: cleanUsername, displayName: cleanName, bio: cleanBio, specialty: cleanSpecialty, avatarUrl: cleanAvatar }
    const table = supabase.from('sticker_creators')
    const query = existing ? table.update(values).eq('uid', uid) : table.insert(values)
    return resultOf(query.select().single())
  }
  const oldLower = existing?.usernameLower || ''
  const usernameChanged = oldLower !== usernameLower

  if (usernameChanged || !existing) {
    const claimSnap = await getDoc(doc(db, 'usernames', usernameLower))
    if (claimSnap.exists() && claimSnap.data()?.uid !== uid) {
      throw new Error('That @username is already taken.')
    }
  }

  const batch = writeBatch(db)
  if (usernameChanged || !existing) {
    if (oldLower && oldLower !== usernameLower) {
      const oldClaim = await getDoc(doc(db, 'usernames', oldLower))
      if (oldClaim.exists() && oldClaim.data()?.uid === uid) {
        batch.delete(doc(db, 'usernames', oldLower))
      }
    }
    const nextClaim = await getDoc(doc(db, 'usernames', usernameLower))
    if (!nextClaim.exists()) {
      batch.set(doc(db, 'usernames', usernameLower), {
        uid,
        username: cleanUsername,
        createdAt: serverTimestamp(),
      })
    }
  }

  if (!existing) {
    const payload = {
      uid,
      username: cleanUsername,
      usernameLower,
      displayName: cleanName,
      bio: cleanBio,
      specialty: cleanSpecialty,
      avatarUrl: cleanAvatar,
      visibility: 'public',
      followersCount: 0,
      followingCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }
    batch.set(doc(db, 'creators', uid), payload)
  } else {
    batch.update(doc(db, 'creators', uid), {
      username: cleanUsername,
      usernameLower,
      displayName: cleanName,
      bio: cleanBio,
      specialty: cleanSpecialty,
      avatarUrl: cleanAvatar,
      updatedAt: serverTimestamp(),
    })
  }

  try {
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'creators/' + uid)
  }

  // Keep creator display fields fresh on their recent shared stickers (best effort)
  try {
    const mineSnap = await getDocs(
      query(collection(db, 'sharedStickers'), where('ownerId', '==', uid), limit(25))
    )
    if (!mineSnap.empty) {
      const syncBatch = writeBatch(db)
      for (const stickerDoc of mineSnap.docs) {
        syncBatch.update(stickerDoc.ref, {
          ownerName: cleanName,
          ownerUsername: cleanUsername,
          ownerPhoto: cleanAvatar,
          updatedAt: serverTimestamp(),
        })
      }
      await syncBatch.commit()
    }
  } catch {
    // Non-blocking metadata sync
  }

  return fetchCreatorProfile(uid)
}

export async function fetchFollowingIds(uid) {
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return new Set()
  if (supabase) {
    const rows = await resultOf(supabase.from('sticker_follows').select('creatorId').eq('followerId', uid))
    return new Set(rows.map(row => row.creatorId))
  }
  const path = 'creators/' + uid + '/following'
  try {
    const snap = await getDocs(query(collection(db, 'creators', uid, 'following'), limit(100)))
    return new Set(snap.docs.map(d => d.id))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

export async function toggleFollowCreator({ user, myProfile, targetCreatorId, currentlyFollowing }) {
  if (!user?.uid || !user.emailVerified) {
    throw new Error('Sign in with Google to follow creators.')
  }
  const uid = user.uid
  if (!targetCreatorId || uid === targetCreatorId) {
    throw new Error('You cannot follow your own profile.')
  }
  if (!myProfile) {
    await ensureCreatorProfile(user)
  }

  if (supabase) return setRelation('sticker_follows', 'creatorId', targetCreatorId, !currentlyFollowing)
  const followerRef = doc(db, 'creators', targetCreatorId, 'followers', uid)
  const followingRef = doc(db, 'creators', uid, 'following', targetCreatorId)
  const targetCreatorRef = doc(db, 'creators', targetCreatorId)
  const myCreatorRef = doc(db, 'creators', uid)

  const batch = writeBatch(db)
  if (currentlyFollowing) {
    batch.delete(followerRef)
    batch.delete(followingRef)
    batch.update(targetCreatorRef, { followersCount: increment(-1), updatedAt: serverTimestamp() })
    batch.update(myCreatorRef, { followingCount: increment(-1), updatedAt: serverTimestamp() })
  } else {
    batch.set(followerRef, {
      followerId: uid,
      creatorId: targetCreatorId,
      createdAt: serverTimestamp(),
    })
    batch.set(followingRef, {
      followerId: uid,
      creatorId: targetCreatorId,
      createdAt: serverTimestamp(),
    })
    batch.update(targetCreatorRef, { followersCount: increment(1), updatedAt: serverTimestamp() })
    batch.update(myCreatorRef, { followingCount: increment(1), updatedAt: serverTimestamp() })
  }

  try {
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'creators/' + targetCreatorId + '/followers/' + uid)
  }
  return !currentlyFollowing
}

export async function fetchCreatorDirectory(publicStickers = []) {
  const creatorDocs = supabase
    ? await resultOf(supabase.from('sticker_creators').select('*').order('followersCount', { ascending: false }).limit(48))
    : await firebaseDirectory()
  return rankCreators(publicStickers, creatorDocs)
}

async function firebaseDirectory() {
  const path = 'creators'
  let creatorDocs = []
  try {
    const snap = await getDocs(
      query(collection(db, path), where('visibility', '==', 'public'), limit(48))
    )
    creatorDocs = snap.docs.map(d => ({ ...d.data(), uid: d.id }))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }

  return creatorDocs
}

function rankCreators(publicStickers, creatorDocs) {
  const byId = new Map()
  for (const c of creatorDocs) {
    byId.set(c.uid, {
      ...c,
      stickersCount: 0,
      likesCount: 0,
      downloadsCount: 0,
      previews: [],
    })
  }

  for (const s of publicStickers) {
    if (!s.ownerId) continue
    let entry = byId.get(s.ownerId)
    if (!entry) {
      entry = {
        uid: s.ownerId,
        displayName: s.ownerName || 'Sticker Creator',
        username: s.ownerUsername || '',
        avatarUrl: s.ownerPhoto || '',
        bio: '',
        specialty: 'Creator',
        followersCount: 0,
        followingCount: 0,
        stickersCount: 0,
        likesCount: 0,
        downloadsCount: 0,
        previews: [],
        profileOnlyMissing: true,
      }
      byId.set(s.ownerId, entry)
    }
    entry.stickersCount += 1
    entry.likesCount += Number(s.likesCount) || 0
    entry.downloadsCount += Number(s.downloadsCount) || 0
    if (entry.previews.length < 3 && s.previewDataUrl) {
      entry.previews.push({ id: s.id, title: s.title, previewDataUrl: s.previewDataUrl })
    }
  }

  const creators = Array.from(byId.values()).map(c => ({
    ...c,
    score:
      (Number(c.followersCount) || 0) * 5 +
      (Number(c.likesCount) || 0) * 2 +
      (Number(c.downloadsCount) || 0) +
      (Number(c.stickersCount) || 0) * 3,
  }))

  creators.sort((a, b) => b.score - a.score || (b.followersCount || 0) - (a.followersCount || 0))
  return creators
}

export async function fetchCreatorPublicStickers(uid, includeUnlisted = false) {
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return []
  if (supabase) return listPosts({ owner: uid, includeUnlisted })
  const path = 'sharedStickers'
  try {
    const q = includeUnlisted
      ? query(collection(db, path), where('ownerId', '==', uid), limit(60))
      : query(collection(db, path), where('ownerId', '==', uid), where('visibility', '==', 'public'), limit(60))
    const snap = await getDocs(q)
    return snap.docs
      .map(d => ({ ...d.data(), id: d.id }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

async function fetchFeedApi(endpoint, options = {}, signal, errorLabel = 'feed') {
  const {
    category = 'all',
    q = '',
    mode = 'auto',
    cursor = '',
    limit = 20,
    regions = [],
    langs = [],
    topics = [],
    includeInternational = true,
    intlRatio = 0.35,
    seed = '',
    refresh = false,
    taste = '',
    exclude = '',
    excludeIds = [],
    recentIds = [],
  } = options
  const usePost = excludeIds.length > 0 || recentIds.length > 0
  let response
  if (usePost) {
    response = await fetch(endpoint, {
      method: 'POST',
      signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        category,
        q,
        mode,
        cursor,
        limit,
        regions: regions?.length ? regions.join(',') : '',
        langs: langs?.length ? langs.join(',') : '',
        topics: topics.join(','),
        intl: includeInternational === false ? '0' : '1',
        intlRatio: String(intlRatio),
        seed,
        refresh: Boolean(refresh),
        taste,
        excludeIds: excludeIds.slice(-2000),
        recentIds: recentIds.slice(0, 40),
      }),
    })
  } else {
    const params = new URLSearchParams()
    if (category) params.set('category', category)
    if (q) params.set('q', q)
    if (mode) params.set('mode', mode)
    if (cursor) params.set('cursor', cursor)
    if (limit) params.set('limit', String(limit))
    if (regions?.length) params.set('regions', regions.join(','))
    if (langs?.length) params.set('langs', langs.join(','))
    if (topics.length) params.set('topics', topics.join(','))
    params.set('intl', includeInternational === false ? '0' : '1')
    params.set('intlRatio', String(intlRatio))
    if (seed) params.set('seed', seed)
    if (refresh) params.set('refresh', '1')
    if (taste) params.set('taste', taste)
    if (exclude) params.set('exclude', exclude)
    response = await fetch(endpoint + '?' + params.toString(), {
      signal,
      headers: { Accept: 'application/json' },
    })
  }
  if (!response.ok) throw new Error(`Could not load ${errorLabel} right now.`)
  const data = await response.json()
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    nextCursor: data?.nextCursor || null,
    hasMore: Boolean(data?.hasMore),
    recycled: Boolean(data?.recycled),
    unseenRemaining: Number(data?.unseenRemaining ?? 0),
    totalEstimate: Number(data?.totalEstimate || data?.total || 0),
    mixSummary: data?.mixSummary || {},
    categoryCounts: data?.categoryCounts || {},
    detectedMode: data?.detectedMode || mode,
  }
}

export function fetchPopularMemesApi(options = {}, signal) {
  return fetchFeedApi('/api/memes', options, signal, 'popular memes feed')
}

export function fetchVideoMemesApi(options = {}, signal) {
  return fetchFeedApi('/api/video-memes', options, signal, 'video memes feed')
}

export function fetchSoundFxApi(options = {}, signal) {
  return fetchFeedApi('/api/sound-fx', options, signal, 'sound FX feed')
}

export async function fetchMemeFromUrlApi(url, signal) {
  const response = await fetch('/api/fetch-meme', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  })
  if (!response.ok) {
    let message = 'Could not fetch meme from that URL.'
    try {
      const data = await response.json()
      if (data?.error) message = data.error
    } catch { /* ignore */ }
    throw new Error(message)
  }
  const blob = await response.blob()
  return {
    blob,
    width: Number(response.headers.get('X-Meme-Width')) || 0,
    height: Number(response.headers.get('X-Meme-Height')) || 0,
    format: response.headers.get('X-Meme-Format') || 'png',
    sourceTier: response.headers.get('X-Meme-Source') || 'direct',
    animated: response.headers.get('X-Meme-Animated') === '1',
    size: Number(response.headers.get('X-Meme-Size')) || blob.size,
  }
}

export async function fetchMemeImageBlob(item, signal) {
  const src = item?.proxyUrl || item?.imageUrl
  if (!src) throw new Error('Meme image URL unavailable.')
  let response = await fetch(src, { signal })
  if (!response.ok && item.previewProxyUrl && src !== item.previewProxyUrl) {
    await response.body?.cancel().catch(() => {})
    response = await fetch(item.previewProxyUrl, { signal })
  }
  if (!response.ok) throw new Error('Could not fetch meme image.')
  return response.blob()
}
