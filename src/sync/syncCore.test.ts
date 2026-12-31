import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { subjectPlansFixtureV13 } from '../test/subjectPlansFixtureV13'
import { createSpaceLease } from '../data/accountSpacesV11'
import { initializeV13Space } from '../data/activationV13'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { createV13Store } from '../data/v13Store'
import { inspectOutlineDeletionV11 } from '../data/outlineDeletionV11'
import { SimulatedCloudAdapter } from './cloudAdapter'
import { createSyncCore, SYNC_STATE_KEY } from './syncCore'
import { createSyncEnvelope, verifySyncEnvelope } from './syncEnvelope'

const owner = { projectId: 'synthetic-sync', uid: 'teacher' }
const cloud = () => new SimulatedCloudAdapter()
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function device(adapter: SimulatedCloudAdapter, deviceId: string, data?: Awaited<ReturnType<typeof subjectPlansFixtureV13>>) {
  const backend = memoryStorage()
  let current = true, online = true, authorized = true
  const lease = createSpaceLease(backend, owner, () => current)
  await initializeV13Space(lease.store, true, data ? { data, localEntries: [] } : undefined)
  const host = createTeachingHostV11(createV13Store(lease.store))
  const core = createSyncCore({ accountStore: lease.store, owner, deviceId, cloud: adapter,
    isCurrent: () => current, isOnline: () => online, isAuthorized: () => authorized })
  return { backend, lease, host, core, offline: () => { online = false }, online: () => { online = true },
    switchAccount: () => { current = false; lease.freeze(); core.stop() }, revoke: () => { authorized = false } }
}
async function first(target: Awaited<ReturnType<typeof device>>, kind: 'new-empty' | 'existing') {
  const plan = await target.core.inspect(kind)
  await target.core.confirmFirst(plan, kind)
  return plan
}
async function edit(target: Awaited<ReturnType<typeof device>>, name: string) {
  const base = await target.host.read(), outline = base.data.courseOutlines[0]
  const receipt = await target.host.renameOutline(base, { outlineId: outline.id, name,
    expectedRaw: JSON.stringify(outline), confirmed: true })
  await target.core.onReceipt(receipt)
  return receipt
}
async function linkedPair() {
  const shared = cloud(), a = await device(shared, 'windows', await subjectPlansFixtureV13())
  expect((await first(a, 'existing')).relation).toBe('first-upload')
  const b = await device(shared, 'mac')
  expect((await first(b, 'new-empty')).relation).toBe('first-download')
  return { shared, a, b }
}

describe('R6-2A isolated local-first synchronization', () => {
  it('requires first confirmation, uploads immutable V13 and downloads through the existing Host', async () => {
    const shared = cloud(), a = await device(shared, 'windows', await subjectPlansFixtureV13())
    const before = await a.host.read()
    expect((await a.core.inspect()).relation).toBe('first-upload')
    expect((await shared.list(owner, new AbortController().signal))).toHaveLength(0)
    await first(a, 'existing')
    const objects = await shared.list(owner, new AbortController().signal)
    expect(objects).toHaveLength(1)
    expect((await verifySyncEnvelope(objects[0], owner)).payload).toBe(before.expected.raw)
    const b = await device(shared, 'mac'), empty = await b.host.read()
    expect((await b.core.inspect('new-empty')).relation).toBe('first-download')
    expect((await b.host.read()).expected.raw).toBe(empty.expected.raw)
    await first(b, 'new-empty')
    const imported = await b.host.read()
    expect(imported.data).toEqual(before.data)
    expect(imported.expected.revision).toBe(empty.expected.revision + 1)
    expect(b.lease.store.getItem(SYNC_STATE_KEY)).not.toBeNull()
    expect((await b.core.inspect()).relation).toBe('synced')
  })

  it('distinguishes identical first data, two different sources and a confirmed empty baseline', async () => {
    const shared = cloud(), data = await subjectPlansFixtureV13(), a = await device(shared, 'a', data)
    await first(a, 'existing')
    const same = await device(shared, 'same', structuredClone(data))
    expect((await same.core.inspect()).relation).toBe('first-identical')
    await first(same, 'existing')
    const other = await device(shared, 'different', await subjectPlansFixtureV13())
    expect((await other.core.inspect()).relation).toBe('first-conflict')
    await expect(first(other, 'existing')).rejects.toThrow('sync-first-conflict')
    expect((await other.host.read()).data).not.toEqual((await a.host.read()).data)
    const emptyCloud = cloud(), empty = await device(emptyCloud, 'empty')
    expect((await first(empty, 'new-empty')).relation).toBe('first-empty')
    expect((await emptyCloud.list(owner, new AbortController().signal))).toHaveLength(1)
  })

  it('moves one-sided edits in either direction, retaining V13 history and local drafts', async () => {
    const { a, b, shared } = await linkedPair()
    const historical = (await a.host.read()).data
    b.lease.store.setItem('toki-v13-teaching-local:synthetic-draft', 'unsaved-input')
    await edit(a, 'Windows edit')
    expect((await a.core.inspect()).relation).toBe('local-ahead')
    await a.core.sync()
    expect((await b.core.inspect()).relation).toBe('cloud-ahead')
    await b.core.sync()
    expect((await b.host.read()).data.courseOutlines[0].name).toBe('Windows edit')
    expect(b.lease.store.getItem('toki-v13-teaching-local:synthetic-draft')).toBe('unsaved-input')
    await edit(b, 'Mac edit'); await b.core.sync(); await a.core.sync()
    expect((await shared.list(owner, new AbortController().signal)).some((snapshot) => snapshot.payload.includes('unsaved-input'))).toBe(false)
    const final = (await a.host.read()).data
    expect(final.courseOutlines[0].name).toBe('Mac edit')
    expect(final.outlineSubjectBindings).toEqual(historical.outlineSubjectBindings)
    expect(final.teachingSessions).toEqual(historical.teachingSessions)
    expect(final.teachingTimeGroups).toEqual(historical.teachingTimeGroups)
  })

  it('keeps pending receipts through offline edits, repeated changes and network failure', async () => {
    const { a, shared } = await linkedPair()
    a.offline()
    await edit(a, 'Offline one')
    await expect(a.core.sync()).rejects.toThrow('sync-offline')
    expect(a.core.getStatus()).toBe('offline')
    await edit(a, 'Offline two')
    a.online()
    shared.failNext('put')
    await expect(a.core.sync()).rejects.toThrow('sync-network-failure')
    expect(a.core.getStatus()).toBe('failed')
    expect((await a.host.read()).data.courseOutlines[0].name).toBe('Offline two')
    expect(JSON.parse(a.lease.store.getItem(SYNC_STATE_KEY)!).pendingUpload).not.toBeNull()
    await a.core.sync()
    expect((await a.core.inspect()).relation).toBe('synced')
  })

  it('does not schedule an ordinary local change until its verified Host receipt is delivered', async () => {
    const { a, shared } = await linkedPair()
    const base = await a.host.read(), outline = base.data.courseOutlines[0]
    const receipt = await a.host.renameOutline(base, { outlineId: outline.id, name: 'Receipt gated',
      expectedRaw: JSON.stringify(outline), confirmed: true })
    expect((await a.core.inspect()).relation).toBe('local-ahead')
    await expect(a.core.sync()).rejects.toThrow('sync-receipt-required')
    expect((await shared.list(owner, new AbortController().signal))).toHaveLength(1)
    await a.core.onReceipt(receipt); await a.core.sync()
    expect((await shared.list(owner, new AbortController().signal))).toHaveLength(2)
  })

  it('retries the same immutable snapshot after a lost response without duplicating versions', async () => {
    const shared = cloud(), a = await device(shared, 'a', await subjectPlansFixtureV13())
    shared.failNext('response-lost')
    await expect(first(a, 'existing')).rejects.toThrow('sync-response-lost')
    expect((await shared.list(owner, new AbortController().signal))).toHaveLength(1)
    await a.core.sync()
    expect((await shared.list(owner, new AbortController().signal))).toHaveLength(1)
    await a.core.sync()
    expect((await a.core.inspect()).relation).toBe('synced')
  })

  it('preserves a later local receipt while an older upload is in flight', async () => {
    const { a, shared } = await linkedPair()
    await edit(a, 'First queued')
    shared.setDelay(25)
    const uploading = a.core.sync()
    await vi.waitFor(() => expect(JSON.parse(a.lease.store.getItem(SYNC_STATE_KEY)!).pendingUpload).not.toBeNull())
    await edit(a, 'Second queued')
    await uploading
    expect(a.core.getStatus()).toBe('pending')
    expect((await a.core.inspect()).relation).toBe('local-ahead')
    await a.core.sync()
    expect((await a.core.inspect()).relation).toBe('synced')
  })

  it('keeps both versions for simultaneous and offline divergence, including deletion', async () => {
    const { a, b, shared } = await linkedPair()
    await edit(a, 'Windows branch')
    await edit(b, 'Mac branch')
    await a.core.sync()
    expect((await b.core.inspect()).relation).toBe('divergent')
    const resolution = await b.core.prepareResolution()
    expect(resolution.heads).toHaveLength(1)
    await b.core.assertResolutionCurrent(resolution)
    await expect(b.core.sync()).rejects.toThrow('sync-divergent')
    expect((await b.host.read()).data.courseOutlines[0].name).toBe('Mac branch')
    await edit(a, 'Changed again'); await a.core.sync()
    await expect(b.core.assertResolutionCurrent(resolution)).rejects.toThrow('sync-resolution-stale')
    expect((await shared.list(owner, new AbortController().signal)).length).toBeGreaterThan(1)
  })

  it('retains two simultaneous immutable device branches without last-write-wins', async () => {
    const { a, b, shared } = await linkedPair()
    await edit(a, 'Windows parallel')
    await edit(b, 'Mac parallel')
    shared.setDelay(15)
    await Promise.allSettled([a.core.sync(), b.core.sync()])
    const heads = await shared.list(owner, new AbortController().signal)
    expect(heads.filter((item) => item.parentIds.length === 1)).toHaveLength(2)
    expect((await a.core.inspect()).relation).toBe('divergent')
    expect((await b.core.inspect()).relation).toBe('divergent')
    expect((await a.host.read()).data.courseOutlines[0].name).toBe('Windows parallel')
    expect((await b.host.read()).data.courseOutlines[0].name).toBe('Mac parallel')
  })

  it('retains a legitimate deletion and does not revive it from an older device', async () => {
    const { a, b } = await linkedPair()
    const base = await b.host.read(), outline = base.data.courseOutlines.find((item) => item.name === '保留計畫甲')!
    const impact = inspectOutlineDeletionV11(base.data, outline.id)
    const receipt = await b.host.deleteOutline(base, { outlineId: outline.id, projectId: outline.projectId,
      timetableId: outline.timetableId, subjectId: outline.subjectId, expectedOutlineRaw: JSON.stringify(outline),
      expectedRevisionsRaw: JSON.stringify(impact.revisions), confirmed: true })
    await b.core.onReceipt(receipt)
    await b.core.sync()
    await a.core.sync()
    expect((await a.host.read()).data.courseOutlines.some((item) => item.id === outline.id)).toBe(false)
    expect((await b.host.read()).data.courseOutlines.some((item) => item.id === outline.id)).toBe(false)
  })

  it('treats a concurrent edit and deletion as a conflict without restoring the deleted plan', async () => {
    const { a, b } = await linkedPair()
    await edit(a, 'Locally changed')
    const base = await b.host.read(), outline = base.data.courseOutlines.find((item) => item.name === '保留計畫甲')!
    const impact = inspectOutlineDeletionV11(base.data, outline.id)
    const receipt = await b.host.deleteOutline(base, { outlineId: outline.id, projectId: outline.projectId,
      timetableId: outline.timetableId, subjectId: outline.subjectId, expectedOutlineRaw: JSON.stringify(outline),
      expectedRevisionsRaw: JSON.stringify(impact.revisions), confirmed: true })
    await b.core.onReceipt(receipt); await b.core.sync()
    expect((await a.core.inspect()).relation).toBe('divergent')
    expect((await b.host.read()).data.courseOutlines.some((item) => item.id === outline.id)).toBe(false)
    expect((await a.host.read()).data.courseOutlines.some((item) => item.id === outline.id)).toBe(true)
  })

  it('does not auto-upload an empty device over a populated cloud, including concurrent first use', async () => {
    const shared = cloud(), a = await device(shared, 'a', await subjectPlansFixtureV13()), b = await device(shared, 'b')
    const firstA = await a.core.inspect('existing'), firstB = await b.core.inspect('new-empty')
    await a.core.confirmFirst(firstA, 'existing')
    await expect(b.core.confirmFirst(firstB, 'new-empty')).rejects.toThrow('sync-confirmation-stale')
    expect((await b.core.inspect('new-empty')).relation).toBe('first-download')
    expect((await shared.list(owner, new AbortController().signal))).toHaveLength(1)
  })

  it('rejects vanished, damaged, foreign and incompatible cloud snapshots', async () => {
    const { a, b, shared } = await linkedPair()
    const objects = await shared.list(owner, new AbortController().signal), head = objects[0]
    shared.removeForTest(owner, head.snapshotId)
    expect((await a.core.inspect()).relation).toBe('cloud-missing')
    shared.replaceForTest({ ...head, payload: '{}' })
    await expect(b.core.inspect()).rejects.toThrow('sync-snapshot-corrupt')
    shared.replaceForTest({ ...head, protocolVersion: 2 as 1 })
    await expect(b.core.inspect()).rejects.toThrow('sync-schema-incompatible')
    shared.replaceForTest({ ...head, owner: { ...head.owner, uid: 'other' } }, owner)
    await expect(b.core.inspect()).rejects.toThrow('sync-account-mismatch')
  })

  it('classifies an unrelated dataset and refuses to overwrite either source', async () => {
    const { a, b, shared } = await linkedPair()
    const unrelated = await createSyncEnvelope({ owner, datasetId: 'unrelated-data', snapshotId: 'independent',
      parentIds: [], deviceId: 'third-device', localRevision: 0, payload: (await a.host.read()).expected.raw })
    await shared.putIfAbsent(unrelated, new AbortController().signal)
    expect((await b.core.inspect()).relation).toBe('different-source')
    await expect(b.core.sync()).rejects.toThrow('sync-different-source')
    expect((await shared.list(owner, new AbortController().signal))).toHaveLength(2)
  })

  it('resolves a two-device conflict with a multi-parent snapshot while preserving both versions', async () => {
    const { a, b, shared } = await linkedPair()
    await edit(a, 'Windows selected away'); await a.core.sync()
    await edit(b, 'Mac selected')
    const basis = await b.core.prepareResolution()
    const resolved = await b.core.resolve(basis, { kind: 'local' })
    expect((await b.core.inspect()).relation).toBe('synced')
    expect((await b.host.read()).data.courseOutlines[0].name).toBe('Mac selected')
    const versions = await shared.list(owner, new AbortController().signal)
    expect(versions).toHaveLength(4)
    expect(resolved.parentIds).toHaveLength(2)
    expect(versions.some((item) => item.payload.includes('Windows selected away'))).toBe(true)
    await a.core.sync()
    expect((await a.host.read()).data.courseOutlines[0].name).toBe('Mac selected')
  })

  it('can choose one cloud head and keeps the local conflict source before Host import', async () => {
    const { a, b, shared } = await linkedPair()
    await edit(a, 'Cloud chosen'); await a.core.sync()
    await edit(b, 'Local retained')
    const basis = await b.core.prepareResolution()
    const resolved = await b.core.resolve(basis, { kind: 'cloud', snapshotId: basis.heads[0].id })
    expect((await b.host.read()).data.courseOutlines[0].name).toBe('Cloud chosen')
    expect((await b.core.inspect()).relation).toBe('synced')
    expect(resolved.parentIds).toHaveLength(2)
    expect((await shared.list(owner, new AbortController().signal)).some((item) => item.payload.includes('Local retained'))).toBe(true)
  })

  it('resolves first-use different data and two remote heads without reviving conflict after reload', async () => {
    const shared = cloud(), remote = await device(shared, 'remote', await subjectPlansFixtureV13())
    await first(remote, 'existing')
    const local = await device(shared, 'local', await subjectPlansFixtureV13())
    const base = await local.host.read(), outline = base.data.courseOutlines[0]
    await local.host.renameOutline(base, { outlineId: outline.id, name: 'Local first-use choice',
      expectedRaw: JSON.stringify(outline), confirmed: true })
    expect((await local.core.inspect()).relation).toBe('first-conflict')
    const basis = await local.core.prepareResolution()
    await local.core.resolve(basis, { kind: 'local' })
    expect((await local.core.inspect()).relation).toBe('synced')
    const reopened = createSyncCore({ accountStore: local.lease.store, owner, deviceId: 'local', cloud: shared,
      isCurrent: () => true, isOnline: () => true, isAuthorized: () => true })
    expect((await reopened.inspect()).relation).toBe('synced')
    expect((await remote.core.inspect()).relation).toBe('cloud-ahead')
  })

  it('keeps all divergent remote heads when selecting one explicit cloud version', async () => {
    const { a, b, shared } = await linkedPair()
    const root = (await shared.list(owner, new AbortController().signal))[0]
    for (const [id, name] of [['branch-one', 'Branch one'], ['branch-two', 'Branch two']]) {
      const changed = structuredClone((await a.host.read()).data)
      changed.courseOutlines[0].name = name
      await shared.putIfAbsent(await createSyncEnvelope({ owner, datasetId: root.datasetId, snapshotId: id,
        parentIds: [root.snapshotId], deviceId: id, localRevision: 1, payload: JSON.stringify(changed) }), new AbortController().signal)
    }
    const basis = await b.core.prepareResolution()
    expect(basis.heads).toHaveLength(2)
    const selected = basis.heads.find((head) => head.id === 'branch-two')!
    const merged = await b.core.resolve(basis, { kind: 'cloud', snapshotId: selected.id })
    expect(merged.parentIds).toEqual(expect.arrayContaining(['branch-one', 'branch-two']))
    expect((await b.host.read()).data.courseOutlines[0].name).toBe('Branch two')
    expect((await b.core.inspect()).relation).toBe('synced')
    expect((await shared.list(owner, new AbortController().signal)).some((item) => item.snapshotId === 'branch-one')).toBe(true)
  })

  it('rejects a stale choice and does not apply cloud content when backup fails', async () => {
    const { a, b } = await linkedPair()
    await edit(a, 'Remote version'); await a.core.sync()
    await edit(b, 'Original local')
    const stale = await b.core.prepareResolution()
    await edit(a, 'New remote version'); await a.core.sync()
    await expect(b.core.resolve(stale, { kind: 'cloud', snapshotId: stale.heads[0].id })).rejects.toThrow('sync-resolution-stale')
    const fresh = await b.core.prepareResolution(), raw = (await b.host.read()).expected.raw
    const original = b.backend.setItem.getMockImplementation()!
    b.backend.setItem.mockImplementation((key, value) => {
      if (key.includes('toki-v13-evidence:')) throw new Error('backup-failed')
      original(key, value)
    })
    await expect(b.core.resolve(fresh, { kind: 'cloud', snapshotId: fresh.heads[0].id })).rejects.toThrow('backup-failure')
    expect((await b.host.read()).expected.raw).toBe(raw)
  })

  it('rechecks the local Host revision immediately before a cloud download', async () => {
    const { a, b, shared } = await linkedPair()
    await edit(a, 'Cloud update'); await a.core.sync()
    let changed = false
    const racing = createSyncCore({ accountStore: b.lease.store, owner, deviceId: 'mac',
      cloud: { list: async (requested, signal) => {
        const snapshots = await shared.list(requested, signal)
        if (!changed) { changed = true; await edit(b, 'New local edit') }
        return snapshots
      }, putIfAbsent: (snapshot, signal) => shared.putIfAbsent(snapshot, signal) },
      isCurrent: () => true, isOnline: () => true, isAuthorized: () => true })
    await expect(racing.sync()).rejects.toThrow('sync-local-changed')
    expect((await b.host.read()).data.courseOutlines[0].name).toBe('New local edit')
    expect((await b.core.inspect()).relation).toBe('divergent')
  })

  it('blocks a delayed old-account result and leaves local canonical bytes unchanged', async () => {
    const { b, shared } = await linkedPair()
    await edit(b, 'Private local edit')
    const before = (await b.host.read()).expected.raw
    shared.setDelay(30)
    const operation = b.core.sync()
    b.switchAccount()
    await expect(operation).rejects.toThrow('sync-session-revoked')
    expect(b.lease.store.getItem('aster-timetable-data-v13')).toBe(before)
  })

  it('stops after authorization expires and rejects damaged account metadata', async () => {
    const { a } = await linkedPair()
    a.revoke()
    await expect(a.core.sync()).rejects.toThrow('sync-authorization-required')
    expect(a.core.getStatus()).toBe('unauthorized')
    const other = await device(cloud(), 'fresh', await subjectPlansFixtureV13())
    other.lease.store.setItem(SYNC_STATE_KEY, '{corrupt')
    await expect(other.core.inspect()).rejects.toThrow('sync-metadata-corrupt')
    expect(other.lease.store.getItem(SYNC_STATE_KEY)).toBe('{corrupt')
  })

  it('records a verified local receipt after Drive authorization expires without requiring network access', async () => {
    const { a } = await linkedPair()
    a.revoke()
    const base = await a.host.read(), outline = base.data.courseOutlines[0]
    const receipt = await a.host.renameOutline(base, { outlineId: outline.id, name: 'Saved while unauthorized',
      expectedRaw: JSON.stringify(outline), confirmed: true })
    await a.core.onReceipt(receipt)
    expect(a.core.getStatus()).toBe('unauthorized')
    expect(JSON.parse(a.lease.store.getItem(SYNC_STATE_KEY)!).pendingDigest).toBe(receipt.digest)
    await expect(a.core.sync()).rejects.toThrow('sync-authorization-required')
  })

  it('does not mark cloud download complete when the existing Host backup fails', async () => {
    const shared = cloud(), a = await device(shared, 'a', await subjectPlansFixtureV13())
    await first(a, 'existing')
    const b = await device(shared, 'b'), before = await b.host.read()
    const original = b.backend.setItem.getMockImplementation()!
    b.backend.setItem.mockImplementation((key, raw) => {
      if (key.includes('toki-v13-evidence:')) throw new Error('backup-failed')
      original(key, raw)
    })
    await expect(first(b, 'new-empty')).rejects.toThrow('backup-failure')
    expect((await b.host.read()).expected.raw).toBe(before.expected.raw)
    expect(b.lease.store.getItem(SYNC_STATE_KEY)).toBeNull()
  })

  it('keeps the old canonical bytes and Recovery evidence when cloud apply fails after backup', async () => {
    const shared = cloud(), a = await device(shared, 'a', await subjectPlansFixtureV13())
    await first(a, 'existing')
    const b = await device(shared, 'b'), before = (await b.host.read()).expected.raw
    const original = b.backend.setItem.getMockImplementation()!
    b.backend.setItem.mockImplementation((key, raw) => {
      if (key.endsWith('aster-timetable-data-v13')) throw new Error('candidate-failed')
      original(key, raw)
    })
    await expect(first(b, 'new-empty')).rejects.toThrow('candidate-failure')
    expect(b.lease.store.getItem('aster-timetable-data-v13')).toBe(before)
    expect(b.lease.store.getItem(SYNC_STATE_KEY)).toBeNull()
    await expect(b.host.read()).rejects.toThrow()
  })

  it('checks envelope identity and the complete V13 payload', async () => {
    const data = await subjectPlansFixtureV13(), payload = JSON.stringify(data)
    const envelope = await createSyncEnvelope({ owner, datasetId: 'data', snapshotId: 'snapshot', parentIds: [],
      deviceId: 'device', localRevision: 4, payload })
    expect((await verifySyncEnvelope(envelope, owner)).payload).toBe(payload)
    await expect(verifySyncEnvelope({ ...envelope, payload: payload.slice(0, -1) }, owner)).rejects.toThrow('sync-snapshot-corrupt')
    await expect(verifySyncEnvelope(envelope, { ...owner, uid: 'other' })).rejects.toThrow('sync-account-mismatch')
    const named = await createSyncEnvelope({ owner, datasetId: 'data', snapshotId: 'named', parentIds: [],
      deviceId: 'device', deviceName: '家中 MacBook', localRevision: 5, payload })
    expect((await verifySyncEnvelope(named, owner)).deviceName).toBe('家中 MacBook')
    await expect(verifySyncEnvelope({ ...named, deviceName: 'other' }, owner)).rejects.toThrow('sync-snapshot-corrupt')
  })
})
