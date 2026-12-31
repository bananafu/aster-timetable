import { GoogleAuthProvider, getIdTokenResult, onAuthStateChanged, reauthenticateWithPopup, type Auth } from 'firebase/auth'
import type { SpaceOwner } from '../data/accountSpacesV11'
import { DriveAdapterError } from './googleDriveAdapter'

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export interface DriveIdentity { firebaseUid: string; googleSubject: string; projectId: string }
export interface DriveIdentityPort {
  current(): DriveIdentity | null
  observe(change: () => void): () => void
  reauthenticate(scope: typeof DRIVE_APPDATA_SCOPE): Promise<{ identity: DriveIdentity; accessToken: string }>
}

const googleSubject = (auth: Auth) => auth.currentUser?.providerData.find((provider) => provider.providerId === 'google.com')?.uid ?? null
/** Uses the existing Firebase Auth instance; the Popup is invoked only by grantAccess(). */
export function firebaseDriveIdentityPort(auth: Auth): DriveIdentityPort {
  const current = (): DriveIdentity | null => {
    const user = auth.currentUser, subject = googleSubject(auth), projectId = auth.app.options.projectId
    return user && subject && projectId ? { firebaseUid: user.uid, googleSubject: subject, projectId } : null
  }
  return {
    current,
    observe: (change) => onAuthStateChanged(auth, change, change),
    reauthenticate: async (scope) => {
      const before = current(), user = auth.currentUser
      if (!before || !user) throw new Error('drive-account-unavailable')
      const provider = new GoogleAuthProvider()
      provider.addScope(scope)
      const result = await reauthenticateWithPopup(user, provider)
      const after = current()
      if (!after || result.user.uid !== before.firebaseUid || after.firebaseUid !== before.firebaseUid
        || after.googleSubject !== before.googleSubject || after.projectId !== before.projectId) throw new Error('drive-account-mismatch')
      const claims = (await getIdTokenResult(result.user, true)).claims
      if (claims.aud !== before.projectId || claims.sub !== before.firebaseUid) throw new Error('drive-account-mismatch')
      const accessToken = GoogleAuthProvider.credentialFromResult(result)?.accessToken
      if (!accessToken) throw new Error('drive-authorization-missing-token')
      return { identity: after, accessToken }
    },
  }
}

/** The token never enters canonical data, sync metadata, exports, localStorage or logs. */
export function createDriveAuthorization(port: DriveIdentityPort, owner: SpaceOwner, isCurrent: () => boolean,
  onRevoked: () => void = () => undefined) {
  if (!owner.uid) throw new Error('drive-account-required')
  const initialSubject = port.current()?.googleSubject
  let token: string | null = null, stopped = false
  const matches = (identity: DriveIdentity | null) => !!identity && identity.firebaseUid === owner.uid
    && identity.projectId === owner.projectId && !!initialSubject && identity.googleSubject === initialSubject
    && isCurrent() && !stopped
  const unsubscribe = port.observe(() => { if (!matches(port.current())) { token = null; onRevoked() } })
  const assertOwner = () => { if (!matches(port.current())) { token = null; throw new DriveAdapterError('cancelled') } }
  return {
    grantAccess: async () => {
      assertOwner()
      const before = port.current()!
      const result = await port.reauthenticate(DRIVE_APPDATA_SCOPE)
      assertOwner()
      if (result.identity.firebaseUid !== before.firebaseUid || result.identity.googleSubject !== before.googleSubject
        || result.identity.projectId !== before.projectId || !result.accessToken) throw new Error('drive-account-mismatch')
      token = result.accessToken
    },
    getAccessToken: async (_owner: SpaceOwner, signal: AbortSignal) => {
      if (signal.aborted) throw new DriveAdapterError('cancelled')
      assertOwner()
      if (!_owner.uid || _owner.uid !== owner.uid || _owner.projectId !== owner.projectId) throw new DriveAdapterError('cancelled')
      if (!token) throw new DriveAdapterError('reauthorize')
      return token
    },
    hasAccess: () => !!token && matches(port.current()),
    invalidate: () => { token = null },
    stop: () => { token = null; stopped = true; unsubscribe() },
  }
}
