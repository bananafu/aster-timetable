import { beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { memoryStorage } from '../test/teachingV10Fixture'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'
import { subjectPlansSourceV12 } from '../test/subjectPlansFixtureV13'
import { initializeV12UpgradePreview, v12UpgradePreviewStore } from './v12UpgradePreview'
import { createV12Store } from './v12Store'
import { createV13Store } from './v13Store'
import { createTeachingHostV11 } from './teachingHostV11'
import { prepareV13Upgrade, activateV13Upgrade, verifyV13Runtime, rollbackV13Upgrade, reactivateRetainedV13, initializeV13Space, resumeV13Upgrade } from './activationV13'
import { inspectPlanSubjectChangeV12 } from './planSubjectChangePreflightV12'
import { GEO } from '../test/subjectPlansFixtureV12'
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
async function setup() {
 const backend = memoryStorage(); await initializeV12UpgradePreview(backend, true)
 const source = v12UpgradePreviewStore(backend, true), oldHost = createTeachingHostV11(createV12Store(source))
 const base = await oldHost.read(), raw = JSON.stringify(await subjectPlansSourceV12()), preview = await oldHost.prepareImport(base, raw)
 await oldHost.importJson(base, raw, preview.identity)
 return { backend, source, oldHost, before: await oldHost.read() }
}
describe('V13 exact migration activation and original Host integration', () => {
 it('requires confirmation, preserves all V12 bytes, reloads and does not repeat migration', async () => {
  const f = await setup(), plan = await prepareV13Upgrade(f.source)
  await expect(activateV13Upgrade(f.source, plan, false as true)).rejects.toThrow()
  expect(f.source.getItem('aster-timetable-data-v13')).toBeNull()
  const receipt = await activateV13Upgrade(f.source, plan, true)
  expect((await verifyV13Runtime(f.source)).data.schemaVersion).toBe(13)
  expect((await activateV13Upgrade(f.source, plan, true)).raw).toBe(receipt.raw)
  expect(f.source.getItem('aster-timetable-data-v12')).toBe(f.before.expected.raw)
  await expect(prepareV13Upgrade(f.source)).rejects.toThrow()
 })
 it('uses the same Host to relink the 803 plan and blocks direct downgrade after new V13 edits', async () => {
  const f = await setup(); await activateV13Upgrade(f.source, await prepareV13Upgrade(f.source), true)
  const host = createTeachingHostV11(createV13Store(f.source)), base = await host.read(), outline = base.data.courseOutlines.find((o) => o.name === '待修正計畫')!
  const input = { projectId: outline.projectId, timetableId: outline.timetableId, outlineId: outline.id, targetSubjectId: GEO, date: '2026-03-17' }
  const impact = inspectPlanSubjectChangeV12(base.data, input)
  const receipt = await host.saveLinkedOutline(base, { outlineId: outline.id, subjectId: GEO, expectedRaw: JSON.stringify(outline), confirmed: true,
   relink: { ...input, at: '2026-03-17T04:00:00.000Z', bindingId: crypto.randomUUID(), assignmentIds: Object.fromEntries(impact.changes.map((c) => [c.assignmentId, crypto.randomUUID()])), expectedRaw: base.expected.raw, confirmed: true } })
  expect(receipt.operation).toBe('relink-outline-subject')
  const after = await host.read(); expect(after.data.teachingSessions).toEqual(base.data.teachingSessions)
  await expect(rollbackV13Upgrade(f.source, after.expected, true)).rejects.toThrow('不能無損')
  await expect(f.oldHost.manage(f.before, (d) => d)).rejects.toThrow('newer-v13')
 })
 it('rejects backup and candidate validation failure without any V13 document', async () => {
  const f = await setup(), plan = await prepareV13Upgrade(f.source)
  await expect(activateV13Upgrade(f.source, { ...plan, candidateRaw: '{}' }, true)).rejects.toThrow()
  const set = f.backend.setItem.getMockImplementation()!
  f.backend.setItem.mockImplementation((key, raw) => { if (key.endsWith('toki-v13-upgrade-v1')) throw new Error('backup-failed'); set(key, raw) })
  await expect(activateV13Upgrade(f.source, plan, true)).rejects.toThrow()
  expect(f.source.getItem('aster-timetable-data-v13')).toBeNull(); expect(f.source.getItem('aster-timetable-data-v12')).toBe(f.before.expected.raw)
 })
 it('retains interrupted activation and resumes only the exact confirmed plan', async () => {
  const f = await setup(), plan = await prepareV13Upgrade(f.source), set = f.backend.setItem.getMockImplementation()!
  f.backend.setItem.mockImplementation((key, raw) => { if (key.endsWith('toki-v13-upgrade-v1') && JSON.parse(raw).status === 'ready') throw new Error('interrupted'); set(key, raw) })
  await expect(activateV13Upgrade(f.source, plan, true)).rejects.toThrow(); await expect(verifyV13Runtime(f.source)).rejects.toThrow()
  f.backend.setItem.mockImplementation(set)
  await expect(resumeV13Upgrade(f.source, 'wrong', true)).rejects.toThrow()
  await resumeV13Upgrade(f.source, plan.identity, true); expect((await verifyV13Runtime(f.source)).data.teachingSessions).toEqual(f.before.data.teachingSessions)
 })
 it('rolls back only the unchanged initial candidate and reactivates retained V13 after confirmation', async () => {
  const f = await setup(); await activateV13Upgrade(f.source, await prepareV13Upgrade(f.source), true)
  const target = await verifyV13Runtime(f.source), old = await rollbackV13Upgrade(f.source, target.expected, true)
  expect(old.expected.raw).toBe(f.before.expected.raw); await expect(verifyV13Runtime(f.source)).rejects.toThrow()
  await reactivateRetainedV13(f.source, target.expected, true); expect((await verifyV13Runtime(f.source)).expected).toEqual(target.expected)
 })
 it('initializes a new empty space directly as V13', async () => {
  const store = memoryStorage(); await initializeV13Space(store, true)
  const snapshot = await verifyV13Runtime(store); expect(snapshot.data.schemaVersion).toBe(13); expect(snapshot.data.projects).toEqual([])
  expect(store.getItem('aster-timetable-data-v12')).toBeNull()
 })
 it('publishes content and a Subject binding with one receipt while retaining both old revision and historical assignment', async () => {
  const f = await setup(); await activateV13Upgrade(f.source, await prepareV13Upgrade(f.source), true)
  const host = createTeachingHostV11(createV13Store(f.source)), base = await host.read(), outline = base.data.courseOutlines.find((o) => o.name === '待修正計畫')!
  const revision = base.data.outlineRevisions.find((r) => r.id === outline.currentRevisionId)!, revisionId = crypto.randomUUID()
  const input = { projectId: outline.projectId, timetableId: outline.timetableId, outlineId: outline.id, targetSubjectId: GEO, date: '2026-03-17' }, at = '2026-03-17T04:00:00.000Z'
  const impact = inspectPlanSubjectChangeV12(base.data, input)
  const receipt = await host.saveLinkedOutline(base, { outlineId: outline.id, subjectId: GEO, name: '重新關聯並更新內容', expectedRaw: JSON.stringify(outline), confirmed: true,
   revision: { outlineId: outline.id, revisionId, expectedRevisionId: revision.id, at, chapters: revision.chapters.map((c) => ({ ...c, note: '新版備註' })), confirmed: true },
   relink: { ...input, at, bindingId: crypto.randomUUID(), assignmentIds: Object.fromEntries(impact.changes.map((c) => [c.assignmentId, crypto.randomUUID()])), expectedRaw: base.expected.raw, confirmed: true } })
  expect(receipt.revision).toBe(base.expected.revision + 1); expect(receipt.operation).toBe('relink-outline-subject')
  const after = await host.read()
  expect(after.data.outlineRevisions.find((r) => r.id === revision.id)).toEqual(revision)
  expect(after.data.courseOutlines.find((o) => o.id === outline.id)?.currentRevisionId).toBe(revisionId)
  expect(after.data.classOutlineAssignments.slice(0, base.data.classOutlineAssignments.length)).toEqual(base.data.classOutlineAssignments)
  expect(after.data.teachingSessions).toEqual(base.data.teachingSessions); expect(after.data.teachingTimeGroups).toEqual(base.data.teachingTimeGroups)
 })

})
