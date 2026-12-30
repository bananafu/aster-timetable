import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createFirebaseAuthPreviewAdapter, type AuthAdapter, type AuthIdentity } from './firebaseAuthPreview'
import { LOCAL_MODE_KEY } from './previewAccountKey'
import { AccountContext } from './PreviewAccountContext'

function authMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '已取消 Google 登入。'
  if (code === 'auth/popup-blocked') return '瀏覽器封鎖了登入視窗，請允許彈出視窗後重試。'
  if (code === 'auth/network-request-failed') return '目前無法連線，請稍後重試或使用本機模式。'
  return '帳戶操作未完成，請稍後重試。'
}

function readLocalMode(store: Pick<Storage, 'getItem'>): boolean {
  try { return store.getItem(LOCAL_MODE_KEY) === '1' } catch { return false }
}

export interface PreviewAccountSession {
  ready: boolean
  user: AuthIdentity | null
  workspaceRequested: boolean
  welcome: ReactNode
  returnToWelcome: () => Promise<void>
}
export function PreviewAccountGate({ children, adapter, store = localStorage, renderSession, onIdentityObserved, onEnterLocal }: {
  children?: ReactNode
  renderSession?: (session: PreviewAccountSession) => ReactNode
  onIdentityObserved?: (user: AuthIdentity | null) => void
  onEnterLocal?: (enter: () => void) => void
  adapter?: AuthAdapter
  store?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
}) {
  const auth = useMemo(() => adapter ?? createFirebaseAuthPreviewAdapter(), [adapter])
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState<AuthIdentity | null>(null)
  const [localMode, setLocalMode] = useState(() => readLocalMode(store))
  const [forceWelcome, setForceWelcome] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const hadUser = useRef(false)

  useEffect(() => auth.subscribe((next) => {
    onIdentityObserved?.(next)
    if (hadUser.current && !next) {
      setForceWelcome(true)
      setLocalMode(false)
      try { store.removeItem(LOCAL_MODE_KEY) }
      catch {
        try { store.setItem(LOCAL_MODE_KEY, '0') }
        catch { setError('無法保存登出後的歡迎頁偏好；本次仍會顯示歡迎頁。') }
      }
    }
    if (next) {
      hadUser.current = true; setForceWelcome(false); setLocalMode(false); setError(null)
      try { store.removeItem(LOCAL_MODE_KEY) }
      catch {
        try { store.setItem(LOCAL_MODE_KEY, '0') }
        catch { setError('無法更新本機模式偏好；請檢查瀏覽器儲存空間。') }
      }
    }
    else hadUser.current = false
    setUser(next)
    setReady(true)
  }, () => { onIdentityObserved?.(null); setUser(null); setForceWelcome(true); setReady(true); setError('登入工作階段無法確認，請重新登入。') }), [auth, store, onIdentityObserved])

  const signIn = async () => {
    if (busy || !auth.configured) return
    setBusy(true); setError(null)
    try { await auth.signIn() }
    catch (cause) { setError(authMessage(cause)) }
    finally { setBusy(false) }
  }
  const signOut = async () => {
    if (busy || !user) return
    setBusy(true); setError(null)
    try {
      await auth.signOut()
      // Explicit sign-out must show Welcome even when local mode was selected earlier.
      setForceWelcome(true)
      setLocalMode(false)
      try { store.removeItem(LOCAL_MODE_KEY) }
      catch {
        try { store.setItem(LOCAL_MODE_KEY, '0') }
        catch { setError('無法保存登出後的歡迎頁偏好；本次仍會顯示歡迎頁。') }
      }
    } catch (cause) { setError(authMessage(cause)) }
    finally { setBusy(false) }
  }
  const enterLocal = () => {
    try { store.setItem(LOCAL_MODE_KEY, '1') } catch { /* Local mode remains usable this session. */ }
    setLocalMode(true); setForceWelcome(false); setError(null)
  }
  const returnToWelcome = async () => {
    if (user) { await signOut(); return }
    setLocalMode(false); setForceWelcome(true)
    try { store.removeItem(LOCAL_MODE_KEY) }
    catch { setError('無法保存歡迎頁偏好；本次仍會顯示歡迎頁。') }
  }
  const account = { user, configured: auth.configured, busy, error, signIn, signOut }
  const welcome = <main className="account-welcome"><section className="account-welcome-card">
          <div className="brand-mark" role="img" aria-label="Toki 品牌標誌">T</div>
          <h1>Toki</h1>
          <p>教學工作空間</p>
          <button type="button" className="primary-button" disabled={!auth.configured || busy} onClick={() => { void signIn() }}>使用 Google 帳戶登入</button>
          <button type="button" disabled={busy} onClick={() => onEnterLocal ? onEnterLocal(enterLocal) : enterLocal()}>使用本機模式</button>
          {!auth.configured && <p role="status">尚未設定 Firebase，仍可使用本機模式。</p>}
          {error && <p role="alert">{error}</p>}
        </section></main>
  const workspaceRequested = Boolean(user || localMode && !forceWelcome)
  return <AccountContext.Provider value={account}>
    {renderSession ? renderSession({ ready, user, workspaceRequested, welcome, returnToWelcome })
      : !ready ? <main className="account-welcome" role="status">正在確認登入狀態…</main>
        : workspaceRequested ? children : welcome}
  </AccountContext.Provider>
}
