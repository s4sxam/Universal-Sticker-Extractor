import { getApps, initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { doc, getDocFromServer, getFirestore, initializeFirestore } from 'firebase/firestore'
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' }

import { supabaseEnabled } from '../services/supabase.js'

const app = supabaseEnabled ? null : getApps().length ? getApps()[0] : initializeApp(firebaseConfig)
const databaseId = firebaseConfig.firestoreDatabaseId || undefined

let firestoreDb
if (app) {
  try {
    firestoreDb = initializeFirestore(app, { experimentalAutoDetectLongPolling: true }, databaseId)
  } catch {
    firestoreDb = databaseId ? getFirestore(app, databaseId) : getFirestore(app)
  }
}

export const db = firestoreDb
export const auth = app ? getAuth(app) : null
export const googleProvider = app ? new GoogleAuthProvider() : null
googleProvider?.setCustomParameters({ prompt: 'select_account' })

export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'))
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.')
    }
  }
}

if (app && typeof window !== 'undefined') {
  testConnection()
}
