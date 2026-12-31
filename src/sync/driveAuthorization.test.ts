import { describe, expect, it, vi } from 'vitest'
import { createDriveAuthorization, DRIVE_APPDATA_SCOPE, type DriveIdentity, type DriveIdentityPort } from './driveAuthorization'

const owner = { projectId: 'firebase-project', uid: 'uid-1' }
const identity = { firebaseUid: 'uid-1', googleSubject: 'google-subject-1', projectId: 'firebase-project' }
const signal = new AbortController().signal
function provider() {
  let current: DriveIdentity | null = identity
  let observer: () => void = () => undefined
  const reauthenticate = vi.fn(async (scope: typeof DRIVE_APPDATA_SCOPE) => {
    expect(scope).toBe(DRIVE_APPDATA_SCOPE)
    return { identity: current!, accessToken: 'token-in-memory-only' }
  })
  const port: DriveIdentityPort = { current: () => current,
    observe: (change) => { observer = change; return () => { observer = () => undefined } }, reauthenticate }
  return { port, reauthenticate, change: (value: DriveIdentity | null) => { current = value; observer() } }
}

describe('R6-2B Drive authorization boundary', () => {
  it('requires explicit authorization and requests only drive.appdata', async () => {
    const fake = provider(), auth = createDriveAuthorization(fake.port, owner, () => true)
    expect(auth.hasAccess()).toBe(false)
    expect(fake.reauthenticate).not.toHaveBeenCalled()
    await expect(auth.getAccessToken(owner, signal)).rejects.toMatchObject({ code: 'reauthorize' })
    await auth.grantAccess()
    expect(fake.reauthenticate).toHaveBeenCalledExactlyOnceWith(DRIVE_APPDATA_SCOPE)
    expect(await auth.getAccessToken(owner, signal)).toBe('token-in-memory-only')
    expect(JSON.stringify(auth)).not.toContain('token-in-memory-only')
    auth.stop()
    expect(auth.hasAccess()).toBe(false)
  })

  it('rejects a different Firebase UID, Google provider subject or project', async () => {
    const fake = provider(), revoked = vi.fn(), auth = createDriveAuthorization(fake.port, owner, () => true, revoked)
    await auth.grantAccess()
    fake.change({ ...identity, googleSubject: 'different-google-account' })
    expect(revoked).toHaveBeenCalledOnce()
    await expect(auth.getAccessToken(owner, signal)).rejects.toMatchObject({ code: 'cancelled' })
    await expect(auth.grantAccess()).rejects.toMatchObject({ code: 'cancelled' })
    fake.change({ ...identity, firebaseUid: 'different-firebase-user' })
    await expect(auth.grantAccess()).rejects.toMatchObject({ code: 'cancelled' })
    fake.change({ ...identity, projectId: 'another-project' })
    await expect(auth.grantAccess()).rejects.toMatchObject({ code: 'cancelled' })
  })

  it('does not retain a token after logout, cancellation or expiration', async () => {
    const fake = provider(), auth = createDriveAuthorization(fake.port, owner, () => true)
    await auth.grantAccess()
    auth.invalidate()
    await expect(auth.getAccessToken(owner, signal)).rejects.toMatchObject({ code: 'reauthorize' })
    await auth.grantAccess()
    fake.change(null)
    expect(auth.hasAccess()).toBe(false)
    await expect(auth.getAccessToken(owner, signal)).rejects.toMatchObject({ code: 'cancelled' })
    auth.stop()
  })

  it('checks identity again after a delayed popup result and never grants the wrong account', async () => {
    const fake = provider(), original = fake.port.reauthenticate, port = { ...fake.port,
      reauthenticate: async (scope: typeof DRIVE_APPDATA_SCOPE) => {
        const result = await original(scope)
        fake.change({ ...identity, firebaseUid: 'uid-2' })
        return result
      } }
    const auth = createDriveAuthorization(port, owner, () => true)
    await expect(auth.grantAccess()).rejects.toMatchObject({ code: 'cancelled' })
    expect(auth.hasAccess()).toBe(false)
  })
})
