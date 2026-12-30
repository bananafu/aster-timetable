import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY, V11_BACKUP_PREFIX, V11_RESOLUTION_PREFIX } from './v11Keys'
import { registerV11StorageScope } from './v11StorageScope'
import type { TeachingStoreV11 } from './v11PreviewFixture'
export const V12_PREVIEW_PREFIX = 'toki-disposable-v12-preview:'
export const APP_DATA_V12_KEY = 'aster-timetable-data-v12'
const physical = (key: string) => key === APP_DATA_V11_KEY ? APP_DATA_V12_KEY
  : key === V11_ACTIVATION_KEY ? 'aster-timetable-data-v12-activation-v1'
    : key.startsWith(V11_BACKUP_PREFIX) ? key.replace(V11_BACKUP_PREFIX, 'toki-v12-evidence:')
      : key.startsWith(V11_RESOLUTION_PREFIX) ? key.replace(V11_RESOLUTION_PREFIX, 'toki-v12-resolution:') : key
const logical = (key: string) => key === APP_DATA_V12_KEY ? APP_DATA_V11_KEY
  : key === 'aster-timetable-data-v12-activation-v1' ? V11_ACTIVATION_KEY
    : key.startsWith('toki-v12-evidence:') ? key.replace('toki-v12-evidence:', V11_BACKUP_PREFIX)
      : key.startsWith('toki-v12-resolution:') ? key.replace('toki-v12-resolution:', V11_RESOLUTION_PREFIX) : key
/** Key routing only: raw V12 JSON, digests, receipts and readbacks are never translated. Same Host protocol. */
export function scopedV12PreviewStore(backend: TeachingStoreV11): TeachingStoreV11 {
  const keys = () => Array.from({ length: backend.length }, (_, i) => backend.key(i))
    .filter((k): k is string => !!k?.startsWith(V12_PREVIEW_PREFIX) && !k.slice(V12_PREVIEW_PREFIX.length).startsWith('@'))
  const store: TeachingStoreV11 = {
    get length() { return keys().length }, key: (i) => keys()[i] ? logical(keys()[i].slice(V12_PREVIEW_PREFIX.length)) : null,
    getItem: (k) => backend.getItem(V12_PREVIEW_PREFIX + physical(k)),
    setItem: (k, v) => backend.setItem(V12_PREVIEW_PREFIX + physical(k), v),
    removeItem: (k) => backend.removeItem(V12_PREVIEW_PREFIX + physical(k)),
  }
  registerV11StorageScope(store, { id: V12_PREVIEW_PREFIX, documentVersion: 12, lockName: V12_PREVIEW_PREFIX + 'transaction',
    acceptsEvent: (k) => k === null || k.startsWith(V12_PREVIEW_PREFIX) })
  return store
}
/** A separate synthetic source only. Never wraps the user's anonymous/account V11 namespace. */
export function v12FixtureSourceBackend(backend: TeachingStoreV11): TeachingStoreV11 {
  const prefix = 'toki-v12-fixture-source:'
  const keys = () => Array.from({ length: backend.length }, (_, i) => backend.key(i)).filter((k): k is string => !!k?.startsWith(prefix))
  return { get length() { return keys().length }, key: (i) => keys()[i]?.slice(prefix.length) ?? null,
    getItem: (k) => backend.getItem(prefix + k), setItem: (k, v) => backend.setItem(prefix + k, v), removeItem: (k) => backend.removeItem(prefix + k) }
}
