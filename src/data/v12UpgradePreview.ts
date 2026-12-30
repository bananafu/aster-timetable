import { registerV11StorageScope } from './v11StorageScope'
import { initializeV11PreviewFixture, type TeachingStoreV11 } from './v11PreviewFixture'
import { activateV12Upgrade, prepareV12Upgrade, verifyV12Runtime } from './activationV12'
import { hasV12Artifacts } from './v12Keys'
export function v12UpgradePreviewStore(backend: TeachingStoreV11, ready: boolean) {
  const prefix = `toki-r6-1e-fixture:${ready ? 'ready' : 'upgrade'}:`
  const keys = () => Array.from({ length: backend.length }, (_, i) => backend.key(i)).filter((key): key is string => !!key?.startsWith(prefix))
  const store: TeachingStoreV11 = { get length() { return keys().length }, key: (i) => keys()[i]?.slice(prefix.length) ?? null,
    getItem: (key) => backend.getItem(prefix + key), setItem: (key, raw) => backend.setItem(prefix + key, raw), removeItem: (key) => backend.removeItem(prefix + key) }
  registerV11StorageScope(store, { id: prefix, lockName: prefix + 'transaction', acceptsEvent: (key) => key === null || key.startsWith(prefix) })
  return store
}
/** Only a new synthetic namespace is seeded. Existing or incomplete fixtures are never overwritten. */
export async function initializeV12UpgradePreview(backend: TeachingStoreV11, ready: boolean) {
  const store = v12UpgradePreviewStore(backend, ready)
  return navigator.locks.request(`toki-r6-1e-fixture:${ready}:setup`, { mode: 'exclusive' }, async () => {
    if (!store.length) {
      await initializeV11PreviewFixture(store)
      if (ready) {
        const plan = await prepareV12Upgrade(store, { 'preview-class-empty': ['preview-timetable-a'] })
        await activateV12Upgrade(store, plan, true)
      }
    }
    if (hasV12Artifacts(store) && ready) await verifyV12Runtime(store)
  })
}
