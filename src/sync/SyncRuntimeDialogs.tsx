import { useEffect, useState } from 'react'
import { Modal } from '../components/Modal'
import type { AppDataV11 } from '../types/v11'
import { useSyncRuntime, useSyncView } from './SyncRuntimeContext'
import { syncStatusText, type SyncChoice } from './syncRuntimeController'

const dateText = (value: string | null) => value ? new Date(value).toLocaleString('zh-TW') : '尚無成功同步紀錄'
const counts = (raw: string) => {
  try {
    const value = JSON.parse(raw) as AppDataV11
    return `${value.projects.length} 個專案、${value.courseOutlines.length} 份課程計畫`
  } catch { return '資料摘要無法顯示' }
}

export function SyncRuntimeDialogs({ local, accountLabel }: { local: AppDataV11; accountLabel: string }) {
  const connection = useSyncRuntime(), controller = connection?.controller ?? null
  const view = useSyncView(controller)
  const [choice, setChoice] = useState<SyncChoice | null>(null)
  const [name, setName] = useState('')
  const [automatic, setAutomatic] = useState(true)
  const deviceName = view?.deviceName, autoSetting = view?.automatic
  useEffect(() => { setChoice(null) }, [view?.conflict?.token])
  useEffect(() => {
    if (connection?.settingsOpen && deviceName !== undefined && autoSetting !== undefined) {
      setName(deviceName); setAutomatic(autoSetting)
    }
  }, [connection?.settingsOpen, deviceName, autoSetting])
  if (!connection || !controller || !view) return null
  const first = view.first
  const firstTitle = first?.relation === 'first-download' ? 'Google Drive 已有 Toki 資料'
    : first?.relation === 'first-identical' ? '兩端資料一致'
      : '首次啟用雲端同步'
  const direction = first?.relation === 'first-download' ? '確認後將下載 Google Drive 資料，先建立本機備份，再透過原資料流程套用。'
    : first?.relation === 'first-identical' ? '兩端資料相同；確認後建立同步基準。'
      : first?.relation === 'first-empty' ? '兩端目前皆無資料；確認後建立空白同步基準。'
        : first && !first.relation.startsWith('first-') ? '此帳戶已有同步基準。確認後恢復同步設定，並重新檢查雲端版本。'
        : '確認後將此裝置的資料同步至 Google Drive。'
  return <>
    {first && <Modal trapFocus title={firstTitle} onClose={() => controller.cancelFirst()}>
      <div className="sync-dialog-body">
        <p>帳戶：{accountLabel}</p>
        <div className="sync-summary"><p>此裝置：{local.projects.length} 個專案、{local.courseOutlines.length} 份課程計畫</p>
          <p>Google Drive：{first.heads.length ? counts(first.heads[0].payload) : '尚無 Toki 同步資料'}</p></div>
        <p>{direction}</p>
        <p>確認前會重新檢查兩端版本；資料狀態若已變更，本次操作會停止。</p>
        {view.error && <p className="form-error" role="alert">{view.error}</p>}
        <div className="form-actions"><button type="button" disabled={view.busy} onClick={() => controller.cancelFirst()}>取消</button>
          <button type="button" className="primary-button" disabled={view.busy} onClick={() => { void controller.confirmFirst().catch(() => undefined) }}>
            {view.busy ? '正在確認…' : '確認啟用同步'}</button></div>
      </div>
    </Modal>}
    {connection.settingsOpen && <Modal trapFocus title="同步設定" onClose={connection.closeSettings}>
      <div className="sync-dialog-body">
        <p>目前狀態：{syncStatusText[view.status]}</p>
        <p>最後成功同步：{dateText(view.lastSyncedAt)}</p>
        <label className="checkbox-row"><input type="checkbox" checked={automatic} disabled={view.busy}
          onChange={(event) => setAutomatic(event.target.checked)} />自動同步</label>
        <p className="sync-helper">啟用時，儲存後約 5 秒上傳，使用期間每 60 秒檢查雲端。</p>
        <label className="sync-field">裝置名稱<input value={name} maxLength={60} disabled={view.busy}
          onChange={(event) => setName(event.target.value)} /></label>
        {view.error && <p className="form-error" role="alert">{view.error}</p>}
        <div className="form-actions"><button type="button" disabled={view.busy} onClick={() => { void controller.manual() }}>立即同步</button>
          {view.status === 'unauthorized' && <button type="button" disabled={view.busy}
            onClick={() => { void controller.reauthorize().catch(() => undefined) }}>重新授權</button>}
          <button type="button" onClick={connection.closeSettings}>取消</button>
          <button type="button" className="primary-button" disabled={view.busy || !name.trim()}
            onClick={() => { void (async () => { await controller.setDeviceName(name); await controller.setAutomatic(automatic); connection.closeSettings() })().catch(() => undefined) }}>儲存設定</button></div>
      </div>
    </Modal>}
    {view.conflictOpen && view.conflict && <Modal trapFocus title="發現同步衝突" onClose={() => controller.later()}>
      <div className="sync-dialog-body">
        <p>此裝置與 Google Drive 的資料皆已更新，請選擇要繼續使用的版本。</p>
        <p>所有版本都會保留。時間僅供參考，不會自動決定版本。</p>
        <div className="sync-choices" role="radiogroup" aria-label="選擇同步版本">
          <label className="sync-choice"><input type="radio" name="sync-choice" checked={choice?.kind === 'local'}
            onChange={() => setChoice({ kind: 'local' })} /><span><strong>使用本機版本</strong><small>{view.deviceName}・{dateText(view.conflict.localUpdatedAt)}</small>
              <small>{local.projects.length} 個專案、{local.courseOutlines.length} 份課程計畫</small></span></label>
          {view.conflict.heads.map((head) => {
            const detail = view.conflictSnapshots.find((item) => item.snapshotId === head.id)
            return <label className="sync-choice" key={head.id}><input type="radio" name="sync-choice"
              checked={choice?.kind === 'cloud' && choice.snapshotId === head.id}
              onChange={() => setChoice({ kind: 'cloud', snapshotId: head.id })} />
              <span><strong>使用 Google Drive 版本</strong><small>{detail?.deviceName ?? (detail ? `裝置 ${detail.deviceId.slice(0, 8)}` : '其他裝置')}・{detail ? dateText(detail.createdAt) : '版本時間待重新驗證'}</small>
                {detail && <small>{counts(detail.payload)}</small>}</span></label>
          })}
        </div>
        {view.error && <p className="form-error" role="alert">{view.error}</p>}
        <div className="form-actions"><button type="button" disabled={view.busy} onClick={() => controller.later()}>稍後處理</button>
          <button type="button" className="primary-button" disabled={view.busy || !choice || !snapshotChoicesValid(choice, view.conflict.heads)}
            onClick={() => { if (choice) void controller.resolve(choice).catch(() => undefined) }}>
            {view.busy ? '正在確認…' : '確認同步版本'}</button></div>
      </div>
    </Modal>}
  </>
}
function snapshotChoicesValid(choice: SyncChoice, heads: Array<{ id: string }>) {
  return choice.kind === 'local' || heads.some((item) => item.id === choice.snapshotId)
}
