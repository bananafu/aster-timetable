import { V13RuntimeBoundary } from './V13RuntimeBoundary'
import { V12RuntimeBoundary } from './V12RuntimeBoundary'
import { TeachingRuntimeWorkspace } from './TeachingRuntimeWorkspace'
import { initializeV13Space } from './data/activationV13'
import { v11StorageScope } from './data/v11StorageScope'
import { AccountDataPreview } from './auth/AccountDataPreview'
import type { TeachingStoreV11 } from './data/v11PreviewFixture'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import App from './App'
import { FormalV9RecoveryPage } from './components/FormalV9RecoveryPage'
import { Modal } from './components/Modal'
import { preflightFreshV9 } from './data/initializeFreshV9'
import { TOKI_LEGACY_DATA_KEYS } from './data/storageV8'
import { FormalV9Composition } from './FormalV9Composition'
import { FormalV10Composition, FormalV10Recovery } from './FormalV10Composition'
import { createFormalV9RecoveryCoordinator, type FormalV9RecoveryActionResult,
  type FormalV9RecoverySnapshot } from './formalV9Recovery'
import { hasActiveFormalV9Structure, inspectFormalRuntime, isV9RuntimeStorageKey,
  type FormalRuntimeDecision } from './formalRuntime'

const Upgrade13Preview = import.meta.env.DEV ? lazy(() => import('./V13UpgradePreview').then((module) => ({ default: module.V13UpgradePreview }))) : null
const Sync13Preview = import.meta.env.DEV ? lazy(() => import('./R6SyncPreview').then((module) => ({ default: module.R6SyncPreview }))) : null
const UpgradePreview = import.meta.env.DEV ? lazy(() => import('./V12UpgradePreview').then((module) => ({ default: module.V12UpgradePreview }))) : null
const LocalPreview = import.meta.env.DEV
  ? lazy(() => import('./V9LocalPreview').then((module) => ({ default: module.V9LocalPreview }))) : null
const TeachingPreview = import.meta.env.DEV
  ? lazy(() => import('./V11TeachingPreview').then((module) => ({ default: module.V11TeachingPreview }))) : null
const AccountTeachingPreview = import.meta.env.DEV
  ? lazy(() => import('./V11TeachingPreview').then((module) => ({ default: module.V11AccountPreview }))) : null

const isLocalV9PreviewHost = (development: boolean, hostname: string) =>
  development && (hostname === 'localhost' || hostname === '127.0.0.1')

type FormalEntryState = { kind: 'checking' | 'cancelled' }
  | { kind: 'fresh'; pending: boolean; error: string | null }
  | { kind: 'recovery'; snapshot: FormalV9RecoverySnapshot; error: string | null }
  | { kind: 'runtime'; decision: FormalRuntimeDecision }

const blocked = (): FormalEntryState => ({ kind: 'runtime',
  decision: { runtime: 'blocked-v9', v9Status: 'unknown-evidence' } })

/** The existing V7 App may mount only for its recognized legacy data keys. */
function hasOnlyLegacyEvidence(storage: TeachingStoreV11): boolean {
  try {
    const legacy = new Set<string>(TOKI_LEGACY_DATA_KEYS)
    if (![...legacy].some((key) => storage.getItem(key) !== null)) return false
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key === null || ((key.startsWith('aster-timetable-') || key.startsWith('toki-v9-'))
        && !legacy.has(key))) return false
    }
    return true
  } catch { return false }
}

function freshV12Error(cause: unknown) {
  const code = cause instanceof Error ? cause.message : ''
  if (/existing|conflict|source/.test(code)) return '資料狀態已變更，無法建立空白工作環境。'
  if (/lock/.test(code)) return '無法取得資料鎖，初始化已停止。'
  if (/backup/.test(code)) return '備份驗證失敗，初始化已停止。'
  if (/candidate/.test(code)) return '工作環境寫入失敗，初始化未完成。'
  if (/activation|receipt/.test(code)) return '正式啟用驗證失敗，工作環境未啟用。'
  return '初始化驗證失敗，工作環境未啟用。'
}

function recoveryError(result: Extract<FormalV9RecoveryActionResult, { ok: false }>): string {
  if (result.code === 'snapshot-stale') return '資料快照已變更，舊操作已停用。請重新檢查資料與確認。'
  if (result.code === 'runtime-blocked') return `復原已執行，但正式驗證仍阻擋：${result.runtimeDecision?.v9Status ?? 'unknown'}。`
  if (result.code === 'service-failed') return `復原中止：${result.serviceCode ?? 'service-failed'}。原始資料仍保留。`
  if (result.code === 'invalid-decisions') return '科目或任教配置決策不完整，未執行轉換。'
  if (result.code === 'export-evidence-mismatch') return '匯出資料與目前快照不符，未執行轉換。'
  return '目前沒有可安全執行的操作。'
}

// Exported only so the DEV/production environment matrix can be verified without mutating window.location.
// eslint-disable-next-line react-refresh/only-export-components
export function selectDevRuntimeEntry(development: boolean, hostname: string, search: string): 'formal' | 'preview' {
  if (!isLocalV9PreviewHost(development, hostname)) return 'formal'
  const runtimes = new URLSearchParams(search).getAll('runtime')
  return runtimes.length === 1 && runtimes[0] === 'formal' ? 'formal' : 'preview'
}

export function FormalAppEntry({ store = localStorage }: { store?: TeachingStoreV11 }) {
  const [state, setState] = useState<FormalEntryState>({ kind: 'checking' })
  const stateRef = useRef(state)
  const pendingRef = useRef(false)
  const refreshEpochRef = useRef(0)
  const coordinatorRef = useRef<ReturnType<typeof createFormalV9RecoveryCoordinator> | null>(null)
  if (!coordinatorRef.current) coordinatorRef.current = createFormalV9RecoveryCoordinator(store)
  const coordinator = coordinatorRef.current
  stateRef.current = state
  const commitRef = useRef<(next: FormalEntryState) => void>(() => undefined)
  useEffect(() => {
    let generation = 0
    let mounted = true
    const commit = (next: FormalEntryState) => {
      if (!mounted) return
      stateRef.current = next
      setState(next)
    }
    commitRef.current = commit
    const inspectInitial = async () => {
      const currentGeneration = ++generation
      const preflight = preflightFreshV9(store)
      if (preflight.eligible) {
        if (mounted && currentGeneration === generation) commit({ kind: 'fresh', pending: false, error: null })
        return
      }
      const next = preflight.issue === 'read-error' ? null : await inspectFormalRuntime(store)
      if (next?.runtime === 'v13' || next?.runtime === 'blocked-v13' || next?.runtime === 'v10' || next?.runtime === 'blocked-v10'
        || next?.runtime === 'blocked-v11' || next?.runtime === 'upgrade-v11' || next?.runtime === 'v12' || next?.runtime === 'blocked-v12') {
        if (mounted && currentGeneration === generation) commit({ kind: 'runtime', decision: next })
        return
      }
      if (next?.runtime === 'v7' && hasOnlyLegacyEvidence(store)) {
        if (mounted && currentGeneration === generation) commit({ kind: 'runtime', decision: next })
        return
      }
      const recovery = await coordinator.inspect()
      if (next?.runtime === 'v9' && recovery.kind !== 'ambiguous' && recovery.kind !== 'read-error') {
        if (mounted && currentGeneration === generation) commit({ kind: 'runtime', decision: next })
        return
      }
      if (mounted && currentGeneration === generation) commit({ kind: 'recovery', snapshot: recovery, error: null })
    }
    void inspectInitial()
    const inspect = (event: StorageEvent) => {
      const current = stateRef.current
      if (current.kind === 'cancelled') return
      if (current.kind === 'fresh') {
        if (event.key !== null && !event.key.startsWith('aster-timetable-')
          && !event.key.startsWith('toki-v9-') && !event.key.startsWith('toki-v11-') && !event.key.startsWith('toki-v12-') && !event.key.startsWith('toki-v13-')) return
        generation += 1
        commit(blocked())
        return
      }
      if (current.kind === 'runtime' && current.decision.runtime === 'v7') {
        if (event.key !== null && !isV9RuntimeStorageKey(event.key)
          && (TOKI_LEGACY_DATA_KEYS as readonly string[]).includes(event.key)) return
        if (event.key !== null && !event.key.startsWith('aster-timetable-')
          && !event.key.startsWith('toki-v9-') && !event.key.startsWith('toki-v11-') && !event.key.startsWith('toki-v12-') && !event.key.startsWith('toki-v13-')) return
        generation += 1
        commit(blocked())
        return
      }
      if (event.key !== null && !event.key.startsWith('aster-timetable-')
        && !event.key.startsWith('toki-v9-') && !event.key.startsWith('toki-v11-') && !event.key.startsWith('toki-v12-') && !event.key.startsWith('toki-v13-')) return
      refreshEpochRef.current += 1
      generation += 1
      if (current.kind === 'recovery') {
        coordinator.invalidate(current.snapshot)
        commit({ kind: 'checking' })
        void inspectInitial()
        return
      }
      if (current.kind === 'runtime' && current.decision.runtime === 'v9') {
        if (event.key?.startsWith('aster-timetable-data-v13') || event.key?.startsWith('toki-v13-')) {
          commit({ kind: 'runtime', decision: { runtime: 'blocked-v13', v9Status: 'invalid-or-incomplete' } }); return
        }
        if (event.key === null || event.key?.startsWith('aster-timetable-data-v10')
          || event.key?.startsWith('toki-v10-evidence:') || event.key?.startsWith('aster-timetable-data-v11')
          || event.key?.startsWith('toki-v11-evidence:') || event.key?.startsWith('aster-timetable-data-v12') || event.key?.startsWith('toki-v12-')) {
          commit({ kind: 'runtime', decision: { runtime: 'blocked-v10', v9Status: 'incomplete' } })
          return
        }
        if (isV9RuntimeStorageKey(event.key) && !hasActiveFormalV9Structure(store)) {
          commit({ kind: 'runtime', decision: { runtime: 'blocked-v9', v9Status: 'invalid-evidence' } })
        }
        return
      }
      if (current.kind === 'runtime' && current.decision.runtime === 'blocked-v9') return
      void inspectInitial()
    }
    window.addEventListener('storage', inspect)
    return () => { mounted = false; generation += 1; window.removeEventListener('storage', inspect) }
  }, [coordinator, store])
  const cancelFresh = () => {
    if (!pendingRef.current) commitRef.current({ kind: 'cancelled' })
  }
  const confirmFresh = async () => {
    if (pendingRef.current || stateRef.current.kind !== 'fresh' || stateRef.current.error) return
    pendingRef.current = true
    commitRef.current({ kind: 'fresh', pending: true, error: null })
    try {
      if (!preflightFreshV9(store).eligible) throw new Error('existing-source-evidence')
      await initializeV13Space(store, true)
      if (stateRef.current.kind !== 'fresh') return
      const verified = await inspectFormalRuntime(store)
      if (verified.runtime !== 'v13') throw new Error('activation-unverified')
      const final = await inspectFormalRuntime(store)
      if (final.runtime !== 'v13') throw new Error('activation-unverified')
      if (stateRef.current.kind === 'fresh') commitRef.current({ kind: 'runtime', decision: final })
    } catch (cause) {
      if (stateRef.current.kind === 'fresh') commitRef.current({ kind: 'fresh', pending: false,
        error: freshV12Error(cause) })
    } finally { pendingRef.current = false }
  }
  const handleRecoveryResult = async (result: FormalV9RecoveryActionResult) => {
    const current = stateRef.current
    if (current.kind !== 'recovery') return
    if (result.ok) {
      commitRef.current({ kind: 'runtime', decision: result.runtimeDecision })
      return
    }
    coordinator.invalidate(current.snapshot)
    const refreshEpoch = ++refreshEpochRef.current
    commitRef.current({ kind: 'checking' })
    const updated = await coordinator.inspect()
    if (stateRef.current.kind === 'checking' && refreshEpochRef.current === refreshEpoch) {
      commitRef.current({ kind: 'recovery', snapshot: updated,
      error: recoveryError(result) })
    }
  }
  if (state.kind === 'runtime' && state.decision.runtime === 'v7') return <App />
  if (state.kind === 'runtime' && state.decision.runtime === 'v9') return <FormalV9Composition />
  if (state.kind === 'runtime' && state.decision.runtime === 'v10') return <FormalV10Composition />
  if (state.kind === 'runtime' && ['v13', 'blocked-v13'].includes(state.decision.runtime)) return <V13RuntimeBoundary store={store}>{(target) => <TeachingRuntimeWorkspace store={target} />}</V13RuntimeBoundary>
  if (state.kind === 'runtime' && ['v12', 'upgrade-v11', 'blocked-v11', 'blocked-v12'].includes(state.decision.runtime)) return <V12RuntimeBoundary store={store} nextVersion>
    {(target) => <TeachingRuntimeWorkspace store={target} />}
  </V12RuntimeBoundary>
  if (state.kind === 'runtime' && state.decision.runtime === 'blocked-v10') return <FormalV10Recovery
    onRecovered={async () => {
      const checked = await inspectFormalRuntime(store)
      if (checked.runtime !== 'v10' || stateRef.current.kind !== 'runtime'
        || stateRef.current.decision.runtime !== 'blocked-v10') return false
      commitRef.current({ kind: 'runtime', decision: checked })
      return true
    }} />
  if (state.kind === 'recovery') return <FormalV9RecoveryPage key={state.snapshot.evidenceIdentity ?? 'read-error'}
    snapshot={state.snapshot} coordinator={coordinator} error={state.error}
    onResult={(result) => { void handleRecoveryResult(result) }} />
  if (state.kind === 'fresh') return <Modal title="開始使用 Toki" onClose={cancelFresh}>
    <div className="form-grid">
      <p className="full">目前沒有既有資料。確認後將建立全新的空白工作環境。</p>
      {state.error && <p className="form-error full" role="alert">{state.error}</p>}
      <div className="form-actions full"><button type="button" disabled={state.pending} onClick={cancelFresh}>取消</button>
        <button type="button" className="primary-button" disabled={state.pending || !!state.error}
          onClick={() => { void confirmFresh() }}>建立</button></div>
    </div>
  </Modal>
  return null
}

/** The production entry never offers or renders the development-only runtime. */
export function FormalAccountRuntime() {
  return <AccountDataPreview enableV12>{(store, auth) => <V12RuntimeBoundary store={store} nextVersion>
    {(target, accountStore) => <TeachingRuntimeWorkspace store={target} syncStore={accountStore}
      syncAuth={v11StorageScope(target)?.documentVersion === 13 ? auth.firebaseAuth : undefined} />}
  </V12RuntimeBoundary>}</AccountDataPreview>
}

export function DevAppEntry() {
  const query = new URLSearchParams(window.location.search)
  if (Sync13Preview && isLocalV9PreviewHost(import.meta.env.DEV, window.location.hostname)
    && query.getAll('runtime').length === 1 && query.get('runtime') === 'r6-2c-sync-preview')
    return <Suspense fallback={null}><Sync13Preview /></Suspense>
  if (query.getAll('runtime').length === 1 && query.get('runtime') === 'formal' && query.getAll('account-runtime').length === 1 && query.get('account-runtime') === '1') return <FormalAccountRuntime />
  if (Upgrade13Preview && isLocalV9PreviewHost(import.meta.env.DEV, window.location.hostname) && query.getAll('runtime').length === 1 && ['v13-upgrade-preview', 'v13-ready-preview', 'v13-subject-preview'].includes(query.get('runtime') ?? '')) return <Suspense fallback={null}><Upgrade13Preview /></Suspense>
  if (UpgradePreview && isLocalV9PreviewHost(import.meta.env.DEV, window.location.hostname) && query.getAll('runtime').length === 1 && ['v12-upgrade-preview', 'v12-ready-preview'].includes(query.get('runtime') ?? '')) return <Suspense fallback={null}><UpgradePreview /></Suspense>
  if (TeachingPreview && isLocalV9PreviewHost(import.meta.env.DEV, window.location.hostname)
    && new URLSearchParams(window.location.search).getAll('runtime').length === 1
    && new URLSearchParams(window.location.search).get('runtime') === 'v11-preview') {
    if (AccountTeachingPreview && new URLSearchParams(window.location.search).getAll('account-preview').length === 1
      && new URLSearchParams(window.location.search).get('account-preview') === '1') {
      return <Suspense fallback={null}><AccountTeachingPreview /></Suspense>
    }
    return <Suspense fallback={null}><TeachingPreview /></Suspense>
  }
  const runtime = selectDevRuntimeEntry(import.meta.env.DEV, window.location.hostname, window.location.search)
  if (runtime === 'formal' || !LocalPreview) {
    return <FormalAppEntry />
  }
  return <Suspense fallback={null}><LocalPreview /></Suspense>
}
