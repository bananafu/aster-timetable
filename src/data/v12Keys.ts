import { hasV13Artifacts } from './v13Keys'
export const APP_DATA_V12_KEY = 'aster-timetable-data-v12'
export const V12_ACTIVATION_KEY = 'aster-timetable-data-v12-activation-v1'
export const V12_BACKUP_PREFIX = 'toki-v12-evidence:'
export const V12_RESOLUTION_PREFIX = 'toki-v12-resolution:'
export const V12_LOCAL_PREFIX = 'toki-v12-teaching-local:'
export const V12_UPGRADE_KEY = 'toki-v12-upgrade-v1'
export const isV12StorageKey = (key: string) => key.startsWith(APP_DATA_V12_KEY) || key.startsWith('toki-v12-') && !key.startsWith('toki-v12-fixture-source:')
type Read = Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'key' | 'length'>>
/** Unknown/orphan higher-version evidence also stops every older writer. */
export function hasV12Artifacts(store: Read) {
  if ([APP_DATA_V12_KEY, V12_ACTIVATION_KEY, V12_UPGRADE_KEY].some((key) => store.getItem(key) !== null)) return true
  if (store.key && store.length !== undefined) for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (key && isV12StorageKey(key)) return true
  }
  return false
}
export function assertNoV12Writer(store: Read) {
  if (hasV12Artifacts(store) || hasV13Artifacts(store)) throw new Error('newer-v12-evidence')
}
