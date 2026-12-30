// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountDataPreview } from './AccountDataPreview'
import type { AuthAdapter, AuthIdentity } from './firebaseAuthPreview'
import { usePreviewAccount } from './PreviewAccountContext'
import { V12RuntimeBoundary } from '../V12RuntimeBoundary'
import { useAppDataV11 } from '../hooks/useAppDataV11'
import { anonymousFixture, entries, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { accountSpacePrefix, establishAccountSpace, readLastSpace } from '../data/accountSpacesV11'
import { v11StorageScope } from '../data/v11StorageScope'
import { APP_DATA_V11_KEY } from '../data/v11Keys'
import { APP_DATA_V12_KEY } from '../data/v12Keys'
import { verifyV12Runtime } from '../data/activationV12'
import { createSpaceLease } from '../data/accountSpacesV11'
const a: AuthIdentity = { uid: 'a', name: 'Teacher A', email: 'a@example.test', photoURL: null }, b = { ...a, uid: 'b', name: 'Teacher B' }
const owner = (uid: string | null) => ({ projectId: 'firebase-dev', uid })
function authFixture() {
  let listener: ((identity: AuthIdentity | null) => void) | undefined
  const auth: AuthAdapter = { configured: true, projectId: 'firebase-dev', verifyIdentity: vi.fn(async () => undefined),
    subscribe: (next) => { listener = next; return () => { listener = undefined } }, signIn: vi.fn(async () => undefined), signOut: vi.fn(async () => { listener?.(null) }) }
  return { auth, emit: (identity: AuthIdentity | null) => act(() => { listener?.(identity) }) }
}
function Probe({ store }: { store: Parameters<typeof useAppDataV11>[0] }) {
  const host = useAppDataV11(store), account = usePreviewAccount()!
  return <section><p>Owner: {v11StorageScope(store)?.owner?.uid ?? 'anonymous'}</p><p>Version: {host.state.snapshot?.data.schemaVersion ?? 'pending'}</p>
    <button onClick={() => { void account.signOut() }}>Sign out</button></section>
}
function Workspace({ store }: { store: Parameters<typeof useAppDataV11>[0] }) {
  return <V12RuntimeBoundary store={store}>{(target) => <Probe store={target} />}</V12RuntimeBoundary>
}
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
describe('V12 account Runtime with the accepted login/logout/space boundary', () => {
  it('does not create data before first-use confirmation, initializes new A/B as V12, and switches namespaces', async () => {
    const f = authFixture(), { backend, source } = await anonymousFixture(), sourceBefore = entries(source)
    render(<AccountDataPreview enableV12 adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); await screen.findByRole('dialog', { name: '設定帳戶資料空間' })
    expect(backend.getItem(accountSpacePrefix(owner('a')) + APP_DATA_V12_KEY)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '維持原資料，建立獨立空間' }))
    await screen.findByText('Owner: a'); await screen.findByText('Version: 12')
    expect(backend.getItem(accountSpacePrefix(owner('a')) + APP_DATA_V11_KEY)).toBeNull()
    const aBefore = entries(createSpaceLease(backend, owner('a')).store)
    f.emit(b); fireEvent.click(await screen.findByRole('button', { name: '維持原資料，建立獨立空間' }))
    await screen.findByText('Owner: b'); await screen.findByText('Version: 12')
    expect(entries(createSpaceLease(backend, owner('a')).store)).toEqual(aBefore)
    f.emit(a); await screen.findByText('Owner: a'); await screen.findByText('Version: 12')
    expect(entries(source)).toEqual(sourceBefore)
  })
  it('reopens an existing V11 account for explicit upgrade, retaining anonymous/B data, then restores the V12 session', async () => {
    const f = authFixture(), { backend, source } = await anonymousFixture()
    const aSpace = await establishAccountSpace(backend, owner('a'), 'copy', () => true), bSpace = await establishAccountSpace(backend, owner('b'), 'copy', () => true)
    const sourceBefore = entries(source), bBefore = entries(bSpace.store)
    const first = render(<AccountDataPreview enableV12 adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); await screen.findByRole('dialog', { name: '升級至 V12 資料結構' })
    expect(screen.getByText('資料空間：a@example.test')).toBeTruthy()
    expect(backend.getItem(accountSpacePrefix(owner('a')) + APP_DATA_V12_KEY)).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'preview-class-empty：林老師課表' }))
    fireEvent.click(screen.getByRole('button', { name: '檢查升級資料' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: /我已確認班級歸屬/ }))
    fireEvent.click(screen.getByRole('button', { name: '確認升級並啟用' }))
    await screen.findByText('Version: 12')
    expect((await verifyV12Runtime(aSpace.store)).data.schemaVersion).toBe(12)
    expect(entries(source)).toEqual(sourceBefore); expect(entries(bSpace.store)).toEqual(bBefore)
    first.unmount(); render(<AccountDataPreview enableV12 adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); await screen.findByText('Owner: a'); await screen.findByText('Version: 12')
    expect(screen.queryByRole('dialog', { name: '升級至 V12 資料結構' })).toBeNull()
  })
  it('returns to welcome on logout and explicitly reopens the last V12 account offline without deleting data', async () => {
    const f = authFixture(), { backend } = await anonymousFixture()
    render(<AccountDataPreview enableV12 adapter={f.auth} backend={backend}>{(store) => <Workspace store={store} />}</AccountDataPreview>)
    f.emit(a); fireEvent.click(await screen.findByRole('button', { name: '維持原資料，建立獨立空間' }))
    await screen.findByText('Version: 12')
    const before = entries(createSpaceLease(backend, owner('a')).store)
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await screen.findByRole('button', { name: '使用本機模式' })
    expect(readLastSpace(backend, 'firebase-dev')?.uid).toBe('a')
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    fireEvent.click(screen.getByRole('button', { name: '使用本機模式' }))
    fireEvent.click(await screen.findByRole('button', { name: '離線開啟上次帳戶空間' }))
    await screen.findByText('Owner: a'); await screen.findByText('Version: 12')
    await waitFor(() => expect(entries(createSpaceLease(backend, owner('a')).store)).toEqual(before))
  })
})
