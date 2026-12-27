import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFirebaseAuthPreviewAdapter, validFirebasePreviewConfig } from './firebaseAuthPreview'

const mocks = vi.hoisted(() => ({
  initializeApp: vi.fn(() => ({})), getAuth: vi.fn(() => ({})),
  onAuthStateChanged: vi.fn((_auth: unknown, _onUser: (user: unknown) => void, _onError: () => void) => {
    void _auth; void _onUser; void _onError
    return vi.fn()
  }),
  setPersistence: vi.fn(async () => undefined),
  signInWithPopup: vi.fn(async () => undefined), signOut: vi.fn(async () => undefined),
  GoogleAuthProvider: vi.fn(function Provider() {}),
  browserLocalPersistence: { kind: 'local' },
}))
vi.mock('firebase/app', () => ({ initializeApp: mocks.initializeApp }))
vi.mock('firebase/auth', () => ({
  getAuth: mocks.getAuth, onAuthStateChanged: mocks.onAuthStateChanged,
  setPersistence: mocks.setPersistence, signInWithPopup: mocks.signInWithPopup,
  signOut: mocks.signOut, GoogleAuthProvider: mocks.GoogleAuthProvider,
  browserLocalPersistence: mocks.browserLocalPersistence,
}))

const config = { apiKey: 'test-api-key', authDomain: 'test.firebaseapp.com', projectId: 'test-project', appId: 'test-app' }
afterEach(() => vi.clearAllMocks())

describe('Firebase Auth Preview adapter', () => {
  it('keeps local mode available when config is missing or incomplete', async () => {
    expect(validFirebasePreviewConfig({})).toBe(false)
    expect(validFirebasePreviewConfig({ ...config, appId: '' })).toBe(false)
    const adapter = createFirebaseAuthPreviewAdapter({})
    expect(adapter.configured).toBe(false)
    const onUser = vi.fn()
    adapter.subscribe(onUser, vi.fn())
    expect(onUser).toHaveBeenCalledWith(null)
    await expect(adapter.signIn()).rejects.toThrow('auth-unconfigured')
    expect(mocks.initializeApp).not.toHaveBeenCalled()
  })

  it('uses local persistence, a Google popup, and Firebase sign-out without asking for extra scopes', async () => {
    const adapter = createFirebaseAuthPreviewAdapter(config)
    const onUser = vi.fn()
    const unsubscribe = adapter.subscribe(onUser, vi.fn())
    const callback = mocks.onAuthStateChanged.mock.calls[0][1] as (user: unknown) => void
    callback({ uid: 'uid-1', displayName: 'Teacher', email: 'teacher@example.test', photoURL: null })
    expect(onUser).toHaveBeenCalledWith({ uid: 'uid-1', name: 'Teacher', email: 'teacher@example.test', photoURL: null })
    await adapter.signIn()
    expect(mocks.setPersistence).toHaveBeenCalledWith(expect.anything(), mocks.browserLocalPersistence)
    expect(mocks.signInWithPopup).toHaveBeenCalledWith(expect.anything(), expect.any(mocks.GoogleAuthProvider))
    expect(mocks.setPersistence.mock.invocationCallOrder[0]).toBeLessThan(mocks.signInWithPopup.mock.invocationCallOrder[0])
    await adapter.signOut()
    expect(mocks.signOut).toHaveBeenCalledTimes(1)
    unsubscribe()
  })
})
