export const APP_DATA_V13_KEY = 'aster-timetable-data-v13'
export const V13_ACTIVATION_KEY = 'aster-timetable-data-v13-activation-v1'
export const V13_BACKUP_PREFIX = 'toki-v13-evidence:'
export const V13_RESOLUTION_PREFIX = 'toki-v13-resolution:'
export const V13_LOCAL_PREFIX = 'toki-v13-teaching-local:'
export const V13_UPGRADE_KEY = 'toki-v13-upgrade-v1'
export const isV13StorageKey = (key: string) => key.startsWith(APP_DATA_V13_KEY) || key.startsWith('toki-v13-') && !key.startsWith('toki-v13-fixture-source:')
type Read = Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'key' | 'length'>>
/** Unknown/orphan higher-version evidence also stops every older writer. */
export function hasV13Artifacts(store: Read) {
  if ([APP_DATA_V13_KEY, V13_ACTIVATION_KEY, V13_UPGRADE_KEY].some((key) => store.getItem(key) !== null)) return true
  if (store.key && store.length !== undefined) for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (key && isV13StorageKey(key)) return true
  }
  return false
}
export function assertNoV13Writer(store: Read) {
  if (hasV13Artifacts(store)) throw new Error('newer-v13-evidence')
}
