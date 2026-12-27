// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PreviewAccountGate } from './PreviewAccount'
import type { AuthAdapter, AuthIdentity } from './firebaseAuthPreview'
import { LOCAL_MODE_KEY } from './previewAccountKey'
import { usePreviewAccount } from './PreviewAccountContext'
import { Sidebar } from '../components/Sidebar'

function fixture(configured = true) {
  let notify: ((user: AuthIdentity | null) => void) | null = null
  let fail: (() => void) | null = null
  const signIn = vi.fn<() => Promise<void>>(async () => undefined)
  const signOut = vi.fn<() => Promise<void>>(async () => { notify?.(null) })
  const adapter: AuthAdapter = { configured,
    subscribe: (onUser, onError) => { notify = onUser; fail = onError; return () => { notify = null; fail = null } },
    signIn, signOut }
  const emit = (user: AuthIdentity | null) => { act(() => { notify?.(user) }) }
  return { adapter, signIn, signOut, emit, fail: () => act(() => { fail?.() }) }
}
const teacher = { uid: 'uid-a', name: 'Teacher A', email: 'a@example.test', photoURL: null }
function Workspace() {
  const account = usePreviewAccount()!
  return <section><p>Existing workspace: {account.user?.name || 'local'}</p>
    <button onClick={() => { void account.signIn() }}>Sign in</button>
    <button onClick={() => { void account.signOut() }}>Sign out</button>
    {account.error && <p role="alert">{account.error}</p>}</section>
}
const mount = (adapter: AuthAdapter) => render(<PreviewAccountGate adapter={adapter}><Workspace /></PreviewAccountGate>)
beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('opt-in account Preview', () => {
  it('shows the account entry at the sidebar bottom and blocks sign-out during an operation', () => {
    const f = fixture()
    const onAccountSignOut = vi.fn()
    render(<PreviewAccountGate adapter={f.adapter}><Sidebar activePage="dashboard" onNavigate={vi.fn()}
      open={false} onOpen={vi.fn()} onClose={vi.fn()} storageStatus="saved"
      projects={[]} activeProjectId={null} onProjectChange={vi.fn()} subjectCount={0} classCount={0}
      collapsed={false} onCollapsedChange={vi.fn()} accountExitBlocked onAccountSignOut={onAccountSignOut} />
    </PreviewAccountGate>)
    f.emit(teacher)
    fireEvent.click(screen.getByRole('button', { name: '帳戶' }))
    expect(screen.getByText('a@example.test')).toBeTruthy()
    expect(screen.getByRole('button', { name: '登出' }).hasAttribute('disabled')).toBe(true)
    expect(onAccountSignOut).not.toHaveBeenCalled()
  })

  it('shows Welcome first and persists the local-mode choice even with missing Firebase config', () => {
    const f = fixture(false)
    const first = mount(f.adapter)
    f.emit(null)
    expect(screen.getByText('Toki')).toBeTruthy()
    expect(screen.getByRole('button', { name: '使用 Google 帳戶登入' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '使用本機模式' }))
    expect(screen.getByText('Existing workspace: local')).toBeTruthy()
    expect(localStorage.getItem(LOCAL_MODE_KEY)).toBe('1')
    first.unmount()
    mount(f.adapter)
    f.emit(null)
    expect(screen.getByText('Existing workspace: local')).toBeTruthy()
  })

  it('waits for session initialization and restores a signed-in user without Welcome flashing', () => {
    const f = fixture()
    localStorage.setItem(LOCAL_MODE_KEY, '1')
    mount(f.adapter)
    expect(screen.getByText('正在確認登入狀態…')).toBeTruthy()
    expect(screen.queryByText('Toki')).toBeNull()
    f.emit(teacher)
    expect(screen.getByText('Existing workspace: Teacher A')).toBeTruthy()
    expect(screen.queryByText('Toki')).toBeNull()
    expect(localStorage.getItem(LOCAL_MODE_KEY)).toBeNull()
  })

  it.each([
    ['auth/popup-closed-by-user', '已取消 Google 登入'],
    ['auth/popup-blocked', '封鎖了登入視窗'],
    ['auth/network-request-failed', '無法連線'],
    ['auth/invalid-credential', '帳戶操作未完成'],
  ])('keeps Welcome usable after %s', async (code, message) => {
    const f = fixture()
    f.signIn.mockRejectedValueOnce({ code })
    mount(f.adapter); f.emit(null)
    fireEvent.click(screen.getByRole('button', { name: '使用 Google 帳戶登入' }))
    expect((await screen.findByRole('alert')).textContent).toContain(message)
    expect(screen.getByRole('button', { name: '使用本機模式' })).toBeTruthy()
  })

  it('accepts a real adapter success event and reacts to cross-tab sign-in and session loss', async () => {
    const f = fixture()
    f.signIn.mockImplementationOnce(async () => { f.emit(teacher) })
    mount(f.adapter); f.emit(null)
    fireEvent.click(screen.getByRole('button', { name: '使用 Google 帳戶登入' }))
    expect(await screen.findByText('Existing workspace: Teacher A')).toBeTruthy()
    f.emit(null)
    expect(screen.getByText('Toki')).toBeTruthy()
    f.emit({ ...teacher, uid: 'uid-b', name: 'Teacher B' })
    expect(screen.getByText('Existing workspace: Teacher B')).toBeTruthy()
    f.fail()
    expect(screen.getByText('登入工作階段無法確認，請重新登入。')).toBeTruthy()
  })

  it('returns to Welcome after sign-out and leaves canonical, backup, and draft bytes untouched', async () => {
    const f = fixture()
    const protectedEntries = {
      'aster-timetable-data-v11': '{"canonical":true}',
      'aster-timetable-data-v11-activation-v1': '{"revision":1}',
      'toki-disposable-v11-preview:toki-v11-evidence:backup': '{"backup":true}',
      'toki-disposable-v11-preview:toki-v11-teaching-local:project:table:draft:record': '{"draft":true}',
    }
    Object.entries(protectedEntries).forEach(([key, value]) => localStorage.setItem(key, value))
    localStorage.setItem(LOCAL_MODE_KEY, '1')
    mount(f.adapter); f.emit(null); f.emit(teacher)
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(screen.getByText('Toki')).toBeTruthy())
    expect(f.signOut).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(LOCAL_MODE_KEY)).toBeNull()
    Object.entries(protectedEntries).forEach(([key, value]) => expect(localStorage.getItem(key)).toBe(value))
  })

  it('does not restore an old local-mode choice after another tab signs out', () => {
    const f = fixture()
    localStorage.setItem(LOCAL_MODE_KEY, '1')
    const first = mount(f.adapter)
    f.emit(teacher)
    f.emit(null)
    expect(screen.getByText('Toki')).toBeTruthy()
    expect(localStorage.getItem(LOCAL_MODE_KEY)).toBeNull()
    first.unmount()
    mount(f.adapter)
    f.emit(null)
    expect(screen.getByText('Toki')).toBeTruthy()
  })
})
