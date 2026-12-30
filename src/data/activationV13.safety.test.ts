import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { queuedSpaceLocks, entries } from '../test/accountSpaceFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { subjectPlansFixtureV13, subjectPlansSourceV12 } from '../test/subjectPlansFixtureV13'
import { UNUSED, GEO } from '../test/subjectPlansFixtureV12'
import { initializeV13Space, prepareV13Upgrade, activateV13Upgrade, resumeV13Upgrade, verifyV13Runtime, recoverV13Transaction, exportV13RecoveryBundle } from './activationV13'
import { activateV12Upgrade, prepareV12Upgrade } from './activationV12'
import { initializeV11PreviewFixture } from './v11PreviewFixture'
import { createV12Store } from './v12Store'
import { createV13Store } from './v13Store'
import { createTeachingHostV11 } from './teachingHostV11'
import { inspectV11Recovery } from './recoveryV11'
import { inspectFormalRuntime } from '../formalRuntime'
import { createSpaceLease } from './accountSpacesV11'
import { inspectPlanSubjectChangeV12 } from './planSubjectChangePreflightV12'
import { isCompatibleTeachingData } from './validators/v11'
import { migrateV12ToV13 } from './migrateV12ToV13'
import { verifyV13Migration } from './migrateV12ToV13'
const at = '2026-03-17T04:00:00.000Z', date = '2026-03-17'
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function oldSpace() {
 const backend = memoryStorage(), source = createSpaceLease(backend, { projectId: 'synthetic-dev', uid: 'old-a' }).store
 await initializeV11PreviewFixture(source)
 const raw11 = source.getItem('aster-timetable-data-v11')
 await activateV12Upgrade(source, await prepareV12Upgrade(source, { 'preview-class-empty': ['preview-timetable-a'] }), true)
 return { backend, source, raw11 }
}
async function active() {
 const source = memoryStorage(); await initializeV13Space(source, true, { data: await subjectPlansFixtureV13(), localEntries: [] })
 const store = createV13Store(source), host = createTeachingHostV11(store), base = await host.read()
 return { source, store, host, base }
}
function archiveInput(base: Awaited<ReturnType<ReturnType<typeof createTeachingHostV11>['read']>>) {
 const subject = base.data.subjects.find((s) => s.id === UNUSED)!
 return { projectId: subject.projectId, timetableId: subject.timetableId, subjectId: subject.id, at, date, expectedRaw: base.expected.raw,
  confirmed: true as const, bindingIds: Object.fromEntries(base.data.courseOutlines.filter((o) => o.subjectId === subject.id).map((o) => [o.id, crypto.randomUUID()])) }
}
describe('V13 migration, structural transactions and recovery fault boundaries', () => {
 it('preserves V11 then V12 source bytes through both confirmed upgrades and gates at V13', async () => {
  const f = await oldSpace(), before = entries(f.source), plan = await prepareV13Upgrade(f.source)
  await activateV13Upgrade(f.source, plan, true)
  const after = await verifyV13Runtime(f.source)
  expect(after.data.schemaVersion).toBe(13); expect(verifyV13Migration(JSON.parse(plan.sourceExpected!.raw), after.data)).toBe(true)
  for (const [key, raw] of before) expect(f.source.getItem(key!)).toBe(raw)
  expect(f.source.getItem('aster-timetable-data-v11')).toBe(f.raw11)
  expect((await inspectFormalRuntime(f.source)).runtime).toBe('v13')
 })
 it('refuses stale V12 revisions, mismatched namespaces and forged candidates without any V13 target', async () => {
  const f = await oldSpace(), plan = await prepareV13Upgrade(f.source), host = createTeachingHostV11(createV12Store(f.source)), base = await host.read()
  await host.manage(base, (d) => ({ ...d, timetables: d.timetables.map((t) => ({ ...t, name: t.name + 'changed' })) }))
  await expect(activateV13Upgrade(f.source, plan, true)).rejects.toThrow('revision-conflict')
  const foreign = createSpaceLease(f.backend, { projectId: 'synthetic-dev', uid: 'other' })
  await expect(activateV13Upgrade(foreign.store, plan, true)).rejects.toThrow('owner')
  await expect(activateV13Upgrade(f.source, { ...plan, candidateRaw: '{}' }, true)).rejects.toThrow()
  expect(f.source.getItem('aster-timetable-data-v13')).toBeNull()
 })
 for (const stage of ['fresh-backup', 'fresh-main', 'candidate', 'activation', 'ready', 'local'] as const) it(`preserves source on ${stage} interruption and retries only the exact candidate`, async () => {
  const f = await oldSpace()
  f.source.setItem('toki-v12-teaching-local:synthetic:preference', 'retained preference')
  const plan = await prepareV13Upgrade(f.source), before = entries(f.source), original = f.source.setItem
  const spy = vi.spyOn(f.source, 'setItem').mockImplementation((key, raw) => {
   if (stage === 'fresh-backup' && key === 'aster-timetable-data-v13-activation-v1'
    || stage === 'fresh-main' && key === 'aster-timetable-data-v13'
    || stage === 'candidate' && key === 'aster-timetable-data-v13' && JSON.parse(raw).projects.length
    || stage === 'activation' && key === 'aster-timetable-data-v13-activation-v1' && JSON.parse(raw).status === 'active'
    || stage === 'ready' && key === 'toki-v13-upgrade-v1' && JSON.parse(raw).status === 'ready'
    || stage === 'local' && key.startsWith('toki-v13-teaching-local:')) throw new Error('interrupted')
   original(key, raw)
  })
  await expect(activateV13Upgrade(f.source, plan, true)).rejects.toThrow()
  for (const [key, raw] of before) expect(f.source.getItem(key!)).toBe(raw)
  await expect(verifyV13Runtime(f.source)).rejects.toThrow(); expect((await inspectFormalRuntime(f.source)).runtime).toBe('blocked-v13')
  spy.mockRestore(); await resumeV13Upgrade(f.source, plan.identity, true)
  expect((await verifyV13Runtime(f.source)).expected.raw).toBe(plan.candidateRaw)
  expect(createV13Store(f.source).getItem('toki-v11-teaching-local:synthetic:preference')).toBe('retained preference')
 })
 it('blocks an archive before mutation when structural backup cannot be verified', async () => {
  const f = await active(), original = f.source.setItem.getMockImplementation()!
  f.source.setItem.mockImplementation((key, raw) => { if (key.startsWith('toki-v13-evidence:')) throw new Error('quota'); original(key, raw) })
  await expect(f.host.archiveSubject(f.base, archiveInput(f.base))).rejects.toThrow('backup-failure')
  f.source.setItem.mockImplementation(original)
  expect((await f.host.read()).expected).toEqual(f.base.expected)
 })
 for (const action of ['restore','complete'] as const) it(`recovers an interrupted archive by explicit ${action} without losing history`, async () => {
  const f = await active(), original = f.source.setItem.getMockImplementation()!
  f.source.setItem.mockImplementation((key, raw) => { if (action === 'restore' ? key === 'aster-timetable-data-v13' : key === 'aster-timetable-data-v13-activation-v1' && JSON.parse(raw).status === 'active') throw new Error('quota'); original(key, raw) })
  await expect(f.host.archiveSubject(f.base, archiveInput(f.base))).rejects.toThrow()
  await expect(f.host.read()).rejects.toThrow(); f.source.setItem.mockImplementation(original)
  const inspection = await inspectV11Recovery(createV13Store(f.source, true))
  expect(action === 'restore' ? inspection.canRestore : inspection.canComplete).toBe(true)
  const after = await recoverV13Transaction(f.source, inspection.identity!, action, true)
  expect(after.data.teachingSessions).toEqual(f.base.data.teachingSessions); expect(after.data.teachingTimeGroups).toEqual(f.base.data.teachingTimeGroups)
  expect(Boolean(after.data.subjects.find((s) => s.id === UNUSED)?.archivedAt)).toBe(action === 'complete')
 })
 it('aborts only the exact unwritten structural attempt while keeping its backup evidence', async () => {
  const f = await active(), original = f.source.setItem.getMockImplementation()!
  f.source.setItem.mockImplementation((key, raw) => { if (key === 'aster-timetable-data-v13-activation-v1') throw new Error('quota'); original(key, raw) })
  await expect(f.host.archiveSubject(f.base, archiveInput(f.base))).rejects.toThrow()
  f.source.setItem.mockImplementation(original)
  const inspection = await inspectV11Recovery(createV13Store(f.source, true))
  expect(inspection.canAbort).toBe(true)
  const after = await recoverV13Transaction(f.source, inspection.identity!, 'abort', true)
  expect(after.expected).toEqual(f.base.expected); expect(exportV13RecoveryBundle(f.source)).toContain('v11-aborted-attempt')
 })
 it('rejects stale relinks and incomplete evidence; exports only the bound recovery space', async () => {
  const f = await active(), plan = f.base.data.courseOutlines.find((o) => o.name === '待修正計畫')!
  await f.host.renameOutline(f.base, { outlineId: plan.id, name: 'changed', expectedRaw: JSON.stringify(plan), confirmed: true })
  const input = { projectId: plan.projectId, timetableId: plan.timetableId, outlineId: plan.id, targetSubjectId: GEO, date }
  const impact = inspectPlanSubjectChangeV12(f.base.data, input)
  await expect(f.host.saveLinkedOutline(f.base, { outlineId: plan.id, subjectId: GEO, expectedRaw: JSON.stringify(plan), confirmed: true,
   relink: { ...input, at, expectedRaw: f.base.expected.raw, confirmed: true, bindingId: crypto.randomUUID(), assignmentIds: Object.fromEntries(impact.changes.map((c) => [c.assignmentId, crypto.randomUUID()])) } })).rejects.toThrow('stale')
  expect(exportV13RecoveryBundle(f.source)).toContain('toki-v13-upgrade-v1')
  f.source.setItem('toki-v13-unknown-evidence', '{}')
  await expect(verifyV13Runtime(f.source)).rejects.toThrow('unknown')
 })
 it('imports a converted V12 backup and native V13 backup through the existing protected replacement transaction', async () => {
  const f = await active(), old = await subjectPlansSourceV12(), converted = migrateV12ToV13(old), raw = JSON.stringify(converted)
  const prepared = await f.host.prepareImport(f.base, raw), receipt = await f.host.importJson(f.base, raw, prepared.identity)
  expect(receipt.operation).toBe('import-json'); expect(isCompatibleTeachingData(JSON.parse(receipt.raw))).toBe(true)
  const base = await f.host.read(), exported = await f.host.exportVerified(), again = await f.host.prepareImport(base, exported.raw)
  await f.host.importJson(base, exported.raw, again.identity)
  expect((await f.host.read()).data.teachingSessions).toEqual(old.teachingSessions)
 })
 it('deletes only a V13 teacher bundle and its bindings while preserving the other teacher and shared school', async () => {
  const f = await active(), target = f.base.data.timetables[0], other = f.base.data.timetables.find((t) => t.id !== target.id)!
  await f.host.deleteTimetable(f.base, { projectId: target.projectId, timetableId: target.id, expectedRaw: f.base.expected.raw, confirmed: true })
  const after = await f.host.read()
  expect(isCompatibleTeachingData(after.data)).toBe(true); expect(after.data.timetables).toContainEqual(other)
  expect(after.data.schools).toEqual(f.base.data.schools)
  expect(after.data.outlineSubjectBindings!.every((b) => after.data.courseOutlines.some((o) => o.id === b.outlineId))).toBe(true)
  expect(after.data.teachingSessions.filter((s) => s.timetableId === other.id)).toEqual(f.base.data.teachingSessions.filter((s) => s.timetableId === other.id))
 })
 it('rejects corrupt V12 source without starting an empty V13 replacement', async () => {
  const f = await oldSpace()
  f.source.setItem('aster-timetable-data-v12', '{"corrupt":true}')
  const before = entries(f.source)
  await expect(prepareV13Upgrade(f.source)).rejects.toThrow()
  expect(entries(f.source)).toEqual(before); expect(f.source.getItem('aster-timetable-data-v13')).toBeNull()
 })
 it('blocks a missing activation receipt without initializing a new space or discarding evidence', async () => {
  const f = await active(), saved = JSON.parse(f.source.getItem('toki-v13-upgrade-v1')!)
  f.source.setItem('toki-v13-upgrade-v1', JSON.stringify({ ...saved, receipt: null }))
  const before = entries(f.source)
  await expect(verifyV13Runtime(f.source)).rejects.toThrow()
  expect((await inspectFormalRuntime(f.source)).runtime).toBe('blocked-v13')
  expect(entries(f.source)).toEqual(before); expect(f.source.getItem('aster-timetable-data-v13')).toBe(f.base.expected.raw)
 })

})
