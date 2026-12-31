import { hasV13Artifacts } from '../data/v13Keys'
import { initializeV13Space, verifyV13Runtime } from '../data/activationV13'
import { hasV12Artifacts } from '../data/v12Keys'
import { verifyV12Runtime } from '../data/activationV12'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PreviewAccountGate, type PreviewAccountSession } from './PreviewAccount'
import { createFirebaseAuthPreviewAdapter, type AuthAdapter, type AuthIdentity } from './firebaseAuthPreview'
import { usePreviewAccount } from './PreviewAccountContext'
import { AccountSpaceExitContext, type SpaceExitGuard, type SpaceExitRegistry } from './AccountSpaceExitContext'
import { Modal } from '../components/Modal'
import { initializeV11PreviewFixture, type TeachingStoreV11 } from '../data/v11PreviewFixture'
import { canResumeLastSpace, createSpaceLease, establishAccountSpace, IDENTITY_FENCE_KEY,
  inspectAccountSpace, LAST_SPACE_KEY, publishSpaceIdentity, readLastSpace,
  rememberSpace, type LastSpace, type SpaceLease, type SpaceOwner } from '../data/accountSpacesV11'
import { inspectV11Recovery, resolveV11Transaction, type V11RecoveryInspection } from '../data/recoveryV11'
import { exportV11RecoveryEvidence } from '../data/storageV11'
import { createTeachingHostV11 } from '../data/teachingHostV11'

interface Runtime {
  generation: number; observed: string | null | undefined; lease: SpaceLease | null; error: string | null
}
interface ActiveSpace { lease: SpaceLease; generation: number; intent: string; offline: boolean; label: string }
type LocalRequest = { mode: 'anonymous' } | { mode: 'offline'; last: LastSpace }
interface Recovery { lease: SpaceLease; inspection: V11RecoveryInspection; generation: number; intent: string; offline: boolean; label: string }
interface Setup { owner: SpaceOwner; label: string; method: 'empty' | 'copy' | null; generation: number }
const sameOwner = (a: SpaceOwner, b: SpaceOwner) => a.projectId === b.projectId && a.uid === b.uid
const message = (e: unknown) => {
  const code = e instanceof Error ? e.message : e && typeof e === 'object' && 'code' in e ? String(e.code) : String(e)
  if (/auth|identity/.test(code)) return '無法重新驗證目前 Google 帳戶；資料未切換。請連線後重新登入。'
  if (/source|copy|evidence|readback/.test(code)) return '資料複製或完整性驗證未完成，來源與故障證據已保留。請勿重複覆寫資料。'
  return '無法安全開啟指定資料空間；原資料、草稿與備份保留，未切換至其他空間。'
}

/** Auth remains in the existing gate. This boundary controls only isolated local data leases. */
export function AccountDataPreview({ children, adapter, backend = localStorage, enableV12 = false }: {
  children: (store: TeachingStoreV11, auth: AuthAdapter) => ReactNode; adapter?: AuthAdapter; backend?: TeachingStoreV11; enableV12?: boolean
}) {
  const auth = useMemo(() => adapter ?? createFirebaseAuthPreviewAdapter(), [adapter])
  const projectId = auth.projectId ?? 'unconfigured-local'
  const runtime = useMemo<Runtime>(() => ({ generation: 0, observed: undefined, lease: null, error: null }), [])
  const [localRequest, setLocalRequest] = useState<LocalRequest | null>(null)
  const [localChoice, setLocalChoice] = useState<{ enter: () => void; last: LastSpace } | null>(null)
  const [localWarning, setLocalWarning] = useState<string | null>(null)
  const observe = useCallback((user: AuthIdentity | null) => {
    const uid = user?.uid ?? null
    if (runtime.observed === uid) return
    runtime.observed = uid; runtime.generation++; runtime.lease?.freeze()
    try { publishSpaceIdentity(backend, { projectId, uid }); runtime.error = null }
    catch { runtime.error = '無法確認跨分頁帳戶狀態，資料空間已停止新的寫入。' }
  }, [backend, projectId, runtime])
  const enterLocal = useCallback((enter: () => void) => {
    try {
      const last = readLastSpace(backend, projectId)
      if (last?.uid) {
        setLocalWarning(null); setLocalChoice({ enter, last })
        return
      }
      setLocalWarning(null); setLocalRequest({ mode: 'anonymous' }); enter()
    } catch (e) { setLocalWarning(message(e)) }
  }, [backend, projectId])
  const chooseLocal = (mode: 'anonymous' | 'offline') => {
    if (!localChoice) return
    try {
      const latest = readLastSpace(backend, projectId)
      if (!latest || !sameOwner(latest, localChoice.last) || !canResumeLastSpace(backend, latest)) throw new Error('auth/last-space-changed')
      if (mode === 'anonymous' && !navigator.onLine) throw new Error('auth/online-space-switch-required')
      setLocalRequest(mode === 'anonymous' ? { mode } : { mode, last: latest })
      localChoice.enter(); setLocalChoice(null); setLocalWarning(null)
    } catch (e) { setLocalWarning(message(e)) }
  }
  return <><PreviewAccountGate adapter={auth} store={backend} onIdentityObserved={observe} onEnterLocal={enterLocal}
    renderSession={(session) => <SpaceBoundary auth={auth} backend={backend} runtime={runtime}
      projectId={projectId} enableV12={enableV12} session={session} localWarning={localWarning} localRequest={localRequest}>{children}</SpaceBoundary>} />
    {localChoice && <Modal trapFocus title="選擇本機資料空間" onClose={() => setLocalChoice(null)}>
      <div className="form-grid"><p className="full">未登入本機資料與帳戶離線資料是不同空間。上次選定帳戶：{localChoice.last.label}。</p>
        <p className="full">離線開啟只使用此裝置上次選定的資料，不代表已重新驗證 Google 登入，也不會上傳或合併資料。</p>
        {!navigator.onLine && <p className="full">目前離線，僅能開啟上次選定的資料空間。</p>}
        <div className="form-actions full"><button onClick={() => setLocalChoice(null)}>取消</button>
          <button disabled={!navigator.onLine} onClick={() => chooseLocal('anonymous')}>開啟未登入本機空間</button>
          <button className="primary-button" onClick={() => chooseLocal('offline')}>離線開啟上次帳戶空間</button>
        </div></div>
    </Modal>}
  </>
}

function SpaceBoundary({ auth, backend, runtime, projectId, session, children, localWarning, localRequest, enableV12 }: {
  auth: AuthAdapter; backend: TeachingStoreV11; runtime: Runtime; projectId: string; session: PreviewAccountSession
  children: (store: TeachingStoreV11, auth: AuthAdapter) => ReactNode; localWarning: string | null; localRequest: LocalRequest | null; enableV12: boolean
}) {
  const account = usePreviewAccount()!
  const [active, setActive] = useState<ActiveSpace | null>(null)
  const [recovery, setRecovery] = useState<Recovery | null>(null)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [phase, setPhase] = useState<'loading' | 'welcome' | 'leaving' | 'setup' | 'active' | 'blocked'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [exitVersion, setExitVersion] = useState(0)
  const guards = useRef(new Set<SpaceExitGuard>())
  const setupBusy = useRef(false)
  const [working, setWorking] = useState(false)
  const alive = useRef(true)
  const registry = useMemo<SpaceExitRegistry>(() => ({
    register: (guard) => { guards.current.add(guard); setExitVersion((n) => n + 1)
      return () => { guards.current.delete(guard); setExitVersion((n) => n + 1) } },
    changed: () => setExitVersion((n) => n + 1),
  }), [])
  const eligible = useCallback((owner: SpaceOwner, generation: number, offline = false) => {
    if (!alive.current || runtime.generation !== generation || runtime.error) return false
    try {
      if (offline) {
        const last = readLastSpace(backend, projectId)
        return !!last && sameOwner(last, owner) && canResumeLastSpace(backend, last)
      }
      return runtime.observed === owner.uid && backend.getItem(IDENTITY_FENCE_KEY) === JSON.stringify(owner)
    } catch { return false }
  }, [runtime, backend, projectId])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false; runtime.generation++
      const lease = runtime.lease; runtime.lease = null
      lease?.freeze(); void lease?.drain().then(() => lease.close())
    }
  }, [runtime])
  useEffect(() => {
    const external = (event: StorageEvent) => {
      if (event.key !== null && event.key !== IDENTITY_FENCE_KEY && event.key !== LAST_SPACE_KEY) return
      const lease = runtime.lease
      if (lease && !eligible(lease.owner, runtime.generation, active?.offline)) {
        lease.freeze(); runtime.generation++; setRetry((n) => n + 1)
      }
    }
    window.addEventListener('storage', external)
    return () => window.removeEventListener('storage', external)
  }, [runtime, eligible, active?.offline])
  const uid = session.user?.uid ?? null
  const intent = !session.workspaceRequested ? 'welcome' : uid === null ? `local:${localRequest?.mode ?? 'last'}` : `account:${uid}`
  useEffect(() => {
    if (!session.ready || setupBusy.current) return
    const generation = runtime.generation
    if (active?.generation === generation && active.intent === intent) return
    let cancelled = false
    const transition = async () => {
      const old = runtime.lease
      old?.freeze()
      await old?.drain()
      if (cancelled || generation !== runtime.generation) return
      const blocker = [...guards.current].sort((a, b) => b.priority - a.priority).find((guard) => guard.blocked())
      if (blocker) { setPhase('leaving'); blocker.request(); return }
      old?.close(); runtime.lease = null; setActive(null); setSetup(null); setRecovery(null); setError(null)
      if (runtime.error) throw new Error(runtime.error)
      if (intent === 'welcome') { setPhase('welcome'); return }
      setPhase('loading')
      let owner: SpaceOwner = { projectId, uid }
      let offline = false
      let label = session.user?.name || session.user?.email || '本機模式'
      if (uid !== null) {
        try {
          if (!navigator.onLine || !auth.verifyIdentity) throw new Error('auth/online-verification-required')
          await auth.verifyIdentity(uid)
        } catch (cause) {
          const code = cause && typeof cause === 'object' && 'code' in cause ? String(cause.code) : ''
          const last = readLastSpace(backend, projectId)
          if ((navigator.onLine && code !== 'auth/network-request-failed') || !last || !sameOwner(last, owner)
            || !canResumeLastSpace(backend, last)) throw cause
          offline = true
        }
        if (cancelled || generation !== runtime.generation) return
        if (!eligible(owner, generation, offline)) throw new Error('auth/identity-changed')
        const existing = inspectAccountSpace(backend, owner)
        if (!existing || existing.status === 'preparing') {
          if (offline) throw new Error('auth/online-setup-required')
          setSetup({ owner, label, method: existing?.method ?? null, generation }); setPhase('setup'); return
        }
      } else {
        const last = readLastSpace(backend, projectId)
        const requested = localRequest ?? (last?.uid ? { mode: 'offline' as const, last } : { mode: 'anonymous' as const })
        if (requested.mode === 'offline') {
          if (!last || !sameOwner(last, requested.last) || !canResumeLastSpace(backend, last)) throw new Error('auth/last-space-changed')
          owner = { projectId, uid: last.uid }; offline = true; label = last.label
          if (inspectAccountSpace(backend, owner)?.status !== 'ready') throw new Error('space-setup-required')
        } else if (!navigator.onLine && last?.uid) throw new Error('auth/online-space-switch-required')
      }
      const lease = createSpaceLease(backend, owner, () => eligible(owner, generation, offline))
      try {
        if (owner.uid === null && !lease.store.length) {
          if (enableV12) await initializeV13Space(lease.store, true); else await initializeV11PreviewFixture(lease.store)
        }
        if (hasV13Artifacts(lease.store) || hasV12Artifacts(lease.store)) {
          // The child version boundary owns explicit activation/Recovery; no data Host mounts before it verifies.
          try { await (hasV13Artifacts(lease.store) ? verifyV13Runtime(lease.store) : verifyV12Runtime(lease.store)) } catch {
            // The shared version boundary must handle this namespace before mounting its data Host.
          }
        } else await createTeachingHostV11(lease.store).read()
      } catch (cause) {
        if (cancelled || generation !== runtime.generation) { lease.close(); return }
        const inspection = await inspectV11Recovery(lease.store)
        runtime.lease = lease
        setRecovery({ lease, inspection, generation, intent, offline, label })
        setError(message(cause)); setPhase('blocked'); return
      }
      if (cancelled || !eligible(owner, generation, offline)) { lease.freeze(); await lease.drain(); lease.close(); return }
      if (!hasV13Artifacts(lease.store) && !hasV12Artifacts(lease.store)) rememberSpace(backend, owner, label)
      else try { await (hasV13Artifacts(lease.store) ? verifyV13Runtime(lease.store) : verifyV12Runtime(lease.store)); rememberSpace(backend, owner, label) } catch { /* Unverified upgrade never changes last confirmed selection. */ }
      runtime.lease = lease; setActive({ lease, generation, intent, offline, label }); setPhase('active')
    }
    void transition().catch((e) => { if (!cancelled && generation === runtime.generation) { setError(message(e)); setPhase('blocked') } })
    return () => { cancelled = true }
  }, [session.ready, uid, intent, runtime, backend, projectId, auth, retry, exitVersion, eligible, active, session.user, localRequest, enableV12])

  const establish = async (method: 'empty' | 'copy') => {
    if (!setup || setupBusy.current) return
    setupBusy.current = true; setWorking(true); setError(null)
    try {
      if (!navigator.onLine || !auth.verifyIdentity) throw new Error('auth/online-verification-required')
      await auth.verifyIdentity(setup.owner.uid!)
      const lease = await establishAccountSpace(backend, setup.owner, method,
        () => eligible(setup.owner, setup.generation), enableV12 ? 13 : 11)
      if (!eligible(setup.owner, setup.generation)) { lease.freeze(); await lease.drain(); lease.close(); throw new Error('auth/identity-changed') }
      rememberSpace(backend, setup.owner, setup.label)
      runtime.lease = lease
      setActive({ lease, generation: setup.generation, intent: `account:${setup.owner.uid}`, offline: false, label: setup.label })
      setSetup(null); setPhase('active')
    } catch (e) { if (alive.current) setError(message(e)) }
    finally {
      setupBusy.current = false
      if (alive.current) { setWorking(false); if (runtime.generation !== setup.generation) setRetry((n) => n + 1) }
    }
  }
  const recover = async (action: 'complete' | 'restore') => {
    if (!recovery?.inspection.identity || setupBusy.current) return
    setupBusy.current = true; setWorking(true)
    try {
      if (!eligible(recovery.lease.owner, recovery.generation, recovery.offline)) throw new Error('auth/identity-changed')
      await resolveV11Transaction(recovery.lease.store, { identity: recovery.inspection.identity, action, acknowledged: true })
      await createTeachingHostV11(recovery.lease.store).read()
      if (!eligible(recovery.lease.owner, recovery.generation, recovery.offline)) throw new Error('auth/identity-changed')
      rememberSpace(backend, recovery.lease.owner, recovery.label)
      setActive({ lease: recovery.lease, generation: recovery.generation, intent: recovery.intent, offline: recovery.offline, label: recovery.label })
      setRecovery(null); setError(null); setPhase('active')
    } catch (e) { if (alive.current) setError(message(e)) }
    finally { setupBusy.current = false; if (alive.current) { setWorking(false); if (runtime.generation !== recovery.generation) setRetry((n) => n + 1) } }
  }
  const exportRecovery = () => {
    if (!recovery) return
    try {
      const raw = exportV11RecoveryEvidence(recovery.lease.store)
      const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'toki-account-recovery.json'; anchor.click()
      URL.revokeObjectURL(url)
    } catch (e) { setError(message(e)) }
  }
  return <AccountSpaceExitContext.Provider value={registry}>
    {active && <div key={`${active.lease.id}:${active.generation}`}>
      {phase === 'leaving' && <p role="status">帳戶已變更，請先處理原資料空間（{active.label}）未儲存的內容。新操作已暫停。</p>}
      {active.offline && <p role="status">離線使用上次已選定的帳戶資料空間：{active.label}。目前無法驗證登入。</p>}
      {error && <p role="alert">{error}</p>}
      {children(active.lease.store, auth)}
    </div>}
    {!active && (phase === 'welcome' || phase === 'blocked' || !session.workspaceRequested ? session.welcome
      : <main className="account-welcome" role="status">正在確認資料空間…</main>)}
    {localWarning && <p role="alert">{localWarning}</p>}
    {!active && !recovery && !setup && phase === 'blocked' && error && <Modal trapFocus title="無法開啟資料空間" onClose={() => { void session.returnToWelcome() }}>
      <div className="form-grid"><p className="full form-error" role="alert">{error}</p>
        <div className="form-actions full"><button disabled={account.busy} onClick={() => { void session.returnToWelcome() }}>返回歡迎頁面</button></div>
      </div></Modal>}
    {recovery && <Modal trapFocus title="資料空間需要復原" onClose={() => { if (!working) void session.returnToWelcome() }}>
      <div className="form-grid"><p className="full">{recovery.label} 的資料尚未通過完整驗證。只處理此資料空間，原資料與故障證據保持保留。</p>
        {error && <p className="full form-error" role="alert">{error}</p>}
        <div className="form-actions full"><button disabled={working} onClick={() => { void session.returnToWelcome() }}>取消</button>
          <button disabled={working} onClick={exportRecovery}>匯出此空間故障證據</button>
          {recovery.inspection.canComplete && <button className="primary-button" disabled={working} onClick={() => { void recover('complete') }}>確認完成原交易</button>}
          {recovery.inspection.canRestore && <button disabled={working} onClick={() => { void recover('restore') }}>確認還原交易前資料</button>}
        </div></div>
    </Modal>}
    {setup && <Modal trapFocus title="設定帳戶資料空間" onClose={() => { if (!working) void session.returnToWelcome() }}>
      <div className="form-grid"><p className="full">{setup.label}：原未登入資料保持不變，不會自動複製或合併。</p>
        {setup.method && <p className="full">上次設定尚未完成；只會重試原先選擇，保留來源與故障證據。若尚無已驗證的複製快照，會重新驗證目前未登入資料。</p>}
        {error && <p className="full form-error" role="alert">{error}</p>}
        <div className="form-actions full"><button disabled={working} onClick={() => { void session.returnToWelcome() }}>取消</button>
          {(!setup.method || setup.method === 'empty') && <button disabled={working} onClick={() => { void establish('empty') }}>{setup.method ? '繼續建立獨立空間' : '維持原資料，建立獨立空間'}</button>}
          {(!setup.method || setup.method === 'copy') && <button className="primary-button" disabled={working} onClick={() => { void establish('copy') }}>{setup.method ? '繼續已確認的資料複製' : '複製未登入資料至此帳戶'}</button>}
        </div></div>
    </Modal>}
  </AccountSpaceExitContext.Provider>
}
