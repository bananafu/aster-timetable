import { deferred } from '../test/accountSpaceFixture'
import { trackV11Operation, v11StorageScope } from './v11StorageScope'
import { initializeFreshV11 } from './storageV11'
import { inspectV11Recovery } from './recoveryV11'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../test/teachingV10Fixture'
import { entries, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { timetableDeletionFixtureV11 } from '../test/timetableDeletionFixtureV11'
import { createSpaceLease, establishAccountSpace } from './accountSpacesV11'
import { createTeachingHostV11 } from './teachingHostV11'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from './v11PreviewFixture'
import { activateV12Upgrade, initializeV12Space, pendingV12Upgrade, prepareV12Upgrade, resumeV12Upgrade, rollbackV12Upgrade, reactivateRetainedV12, recoverV12Transaction, exportV12RecoveryBundle, verifyV12Runtime } from './activationV12'
import { createV12Store } from './v12Store'
import { APP_DATA_V12_KEY, V12_ACTIVATION_KEY, V12_BACKUP_PREFIX, V12_UPGRADE_KEY } from './v12Keys'
import { verifyClassMigrationV12 } from './classMigrationV12'
import { inspectFormalRuntime } from '../formalRuntime'
import { projectTeachingStatisticsV11 } from './teachingDomainV11'
import { createTeacherTimetableV9 } from './teacherSubjectsV9'
const owners = { 'preview-class-empty': ['preview-timetable-a'] }
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function fixture() {
  const backend = memoryStorage(), source = scopedV11PreviewStore(backend)
  await initializeV11PreviewFixture(source)
  const host = createTeachingHostV11(source), first = await host.read(), raw = JSON.stringify(timetableDeletionFixtureV11())
  await host.importJson(first, raw, (await host.prepareImport(first, raw)).identity)
  const before = await host.read(), plan = await prepareV12Upgrade(source, owners)
  return { backend, source, host, before, plan, retained: entries(source) }
}
describe('formal V12 activation with the established Host', () => {
  it('requires confirmation, preserves all V11 bytes, maps every reference, and keeps statistics, names, colors and snapshots', async () => {
    const f = await fixture()
    await expect(activateV12Upgrade(f.source, f.plan, false as unknown as true)).rejects.toThrow('confirmation')
    expect(entries(f.source)).toEqual(f.retained)
    const receipt = await activateV12Upgrade(f.source, f.plan, true), after = await verifyV12Runtime(f.source)
    expect(after.expected.raw).toBe(receipt.raw); expect(after.data.schemaVersion).toBe(12)
    expect(verifyClassMigrationV12(f.before.data, after.data, f.plan.mappings)).toBe(true)
    for (const teacher of ['preview-timetable-a', 'preview-timetable-b']) expect(projectTeachingStatisticsV11(after.data, { projectId: after.data.activeProjectId!, timetableId: teacher })).toEqual(projectTeachingStatisticsV11(f.before.data, { projectId: f.before.data.activeProjectId!, timetableId: teacher }))
    for (const [key, value] of f.retained) expect(f.source.getItem(key!)).toBe(value)
    expect(await inspectFormalRuntime(f.source)).toEqual({ runtime: 'v12', v9Status: 'active' })
    expect(await inspectFormalRuntime(f.backend)).toEqual({ runtime: 'v7', v9Status: 'absent' })
  })
  it('initializes a confirmed empty namespace directly as V12 and reopens without duplicate activation', async () => {
    const f = memoryStorage(), lease = createSpaceLease(f, { projectId: 'dev', uid: 'new' })
    await initializeV12Space(lease.store, true)
    const before = entries(lease.store)
    await initializeV12Space(lease.store, true)
    expect(entries(lease.store)).toEqual(before)
    expect((await verifyV12Runtime(lease.store)).data.classes).toEqual([])
  })
  it('isolates anonymous, account A and B, project identities, and refuses a foreign prepared plan', async () => {
    const f = await fixture(), a = createSpaceLease(f.backend, { projectId: 'dev', uid: 'a' }), b = createSpaceLease(f.backend, { projectId: 'dev', uid: 'b' })
    await expect(activateV12Upgrade(a.store, f.plan, true)).rejects.toThrow('owner')
    await initializeV12Space(a.store, true); await initializeV12Space(b.store, true)
    const bBefore = entries(b.store), anonBefore = entries(f.source)
    const host = createTeachingHostV11(createV12Store(a.store)), base = await host.read()
    await host.manage(base, (d) => ({ ...d }))
    expect(entries(b.store)).toEqual(bBefore); expect(entries(f.source)).toEqual(anonBefore)
    expect((await verifyV12Runtime(a.store)).data.schemaVersion).toBe(12)
    expect((await verifyV12Runtime(b.store)).data.schemaVersion).toBe(12)
  })
  it('refuses source revision conflicts and invalid candidate edits before any backup or activation', async () => {
    const f = await fixture()
    await f.host.manage(f.before, (d) => ({ ...d, timetables: d.timetables.map((t) => ({ ...t, name: t.name + '新' })) }))
    const before = entries(f.source)
    await expect(activateV12Upgrade(f.source, f.plan, true)).rejects.toThrow('revision-conflict')
    await expect(activateV12Upgrade(f.source, { ...f.plan, candidateRaw: '{}' }, true)).rejects.toThrow()
    expect(entries(f.source)).toEqual(before)
  })
  it('does not write candidate data when the complete pre-upgrade backup fails', async () => {
    const f = await fixture(), original = f.source.setItem
    const spy = vi.spyOn(f.source, 'setItem').mockImplementation((key, raw) => { if (key === V12_UPGRADE_KEY) throw new Error('quota'); original(key, raw) })
    await expect(activateV12Upgrade(f.source, f.plan, true)).rejects.toThrow()
    expect(entries(f.source)).toEqual(f.retained); spy.mockRestore()
  })
  for (const stage of ['fresh-main', 'candidate', 'active', 'ready'] as const) it(`retains evidence and resumes a ${stage} interruption only with renewed confirmation`, async () => {
    const f = await fixture(), original = f.source.setItem
    const spy = vi.spyOn(f.source, 'setItem').mockImplementation((key, raw) => {
      if (stage === 'fresh-main' && key === APP_DATA_V12_KEY
        || stage === 'candidate' && key === APP_DATA_V12_KEY && JSON.parse(raw).projects.length
        || stage === 'active' && key === V12_ACTIVATION_KEY && JSON.parse(raw).status === 'active'
        || stage === 'ready' && key === V12_UPGRADE_KEY && JSON.parse(raw).status === 'ready') throw new Error('interrupted')
      original(key, raw)
    })
    await expect(activateV12Upgrade(f.source, f.plan, true)).rejects.toThrow()
    for (const [k, v] of f.retained) expect(f.source.getItem(k!)).toBe(v)
    await expect(verifyV12Runtime(f.source)).rejects.toThrow()
    expect((await inspectFormalRuntime(f.source)).runtime).toBe('blocked-v12')
    spy.mockRestore()
    await resumeV12Upgrade(f.source, f.plan.identity, true)
    expect((await verifyV12Runtime(f.source)).data.schemaVersion).toBe(12)
  })
  it('is idempotent after activation without overwriting subsequent V12 edits, and fences an older V11 writer', async () => {
    const f = await fixture(); await activateV12Upgrade(f.source, f.plan, true)
    await expect(f.host.manage(f.before, (d) => ({ ...d }))).rejects.toThrow('newer-v12')
    const host = createTeachingHostV11(createV12Store(f.source)), base = await host.read()
    await host.manage(base, (d) => createTeacherTimetableV9(d, base.data.activeProjectId!, { name: '新課表', teacherName: '新老師' }, 'new-after-activation'))
    const current = await host.read()
    await activateV12Upgrade(f.source, f.plan, true)
    expect((await host.read()).expected).toEqual(current.expected)
    await expect(prepareV12Upgrade(f.source, owners)).rejects.toThrow('already-started')
  })
  it('preserves and maps preferences/draft identities, while retaining stale-review evidence and exact original payloads', async () => {
    const f = await fixture(), scope = f.before.data.classOutlineAssignments[0]
    const draftId = JSON.stringify(['create', scope.classId, scope.subjectId, null])
    const key = `toki-v11-teaching-local:${scope.projectId}:${scope.timetableId}:draft:${encodeURIComponent(draftId)}`
    const draft = { version: 1, ...scope, draftId, baseRevision: 50, baseDigest: 'old-digest', payload: { content: '保留內容' } }
    f.source.setItem(key, JSON.stringify(draft))
    f.source.setItem(`toki-v11-teaching-local:${scope.projectId}:${scope.timetableId}:preferences`, JSON.stringify({ ...scope, classId: scope.classId }))
    const plan = await prepareV12Upgrade(f.source, owners)
    await activateV12Upgrade(f.source, plan, true)
    const target = createV12Store(f.source), mapped = plan.mappings.find((m) => m.sourceId === scope.classId && m.timetableId === scope.timetableId)!
    const local = plan.localEntries.find(([k]) => k.includes(':draft:'))!, restored = JSON.parse(target.getItem(local[0])!)
    expect(restored.classId).toBe(mapped.targetId); expect(JSON.parse(restored.draftId)[1]).toBe(mapped.targetId)
    expect(restored.baseDigest).toBe('old-digest'); expect(restored.payload).toEqual(draft.payload)
    expect(f.source.getItem(key)).toBe(JSON.stringify(draft))
  })
  it('refuses an altered namespace journal, orphan target and malformed source instead of mounting an older writer', async () => {
    const f = await fixture(); await activateV12Upgrade(f.source, f.plan, true)
    const raw = f.source.getItem(V12_UPGRADE_KEY)!, value = JSON.parse(raw)
    f.source.setItem(V12_UPGRADE_KEY, JSON.stringify({ ...value, plan: { ...value.plan, namespace: 'foreign' } }))
    await expect(verifyV12Runtime(f.source)).rejects.toThrow('owner')
    expect((await inspectFormalRuntime(f.source)).runtime).toBe('blocked-v12')
    f.source.setItem(V12_UPGRADE_KEY, raw); f.source.removeItem(V12_UPGRADE_KEY)
    expect((await inspectFormalRuntime(f.source)).runtime).toBe('blocked-v12')
    expect(pendingV12Upgrade(f.source)).toBeNull()
  })
  it('rolls back only an exact confirmed target, retains both versions, and stops the old V12 writer', async () => {
    const f = await fixture(); await activateV12Upgrade(f.source, f.plan, true)
    const current = await verifyV12Runtime(f.source), store = createV12Store(f.source), host = createTeachingHostV11(store)
    await expect(rollbackV12Upgrade(f.source, { ...current.expected, revision: 99 }, true)).rejects.toThrow('stale')
    const retained = await rollbackV12Upgrade(f.source, current.expected, true)
    expect(retained.expected).toEqual(f.before.expected)
    expect(f.source.getItem(APP_DATA_V12_KEY)).toBe(current.expected.raw)
    await expect(host.manage(current, (d) => d)).rejects.toThrow()
    await expect(verifyV12Runtime(f.source)).rejects.toThrow()
  })
  it('copies an upgraded anonymous space to a new account through explicit setup without copying its owner journal', async () => {
    const backend = memoryStorage(), source = createSpaceLease(backend, { projectId: 'dev', uid: null }).store
    await initializeV11PreviewFixture(source)
    await activateV12Upgrade(source, await prepareV12Upgrade(source, owners), true)
    const sourceBefore = entries(source), anonymous = await verifyV12Runtime(source)
    const a = await establishAccountSpace(backend, { projectId: 'dev', uid: 'a' }, 'copy', () => true, 12)
    expect((await verifyV12Runtime(a.store)).data).toEqual(anonymous.data)
    expect(pendingV12Upgrade(a.store)!.plan.owner).toEqual({ projectId: 'dev', uid: 'a' })
    expect(entries(source)).toEqual(sourceBefore)
    const before = entries(a.store)
    await establishAccountSpace(backend, { projectId: 'dev', uid: 'a' }, 'copy', () => true, 12)
    expect(entries(a.store)).toEqual(before)
  })
  it('stops activation when the account lease expires during backup, preserving the source and blocking target mount', async () => {
    const backend = memoryStorage(); let eligible = true
    const source = createSpaceLease(backend, { projectId: 'dev', uid: 'a' }, () => eligible).store
    await initializeV11PreviewFixture(source)
    const plan = await prepareV12Upgrade(source, owners), before = entries(source), set = source.setItem
    vi.spyOn(source, 'setItem').mockImplementation((key, raw) => { set(key, raw); if (key === V12_UPGRADE_KEY) eligible = false })
    await expect(activateV12Upgrade(source, plan, true)).rejects.toThrow()
    for (const [k, v] of before) expect(source.getItem(k!)).toBe(v)
    await expect(verifyV12Runtime(source)).rejects.toThrow()
    expect(createV12Store(source).length).toBe(0)
  })
  it('recovers an interrupted ongoing V12 write through the existing transaction protocol', async () => {
    const f = await fixture(); await activateV12Upgrade(f.source, f.plan, true)
    const store = createV12Store(f.source), host = createTeachingHostV11(store), base = await host.read(), set = f.source.setItem
    const spy = vi.spyOn(f.source, 'setItem').mockImplementation((key, raw) => { if (key === APP_DATA_V12_KEY) throw new Error('quota'); set(key, raw) })
    await expect(host.manage(base, (d) => ({ ...d, timetables: d.timetables.map((t) => ({ ...t, name: t.name + '更新' })) }))).rejects.toThrow()
    spy.mockRestore()
    const inspection = await inspectV11Recovery(createV12Store(f.source, true))
    expect(inspection.canRestore).toBe(true)
    await recoverV12Transaction(f.source, inspection.identity!, 'restore', true)
    expect((await verifyV12Runtime(f.source)).data).toEqual(base.data)
  })
  it('keeps activation/source backups through ordinary rotation and reactivates a retained exact rollback only on confirmation', async () => {
    const f = await fixture(); await activateV12Upgrade(f.source, f.plan, true)
    const store = createV12Store(f.source), host = createTeachingHostV11(store)
    for (let i = 0; i < 12; i++) { const base = await host.read(); await host.manage(base, (d) => ({ ...d })) }
    const current = await verifyV12Runtime(f.source), before = entries(store)
    await rollbackV12Upgrade(f.source, current.expected, true)
    await expect(reactivateRetainedV12(f.source, current.expected, false as unknown as true)).rejects.toThrow('confirmation')
    await reactivateRetainedV12(f.source, current.expected, true)
    expect((await verifyV12Runtime(f.source)).expected).toEqual(current.expected)
    expect(entries(store)).toEqual(before)
  })

  it('maps valid flat legacy draft IDs without changing their payload or review evidence', async () => {
    const f = await fixture(), assignment = f.before.data.classOutlineAssignments[0], key = 'toki-v11-teaching-local:legacy-draft'
    const draft = { ...assignment, draftId: 'flat-draft-id', payload: { content: '保留舊草稿' }, baseDigest: 'old' }
    f.source.setItem(key, JSON.stringify(draft))
    const plan = await prepareV12Upgrade(f.source, owners)
    await activateV12Upgrade(f.source, plan, true)
    const result = JSON.parse(createV12Store(f.source).getItem(key)!)
    expect(result.classId).toBe(plan.mappings.find((m) => m.sourceId === assignment.classId && m.timetableId === assignment.timetableId)!.targetId)
    expect(result.draftId).toBe('flat-draft-id'); expect(result.payload).toEqual(draft.payload); expect(result.baseDigest).toBe('old')
  })
  it('blocks unknown higher-version artifacts even when the recognized target and receipt are valid', async () => {
    const f = await fixture(); await activateV12Upgrade(f.source, f.plan, true)
    f.source.setItem('aster-timetable-data-v12-unknown', 'retained-unknown')
    await expect(verifyV12Runtime(f.source)).rejects.toThrow('unknown-v12')
    expect((await inspectFormalRuntime(f.source)).runtime).toBe('blocked-v12')
  })
  it('captures an immutable activation plan before waiting for its storage lock', async () => {
    const f = await fixture(), raw = f.plan.candidateRaw
    const activated = activateV12Upgrade(f.source, f.plan, true)
    f.plan.candidateRaw = '{}'
    await activated
    expect((await verifyV12Runtime(f.source)).expected.raw).toBe(raw)
  })

  it('upgrades a truly empty V11 account and explicitly copies empty V12 data without confusing fresh and migration receipts', async () => {
    const backend = memoryStorage(), source = createSpaceLease(backend, { projectId: 'dev', uid: 'old-empty' }).store
    await initializeFreshV11(source)
    const plan = await prepareV12Upgrade(source, {}), receipt = await activateV12Upgrade(source, plan, true)
    expect(receipt.operation).toBe('import-json'); expect(receipt.revision).toBe(1)
    const current = await verifyV12Runtime(source), target = createSpaceLease(backend, { projectId: 'dev', uid: 'copy-empty' }).store
    await initializeV12Space(target, true, { data: current.data, localEntries: [] })
    expect((await verifyV12Runtime(target)).data).toEqual(current.data)
  })

  it('rejects a competing tab plan without replacing the first successful activation', async () => {
    const f = await fixture(), second = await prepareV12Upgrade(f.source, owners)
    expect(second.identity).not.toBe(f.plan.identity)
    const results = await Promise.allSettled([activateV12Upgrade(f.source, f.plan, true), activateV12Upgrade(f.source, second, true)])
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected'])
    expect((await verifyV12Runtime(f.source)).expected.raw).toBe(f.plan.candidateRaw)
  })
  it('revokes a queued old V12 write and drains an already returned receipt operation before changing account', async () => {
    const backend = memoryStorage(); let current = true
    const lease = createSpaceLease(backend, { projectId: 'dev', uid: 'a' }, () => current)
    await initializeV12Space(lease.store, true)
    const target = createV12Store(lease.store), host = createTeachingHostV11(target), base = await host.read()
    const lockGate = deferred(), lockEntered = deferred(), lockName = v11StorageScope(target)!.lockName
    const holder = navigator.locks.request(lockName, { mode: 'exclusive' }, async () => { lockEntered.resolve(); await lockGate.promise })
    await lockEntered.promise
    const pending = host.manage(base, (d) => d), before = entries(lease.store)
    lease.freeze(); current = false; lockGate.resolve(); await holder
    await expect(pending).rejects.toThrow('revoked'); expect(entries(lease.store)).toEqual(before)
    const fresh = createSpaceLease(backend, { projectId: 'dev', uid: 'b' }), bStore = createV12Store(fresh.store)
    await initializeV12Space(fresh.store, true)
    const bHost = createTeachingHostV11(bStore), ready = await bHost.read(), receiptGate = deferred(), receiptReturned = deferred()
    const operation = trackV11Operation(bStore, async () => { const receipt = await bHost.manage(ready, (d) => d); receiptReturned.resolve(); await receiptGate.promise; return receipt })
    await receiptReturned.promise; fresh.freeze(); let drained = false
    const drain = fresh.drain().then(() => { drained = true }); await Promise.resolve(); expect(drained).toBe(false)
    receiptGate.resolve(); await operation; await drain; expect(drained).toBe(true)
  })

  for (const stage of ['fresh-preparing', 'import-preparing', 'fresh-backup-readback', 'import-backup-readback'] as const) it(`resumes ${stage} without deleting backup-only evidence or reusing an unconfirmed writer`, async () => {
    const f = await fixture(), set = f.source.setItem, get = f.source.getItem
    const write = vi.spyOn(f.source, 'setItem').mockImplementation((key, raw) => {
      if (key === V12_ACTIVATION_KEY && JSON.parse(raw).status === 'preparing'
        && JSON.parse(raw).revision === (stage === 'fresh-preparing' ? 0 : 1) && stage.endsWith('preparing')) throw new Error('metadata-denied')
      set(key, raw)
    })
    let failed = false
    const read = vi.spyOn(f.source, 'getItem').mockImplementation((key) => {
      const raw = get(key)
      if (!failed && raw && key.startsWith(V12_BACKUP_PREFIX) && stage.endsWith('readback')
        && JSON.parse(raw).operation === (stage.startsWith('fresh') ? 'fresh' : 'import-json')) { failed = true; throw new Error('readback-denied') }
      return raw
    })
    await expect(activateV12Upgrade(f.source, f.plan, true)).rejects.toThrow()
    write.mockRestore(); read.mockRestore()
    expect(pendingV12Upgrade(f.source)!.status).toBe('preparing')
    await expect(verifyV12Runtime(f.source)).rejects.toThrow()
    await resumeV12Upgrade(f.source, f.plan.identity, true)
    expect((await verifyV12Runtime(f.source)).expected.raw).toBe(f.plan.candidateRaw)
    for (const [k, v] of f.retained) expect(f.source.getItem(k!)).toBe(v)
  })

  it('exports only the formal local data namespace, excluding Google-account, fixture and Firebase SDK state', async () => {
    const backend = memoryStorage()
    await initializeV12Space(backend, true)
    backend.setItem('firebase:authUser:synthetic', 'sdk-sentinel')
    backend.setItem('toki-disposable-r6-account:v1:dev:b:aster-timetable-data-v12', 'other-account-sentinel')
    backend.setItem('toki-v12-fixture-source:aster-timetable-data-v11', 'fixture-sentinel')
    const exported = JSON.parse(exportV12RecoveryBundle(backend))
    expect(exported.entries.length).toBeGreaterThan(2)
    expect(exported.entries.every(([key]: [string, string]) => !key.startsWith('firebase:') && !key.startsWith('toki-disposable-') && !key.startsWith('toki-v12-fixture-source:'))).toBe(true)
    expect((await inspectFormalRuntime(backend)).runtime).toBe('v12')
  })
  it('never promotes corrupt or multiple initial fresh backups into a recoverable candidate', async () => {
    const f = await fixture(), set = f.source.setItem
    const spy = vi.spyOn(f.source, 'setItem').mockImplementation((key, raw) => { if (key === V12_ACTIVATION_KEY) throw new Error('stop-before-metadata'); set(key, raw) })
    await expect(activateV12Upgrade(f.source, f.plan, true)).rejects.toThrow(); spy.mockRestore()
    const target = createV12Store(f.source, true), key = target.key(0)!, raw = target.getItem(key)!
    expect((await inspectV11Recovery(target)).kind).toBe('backup-only-fresh')
    target.setItem(key, '{invalid-evidence')
    expect((await inspectV11Recovery(target)).canComplete).toBe(false)
    target.setItem(key, raw); target.setItem(key + '-unknown', raw)
    expect((await inspectV11Recovery(target)).canComplete).toBe(false)
  })

})
