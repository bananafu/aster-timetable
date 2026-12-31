import { useEffect, useState } from 'react'
import { AccountContext } from './auth/PreviewAccountContext'
import { createSpaceLease, type SpaceLease } from './data/accountSpacesV11'
import { initializeV13Space } from './data/activationV13'
import { createTeachingHostV11 } from './data/teachingHostV11'
import { createV13Store } from './data/v13Store'
import type { TeachingStoreV11 } from './data/v11PreviewFixture'
import { TeachingRuntimeWorkspace } from './TeachingRuntimeWorkspace'
import { subjectPlansFixtureV13 } from './test/subjectPlansFixtureV13'
import { SimulatedCloudAdapter } from './sync/cloudAdapter'
import { createSyncCore } from './sync/syncCore'
import { createSyncEnvelope } from './sync/syncEnvelope'
import { installationDeviceId, readSyncSettings, saveSyncSettings } from './sync/syncSettings'
import type { PreviewSyncConnection } from './sync/useSyncRuntimeConnection'

type Scenario = 'first-upload' | 'first-download' | 'first-conflict' | 'synced' | 'offline'
  | 'unauthorized' | 'divergent' | 'multiple-heads'
const scenarios: Array<{ id: Scenario; label: string }> = [
  { id: 'first-upload', label: '首次上傳' }, { id: 'first-download', label: '首次下載' },
  { id: 'first-conflict', label: '首次兩端不同' }, { id: 'synced', label: '已同步' },
  { id: 'offline', label: '離線' }, { id: 'unauthorized', label: '需重新授權' },
  { id: 'divergent', label: '雙裝置衝突' }, { id: 'multiple-heads', label: '多個雲端版本' },
]
function memoryStore(): TeachingStoreV11 {
  const values = new Map<string, string>()
  return { get length() { return values.size }, key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) },
    removeItem: (key) => { values.delete(key) } }
}
const owner = { projectId: 'synthetic-r6-2c-preview', uid: 'synthetic-teacher' }
interface Scene { lease: SpaceLease; target: TeachingStoreV11; cloud: SimulatedCloudAdapter; previewSync: PreviewSyncConnection;
  flags: { online: boolean; authorized: boolean } }

async function prepareScene(scenario: Scenario): Promise<Scene> {
  const backend = memoryStore(), installationStore = memoryStore()
  const lease = createSpaceLease(backend, owner)
  const cloud = new SimulatedCloudAdapter()
  const populated = scenario !== 'first-download'
  const data = await subjectPlansFixtureV13()
  await initializeV13Space(lease.store, true, populated ? { data, localEntries: [] } : undefined)
  const flags = { online: true, authorized: true }
  const deviceId = installationDeviceId(installationStore)
  const previewSync: PreviewSyncConnection = { cloud, installationStore,
    authorize: async () => { flags.authorized = true }, isAuthorized: () => flags.authorized,
    isOnline: () => flags.online }
  if (scenario === 'first-download' || scenario === 'first-conflict') {
    const remote = structuredClone(data)
    if (scenario === 'first-conflict') remote.courseOutlines[0].name = 'Google Drive 版本'
    const snapshot = await createSyncEnvelope({ owner, datasetId: 'preview-dataset', snapshotId: 'cloud-root',
      parentIds: [], deviceId: 'synthetic-remote', deviceName: '學校 Windows', localRevision: 0,
      payload: JSON.stringify(remote) })
    await cloud.putIfAbsent(snapshot, new AbortController().signal)
  }
  if (!['first-upload', 'first-download', 'first-conflict'].includes(scenario)) {
    const core = createSyncCore({ accountStore: lease.store, owner, deviceId, cloud,
      isCurrent: () => true, isOnline: () => true, isAuthorized: () => true })
    const basis = await core.inspect('existing')
    await core.confirmFirst(basis, 'existing')
    const settings = readSyncSettings(lease.store, owner, '此裝置')
    await saveSyncSettings(lease.store, owner, settings, { enabled: true, deviceName: '家中 MacBook',
      lastSyncedAt: new Date().toISOString() })
    if (scenario === 'divergent' || scenario === 'multiple-heads') {
      const root = (await cloud.list(owner, new AbortController().signal))[0]
      const host = createTeachingHostV11(createV13Store(lease.store))
      if (scenario === 'divergent') {
        const before = await host.read(), outline = before.data.courseOutlines[0]
        const receipt = await host.renameOutline(before, { outlineId: outline.id, name: '此裝置修改',
          expectedRaw: JSON.stringify(outline), confirmed: true })
        await core.onReceipt(receipt)
      }
      for (const [id, name] of (scenario === 'multiple-heads'
        ? [['cloud-a', '學校版本'], ['cloud-b', '家中另一台裝置版本']]
        : [['cloud-a', '學校版本']])) {
        const changed = structuredClone(data)
        changed.courseOutlines[0].name = name
        const head = await createSyncEnvelope({ owner, datasetId: root.datasetId, snapshotId: id,
          parentIds: [root.snapshotId], deviceId: id, deviceName: name,
          localRevision: 1, payload: JSON.stringify(changed) })
        await cloud.putIfAbsent(head, new AbortController().signal)
      }
    }
    core.stop()
  }
  flags.online = scenario !== 'offline'
  flags.authorized = scenario !== 'unauthorized'
  return { lease, target: createV13Store(lease.store), cloud, previewSync, flags }
}

/** Localhost DEV-only route. It never constructs Firebase Auth or a Google Drive transport. */
export function R6SyncPreview() {
  const [scenario, setScenario] = useState<Scenario>('first-upload')
  const [scene, setScene] = useState<Scene | null>(null)
  const [error, setError] = useState('')
  const [epoch, setEpoch] = useState(0)
  useEffect(() => {
    let alive = true, current: Scene | null = null
    void prepareScene(scenario).then((next) => {
      current = next
      if (alive) { setScene(next); setError('') }
      else { next.lease.freeze(); void next.lease.drain().then(() => next.lease.close()) }
    }).catch(() => { if (alive) setError('隔離同步情境建立失敗。') })
    return () => { alive = false; const closing = current; closing?.lease.freeze(); if (closing) void closing.lease.drain().then(() => closing.lease.close()) }
  }, [scenario, epoch])
  const account = { user: { uid: owner.uid, name: '合成教師帳戶', email: 'preview@example.invalid', photoURL: null },
    configured: true, busy: false, error: null, signIn: async () => undefined,
    signOut: async () => { setEpoch((value) => value + 1) } }
  return <AccountContext.Provider value={account}>
    <div className="sync-preview-controls" role="group" aria-label="隔離同步情境">
      <strong>R6-2C 隔離同步預覽</strong>
      <label>情境 <select value={scenario} onChange={(event) => { setScene(null); setScenario(event.target.value as Scenario) }}>
        {scenarios.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <button type="button" onClick={() => { setScene(null); setEpoch((value) => value + 1) }}>重設情境</button>
      {scene && <><button type="button" onClick={() => { scene.flags.online = !scene.flags.online; window.dispatchEvent(new Event(scene.flags.online ? 'online' : 'offline')) }}>
        {scene.flags.online ? '模擬離線' : '恢復連線'}</button>
        <button type="button" onClick={() => { scene.flags.authorized = false; window.dispatchEvent(new Event('focus')) }}>模擬授權失效</button></>}
    </div>
    {error && <p role="alert">{error}</p>}
    {scene ? <TeachingRuntimeWorkspace key={epoch + scenario} store={scene.target}
      syncStore={scene.lease.store} previewSync={scene.previewSync} />
      : <main role="status">正在準備隔離同步情境…</main>}
  </AccountContext.Provider>
}
