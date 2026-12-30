import { createPortal } from 'react-dom'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Modal } from '../components/Modal'
import { prepareClassMigrationV12, unreferencedClassesV12 } from '../data/classMigrationV12'
import { isCompatibleAppDataV11 } from '../data/validators/v11'
import type { AppDataV11 } from '../types/v11'
interface Request { data: AppDataV11; raw: string; resolve: (raw: string) => void; reject: (error: Error) => void }
/** Old backups are transformed in memory, then use the existing full-replacement preview/backup/receipt. */
export function useV12LegacyImport(enabled: boolean) {
  const [request, setRequest] = useState<Request | null>(null), active = useRef<Request | null>(null)
  const [owners, setOwners] = useState<Record<string, string[]>>({}), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => () => { active.current?.reject(new Error('資料空間已關閉，備份轉換未執行。')); active.current = null }, [])
  const resolveLegacy = useCallback(async (raw: string) => {
    const data: unknown = JSON.parse(raw)
    if (!enabled || (data as { schemaVersion?: number })?.schemaVersion !== 11) return raw
    if (!isCompatibleAppDataV11(data) || active.current) throw new Error('備份資料無法通過驗證，或已有另一筆待確認的匯入。')
    return new Promise<string>((resolve, reject) => {
      const next = { data, raw, resolve, reject }; active.current = next; setOwners({}); setError(''); setRequest(next)
    })
  }, [enabled])
  const cancel = () => {
    if (busy) return
    active.current?.reject(new Error('已取消 V11 備份轉換；目前資料未變更。')); active.current = null; setRequest(null)
  }
  const confirm = async () => {
    if (!request || busy) return
    setBusy(true)
    try {
      const preview = await prepareClassMigrationV12({ data: request.data, expected: { raw: JSON.stringify(request.data), metadataRaw: '', revision: 0 } }, owners)
      if (active.current !== request) return
      request.resolve(preview.candidateRaw); active.current = null; setRequest(null)
    } catch { setError('備份班級歸屬或資料完整性未通過驗證；尚未匯入或覆寫目前資料。') }
    finally { setBusy(false) }
  }
  const missing = request ? unreferencedClassesV12(request.data) : []
  const dialog = request && createPortal(<Modal trapFocus title="升級匯入的 V11 備份" onClose={cancel}>
    <div className="form-grid"><p className="full">此檔案使用 V11 班級資料。先確認教師歸屬並在記憶體轉換為 V12；接著仍須通過原匯入預覽、確認、目前資料備份與寫入驗證。</p>
      {missing.map((c) => <fieldset className="full" key={c.id}><legend>確認未排課班級歸屬：{c.name}</legend>
        {request.data.timetables.filter((t) => t.projectId === c.projectId).map((t) => <label className="checkbox-row" key={t.id}>
          <input type="checkbox" disabled={busy} aria-label={`${c.id}：${t.name}`} checked={(owners[c.id] ?? []).includes(t.id)} onChange={(e) => setOwners((old) => ({ ...old, [c.id]: e.target.checked ? [...(old[c.id] ?? []), t.id] : (old[c.id] ?? []).filter((id) => id !== t.id) }))} />{t.name}・{t.teacherName}</label>)}
      </fieldset>)}
      {error && <p className="full form-error" role="alert">{error}</p>}
      <div className="form-actions full"><button disabled={busy} onClick={cancel}>取消</button><button className="primary-button" disabled={busy || missing.some((c) => !owners[c.id]?.length)} onClick={() => { void confirm() }}>確認轉換並預覽匯入</button></div>
    </div>
  </Modal>, document.body)
  return { resolveLegacy, dialog }
}
