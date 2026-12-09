import { useEffect, useRef, useState } from 'react'
import { FormalCompositionWithManagement } from './FormalV9Composition'
import { Modal } from './components/Modal'
import { useAppDataV10 } from './hooks/useAppDataV10'
import { useFormalTeachingManagementV10Adapter } from './hooks/useFormalTeachingManagementV10Adapter'
import { useFormalProjectTimetableV9AdapterFromPort } from './hooks/useFormalProjectTimetableV9Adapter'
import { toFormalV10HostPort } from './formalV10HostPort'
import { checkV10Evidence, exportV10RecoveryEvidence } from './data/storageV10'
import { parseAppDataV10Raw } from './data/storageV10'
import { prepareV10Recovery, resolveV10Transaction, type V10RecoveryKind,
  type V10RecoveryPreparation } from './data/recoveryV10'
import { inspectFormalRuntime } from './formalRuntime'
import { createFormalV10JsonTransfer, type V10ImportCandidate,
  type V10ExportSnapshot } from './formalV10JsonTransfer'
import type { FormalJsonTransfer } from './components/FormalV9DataManagement'

const summary = (raw: string) => {
  const data = parseAppDataV10Raw(raw)
  return { projects: data.projects.length, timetables: data.timetables.length,
    recurringLessons: data.recurringLessons.length, oneOffLessons: data.oneOffLessons.length,
    events: data.events.length }
}

/** Existing Formal controls commit through the sole V10 Host and a verified projection boundary. */
export function FormalV10Composition() {
  const host = useAppDataV10()
  const port = toFormalV10HostPort(host)
  const transfer = createFormalV10JsonTransfer(host)
  const jsonTransfer: FormalJsonTransfer = {
    exportVerified: () => transfer.exportVerified(),
    prepareImport: async (fileName, raw) => {
      const prepared = await transfer.prepareImport(fileName, raw)
      return { ...prepared, candidate: { ...prepared.candidate, schemaVersion: 10 as const,
        summary: summary(prepared.candidate.raw) }, current: summary(prepared.baseline.raw) }
    },
    confirmImport: (prepared, identity, acknowledged) => transfer.confirmImport(prepared as unknown as {
      candidate: V10ImportCandidate; baseline: V10ExportSnapshot }, identity, acknowledged),
  }
  const management = useFormalProjectTimetableV9AdapterFromPort({
    data: port.document, status: port.status, writable: port.writable, pending: port.pending,
    receipt: port.receipt, revision: port.revision, errorCode: port.errorCode,
  }, port, undefined, jsonTransfer)
  const teachingPort = useFormalTeachingManagementV10Adapter(host,
    management.controller?.selection ?? management.selection)
  if (!host.data) {
    return <div className="panel" role="alert">V10 資料驗證未完成，已停止寫入。</div>
  }
  return <FormalCompositionWithManagement management={management} teachingPort={teachingPort} />
}

type RecoveryAction = V10RecoveryPreparation['actions'][number]

const recoveryReason: Record<V10RecoveryKind, string> = {
  absent: '找不到可驗證的 V10 主資料。',
  'backup-only': '僅找到備份或未決證據，目前無法確認可寫入的主資料。',
  'preparing-old-document': '交易停在寫入候選資料之前，原版本仍可驗證。',
  'preparing-new-document': '候選資料已寫入，但正式啟用尚未確認。',
  committed: 'V10 交易已提交；請重新檢查正式資料狀態。',
  'source-changed': 'V9 遷移來源已變更，V10 已停止寫入。',
  'main-corrupt': 'V10 主資料與交易證據不一致。',
  conflict: '資料或證據互相衝突，無法安全判定恢復方式。',
  'read-error': '無法讀取本機資料。',
}

const actionLabel: Record<RecoveryAction, string> = {
  complete: '完成 V10 交易', restore: '恢復原 V10 版本',
}

/** Recovery stays blocked until an exact, confirmed transaction and Runtime Gate recheck succeed. */
export function FormalV10Recovery({ onRecovered }: { onRecovered: () => Promise<boolean> }) {
  const [preparation, setPreparation] = useState<V10RecoveryPreparation | null>(null)
  const [selected, setSelected] = useState<{ action: RecoveryAction;
    preparation: V10RecoveryPreparation } | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busyRef = useRef(false)

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const current = await prepareV10Recovery(localStorage)
        if (active) { setPreparation(current); setSelected(null); setAcknowledged(false) }
      } catch {
        if (active) { setPreparation(null); setSelected(null); setError('無法檢查 V10 證據；目前僅可匯出。') }
      }
    }
    void refresh()
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith('aster-timetable-')
        || event.key.startsWith('toki-v10-')) {
        setError('資料已在其他分頁變更，先前的確認已失效。')
        void refresh()
      }
    }
    window.addEventListener('storage', onStorage)
    return () => { active = false; window.removeEventListener('storage', onStorage) }
  }, [])

  const confirm = async () => {
    if (!selected || !acknowledged || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const latest = await prepareV10Recovery(localStorage)
      const planned = selected.preparation.inspection
      if (!planned.identity || latest.inspection.identity !== planned.identity
        || latest.inspection.revision !== planned.revision
        || latest.inspection.evidenceKey !== planned.evidenceKey
        || !latest.actions.includes(selected.action)) {
        setPreparation(latest)
        setSelected(null)
        setAcknowledged(false)
        setError('資料已變更，舊的恢復確認未執行。請檢視最新狀態。')
        return
      }
      const resolved = await resolveV10Transaction(localStorage, {
        identity: planned.identity, action: selected.action, acknowledged: true,
      })
      const readback = await checkV10Evidence(localStorage)
      const gate = await inspectFormalRuntime(localStorage)
      if (readback.status !== 'active' || readback.metadata?.revision !== resolved.revision
        || gate.runtime !== 'v10' || !(await onRecovered())) {
        throw new Error('recovery-runtime-blocked')
      }
    } catch {
      try { setPreparation(await prepareV10Recovery(localStorage)) }
      catch { setPreparation(null) }
      setSelected(null)
      setAcknowledged(false)
      setError('恢復未獲完整驗證，仍保持阻擋。請檢視最新原因並匯出證據。')
    } finally { busyRef.current = false; setBusy(false) }
  }

  const download = () => {
    const raw = exportV10RecoveryEvidence(localStorage)
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'toki-v10-recovery-evidence.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }
  const inspection = preparation?.inspection
  const impact = preparation?.impact
  return <main className="panel" role="alert"><h1>資料需要檢查</h1>
    <p>V10 交易或來源資料尚未通過驗證，已停止正式寫入。可匯出原始證據供復原檢查。</p>
    <p role="status">阻擋原因：{inspection ? `${recoveryReason[inspection.kind]}（${inspection.kind}）` : '正在檢查 V10 證據。'}</p>
    {inspection?.revision !== null && inspection?.revision !== undefined
      && <p>目前交易 revision：{inspection.revision}</p>}
    {impact && <div aria-label="恢復影響摘要">
      <p>交易類型：{impact.operation}。原版本 revision：{impact.previousRevision ?? '無'}；候選版本 revision：{impact.candidateRevision}。</p>
      <p>受影響資料鍵：{impact.changedDataKeys.length ? impact.changedDataKeys.join('、') : '無資料鍵變更'}。</p>
    </div>}
    {preparation && preparation.actions.length > 0
      ? <div className="form-actions">{preparation.actions.map((action) =>
        <button key={action} type="button" disabled={busy} onClick={() => {
          setSelected({ action, preparation }); setAcknowledged(false); setError(null)
        }}>{actionLabel[action]}</button>)}</div>
      : <p>目前沒有可安全執行的恢復動作；請保留並匯出原始證據。</p>}
    {error && <p className="form-error" role="status">{error}</p>}
    <button type="button" onClick={download}>匯出原始證據</button>
    {selected && impact && <Modal title="確認 V10 資料恢復" onClose={() => {
      if (!busyRef.current) { setSelected(null); setAcknowledged(false) }
    }}>
      <div className="form-grid">
        <p className="full">{selected.action === 'complete'
          ? `完成交易會將候選版本 revision ${impact.candidateRevision} 設為正式 V10 資料。`
          : `恢復原版本 revision ${impact.previousRevision}；候選版本 revision ${impact.candidateRevision} 不會啟用。`}</p>
        <p className="full">受影響資料鍵：{impact.changedDataKeys.length
          ? impact.changedDataKeys.join('、') : '無資料鍵變更'}。原始交易證據會保留。</p>
        <label className="full"><input type="checkbox" checked={acknowledged} disabled={busy}
          onChange={(event) => setAcknowledged(event.target.checked)} />我已檢視影響範圍並確認執行</label>
        <div className="form-actions full"><button type="button" disabled={busy}
          onClick={() => { setSelected(null); setAcknowledged(false) }}>取消</button>
          <button type="button" className="primary-button" disabled={!acknowledged || busy}
            onClick={() => { void confirm() }}>{busy ? '正在驗證…' : `確認${actionLabel[selected.action]}`}</button></div>
      </div>
    </Modal>}
  </main>
}
