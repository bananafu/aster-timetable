import type { SpaceOwner } from '../data/accountSpacesV11'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import type { V11Receipt } from '../data/storageV11'
import { v11StorageScope } from '../data/v11StorageScope'
import { createSyncCore, SYNC_STATE_KEY, type ResolutionBasis, type SyncInspection, type SyncStatus } from './syncCore'
import type { SyncEnvelope } from './syncEnvelope'
import { readSyncSettings, saveSyncSettings, type SyncSettings } from './syncSettings'
import { createSyncScheduler } from './syncScheduler'
import { DriveAdapterError } from './googleDriveAdapter'

type Core = ReturnType<typeof createSyncCore>
export interface SyncView {
  status: SyncStatus
  enabled: boolean
  automatic: boolean
  deviceName: string
  lastSyncedAt: string | null
  first: SyncInspection | null
  conflict: ResolutionBasis | null
  conflictSnapshots: SyncEnvelope[]
  conflictOpen: boolean
  busy: boolean
  error: string | null
}
export type SyncChoice = { kind: 'local' } | { kind: 'cloud'; snapshotId: string }
type SyncStage = 'authorization' | 'local-inspection' | 'drive-discovery' | 'sync' | 'operation'
/** Only fixed error codes and HTTP metadata are exposed; never log the original error object. */
export function syncFailureDiagnostic(error: unknown, stage: SyncStage) {
  const firebaseCode = error && typeof error === 'object' && 'code' in error
    && typeof error.code === 'string' && /^auth\/[a-z-]+$/.test(error.code) ? error.code : null
  const internalCode = error instanceof Error && /^(?:sync|drive)-[a-z-]+$/.test(error.message)
    ? error.message : null
  return { stage, code: error instanceof DriveAdapterError ? `drive-${error.code}` : firebaseCode ?? internalCode ?? 'unclassified',
    status: error instanceof DriveAdapterError ? error.status ?? null : null,
    reason: error instanceof DriveAdapterError ? error.reason ?? null : null }
}
export function syncErrorText(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    && error.code.startsWith('auth/') ? error.code : error instanceof Error ? error.message : String(error)
  if (/unsaved-draft/.test(code)) return '請先完成目前未儲存的編輯，再同步雲端資料。'
  if (/confirmation-stale/.test(code)) return '兩端資料已變更，請重新確認同步方向。'
  if (/offline/.test(code)) return '目前離線，資料已儲存在此裝置。'
  if (/auth\/(?:popup-closed-by-user|cancelled-popup-request)|drive-cancelled/.test(code)) return 'Google Drive 授權尚未完成。'
  if (/auth\/popup-blocked/.test(code)) return '瀏覽器封鎖了 Google 授權視窗。'
  if (/drive-account-mismatch|drive-account-unavailable|auth\/user-mismatch/.test(code)) return 'Google 帳戶身分不一致，已停止同步。'
  if (/drive-authorization-missing-token/.test(code)) return 'Google Drive 授權尚未取得，請重試。'
  if (/auth\/network-request-failed|drive-retry/.test(code)) return '無法連線至 Google Drive，請稍後重試。'
  if (/drive-reauthorize|insufficientPermissions/.test(code)) return 'Google Drive 授權已失效，請重新授權。'
  if (/conflict|divergent|different-source|resolution-stale|cloud-diverged/.test(code)) return '發現同步衝突，請選擇要使用的版本。'
  if (/metadata|settings|device-identity/.test(code)) return '此裝置的同步紀錄無法驗證，已停止雲端操作。'
  if (/schema|incompatible/.test(code)) return '雲端資料版本不相容，已停止套用。'
  if (/integrity|corrupt|history-missing|missing/.test(code)) return '雲端資料無法完整驗證，已保留此裝置資料。'
  if (/quota/.test(code)) return 'Google Drive 儲存空間或使用額度不足。'
  if (/drive-configuration/.test(code)) return 'Google Drive API 尚未啟用或設定未完成。'
  if (/drive-permission/.test(code)) return 'Google Drive 權限不足，已停止同步。'
  if (/backup|candidate|receipt|import/.test(code)) return '本機備份或套用未完成，原資料已保留。'
  if (/popup-closed|cancelled/.test(code)) return '已取消 Google Drive 授權。'
  return '雲端同步尚未完成，此裝置的資料已保留。'
}
export const syncStatusText: Record<SyncStatus, string> = {
  disabled: '尚未啟用同步', 'awaiting-first-confirmation': '等待首次同步確認', pending: '等待同步',
  syncing: '同步中', synced: '已同步', offline: '目前離線', unauthorized: '需要重新授權',
  conflict: '同步衝突', failed: '同步失敗', incompatible: '資料版本不相容',
}

export function createSyncRuntimeController(input: { core: Core; authorize: () => Promise<void>;
  isAuthorized: () => boolean; owner: SpaceOwner; store: TeachingStoreV11; deviceName: string;
  initialKind: () => Promise<'new-empty' | 'existing'>; isOnline: () => boolean; isVisible: () => boolean;
  canApply: () => boolean; afterCloudApply: () => Promise<void> }) {
  let settings = readSyncSettings(input.store, input.owner, input.deviceName)
  let first: SyncInspection | null = null, firstKind: 'new-empty' | 'existing' = 'existing'
  let conflict: ResolutionBasis | null = null, conflictSnapshots: SyncEnvelope[] = []
  let conflictOpen = false, busy = false, error: string | null = null, stopped = false, settingsCorrupt = false
  let work: Promise<void> | null = null
  let view: SyncView
  const listeners = new Set<() => void>()
  const lockName = `${v11StorageScope(input.store)?.id ?? 'unknown'}:cloud-sync`
  const locked = async (operation: () => Promise<void>) => {
    if (!navigator.locks?.request) throw new Error('sync-lock-unavailable')
    await navigator.locks.request(lockName, { mode: 'exclusive' }, async (lock) => {
      if (!lock) throw new Error('sync-lock-unavailable')
      await operation()
    })
  }
  const status = (): SyncStatus => {
    if (settingsCorrupt) return 'failed'
    if (conflict) return 'conflict'
    if (first) return 'awaiting-first-confirmation'
    if (!settings.enabled) return 'disabled'
    if (!input.isOnline()) return 'offline'
    if (!input.isAuthorized()) return 'unauthorized'
    if (error && input.core.getStatus() === 'synced') return 'failed'
    return input.core.getStatus()
  }
  const publish = () => {
    view = { status: status(), enabled: settings.enabled, automatic: settings.automatic,
      deviceName: settings.deviceName, lastSyncedAt: settings.lastSyncedAt, first,
      conflict, conflictSnapshots, conflictOpen, busy, error }
    listeners.forEach((listener) => listener())
  }
  const update = async (patch: Partial<SyncSettings>) => {
    settings = await saveSyncSettings(input.store, input.owner, settings, patch)
    publish()
  }
  const markSynced = async () => {
    if (input.core.getStatus() === 'synced') await update({ lastSyncedAt: new Date().toISOString() })
  }
  const report = (stage: SyncStage, cause: unknown) => {
    error = syncErrorText(cause)
    if (import.meta.env.DEV && import.meta.env.MODE !== 'test')
      console.warn('Toki sync diagnostic', syncFailureDiagnostic(cause, stage))
  }
  const run = async () => {
    if (stopped || !settings.enabled || !input.isAuthorized()) return
    if (!input.canApply()) { error = '請先完成目前未儲存的編輯，再同步雲端資料。'; publish(); return }
    busy = true; error = null; publish()
    try {
      if (input.store.getItem(SYNC_STATE_KEY) === null) {
        const kind = await input.initialKind(), inspected = await input.core.inspect(kind)
        firstKind = kind
        if (inspected.relation === 'first-conflict') {
          conflict = await input.core.prepareResolution(); conflictSnapshots = inspected.heads
        } else first = inspected
        return
      }
      await locked(() => input.core.sync())
      if (input.core.getStatus() !== 'conflict') { conflict = null; conflictSnapshots = []; conflictOpen = false }
      await input.afterCloudApply()
      await markSynced()
    } catch (cause) {
      report('sync', cause)
      if (input.core.getStatus() === 'conflict') {
        try { conflict = await input.core.prepareResolution(); conflictSnapshots = (await input.core.inspect()).heads }
        catch { /* Keep the original safety failure. */ }
      }
    } finally { busy = false; publish() }
  }
  const scheduler = createSyncScheduler({ run, automatic: () => settings.automatic,
    ready: () => !stopped && !settingsCorrupt && settings.enabled && input.isAuthorized() && input.isOnline(),
    visible: input.isVisible, onError: (cause) => { report('sync', cause); publish() } })
  const exclusive = (operation: (setStage: (stage: SyncStage) => void) => Promise<void>) => {
    if (work) return work
    let stage: SyncStage = 'operation'
    work = (async () => {
      busy = true; error = null; publish()
      try { await locked(() => operation((next) => { stage = next })) }
      catch (cause) { report(stage, cause); throw cause }
      finally { busy = false; work = null; publish() }
    })()
    return work
  }
  publish()
  return {
    start: () => scheduler.start(),
    getSnapshot: () => view,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    enable: () => exclusive(async (setStage) => {
      if (settings.enabled) return
      setStage('authorization')
      if (!input.isAuthorized()) await input.authorize()
      setStage('local-inspection')
      firstKind = await input.initialKind()
      setStage('drive-discovery')
      const inspected = await input.core.inspect(firstKind)
      if (inspected.relation === 'first-conflict' || inspected.relation === 'divergent'
        || inspected.relation === 'different-source' || inspected.relation === 'cloud-missing') {
        conflict = await input.core.prepareResolution(); conflictSnapshots = inspected.heads; conflictOpen = true
      }
      else first = inspected
      publish()
    }),
    confirmFirst: () => exclusive(async () => {
      if (!first) return
      if (!input.canApply()) throw new Error('sync-unsaved-draft')
      const plan = first, kind = firstKind
      try {
        if (input.store.getItem(SYNC_STATE_KEY) === null) await input.core.confirmFirst(plan, kind)
        else {
          const fresh = await input.core.inspect(kind)
          if (fresh.token !== plan.token || !['synced', 'local-ahead', 'cloud-ahead', 'identical'].includes(fresh.relation))
            throw new Error('sync-confirmation-stale')
        }
      } catch (cause) {
        if (/stale/.test(String(cause))) {
          const fresh = await input.core.inspect(kind)
          if (['first-conflict', 'divergent', 'different-source', 'cloud-missing'].includes(fresh.relation)) {
            first = null; conflict = await input.core.prepareResolution(); conflictSnapshots = fresh.heads; conflictOpen = true
          } else first = fresh
        }
        throw cause
      }
      first = null
      await update({ enabled: true })
      await input.afterCloudApply()
      await markSynced()
      scheduler.check()
    }),
    cancelFirst: () => { first = null; publish() },
    reauthorize: () => exclusive(async () => { await input.authorize(); scheduler.check() }),
    manual: () => scheduler.execute(true),
    onReceipt: async (receipt: V11Receipt) => {
      if (!settings.enabled || stopped) return
      try { await input.core.onReceipt(receipt); error = null; publish(); scheduler.afterReceipt() }
      catch (cause) { error = syncErrorText(cause); publish() }
    },
    check: () => { scheduler.check(); publish() },
    setAutomatic: (automatic: boolean) => exclusive(async () => {
      await update({ automatic }); scheduler.setAutomatic(automatic)
    }),
    setDeviceName: (deviceName: string) => exclusive(async () => { await update({ deviceName: deviceName.trim() }) }),
    reloadSettings: () => {
      try {
        settings = readSyncSettings(input.store, input.owner, input.deviceName)
        settingsCorrupt = false
        scheduler.setAutomatic(settings.automatic)
        error = null
      } catch (cause) { settingsCorrupt = true; error = syncErrorText(cause) }
      publish()
    },
    openConflict: () => exclusive(async () => {
      conflict = await input.core.prepareResolution(); conflictSnapshots = (await input.core.inspect()).heads
      conflictOpen = true; publish()
    }),
    later: () => { conflictOpen = false; publish() },
    resolve: (choice: SyncChoice) => exclusive(async () => {
      if (!conflict) return
      if (!input.canApply()) throw new Error('sync-unsaved-draft')
      const basis = conflict
      try {
        await input.core.resolve(basis, choice)
      } catch (cause) {
        if (/stale/.test(String(cause))) {
          conflict = await input.core.prepareResolution(); conflictSnapshots = (await input.core.inspect()).heads
        }
        throw cause
      }
      conflict = null; conflictSnapshots = []; conflictOpen = false
      if (!settings.enabled) await update({ enabled: true })
      await input.afterCloudApply()
      await markSynced()
    }),
    stop: () => { stopped = true; scheduler.stop(); input.core.stop(); listeners.clear() },
  }
}
