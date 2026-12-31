import { createV12Store, isV12DataKey } from './data/v12Store'
import { verifyV12Runtime } from './data/activationV12'
import { usePreviewAccount } from './auth/PreviewAccountContext'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Modal } from './components/Modal'
import { activateV13Upgrade, exportV13RecoveryBundle, pendingV13Upgrade, prepareV13Upgrade, reactivateRetainedV13, recoverV13Transaction,
  resumeV13Upgrade, verifyV13Runtime, type UpgradePlanV13 } from './data/activationV13'
import { createV13Store, isV13DataKey } from './data/v13Store'
import { hasV13Artifacts } from './data/v13Keys'
import { createTeachingHostV11, type V11HostSnapshot } from './data/teachingHostV11'
import { inspectV11Recovery, type V11RecoveryInspection } from './data/recoveryV11'
import type { TeachingStoreV11 } from './data/v11PreviewFixture'
import { acceptsSpaceEvent } from './data/accountSpacesV11'
import { v11StorageScope } from './data/v11StorageScope'
interface View { kind: 'checking' | 'upgrade' | 'confirm' | 'active' | 'legacy' | 'recovery' | 'cancelled'; source?: V11HostSnapshot
  plan?: UpgradePlanV13; inspection?: V11RecoveryInspection; target?: V11HostSnapshot; rolledBack?: boolean }
const message = '資料升級或驗證尚未完成。原 V12、V13 候選、備份與故障證據已保留；未切換至其他資料空間。'
/** Mounts only one verified Host. It never activates existing data merely because a link was opened. */
export function V13RuntimeBoundary({ store, children }: { store: TeachingStoreV11; children: (target: TeachingStoreV11, accountStore: TeachingStoreV11) => ReactNode }) {
  const account = usePreviewAccount(), owner = v11StorageScope(store)?.owner
  const sourceLabel = owner?.uid ? account?.user?.uid === owner.uid ? account.user.email || account.user.name || '目前 Google 帳戶' : '上次選定的帳戶離線空間' : '未登入本機資料空間'
  const [view, setView] = useState<View>({ kind: 'checking' })
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [acknowledged, setAcknowledged] = useState(false)
  const viewRef = useRef(view); viewRef.current = view
  const legacyStore = useMemo(() => createV12Store(store), [store])
  const targetStore = useMemo(() => createV13Store(store), [store])
  const working = useRef(false), epoch = useRef(0), [version, setVersion] = useState(0)
  const invalidate = useCallback(() => { epoch.current++ }, [])
  useEffect(() => {
    const current = ++epoch.current; let alive = true
    void (async () => {
      try {
        if (hasV13Artifacts(store)) {
          try { await verifyV13Runtime(store); if (alive && current === epoch.current) setView({ kind: 'active' }); return }
          catch { /* Only a confirmed Recovery/activation may proceed. */ }
          const saved = pendingV13Upgrade(store), target = createV13Store(store, true)
          const inspection = await inspectV11Recovery(target)
          let snapshot: V11HostSnapshot | undefined
          if (saved?.status === 'rolled-back') try { snapshot = await createTeachingHostV11(target).read() } catch { /* keep blocked */ }
          if (alive && current === epoch.current) setView({ kind: 'recovery', plan: saved?.plan, inspection, target: snapshot, rolledBack: saved?.status === 'rolled-back' })
        } else {
          try {
            const source = await verifyV12Runtime(store)
            if (alive && current === epoch.current) setView({ kind: 'upgrade', source })
          } catch {
            const inspection = await inspectV11Recovery(store)
            if (alive && current === epoch.current) setView({ kind: 'recovery', inspection })
          }
        }
      } catch { if (alive && current === epoch.current) { setView({ kind: 'recovery' }); setError(message) } }
    })()
    const external = (event: StorageEvent) => {
      const scoped = v11StorageScope(store)
      const logicalKey = event.key && scoped && event.key.startsWith(scoped.id) ? event.key.slice(scoped.id.length) : event.key
      if (logicalKey?.startsWith('toki-r6-sync:')) return
      // The mounted Host owns ordinary revision refresh; do not unmount editors for local or data events.
      if (logicalKey && (viewRef.current.kind === 'active' && isV13DataKey(logicalKey) || viewRef.current.kind === 'legacy' && isV12DataKey(logicalKey))) return
      if (scoped ? acceptsSpaceEvent(store, event.key) : event.key === null || event.key.startsWith('aster-timetable-') || event.key.startsWith('toki-v13-') || event.key.startsWith('toki-v11-')) {
        epoch.current++; setAcknowledged(false); setError('其他分頁已更新資料；請重新核對升級或復原範圍。'); setView({ kind: 'checking' }); setVersion((n) => n + 1)
      }
    }
    window.addEventListener('storage', external)
    return () => { alive = false; invalidate(); window.removeEventListener('storage', external) }
  }, [store, version, invalidate])
  const execute = async (operation: () => Promise<unknown>, next?: View | 'keep') => {
    if (working.current) return
    working.current = true; setBusy(true); setError(''); const current = epoch.current
    try {
      await operation()
      if (current !== epoch.current) return
      setAcknowledged(false)
      if (next && next !== 'keep') setView(next); else if (next !== 'keep') setVersion((n) => n + 1)
    } catch { if (current === epoch.current) { setError(message); setVersion((n) => n + 1) } }
    finally { working.current = false; setBusy(false) }
  }
  const download = () => {
    try {
      const raw = exportV13RecoveryBundle(store), url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'toki-v13-recovery.json'; anchor.click(); URL.revokeObjectURL(url)
    } catch { setError(message) }
  }
  if (view.kind === 'legacy') return <>{children(legacyStore, store)}</>
  if (view.kind === 'active') return <>{children(targetStore, store)}</>
  if (view.kind === 'checking') return <main role="status">正在驗證資料版本與升級證據…</main>
  if (view.kind === 'cancelled') return <main className="panel"><p>尚未啟用 V13；原資料保持保留。</p><button onClick={() => setVersion((n) => n + 1)}>重新檢查資料升級</button></main>
  const source = view.source
  const inspectPlan = () => execute(async () => {
    const plan = await prepareV13Upgrade(store)
    setView({ kind: 'confirm', source, plan })
  }, 'keep')
  const closed = () => {
    if (working.current) return
    setAcknowledged(false)
    if ((view.kind === 'upgrade' || view.kind === 'confirm') && !hasV13Artifacts(store)) {
      void execute(async () => { await verifyV12Runtime(store); if (hasV13Artifacts(store)) throw new Error('upgrade-source-changed') }, { kind: 'legacy' })
    } else setView({ kind: 'cancelled' })
  }
  return <Modal trapFocus title={view.kind === 'recovery' ? '資料空間需要復原' : '升級至 V13 資料結構'} onClose={closed}>
    <div className="form-grid">
      <p className="full">資料空間：{sourceLabel}</p>
      {error && <p className="full form-error" role="alert">{error}</p>}
      {view.kind !== 'recovery' && <>
        <p className="full">升級會加入科目封存及課程計畫科目歷史關聯。原 V12 資料、草稿及備份保留。請先完成未儲存內容並關閉其他編輯分頁；確認後才會驗證備份、寫入並啟用目前資料空間的 V13。</p>
        {view.kind === 'confirm' && <><p className="full">已驗證 {source?.data.courseOutlines.length} 份計畫及 {source?.data.classOutlineAssignments.length} 筆班級配置；只新增必要的歷史科目關聯，不推測或變更原始任教科目。</p>
          <label className="checkbox-row full"><input type="checkbox" checked={acknowledged} disabled={busy} onChange={(e) => setAcknowledged(e.target.checked)} />我已確認此資料空間與升級範圍，保留原 V12 資料並啟用 V13</label></>}
        <div className="form-actions full"><button disabled={busy} onClick={closed}>取消</button>
          {view.kind === 'upgrade' ? <button className="primary-button" disabled={busy} onClick={inspectPlan}>檢查升級資料</button>
            : <button className="primary-button" disabled={busy || !acknowledged} onClick={() => { void execute(() => activateV13Upgrade(store, view.plan!, true)) }}>{busy ? '正在驗證升級…' : '確認升級並啟用'}</button>}</div>
      </>}
      {view.kind === 'recovery' && <>
        <p className="full">目前資料或啟用證據尚未通過驗證。只處理目前資料空間；原資料與故障證據均保留。</p>
        {view.rolledBack && <p className="full">已保留原 V12 來源與完整 V13 版本。沒有自動重新啟用或合併；可確認重新開啟保留的 V13。</p>}
        <label className="checkbox-row full"><input type="checkbox" checked={acknowledged} disabled={busy} onChange={(e) => setAcknowledged(e.target.checked)} />我已確認執行目前資料空間的復原操作</label>
        <div className="form-actions full"><button disabled={busy} onClick={closed}>取消</button><button disabled={busy} onClick={download}>匯出此空間故障證據</button>
          {view.plan && !view.rolledBack && pendingV13Upgrade(store)?.status === 'preparing' && <button className="primary-button" disabled={busy || !acknowledged} onClick={() => { void execute(() => resumeV13Upgrade(store, view.plan!.identity, true)) }}>確認繼續原升級</button>}
          {view.rolledBack && view.target && <button className="primary-button" disabled={busy || !acknowledged} onClick={() => { void execute(() => reactivateRetainedV13(store, view.target!.expected, true)) }}>確認重新啟用保留的 V13</button>}
          {!view.rolledBack && view.plan && pendingV13Upgrade(store)?.status === 'ready' && (['complete', 'restore', 'abort'] as const).map((action) => (action === 'complete' ? view.inspection?.canComplete : action === 'restore' ? view.inspection?.canRestore : view.inspection?.canAbort) && <button key={action} disabled={busy || !acknowledged} onClick={() => { void execute(() => recoverV13Transaction(store, view.inspection!.identity!, action, true)) }}>{action === 'complete' ? '確認完成原交易' : action === 'restore' ? '確認還原交易前資料' : '確認保留交易前資料'}</button>)}
        </div>
      </>}
    </div>
  </Modal>
}
