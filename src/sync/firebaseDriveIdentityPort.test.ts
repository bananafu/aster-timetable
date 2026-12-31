import type { Auth } from 'firebase/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ scopes: [] as string[], reauthenticate: vi.fn(), claims: vi.fn() }))
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {
    addScope(scope: string) { mocks.scopes.push(scope) }
    static credentialFromResult(result: { accessToken?: string }) { return { accessToken: result.accessToken } }
  },
  onAuthStateChanged: () => () => undefined,
  reauthenticateWithPopup: mocks.reauthenticate,
  getIdTokenResult: mocks.claims,
}))
import { DRIVE_APPDATA_SCOPE, firebaseDriveIdentityPort } from './driveAuthorization'

const user = { uid: 'firebase-uid', providerData: [{ providerId: 'google.com', uid: 'google-subject' }] }
const auth = { currentUser: user, app: { options: { projectId: 'firebase-project' } } } as unknown as Auth
beforeEach(() => {
  mocks.scopes.length = 0
  mocks.reauthenticate.mockReset().mockResolvedValue({ user, accessToken: 'ephemeral-token' })
  mocks.claims.mockReset().mockResolvedValue({ claims: { aud: 'firebase-project', sub: 'firebase-uid' } })
})

describe('Firebase Google provider Drive scope bridge', () => {
  it('reauthenticates the signed-in Google provider with only appdata scope and validates Firebase claims', async () => {
    const port = firebaseDriveIdentityPort(auth)
    expect(port.current()).toEqual({ firebaseUid: user.uid, googleSubject: 'google-subject', projectId: 'firebase-project' })
    expect(await port.reauthenticate(DRIVE_APPDATA_SCOPE)).toEqual({ identity: port.current(), accessToken: 'ephemeral-token' })
    expect(mocks.scopes).toEqual([DRIVE_APPDATA_SCOPE])
    expect(mocks.reauthenticate).toHaveBeenCalledWith(user, expect.anything())
    expect(mocks.claims).toHaveBeenCalledWith(user, true)
  })

  it('blocks a popup response tied to a different Firebase UID or project claim', async () => {
    mocks.reauthenticate.mockResolvedValueOnce({ user: { ...user, uid: 'other-uid' }, accessToken: 'token' })
    await expect(firebaseDriveIdentityPort(auth).reauthenticate(DRIVE_APPDATA_SCOPE)).rejects.toThrow('drive-account-mismatch')
    mocks.claims.mockResolvedValueOnce({ claims: { aud: 'wrong-project', sub: 'firebase-uid' } })
    await expect(firebaseDriveIdentityPort(auth).reauthenticate(DRIVE_APPDATA_SCOPE)).rejects.toThrow('drive-account-mismatch')
  })

  it('returns a cancelled popup error without altering the existing Firebase account', async () => {
    mocks.reauthenticate.mockRejectedValueOnce(new Error('auth/popup-closed-by-user'))
    await expect(firebaseDriveIdentityPort(auth).reauthenticate(DRIVE_APPDATA_SCOPE)).rejects.toThrow('auth/popup-closed-by-user')
    expect(auth.currentUser?.uid).toBe('firebase-uid')
  })
})
