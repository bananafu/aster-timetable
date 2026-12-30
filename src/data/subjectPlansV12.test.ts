import { inspectV11Recovery, resolveV11Transaction } from './recoveryV11'
import { previewOutlineAssignmentV11 } from './teachingDomainV11'
import { teachingScopeV11 } from '../teachingUIV11'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { subjectPlansFixtureV12, GEO, EARTH, UNUSED } from '../test/subjectPlansFixtureV12'
import { enabledTeachingSubjectsV11, selectTeachingClassPairsV11 } from './teachingClassRelationsV11'
import { changeOutlineSubjectV12, deleteSubjectPlansV12, isSafeOutlineSubjectChangeV12, isSafeSubjectPlansDeletionV12 } from './subjectPlansV12'
import { createTeachingHostV11 } from './teachingHostV11'
import { createV12Store } from './v12Store'
import { initializeV12UpgradePreview, v12UpgradePreviewStore } from './v12UpgradePreview'
import { memoryStorage } from '../test/teachingV10Fixture'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'
import { isCompatibleTeachingData } from './validators/v11'
import { projectClassWorkspaceV11, projectTeachingTimelineV11 } from './teachingPresentationV11'
import { inspectOutlineDeletionV11 } from './outlineDeletionV11'
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
const selected = (d: Awaited<ReturnType<typeof subjectPlansFixtureV12>>) => d.courseOutlines.find((o) => o.name === '待修正計畫')!
async function setup() {
  const backend = memoryStorage(); await initializeV12UpgradePreview(backend, true)
  const source = v12UpgradePreviewStore(backend, true), store = createV12Store(source), host = createTeachingHostV11(store)
  const data = await subjectPlansFixtureV12(), base = await host.read(), raw = JSON.stringify(data), p = await host.prepareImport(base, raw)
  await host.importJson(base, raw, p.identity); return { backend, source, store, host, base: await host.read() }
}
describe('R6-1F-R2 V12 Subject/plan relations', () => {
  it('uses enabled subjects of the current teacher and explicit teaching pairs, including the same class in two Subjects', async () => {
    const d = await subjectPlansFixtureV12(), pairs = selectTeachingClassPairsV11(d, { projectId: d.activeProjectId!, timetableId: 'preview-timetable-a' })
    expect(enabledTeachingSubjectsV11(d, d.activeProjectId!, 'preview-timetable-a').map((s) => s.id)).toEqual([EARTH, GEO])
    expect(pairs.map((p) => [p.schoolClass.name, p.subject.name])).toEqual([['911', '地球科學'], ['911', '地理'], ['803', '地理']])
    expect(pairs.some((p) => p.schoolClass.id === 'preview-class-empty')).toBe(false)
  })
  it('keeps class/subject statistics, records and timeline independent', async () => {
    const d = await subjectPlansFixtureV12(), geo = selectTeachingClassPairsV11(d, { projectId: d.activeProjectId!, timetableId: 'preview-timetable-a' }).find((p) => p.schoolClass.name === '803')!
    const view = projectClassWorkspaceV11(d, { ...geo.scope, date: '2026-03-17' })!
    expect(view.subjects.find((s) => s.subjectId === EARTH)!.assignmentId).toBeNull(); expect(view.subjects.find((s) => s.subjectId === EARTH)!.recentSessions).toEqual([])
    expect(view.subjects.find((s) => s.subjectId === GEO)!.recentSessions.map((s) => s.content)).toEqual(['只有地理的紀錄'])
    expect(projectTeachingTimelineV11(d, geo.scope).every((s) => s.subjectId === GEO)).toBe(true)
    expect(view.subjects.find((s) => s.subjectId === GEO)!.statistics.lessons.display).toBe('1.00')
  })
  it('changes an unreferenced plan Subject while preserving stable plan, revisions and chapter IDs', async () => {
    const d = await subjectPlansFixtureV12(), o = selected(d), before = JSON.stringify(d)
    const next = changeOutlineSubjectV12(d, { outlineId: o.id, subjectId: GEO, expectedRaw: JSON.stringify(o), confirmed: true })
    expect(next.outlineRevisions).toEqual(d.outlineRevisions); expect(next.teachingSessions).toEqual(d.teachingSessions)
    expect(next.courseOutlines.find((n) => n.id === o.id)).toEqual({ ...o, subjectId: GEO })
    expect(isSafeOutlineSubjectChangeV12(d, next)).toBe(true); expect(JSON.stringify(d)).toBe(before)
    expect(() => changeOutlineSubjectV12(d, { outlineId: o.id, subjectId: UNUSED, expectedRaw: JSON.stringify(o), confirmed: true })).toThrow()
    expect(() => changeOutlineSubjectV12(d, { outlineId: o.id, subjectId: 'preview-subject-b', expectedRaw: JSON.stringify(o), confirmed: true })).toThrow()
  })
  it('blocks Subject reassignment of every assigned or historical plan without moving history', async () => {
    const d = await subjectPlansFixtureV12(), o = d.courseOutlines.find((o) => d.classOutlineAssignments.some((a) => a.outlineId === o.id))!, before = JSON.stringify(d)
    expect(() => changeOutlineSubjectV12(d, { outlineId: o.id, subjectId: GEO, expectedRaw: JSON.stringify(o), confirmed: true })).toThrow('不能直接更換科目')
    expect(JSON.stringify(d)).toBe(before)
  })
  it('deletes only unused plans and their unconfigured Subject as one exact bundle; tampering fails', async () => {
    const d = await subjectPlansFixtureV12(), subject = d.subjects.find((s) => s.id === UNUSED)!, next = deleteSubjectPlansV12(d, { projectId: subject.projectId, timetableId: subject.timetableId, subjectId: UNUSED, expectedRaw: JSON.stringify(d), confirmed: true })
    expect(isCompatibleTeachingData(next)).toBe(true); expect(next.subjects.some((s) => s.id === UNUSED)).toBe(false)
    expect(next.courseOutlines).toEqual(d.courseOutlines.filter((o) => o.subjectId !== UNUSED))
    expect(next.teachingSessions).toEqual(d.teachingSessions); expect(next.teachingTimeGroups).toEqual(d.teachingTimeGroups)
    expect(isSafeSubjectPlansDeletionV12(d, next)).toBe(true)
    expect(isSafeSubjectPlansDeletionV12(d, { ...next, events: [] })).toBe(false)
  })
  it('retains references and configurations when Subject/plan deletion is rejected', async () => {
    const d = await subjectPlansFixtureV12(), before = JSON.stringify(d)
    expect(() => deleteSubjectPlansV12(d, { projectId: d.activeProjectId!, timetableId: 'preview-timetable-a', subjectId: EARTH, expectedRaw: before, confirmed: true })).toThrow()
    expect(JSON.stringify(d)).toBe(before)
  })
  it('persists Subject correction through the same Host and rejects stale confirmation', async () => {
    const f = await setup(), o = selected(f.base.data as Awaited<ReturnType<typeof subjectPlansFixtureV12>>)
    const receipt = await f.host.saveLinkedOutline(f.base, { outlineId: o.id, subjectId: GEO, expectedRaw: JSON.stringify(o), confirmed: true })
    expect(receipt.operation).toBe('change-outline-subject'); expect((await f.host.read()).data.outlineRevisions).toEqual(f.base.data.outlineRevisions)
    await expect(f.host.saveLinkedOutline(f.base, { outlineId: o.id, subjectId: GEO, expectedRaw: JSON.stringify(o), confirmed: true })).rejects.toThrow()
  })
  it('performs atomic Subject/plan deletion, retains another teacher and reloads without resurrection', async () => {
    const f = await setup(), r = await f.host.deleteSubjectPlans(f.base, { projectId: f.base.data.activeProjectId!, timetableId: 'preview-timetable-a', subjectId: UNUSED, expectedRaw: f.base.expected.raw, confirmed: true })
    expect(r.operation).toBe('delete-subject-outlines'); const reloaded = await createTeachingHostV11(f.store).read()
    expect(reloaded.data.subjects.some((s) => s.id === UNUSED)).toBe(false)
    expect(reloaded.data.teachingSessions).toEqual(f.base.data.teachingSessions)
    expect(reloaded.data.subjects.filter((s) => s.timetableId === 'preview-timetable-b')).toEqual(f.base.data.subjects.filter((s) => s.timetableId === 'preview-timetable-b'))
  })
  it('does not partially delete on backup failure', async () => {
    const f = await setup(), set = f.backend.setItem
    f.backend.setItem = vi.fn((key: string, raw: string) => { if (key.includes('toki-v12-evidence:')) throw new Error('fixture-backup'); set(key, raw) })
    await expect(f.host.deleteSubjectPlans(f.base, { projectId: f.base.data.activeProjectId!, timetableId: 'preview-timetable-a', subjectId: UNUSED, expectedRaw: f.base.expected.raw, confirmed: true })).rejects.toThrow()
    f.backend.setItem = set; expect((await f.host.read()).expected).toEqual(f.base.expected)
  })
  it('plan deletion retains its Subject identity and configuration', async () => {
    const f = await setup(), o = selected(f.base.data as Awaited<ReturnType<typeof subjectPlansFixtureV12>>), impact = inspectOutlineDeletionV11(f.base.data, o.id)
    await f.host.deleteOutline(f.base, { outlineId: o.id, projectId: o.projectId, timetableId: o.timetableId, subjectId: o.subjectId, expectedOutlineRaw: JSON.stringify(o), expectedRevisionsRaw: JSON.stringify(impact.revisions), confirmed: true })
    const after = await f.host.read(); expect(after.data.subjects).toEqual(f.base.data.subjects); expect(after.data.teachingUnitSubjects).toEqual(f.base.data.teachingUnitSubjects)
  })
  it('reproduces the old school-level cross-product and refuses a new incorrect plan assignment', async () => {
    const f = await setup(), classId = f.base.data.classes.find((c) => c.name === '803')!.id
    const broad = teachingScopeV11(f.base.data, f.base.data.activeProjectId!, 'preview-timetable-a', classId, EARTH)!
    expect(broad).not.toBeNull() // Old form accepted this because both Subjects were configured for the school level.
    await expect(f.host.createScopedOutline(f.base, { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), projectId: broad.projectId,
      timetableId: broad.timetableId, subjectId: EARTH, name: 'must reject', chapters: [], at: '2026-03-17T04:00:00.000Z' },
      [{ id: crypto.randomUUID(), scope: broad, effectiveStart: '2026-03-01', at: '2026-03-17T04:00:00.000Z', expectedAffectedIds: [], confirmed: true }])).rejects.toThrow('明確任教關係')
    expect((await f.host.read()).expected).toEqual(f.base.expected)
  })
  it('keeps two Subject plans for the same class independent without copying or rewriting teaching history', async () => {
    const f = await setup(), scopes = selectTeachingClassPairsV11(f.base.data, { projectId: f.base.data.activeProjectId!, timetableId: 'preview-timetable-a' }).filter((p) => p.schoolClass.name === '911')
    for (const { scope } of scopes) {
      const base = await f.host.read(), at = '2026-03-17T04:00:00.000Z', effectiveStart = '2026-03-17'
      await f.host.createScopedOutline(base, { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), ...scope, name: '同名不同科目計畫', chapters: [], at },
        [{ id: crypto.randomUUID(), scope, effectiveStart, at, expectedAffectedIds: previewOutlineAssignmentV11(base.data, scope, effectiveStart).affected.map((a) => a.id), confirmed: true }])
    }
    const after = await f.host.read(), view = projectClassWorkspaceV11(after.data, { ...scopes[0].scope, date: '2026-03-17' })!
    expect(new Set(view.subjects.map((s) => s.outlineId)).size).toBe(2)
    expect(after.data.teachingSessions).toEqual(f.base.data.teachingSessions); expect(after.data.teachingTimeGroups).toEqual(f.base.data.teachingTimeGroups)
  })
  it('rejects a Subject deletion confirmation after a different successful receipt', async () => {
    const f = await setup(), o = selected(f.base.data as Awaited<ReturnType<typeof subjectPlansFixtureV12>>)
    await f.host.saveLinkedOutline(f.base, { outlineId: o.id, subjectId: GEO, expectedRaw: JSON.stringify(o), confirmed: true })
    const current = await f.host.read()
    await expect(f.host.deleteSubjectPlans(current, { projectId: current.data.activeProjectId!, timetableId: 'preview-timetable-a', subjectId: UNUSED, expectedRaw: f.base.expected.raw, confirmed: true })).rejects.toThrow('重新開啟')
    expect((await f.host.read()).expected).toEqual(current.expected)
  })
  it.each(['change', 'delete'])('retains the complete backup and uses existing explicit Recovery after interrupted %s finalization', async (operation) => {
    const f = await setup(), original = f.backend.setItem
    f.backend.setItem = vi.fn((key: string, raw: string) => {
      if (key.endsWith('aster-timetable-data-v12-activation-v1') && JSON.parse(raw).status === 'active') throw new Error('fixture-interruption')
      original(key, raw)
    })
    const o = selected(f.base.data as Awaited<ReturnType<typeof subjectPlansFixtureV12>>)
    await expect(operation === 'change' ? f.host.saveLinkedOutline(f.base, { outlineId: o.id, subjectId: GEO, expectedRaw: JSON.stringify(o), confirmed: true })
      : f.host.deleteSubjectPlans(f.base, { projectId: f.base.data.activeProjectId!, timetableId: 'preview-timetable-a', subjectId: UNUSED, expectedRaw: f.base.expected.raw, confirmed: true })).rejects.toThrow()
    const recovery = await inspectV11Recovery(f.store)
    expect(recovery.kind).toBe('preparing-new-document'); expect(JSON.parse(f.store.getItem(recovery.evidenceKey!)!).previousRaw).toBe(f.base.expected.raw)
    await expect(f.host.read()).rejects.toThrow(); f.backend.setItem = original
    await resolveV11Transaction(createV12Store(f.source, true), { identity: recovery.identity!, action: 'complete', acknowledged: true })
    const after = await f.host.read(); expect(after.data.teachingSessions).toEqual(f.base.data.teachingSessions)
    expect(after.data.teachingTimeGroups).toEqual(f.base.data.teachingTimeGroups)
  })

})
