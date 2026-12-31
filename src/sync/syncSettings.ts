import type { SpaceOwner } from '../data/accountSpacesV11'
import { withV11StorageLock } from '../data/v11StorageScope'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'

export const SYNC_SETTINGS_KEY = 'toki-r6-sync:v1:settings'
export const SYNC_DEVICE_KEY = 'toki-r6-sync:v1:installation-device'
export interface SyncSettings {
  version: 1
  owner: { projectId: string; uid: string }
  enabled: boolean
  automatic: boolean
  deviceName: string
  lastSyncedAt: string | null
}
const uuid = (value: unknown): value is string => typeof value === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
const validTime = (value: unknown) => value === null || typeof value === 'string'
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value

/** One installation ID, independent of Firebase account and of the V13 domain document. */
export function installationDeviceId(store: Pick<Storage, 'getItem' | 'setItem'>): string {
  const existing = store.getItem(SYNC_DEVICE_KEY)
  if (existing !== null) {
    if (!uuid(existing)) throw new Error('sync-device-identity-corrupt')
    return existing
  }
  const generated = crypto.randomUUID()
  store.setItem(SYNC_DEVICE_KEY, generated)
  const saved = store.getItem(SYNC_DEVICE_KEY)
  if (saved !== generated && uuid(saved)) return saved
  if (saved !== generated) throw new Error('sync-device-identity-write-failed')
  return generated
}

export function readSyncSettings(store: TeachingStoreV11, owner: SpaceOwner, deviceName: string): SyncSettings {
  if (!owner.uid) throw new Error('sync-account-required')
  const raw = store.getItem(SYNC_SETTINGS_KEY)
  if (raw === null) return { version: 1, owner: { projectId: owner.projectId, uid: owner.uid },
    enabled: false, automatic: true, deviceName, lastSyncedAt: null }
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new Error('sync-settings-corrupt') }
  const item = value as SyncSettings
  if (!item || typeof item !== 'object' || Array.isArray(item)
    || Object.keys(item).sort().join('|') !== 'automatic|deviceName|enabled|lastSyncedAt|owner|version'
    || item.version !== 1 || item.owner?.projectId !== owner.projectId || item.owner.uid !== owner.uid
    || typeof item.enabled !== 'boolean' || typeof item.automatic !== 'boolean'
    || typeof item.deviceName !== 'string' || item.deviceName.length > 60 || !item.deviceName.trim()
    || !validTime(item.lastSyncedAt)) throw new Error('sync-settings-corrupt')
  return item
}

export async function saveSyncSettings(store: TeachingStoreV11, owner: SpaceOwner, current: SyncSettings,
  patch: Partial<Pick<SyncSettings, 'enabled' | 'automatic' | 'deviceName' | 'lastSyncedAt'>>) {
  const next = { ...current, ...patch }
  if (next.deviceName.trim().length === 0 || next.deviceName.length > 60 || !validTime(next.lastSyncedAt)) throw new Error('sync-settings-invalid')
  const expected = store.getItem(SYNC_SETTINGS_KEY)
  await withV11StorageLock(store, async () => {
    if (store.getItem(SYNC_SETTINGS_KEY) !== expected || JSON.stringify(readSyncSettings(store, owner, current.deviceName)) !== JSON.stringify(current))
      throw new Error('sync-settings-stale')
    const raw = JSON.stringify(next)
    store.setItem(SYNC_SETTINGS_KEY, raw)
    if (store.getItem(SYNC_SETTINGS_KEY) !== raw) throw new Error('sync-settings-readback-failed')
  })
  return next
}
