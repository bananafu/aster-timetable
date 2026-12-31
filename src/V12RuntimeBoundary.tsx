import { hasV13Artifacts } from './data/v13Keys'
import { V13RuntimeBoundary } from './V13RuntimeBoundary'
import { usePreviewAccount } from './auth/PreviewAccountContext'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Modal } from './components/Modal'
import { activateV12Upgrade, exportV12RecoveryBundle, pendingV12Upgrade, prepareV12Upgrade, reactivateRetainedV12, recoverV12Transaction,
  resumeV12Upgrade, verifyV12Runtime, type UpgradePlanV12 } from './data/activationV12'
import { createV12Store } from './data/v12Store'
import { hasV12Artifacts } from './data/v12Keys'
import { unreferencedClassesV12 } from './data/classMigrationV12'
import { createTeachingHostV11, type V11HostSnapshot } from './data/teachingHostV11'
import { inspectV11Recovery, resolveV11Transaction, type V11RecoveryInspection } from './data/recoveryV11'
import type { TeachingStoreV11 } from './data/v11PreviewFixture'
import { acceptsSpaceEvent } from './data/accountSpacesV11'
import { v11StorageScope } from './data/v11StorageScope'
interface View { kind: 'checking' | 'upgrade' | 'confirm' | 'active' | 'recovery' | 'cancelled'; source?: V11HostSnapshot
  plan?: UpgradePlanV12; inspection?: V11RecoveryInspection; target?: V11HostSnapshot; rolledBack?: boolean }
const message = '資料升級或驗證尚未完成。原 V11、V12 候選、備份與故障證據已保留；未切換至其他資料空間。'
/** Mounts only one verified Host. It never activates existing data merely because a link was opened. */
export function V12RuntimeBoundary({ store, children, nextVersion = false }: { store: TeachingStoreV11; nextVersion?: boolean; children: (target: TeachingStoreV11, accountStore: TeachingStoreV11) => ReactNode }) {
  const account = usePreviewAccount(), owner = v11StorageScope(store)?.owner
  const sourceLabel = owner?.uid ? account?.user?.uid === owner.uid ? account.user.email || account.user.name || '目前 Google 帳戶' : '上次選定的帳戶離線空間' : '未登入本機資料空間'
  const [view, setView] = useState<View>({ kind: 'checking' }), [owners, setOwners] = useState<Record<string, string[]>>({})
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [acknowledged, setAcknowledged] = useState(false)
  const viewRef = useRef(view); viewRef.current = view
  const targetStore = useMemo(() => createV12Store(store), [store])
  const working = useRef(false), epoch = useRef(0), [version, setVersion] = useState(0)
  const invalidate = useCallback(() => { epoch.current++ }, [])
  useEffect(() => {
    const current = ++epoch.current; let alive = true
    void (async () => {
      try {
        if (nextVersion && hasV13Artifacts(store)) { if (alive && current === epoch.current) setView({ kind: 'active' }); return }
        if (hasV12Artifacts(store)) {
          try { await verifyV12Runtime(store); if (alive && current === epoch.current) setView({ kind: 'active' }); return }
          catch { /* Only a confirmed Recovery/activation may proceed. */ }
          const saved = pendingV12Upgrade(store), target = createV12Store(store, true)
          const inspection = await inspectV11Recovery(target)
          let snapshot: V11HostSnapshot | undefined
          if (saved?.status === 'rolled-back') try { snapshot = await createTeachingHostV11(target).read() } catch { /* keep blocked */ }
          if (alive && current === epoch.current) setView({ kind: 'recovery', plan: saved?.plan, inspection, target: snapshot, rolledBack: saved?.status === 'rolled-back' })
        } else {
          try {
            const source = await createTeachingHostV11(store).read()
            if (alive && current === epoch.current) setView({ kind: 'upgrade', source })
          } catch {
            const inspection = await inspectV11Recovery(store)
            if (alive && current === epoch.current) setView({ kind: 'recovery', inspection })
          }
        }
      } catch { if (alive && current === epoch.current) { setView({ kind: 'recovery' }); setError(message) } }
    })()
    const external = (event: StorageEvent) => {
      if (nextVersion && viewRef.current.kind === 'active') return // The V13 boundary owns subsequent version events.
      const scoped = v11StorageScope(store)
      if (scoped ? acceptsSpaceEvent(store, event.key) : event.key === null || event.key.startsWith('aster-timetable-') || event.key.startsWith('toki-v12-') || event.key.startsWith('toki-v11-')) {
        epoch.current++; setAcknowledged(false); setError('其他分頁已更新資料；請重新核對升級或復原範圍。'); setView({ kind: 'checking' }); setVersion((n) => n + 1)
      }
    }
    window.addEventListener('storage', external)
    return () => { alive = false; invalidate(); window.removeEventListener('storage', external) }
  }, [store, version, invalidate, nextVersion])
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
      const raw = exportV12RecoveryBundle(store), url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'toki-v12-recovery.json'; anchor.click(); URL.revokeObjectURL(url)
    } catch { setError(message) }
  }
  if (view.kind === 'active') return nextVersion ? <V13RuntimeBoundary store={store}>{children}</V13RuntimeBoundary> : <>{children(targetStore, store)}</>
  if (view.kind === 'checking') return <main role="status">正在驗證資料版本與升級證據…</main>
  if (view.kind === 'cancelled') return <main className="panel"><p>尚未啟用 V12；原資料保持保留。</p><button onClick={() => setVersion((n) => n + 1)}>重新檢查資料升級</button></main>
  const source = view.source, missing = source ? unreferencedClassesV12(source.data) : []
  const inspectPlan = () => execute(async () => {
    const plan = await prepareV12Upgrade(store, owners)
    setView({ kind: 'confirm', source, plan })
  }, 'keep')
  const closed = () => { if (!working.current) { setAcknowledged(false); setView({ kind: 'cancelled' }) } }
  return <Modal trapFocus title={view.kind === 'recovery' ? '資料空間需要復原' : '升級至 V12 資料結構'} onClose={closed}>
    <div className="form-grid">
      <p className="full">資料空間：{sourceLabel}</p>
      {error && <p className="full form-error" role="alert">{error}</p>}
      {view.kind !== 'recovery' && <>
        <p className="full">升級會讓各教師課表獨立管理班級。原 V11 資料、草稿及備份保留。請先完成未儲存內容並關閉其他編輯分頁；確認後才會驗證備份、寫入並啟用目前資料空間的 V12。</p>
        {view.kind === 'upgrade' && missing.some((c) => !source!.data.timetables.some((t) => t.projectId === c.projectId)) && <p className="full form-error" role="alert">部分班級的專案沒有有效教師課表，無法安全指定歸屬；本次不執行遷移。請先保留原資料並由原 V11 工作區或資料復原流程確認歸屬。</p>}
        {view.kind === 'upgrade' && missing.map((c) => <fieldset className="full" key={c.id}><legend>確認未排課班級歸屬：{c.name}（{source!.data.teachingUnits.find((u) => u.id === c.teachingUnitId)?.name}）</legend>
          {source!.data.timetables.filter((t) => t.projectId === c.projectId).map((t) => <label className="checkbox-row" key={t.id}>
            <input type="checkbox" aria-label={`${c.id}：${t.name}`} checked={(owners[c.id] ?? []).includes(t.id)} disabled={busy}
              onChange={(event) => setOwners((old) => ({ ...old, [c.id]: event.target.checked ? [...(old[c.id] ?? []), t.id] : (old[c.id] ?? []).filter((id) => id !== t.id) }))} />{t.name}・{t.teacherName}</label>)}
        </fieldset>)}
        {view.kind === 'confirm' && <><p className="full">原班級 {source?.data.classes.length} 筆；升級後 {view.plan?.mappings.length} 筆。共用班級會依教師拆分，課程與歷史紀錄只轉換必要引用。</p>
          <label className="checkbox-row full"><input type="checkbox" checked={acknowledged} disabled={busy} onChange={(e) => setAcknowledged(e.target.checked)} />我已確認班級歸屬與升級範圍，保留原 V11 資料並啟用 V12</label></>}
        <div className="form-actions full"><button disabled={busy} onClick={closed}>取消</button>
          {view.kind === 'upgrade' ? <button className="primary-button" disabled={busy || missing.some((c) => !owners[c.id]?.length)} onClick={inspectPlan}>檢查升級資料</button>
            : <button className="primary-button" disabled={busy || !acknowledged} onClick={() => { void execute(() => activateV12Upgrade(store, view.plan!, true)) }}>{busy ? '正在驗證升級…' : '確認升級並啟用'}</button>}</div>
      </>}
      {view.kind === 'recovery' && <>
        <p className="full">目前資料或啟用證據尚未通過驗證。只處理目前資料空間；原資料與故障證據均保留。</p>
        {view.rolledBack && <p className="full">已保留原 V11 來源與完整 V12 版本。沒有自動重新啟用或合併；可確認重新開啟保留的 V12。</p>}
        <label className="checkbox-row full"><input type="checkbox" checked={acknowledged} disabled={busy} onChange={(e) => setAcknowledged(e.target.checked)} />我已確認執行目前資料空間的復原操作</label>
        <div className="form-actions full"><button disabled={busy} onClick={closed}>取消</button><button disabled={busy} onClick={download}>匯出此空間故障證據</button>
          {view.plan && !view.rolledBack && pendingV12Upgrade(store)?.status === 'preparing' && <button className="primary-button" disabled={busy || !acknowledged} onClick={() => { void execute(() => resumeV12Upgrade(store, view.plan!.identity, true)) }}>確認繼續原升級</button>}
          {view.rolledBack && view.target && <button className="primary-button" disabled={busy || !acknowledged} onClick={() => { void execute(() => reactivateRetainedV12(store, view.target!.expected, true)) }}>確認重新啟用保留的 V12</button>}
          {!view.rolledBack && !view.plan && (['complete', 'restore'] as const).map((action) => (action === 'complete' ? view.inspection?.canComplete : view.inspection?.canRestore) && <button key={action} disabled={busy || !acknowledged} onClick={() => { void execute(() => resolveV11Transaction(store, { identity: view.inspection!.identity!, action, acknowledged: true })) }}>{action === 'complete' ? '確認完成原交易' : '確認還原交易前資料'}</button>)}
          {!view.rolledBack && view.plan && pendingV12Upgrade(store)?.status === 'ready' && (['complete', 'restore'] as const).map((action) => (action === 'complete' ? view.inspection?.canComplete : view.inspection?.canRestore) && <button key={action} disabled={busy || !acknowledged} onClick={() => { void execute(() => recoverV12Transaction(store, view.inspection!.identity!, action, true)) }}>{action === 'complete' ? '確認完成原交易' : '確認還原交易前資料'}</button>)}
        </div>
      </>}
    </div>
  </Modal>
}
