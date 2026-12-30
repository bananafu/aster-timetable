import { verifyV13Runtime } from './activationV13'
import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY, V11_BACKUP_PREFIX, V11_RESOLUTION_PREFIX } from './v11Keys'
import { APP_DATA_V13_KEY, V13_ACTIVATION_KEY, V13_BACKUP_PREFIX, V13_RESOLUTION_PREFIX, V13_LOCAL_PREFIX } from './v13Keys'
import { registerV11StorageScope, v11StorageScope } from './v11StorageScope'
import type { TeachingStoreV11 } from './v11PreviewFixture'
const local = 'toki-v11-teaching-local:'
const physical = (key: string): string | null => key === APP_DATA_V11_KEY ? APP_DATA_V13_KEY
  : key === V11_ACTIVATION_KEY ? V13_ACTIVATION_KEY
    : key.startsWith(V11_BACKUP_PREFIX) ? V13_BACKUP_PREFIX + key.slice(V11_BACKUP_PREFIX.length)
      : key.startsWith(V11_RESOLUTION_PREFIX) ? V13_RESOLUTION_PREFIX + key.slice(V11_RESOLUTION_PREFIX.length)
        : key.startsWith(local) ? V13_LOCAL_PREFIX + key.slice(local.length) : null
const logical = (key: string): string | null => key === APP_DATA_V13_KEY ? APP_DATA_V11_KEY
  : key === V13_ACTIVATION_KEY ? V11_ACTIVATION_KEY
    : key.startsWith(V13_BACKUP_PREFIX) ? V11_BACKUP_PREFIX + key.slice(V13_BACKUP_PREFIX.length)
      : key.startsWith(V13_RESOLUTION_PREFIX) ? V11_RESOLUTION_PREFIX + key.slice(V13_RESOLUTION_PREFIX.length)
        : key.startsWith(V13_LOCAL_PREFIX) ? local + key.slice(V13_LOCAL_PREFIX.length) : null
export const isV13DataKey = (key: string) => logical(key) !== null
/** Receives a fixed namespace lease, never a mutable current-account proxy. Key routing only; same Host. */
export function createV13Store(source: TeachingStoreV11, activation = false): TeachingStoreV11 {
  const keys = () => Array.from({ length: source.length }, (_, i) => source.key(i)).filter((key): key is string => key !== null && logical(key) !== null)
  const store: TeachingStoreV11 = {
    get length() { return keys().length }, key: (i) => keys()[i] ? logical(keys()[i]) : null,
    getItem: (key) => { const k = physical(key); return k === null ? null : source.getItem(k) },
    setItem: (key, raw) => { const k = physical(key); if (k === null) throw new Error('unsupported-v13-key'); source.setItem(k, raw) },
    removeItem: (key) => { const k = physical(key); if (k === null) throw new Error('unsupported-v13-key'); source.removeItem(k) },
  }
  const scope = v11StorageScope(source), id = scope?.id ?? 'formal-local'
  registerV11StorageScope(store, { ...scope, id: id + ':v13', documentVersion: 13, lockName: id + ':v13-transaction',
    acceptsEvent: (key) => scope ? scope.acceptsEvent(key) : key === null || logical(key) !== null || key.startsWith('toki-v13-'),
    transaction: async (operation) => {
      const run = async () => { if (!activation) await verifyV13Runtime(source); return operation() }
      return scope?.transaction ? scope.transaction(run) : run()
    } })
  return store
}
