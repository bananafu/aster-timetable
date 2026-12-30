import { registerV11StorageScope } from './v11StorageScope'
import { initializeV11PreviewFixture, type TeachingStoreV11 } from './v11PreviewFixture'
import { activateV12Upgrade, prepareV12Upgrade } from './activationV12'
import { activateV13Upgrade, prepareV13Upgrade } from './activationV13'
import { createV12Store } from './v12Store'
import { createTeachingHostV11 } from './teachingHostV11'
import { subjectPlansSourceV12 } from '../test/subjectPlansFixtureV13'
export type V13PreviewMode = 'upgrade' | 'ready' | 'subject'
export function v13UpgradePreviewStore(backend: TeachingStoreV11, mode: V13PreviewMode) {
  const prefix = `toki-r6-1f-r3ab:${mode}:`
  const keys = () => Array.from({ length: backend.length }, (_, i) => backend.key(i)).filter((k): k is string => !!k?.startsWith(prefix))
  const store: TeachingStoreV11 = { get length() { return keys().length }, key: (i) => keys()[i]?.slice(prefix.length) ?? null,
    getItem: (k) => backend.getItem(prefix + k), setItem: (k, raw) => backend.setItem(prefix + k, raw), removeItem: (k) => backend.removeItem(prefix + k) }
  registerV11StorageScope(store, { id: prefix, lockName: prefix + 'transaction', acceptsEvent: (k) => k === null || k.startsWith(prefix) })
  return store
}
/** All three URLs have independent synthetic namespaces. Opening an existing namespace never seeds or repairs it. */
export async function initializeV13UpgradePreview(backend: TeachingStoreV11, mode: V13PreviewMode) {
  const store = v13UpgradePreviewStore(backend, mode)
  return navigator.locks.request(`toki-r6-1f-r3ab:${mode}:setup`, { mode: 'exclusive' }, async () => {
    if (store.length) return
    await initializeV11PreviewFixture(store)
    await activateV12Upgrade(store, await prepareV12Upgrade(store, { 'preview-class-empty': ['preview-timetable-a'] }), true)
    const host = createTeachingHostV11(createV12Store(store)), base = await host.read()
    const raw = JSON.stringify(await subjectPlansSourceV12()), preview = await host.prepareImport(base, raw)
    await host.importJson(base, raw, preview.identity)
    if (mode !== 'upgrade') await activateV13Upgrade(store, await prepareV13Upgrade(store), true)
  })
}
