import { initializeApp } from 'firebase/app'
import { browserLocalPersistence, getAuth, GoogleAuthProvider, onAuthStateChanged,
  setPersistence, signInWithPopup, signOut, getIdTokenResult, type Auth, type User } from 'firebase/auth'

export interface AuthIdentity {
  uid: string
  name: string | null
  email: string | null
  photoURL: string | null
}

export interface AuthAdapter {
  configured: boolean
  projectId?: string
  firebaseAuth?: Auth
  verifyIdentity?: (uid: string) => Promise<void>
  subscribe: (onUser: (user: AuthIdentity | null) => void, onError: () => void) => () => void
  signIn: () => Promise<void>
  signOut: () => Promise<void>
}

export interface FirebasePreviewConfig {
  apiKey?: string
  authDomain?: string
  projectId?: string
  appId?: string
}

export function firebasePreviewConfig(): FirebasePreviewConfig {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  }
}

export function validFirebasePreviewConfig(config: FirebasePreviewConfig): config is Required<FirebasePreviewConfig> {
  return [config.apiKey, config.authDomain, config.projectId, config.appId]
    .every((value) => typeof value === 'string' && value.trim().length > 0)
}

const identity = (user: User | null): AuthIdentity | null => user && ({
  uid: user.uid, name: user.displayName, email: user.email, photoURL: user.photoURL,
})

export function createFirebaseAuthPreviewAdapter(config: FirebasePreviewConfig = firebasePreviewConfig()): AuthAdapter {
  if (!validFirebasePreviewConfig(config)) return {
    configured: false,
    subscribe: (onUser) => { onUser(null); return () => undefined },
    signIn: async () => { throw new Error('auth-unconfigured') },
    signOut: async () => undefined,
  }
  let auth: Auth
  try {
    auth = getAuth(initializeApp(config, 'toki-r6-auth-preview'))
  } catch {
    return {
      configured: false,
      subscribe: (onUser) => { onUser(null); return () => undefined },
      signIn: async () => { throw new Error('auth-unconfigured') },
      signOut: async () => undefined,
    }
  }
  return {
    configured: true,
    projectId: config.projectId,
    firebaseAuth: auth,
    verifyIdentity: async (uid) => {
      const user = auth.currentUser
      if (!user || user.uid !== uid) throw new Error('auth/identity-changed')
      const token = await getIdTokenResult(user, true)
      if (auth.currentUser?.uid !== uid || token.claims.aud !== config.projectId) throw new Error('auth/identity-changed')
    },
    subscribe: (onUser, onError) => onAuthStateChanged(auth, (user) => onUser(identity(user)), onError),
    signIn: async () => {
      await setPersistence(auth, browserLocalPersistence)
      await signInWithPopup(auth, new GoogleAuthProvider())
    },
    signOut: () => signOut(auth),
  }
}
