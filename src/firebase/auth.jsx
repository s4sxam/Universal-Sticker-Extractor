import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { auth, db, googleProvider } from './config.js'
import { handleFirestoreError, OperationType } from './errors.js'
import { ensureCreatorProfile, fetchCreatorProfile, saveCreatorProfile } from '../services/creatorOps.js'

const AuthContext = createContext({
  user: null,
  profile: null,
  needsProfileSetup: false,
  authReady: false,
  signingIn: false,
  authError: '',
  signInWithGoogle: async () => null,
  signOutUser: async () => {},
  updateCreatorProfile: async () => null,
  refreshProfile: async () => null,
  dismissProfileSetup: () => {},
  clearAuthError: () => {},
})

function sanitizeUserProfile(firebaseUser) {
  const uid = String(firebaseUser.uid || '').slice(0, 128)
  const displayName = String(firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Sticker Creator')
    .trim()
    .slice(0, 80) || 'Sticker Creator'
  const email = String(firebaseUser.email || '').trim().slice(0, 160)
  const photoURL = String(firebaseUser.photoURL || '').trim().slice(0, 500)
  return { uid, displayName, email, photoURL }
}

async function syncUserProfile(firebaseUser) {
  if (!firebaseUser || !firebaseUser.emailVerified || !firebaseUser.email) return
  const { uid, displayName, email, photoURL } = sanitizeUserProfile(firebaseUser)
  if (!/^[a-zA-Z0-9_-]+$/.test(uid)) return

  const path = 'users/' + uid
  const userRef = doc(db, 'users', uid)

  let snap
  try {
    snap = await getDoc(userRef)
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path)
  }

  if (!snap.exists()) {
    const payload = {
      uid,
      displayName,
      email,
      ...(photoURL ? { photoURL } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }
    try {
      await setDoc(userRef, payload)
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path)
    }
    return
  }

  const existing = snap.data()
  const changed =
    existing.displayName !== displayName ||
    existing.email !== email ||
    (existing.photoURL || '') !== photoURL

  if (!changed) return

  const patch = {
    displayName,
    email,
    ...(photoURL ? { photoURL } : {}),
    updatedAt: serverTimestamp(),
  }
  try {
    await updateDoc(userRef, patch)
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path)
  }
}

function formatAuthError(error) {
  const code = error?.code || ''
  const host = typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'this domain'
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked. Allow popups for this site and try again.'
  }
  if (code === 'auth/unauthorized-domain') {
    return `Google sign-in is not authorized for ${host}. Add "${host}" in Firebase Console -> Authentication -> Settings -> Authorized domains.`
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Google sign-in is not enabled in Firebase Authentication for this project.'
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error during Google sign-in. Check your connection or ad blocker and try again.'
  }
  if (code === 'auth/invalid-api-key' || code === 'auth/app-not-authorized') {
    return 'Firebase configuration error. Check firebase-applet-config.json.'
  }
  return code ? `Google sign-in failed (${code}). Please try again.` : 'Google sign-in failed. Please try again.'
}

export function FirebaseProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [needsProfileSetup, setNeedsProfileSetup] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const [authError, setAuthError] = useState('')
  const syncInFlight = useRef(null)

  const syncAccount = useCallback(async currentUser => {
    if (!currentUser) {
      syncInFlight.current = null
      setProfile(null)
      setNeedsProfileSetup(false)
      return null
    }
    if (syncInFlight.current?.uid === currentUser.uid) {
      return syncInFlight.current.promise
    }
    const promise = (async () => {
      try {
        await syncUserProfile(currentUser)
        const ensured = await ensureCreatorProfile(currentUser)
        if (ensured?.profile) {
          setProfile(ensured.profile)
          if (ensured.created) {
            setNeedsProfileSetup(true)
          }
          return ensured.profile
        }
      } catch (err) {
        console.error(err)
      } finally {
        if (syncInFlight.current?.uid === currentUser.uid) {
          syncInFlight.current = null
        }
      }
      return null
    })()
    syncInFlight.current = { uid: currentUser.uid, promise }
    return promise
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') {
      setAuthReady(true)
      return
    }
    const unsubscribe = onAuthStateChanged(auth, async currentUser => {
      setUser(currentUser)
      setAuthReady(true)
      await syncAccount(currentUser)
    })
    return unsubscribe
  }, [syncAccount])

  async function signInWithGoogle() {
    if (signingIn) return null
    setSigningIn(true)
    setAuthError('')
    try {
      const result = await signInWithPopup(auth, googleProvider)
      if (!result.user?.emailVerified) {
        setAuthError('A verified Google email address is required to sign in.')
        await signOut(auth).catch(() => {})
        return null
      }
      await syncAccount(result.user)
      return result.user
    } catch (error) {
      const code = error?.code || ''
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return null
      }
      setAuthError(formatAuthError(error))
      return null
    } finally {
      setSigningIn(false)
    }
  }

  async function signOutUser() {
    setAuthError('')
    syncInFlight.current = null
    setProfile(null)
    setNeedsProfileSetup(false)
    await signOut(auth)
  }

  const refreshProfile = useCallback(async () => {
    if (!user?.uid) return null
    const fresh = await fetchCreatorProfile(user.uid)
    if (fresh) setProfile(fresh)
    return fresh
  }, [user?.uid])

  async function updateCreatorProfile(updates) {
    if (!user) throw new Error('Sign in with Google first.')
    const updated = await saveCreatorProfile({
      user,
      currentProfile: profile,
      ...updates,
    })
    if (updated) {
      setProfile(updated)
      setNeedsProfileSetup(false)
    }
    return updated
  }

  const value = {
    user,
    profile,
    needsProfileSetup,
    authReady,
    signingIn,
    authError,
    signInWithGoogle,
    signOutUser,
    updateCreatorProfile,
    refreshProfile,
    dismissProfileSetup: () => setNeedsProfileSetup(false),
    clearAuthError: () => setAuthError(''),
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
