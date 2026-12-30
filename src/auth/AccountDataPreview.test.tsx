// @vitest-environment jsdom
import { StrictMode, useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountDataPreview } from './AccountDataPreview'
import { usePreviewAccount } from './PreviewAccountContext'
import { useAccountSpaceExitGuard } from './AccountSpaceExitContext'
import type { AuthAdapter, AuthIdentity } from './firebaseAuthPreview'
import { anonymousFixture, deferred, entries, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { accountSpacePrefix, establishAccountSpace, IDENTITY_FENCE_KEY, inspectAccountSpace,
  publishSpaceIdentity, readLastSpace, rememberSpace } from '../data/accountSpacesV11'
import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY } from '../data/v11Keys'
import { useAppDataV11 } from '../hooks/useAppDataV11'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import { registerV11StorageScope, v11StorageScope } from '../data/v11StorageScope'

const a: AuthIdentity = { uid: 'a', name: 'Teacher A', email: 'a@example.test', photoURL: null }
const b: AuthIdentity = { ...a, uid: 'b', name: 'Teacher B' }
const owner = (user: AuthIdentity) => ({ projectId: 'firebase-dev', uid: user.uid })
function fixture() {
  let onUser: ((user: AuthIdentity | null) => void) | undefined
  const verifyIdentity = vi.fn(async (_uid: string) => { void _uid })
  const signOut = vi.fn(async () => { onUser?.(null) })
  const auth: AuthAdapter = { configured: true, projectId: 'firebase-dev', verifyIdentity,
    subscribe: (callback) => { onUser = callback; return () => { onUser = undefined } },
    signIn: vi.fn(async () => undefined), signOut }
  return { auth, verifyIdentity, signOut, emit: (user: AuthIdentity | null) => act(() => { onUser?.(user) }) }
}
let mountedStores: TeachingStoreV11[] = []
function Workspace({ store }: { store: TeachingStoreV11 }) {
  const account = usePreviewAccount()!
  const [mountId] = useState(() => { mountedStores.push(store); return mountedStores.length })
  const host = useAppDataV11(store)
  const [editing, setEditing] = useState(false)
  const [leaving, setLeaving] = useState(false)
  useAccountSpaceExitGuard(editing, () => setLeaving(true), 100)
  return <section><p>Space: {v11StorageScope(store)?.owner?.uid ?? 'anonymous'}</p><p>Mount: {mountId}</p>
    <p>Host: {host.state.status}</p>
    <button onClick={() => setEditing(true)}>Edit draft</button>
    <button onClick={() => { void host.run((port, base) => port.renameOutline(base, {
      outlineId: base.data.courseOutlines[0].id, expectedRaw: JSON.stringify(base.data.courseOutlines[0]),
      name: 'Saved A plan', confirmed: true })).catch(() => undefined) }}>Save plan</button>
    <button onClick={() => { void account.signOut() }}>Sign out</button>
    {leaving && <button onClick={() => {
      store.setItem('toki-v11-teaching-local:p:t:draft:d', 'protected draft')
      setEditing(false); setLeaving(false)
    }}>Preserve draft and leave</button>}</section>
}
beforeEach(() => { queuedSpaceLocks(); mountedStores = [] })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('R6 account data Preview composition', () => {
  it('retains the anonymous workspace and asks before creating any account data', async () => {
    const f = fixture(), { backend, source } = await anonymousFixture(), before = entries(source)
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(null)
    fireEvent.click(screen.getByRole('button', { name: '使用本機模式' }))
    expect(await screen.findByText('Space: anonymous')).toBeTruthy()
    f.emit(a)
    expect(await screen.findByRole('dialog', { name: '設定帳戶資料空間' })).toBeTruthy()
    expect(inspectAccountSpace(backend, owner(a))).toBeNull()
    expect(entries(source)).toEqual(before)
    fireEvent.click(screen.getByRole('button', { name: '維持原資料，建立獨立空間' }))
    expect(await screen.findByText('Space: a')).toBeTruthy()
    expect((await createTeachingHostV11(mountedStores.at(-1)!).read()).data.projects).toEqual([])
    expect(entries(source)).toEqual(before)
    expect(f.verifyIdentity).toHaveBeenCalledWith(a.uid)
  })

  it('cancels first-use setup without associating data with the account', async () => {
    const f = fixture(), { backend, source } = await anonymousFixture(), before = entries(source)
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a)
    fireEvent.click(await screen.findByRole('button', { name: '取消' }))
    expect(await screen.findByRole('button', { name: '使用本機模式' })).toBeTruthy()
    expect(f.signOut).toHaveBeenCalledTimes(1)
    expect(inspectAccountSpace(backend, owner(a))).toBeNull()
    expect(entries(source)).toEqual(before)
  })

  it('uses a newly mounted Host for each verified account and never reuses another account draft', async () => {
    const f = fixture(), { backend, source } = await anonymousFixture()
    await establishAccountSpace(backend, owner(a), 'copy', () => true)
    await establishAccountSpace(backend, owner(b), 'empty', () => true)
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); expect(await screen.findByText('Space: a')).toBeTruthy()
    const first = mountedStores.at(-1)!
    fireEvent.click(screen.getByRole('button', { name: 'Edit draft' }))
    f.emit(b)
    expect(await screen.findByRole('button', { name: 'Preserve draft and leave' })).toBeTruthy()
    expect(screen.queryByText('Space: b')).toBeNull()
    await expect(createTeachingHostV11(first).manage(await createTeachingHostV11(first).read(), (d) => d)).rejects.toThrow('space-session-revoked')
    fireEvent.click(screen.getByRole('button', { name: 'Preserve draft and leave' }))
    expect(await screen.findByText('Space: b')).toBeTruthy()
    expect(Object.is(mountedStores.at(-1), first)).toBe(false)
    expect(backend.getItem(accountSpacePrefix(owner(a)) + 'toki-v11-teaching-local:p:t:draft:d')).toBe('protected draft')
    expect(mountedStores.at(-1)!.getItem('toki-v11-teaching-local:p:t:draft:d')).toBeNull()
    expect(source.getItem('toki-v11-teaching-local:p:t:draft:d')).toBeNull()
    expect(() => first.setItem('toki-v11-teaching-local:p:t:draft:d', 'late')).toThrow('space-session-closed')
  })

  it('ignores an earlier verification that finishes after a rapid A to B switch', async () => {
    const f = fixture(), { backend } = await anonymousFixture(), delay = deferred()
    await establishAccountSpace(backend, owner(a), 'empty', () => true)
    await establishAccountSpace(backend, owner(b), 'empty', () => true)
    f.verifyIdentity.mockImplementation(async (uid) => { if (uid === a.uid) await delay.promise })
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a)
    await waitFor(() => expect(f.verifyIdentity).toHaveBeenCalledWith('a'))
    f.emit(b)
    expect(await screen.findByText('Space: b')).toBeTruthy()
    await act(async () => { delay.resolve(); await delay.promise })
    expect(screen.queryByText('Space: a')).toBeNull()
    expect(readLastSpace(backend, 'firebase-dev')?.uid).toBe('b')
  })

  it('returns to Welcome on sign-out, preserving account bytes, backups, and the last-space pointer', async () => {
    const f = fixture(), { backend } = await anonymousFixture()
    const space = await establishAccountSpace(backend, owner(a), 'copy', () => true), before = entries(space.store)
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); await screen.findByText('Space: a')
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('button', { name: '使用 Google 帳戶登入' })).toBeTruthy()
    expect(entries(space.store)).toEqual(before)
    expect(readLastSpace(backend, 'firebase-dev')?.uid).toBe(a.uid)
    expect(screen.queryByText('Space: anonymous')).toBeNull()
  })

  it('allows cached identity offline only for the last established account space', async () => {
    const f = fixture(), { backend } = await anonymousFixture()
    await establishAccountSpace(backend, owner(a), 'copy', () => true)
    rememberSpace(backend, owner(a), 'Teacher A')
    vi.stubGlobal('navigator', { ...navigator, onLine: false })
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a)
    expect(await screen.findByText('Space: a')).toBeTruthy()
    expect(screen.getByText(/離線使用上次已選定/)).toBeTruthy()
    expect(f.verifyIdentity).not.toHaveBeenCalled()
    f.emit(b)
    expect(await screen.findByText(/無法重新驗證目前 Google 帳戶/)).toBeTruthy()
    expect(screen.queryByText('Space: b')).toBeNull()
    expect(readLastSpace(backend, 'firebase-dev')?.uid).toBe(a.uid)
  })

  it('uses the approved Modal to resume only the last account after sign-out, keeping anonymous data separate', async () => {
    const f = fixture(), { backend, source } = await anonymousFixture(), before = entries(source)
    await establishAccountSpace(backend, owner(a), 'copy', () => true)
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); await screen.findByText('Space: a')
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    fireEvent.click(await screen.findByRole('button', { name: '使用本機模式' }))
    expect(await screen.findByRole('dialog', { name: '選擇本機資料空間' })).toBeTruthy()
    expect(screen.getByText(/上次選定帳戶：Teacher A/)).toBeTruthy()
    expect(screen.queryByText('Space: anonymous')).toBeNull()
    vi.stubGlobal('navigator', { ...navigator, onLine: false })
    fireEvent.click(screen.getByRole('button', { name: '離線開啟上次帳戶空間' }))
    expect(await screen.findByText('Space: a')).toBeTruthy()
    expect(screen.getByText(/目前無法驗證登入/)).toBeTruthy()
    expect(entries(source)).toEqual(before)
  })

  it('requires a connected explicit choice to reopen anonymous data after an account', async () => {
    const f = fixture(), { backend } = await anonymousFixture()
    await establishAccountSpace(backend, owner(a), 'copy', () => true)
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); await screen.findByText('Space: a')
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    fireEvent.click(await screen.findByRole('button', { name: '使用本機模式' }))
    fireEvent.click(await screen.findByRole('button', { name: '開啟未登入本機空間' }))
    expect(await screen.findByText('Space: anonymous')).toBeTruthy()
    expect(readLastSpace(backend, 'firebase-dev')?.uid).toBeNull()
  })

  it('keeps the old Host until the real writer receipt and hook verification complete', async () => {
    const f = fixture(), { backend } = await anonymousFixture(), receiptReady = deferred(), release = deferred()
    await establishAccountSpace(backend, owner(a), 'copy', () => true)
    await establishAccountSpace(backend, owner(b), 'empty', () => true)
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); await screen.findByText('Space: a'); await screen.findByText('Host: active')
    const store = mountedStores.at(-1)!, scope = v11StorageScope(store)!
    registerV11StorageScope(store, { ...scope, transaction: (operation) => scope.transaction!(async () => {
      const value = await operation(); receiptReady.resolve(); await release.promise; return value
    }) })
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await act(async () => { await receiptReady.promise })
    f.emit(b)
    expect(screen.queryByText('Space: b')).toBeNull()
    expect(screen.getByText('Space: a')).toBeTruthy()
    await act(async () => { release.resolve(); await release.promise })
    expect(await screen.findByText('Space: b')).toBeTruthy()
    expect(JSON.parse(backend.getItem(accountSpacePrefix(owner(a)) + APP_DATA_V11_KEY)!).courseOutlines[0].name).toBe('Saved A plan')
    expect((await createTeachingHostV11(mountedStores.at(-1)!).read()).data.projects).toEqual([])
  })

  it('requires confirmation to recover an interrupted account transaction through the existing V11 Recovery', async () => {
    const f = fixture(), { backend } = await anonymousFixture()
    await establishAccountSpace(backend, owner(a), 'copy', () => true)
    const key = accountSpacePrefix(owner(a)) + V11_ACTIVATION_KEY
    backend.setItem(key, JSON.stringify({ ...JSON.parse(backend.getItem(key)!), status: 'preparing' }))
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a)
    expect(await screen.findByRole('dialog', { name: '資料空間需要復原' })).toBeTruthy()
    expect(screen.queryByText('Space: a')).toBeNull()
    expect(JSON.parse(backend.getItem(key)!).status).toBe('preparing')
    fireEvent.click(screen.getByRole('button', { name: '確認完成原交易' }))
    expect(await screen.findByText('Space: a')).toBeTruthy()
    expect(JSON.parse(backend.getItem(key)!).status).toBe('active')
  })

  it('rejects a failed online identity verification without opening cached or anonymous data', async () => {
    const f = fixture(), { backend } = await anonymousFixture()
    await establishAccountSpace(backend, owner(a), 'copy', () => true)
    f.verifyIdentity.mockRejectedValueOnce({ code: 'auth/invalid-user-token' })
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a)
    expect(await screen.findByText(/無法重新驗證目前 Google 帳戶/)).toBeTruthy()
    expect(screen.queryByText('Space: a')).toBeNull()
    expect(screen.queryByText('Space: anonymous')).toBeNull()
    expect(readLastSpace(backend, 'firebase-dev')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '返回歡迎頁面' }))
    expect(await screen.findByRole('button', { name: '使用 Google 帳戶登入' })).toBeTruthy()
    expect(f.signOut).toHaveBeenCalledTimes(1)
  })

  it('stops on identity failure or target corruption rather than falling back to anonymous data', async () => {
    const f = fixture(), { backend, source } = await anonymousFixture(), before = entries(source)
    await establishAccountSpace(backend, owner(a), 'copy', () => true)
    backend.setItem(accountSpacePrefix(owner(a)) + APP_DATA_V11_KEY, 'damaged account')
    render(<StrictMode><AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview></StrictMode>)
    f.emit(a)
    expect(await screen.findByText(/無法安全開啟指定資料空間/)).toBeTruthy()
    expect(screen.queryByText('Space: anonymous')).toBeNull()
    expect(screen.queryByText('Space: a')).toBeNull()
    expect(entries(source)).toEqual(before)
    expect(backend.getItem(accountSpacePrefix(owner(a)) + APP_DATA_V11_KEY)).toBe('damaged account')
  })

  it('revokes the old account on a cross-tab fence before the Auth callback catches up', async () => {
    const f = fixture(), { backend } = await anonymousFixture()
    await establishAccountSpace(backend, owner(a), 'copy', () => true)
    render(<AccountDataPreview adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); await screen.findByText('Space: a')
    const old = mountedStores.at(-1)!, snapshot = await createTeachingHostV11(old).read()
    publishSpaceIdentity(backend, owner(b))
    await expect(createTeachingHostV11(old).manage(snapshot, (d) => d)).rejects.toThrow('space-session-revoked')
    fireEvent(window, new StorageEvent('storage', { key: IDENTITY_FENCE_KEY }))
    await waitFor(() => expect(screen.queryByText('Space: a')).toBeNull())
    expect(screen.queryByText('Space: b')).toBeNull()
  })
})
