import { selectTeachingClassPairsV11, projectClassWorkspaceV11, compareClassesV11 } from './teachingPresentationV11'
import { fingerprintV7Raw } from './activationV8'
import { V11_ACTIVATION_KEY } from './v11Keys'
import { createRecurringLessonV9, createOneOffLessonV9 } from './lessonMutationsV9'
import { copyProjectV9, createTeachingUnitV9 } from './managementV9'
import { projectTeachingStatisticsV11 } from './teachingDomainV11'
import { parseAppDataV11Raw } from './storageV11'
import { inspectV11Recovery, resolveV11Transaction } from './recoveryV11'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../test/teachingV10Fixture'
import { entries, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { timetableDeletionFixtureV11 } from '../test/timetableDeletionFixtureV11'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from './v11PreviewFixture'
import { scopedV12PreviewStore, V12_PREVIEW_PREFIX, APP_DATA_V12_KEY } from './v12PreviewStore'
import { createTeachingHostV11 } from './teachingHostV11'
import { prepareClassMigrationV12, confirmClassMigrationV12, rollbackClassMigrationV12, verifyClassMigrationV12, verifyMigrationEvidenceV12 } from './classMigrationV12'
import { isCompatibleAppDataV11, isCompatibleTeachingData, projectV11ToV9 } from './validators/v11'
import { createTeacherTimetableV9 } from './teacherSubjectsV9'
import { createClassV9, updateClassV9, deleteClassV9 } from './managementV9'
import { presentFormalClassManagementV9 } from '../formalClassManagementV9'
import { toFormalLessonEditorDataV9, toFormalOneOffLessonEditorDataV9 } from '../hooks/useFormalLessonManagementV9Adapter'
import { teachingScopeV11 } from '../teachingUIV11'
import { APP_DATA_V11_KEY } from './v11Keys'
import { initializeClassPreviewV12 } from './initializeClassPreviewV12'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function setup() {
  const backend = memoryStorage(), source = scopedV11PreviewStore(backend)
  backend.setItem(APP_DATA_V11_KEY, 'formal-sentinel')
  await initializeV11PreviewFixture(source)
  const host = createTeachingHostV11(source), initial = await host.read(), raw = JSON.stringify(timetableDeletionFixtureV11())
  const importPreview = await host.prepareImport(initial, raw); await host.importJson(initial, raw, importPreview.identity)
  const base = await host.read(), target = scopedV12PreviewStore(backend)
  const preview = await prepareClassMigrationV12(base, { 'preview-class-empty': ['preview-timetable-a'] })
  return { backend, source, host, base, target, preview }
}
async function migrated() {
  const f = await setup(), before = entries(f.source)
  const receipt = await confirmClassMigrationV12(f.backend, f.source, f.preview, true)
  const host = createTeachingHostV11(f.target), base = await host.read()
  return { ...f, before, receipt, targetHost: host, next: base }
}
describe('V12 migration, same Host and independent Class ownership', () => {
  it('splits shared Class IDs by teacher, preserves every structured reference and immutable history, and keeps exact V11 bytes', async () => {
    const f = await migrated()
    expect(f.next.data.schemaVersion).toBe(12)
    expect(isCompatibleAppDataV11(f.next.data)).toBe(false); expect(isCompatibleTeachingData(f.next.data)).toBe(true)
    expect(f.receipt.raw).toBe(f.next.expected.raw)
    expect(f.backend.getItem(V12_PREVIEW_PREFIX + APP_DATA_V12_KEY)).toBe(f.next.expected.raw)
    expect(f.preview.mappings.filter((m) => m.sourceId === 'preview-class-a')).toHaveLength(2)
    expect(verifyClassMigrationV12(f.base.data, f.next.data, f.preview.mappings)).toBe(true)
    expect(entries(f.source)).toEqual(f.before); expect(f.backend.getItem(APP_DATA_V11_KEY)).toBe('formal-sentinel')
    expect(await verifyMigrationEvidenceV12(f.backend, f.source)).toBe(true)
    for (const session of f.next.data.teachingSessions) {
      const old = f.base.data.teachingSessions.find((s) => s.id === session.id)!
      expect(session.audit).toEqual(old.audit); expect(session.history).toEqual(old.history); expect(session.date).toBe(old.date)
    }
    expect(f.next.data.teachingTimeGroups.map((g) => g.snapshot)).toEqual(f.base.data.teachingTimeGroups.map((g) => g.snapshot))
  })
  it('does not infer unreferenced ownership or accept a forged manifest, candidate edit or ID collision', async () => {
    const f = await setup(), before = entries(f.source)
    await expect(prepareClassMigrationV12(f.base, {})).rejects.toThrow('必須先確認')
    await expect(prepareClassMigrationV12(f.base, { 'preview-class-empty': ['foreign'] })).rejects.toThrow()
    await expect(prepareClassMigrationV12(f.base, { 'preview-class-empty': ['preview-timetable-a'] }, () => 'preview-subject-a')).rejects.toThrow('ID')
    const edited = { ...JSON.parse(f.preview.candidateRaw), classes: [] }
    expect(verifyClassMigrationV12(f.base.data, edited, f.preview.mappings)).toBe(false)
    await expect(confirmClassMigrationV12(f.backend, f.source, { ...f.preview, candidateRaw: JSON.stringify(edited) }, true)).rejects.toThrow()
    expect(f.target.length).toBe(0); expect(entries(f.source)).toEqual(before)
  })
  it('requires explicit confirmation and refuses a changed source before writing any target bytes', async () => {
    const f = await setup()
    await expect(confirmClassMigrationV12(f.backend, f.source, f.preview, false as unknown as true)).rejects.toThrow('確認')
    await f.host.manage(f.base, (d) => ({ ...d, timetables: d.timetables.map((t) => ({ ...t, name: t.name + '更新' })) }))
    const before = entries(f.source)
    await expect(confirmClassMigrationV12(f.backend, f.source, f.preview, true)).rejects.toThrow('來源已變更')
    expect(f.target.length).toBe(0); expect(entries(f.source)).toEqual(before)
  })
  it('does not start target initialization without a verified complete source backup', async () => {
    const f = await setup(), before = entries(f.source), set = f.backend.setItem.getMockImplementation()!
    f.backend.setItem.mockImplementation((k, v) => { if (k.endsWith('@class-migration')) throw new Error('quota'); set(k, v) })
    await expect(confirmClassMigrationV12(f.backend, f.source, f.preview, true)).rejects.toThrow()
    expect(f.target.length).toBe(0); expect(entries(f.source)).toEqual(before)
  })
  it('rejects tampered migration evidence and numeric strings as schema versions', async () => {
    const f = await migrated()
    expect(isCompatibleTeachingData({ ...f.next.data, schemaVersion: '12' })).toBe(false)
    const k = V12_PREVIEW_PREFIX + '@class-migration', value = JSON.parse(f.backend.getItem(k)!)
    f.backend.setItem(k, JSON.stringify({ ...value, mappings: [] }))
    expect(await verifyMigrationEvidenceV12(f.backend, f.source)).toBe(false)
    await expect(rollbackClassMigrationV12(f.backend, f.source, f.next.expected.raw, true)).rejects.toThrow()
    expect(entries(f.source)).toEqual(f.before)
  })
  it('retains fault evidence on a failed target write and resumes only after explicit Recovery and renewed confirmation', async () => {
    const f = await setup(), before = entries(f.source), original = f.backend.setItem.getMockImplementation()!
    f.backend.setItem.mockImplementation((k, v) => {
      if (k === V12_PREVIEW_PREFIX + APP_DATA_V12_KEY && JSON.parse(v).projects.length) throw new Error('candidate-denied')
      original(k, v)
    })
    await expect(confirmClassMigrationV12(f.backend, f.source, f.preview, true)).rejects.toThrow()
    expect(entries(f.source)).toEqual(before); expect(await verifyMigrationEvidenceV12(f.backend, f.source)).toBe(false)
    const recovery = await inspectV11Recovery(f.target)
    expect(recovery.kind).toBe('preparing-old-document')
    await expect(createTeachingHostV11(f.target).read()).rejects.toThrow()
    f.backend.setItem.mockImplementation(original)
    await resolveV11Transaction(f.target, { identity: recovery.identity!, action: 'restore', acknowledged: true })
    await confirmClassMigrationV12(f.backend, f.source, f.preview, true)
    expect(await verifyMigrationEvidenceV12(f.backend, f.source)).toBe(true)
    expect(entries(f.source)).toEqual(before)
  })
  it('is idempotent for the same confirmation but never replaces an existing modified target', async () => {
    const f = await migrated(), before = entries(f.target)
    await confirmClassMigrationV12(f.backend, f.source, f.preview, true)
    expect(entries(f.target)).toEqual(before)
    await f.targetHost.manage(f.next, (d) => ({ ...d, timetables: d.timetables.map((t) => ({ ...t, name: t.name + '新' })) }))
    const changed = entries(f.target)
    await expect(confirmClassMigrationV12(f.backend, f.source, f.preview, true)).rejects.toThrow('目標已有變更')
    expect(entries(f.target)).toEqual(changed)
  })
  it('creates a new teacher with no classes and permits independent identical structured class names, edits and deletes', async () => {
    const f = await migrated(), p = f.next.data.activeProjectId!, unit = f.next.data.teachingUnits[0], a = 'preview-timetable-a', b = 'preview-timetable-b'
    await f.targetHost.manage(f.next, (d) => createTeacherTimetableV9(d, p, { name: '新教師', teacherName: '新老師' }, 'new-teacher'))
    let base = await f.targetHost.read()
    const view = projectV11ToV9(base.data)
    expect(presentFormalClassManagementV9(view, { projectId: p, timetableId: 'new-teacher', teachingUnitId: unit.id }).classes).toEqual([])
    expect(base.data.classes).toEqual(f.next.data.classes)
    await f.targetHost.manage(base, (d) => createClassV9(createClassV9(d, p, { timetableId: a, teachingUnitId: unit.id, grade: 1, classNumber: 11 }, 'class-a-111'), p,
      { timetableId: b, teachingUnitId: unit.id, grade: 1, classNumber: 11 }, 'class-b-111'))
    base = await f.targetHost.read()
    expect(base.data.classes.filter((c) => c.name === '111')).toHaveLength(2)
    await f.targetHost.manage(base, (d) => updateClassV9(d, p, 'class-a-111', { teachingUnitId: unit.id, grade: 1, classNumber: 12 }))
    base = await f.targetHost.read()
    expect(base.data.classes.find((c) => c.id === 'class-b-111')!.name).toBe('111')
    await f.targetHost.manage(base, (d) => deleteClassV9(d, p, 'class-a-111', true))
    base = await f.targetHost.read()
    expect(base.data.classes.some((c) => c.id === 'class-b-111')).toBe(true)
    expect(entries(f.source)).toEqual(f.before)
  })
  it('rejects foreign-class writes, ownership reassignment and cross-version import before backup or data loss', async () => {
    const f = await migrated(), aClass = f.next.data.classes.find((c) => c.timetableId === 'preview-timetable-a')!, before = entries(f.target)
    await expect(f.targetHost.manage(f.next, (d) => ({ ...d, recurringLessons: d.recurringLessons.map((l) => l.timetableId === 'preview-timetable-b' ? { ...l, classId: aClass.id } : l) }))).rejects.toThrow()
    await expect(f.targetHost.manage(f.next, (d) => ({ ...d, classes: d.classes.map((c) => c.id === aClass.id ? { ...c, timetableId: 'preview-timetable-b' } : c) }))).rejects.toThrow()
    await expect(f.targetHost.prepareImport(f.next, f.base.expected.raw)).rejects.toThrow('wrong-document-version')
    expect(entries(f.target)).toEqual(before)
    await expect(f.host.prepareImport(f.base, f.next.expected.raw)).rejects.toThrow('wrong-document-version')
  })
  it('scopes Class manager, fixed/one-off editor choices and teaching scopes by teacher ID without altering lesson history', async () => {
    const f = await migrated(), view = projectV11ToV9(f.next.data), p = view.activeProjectId!
    for (const t of view.timetables) {
      const selection = { projectId: p, timetableId: t.id }, classes = view.classes.filter((c) => c.timetableId === t.id)
      expect(toFormalLessonEditorDataV9(view, selection)!.classes).toEqual(classes)
      expect(toFormalOneOffLessonEditorDataV9(view, selection)!.classes).toEqual(classes)
      for (const u of view.teachingUnits) expect(presentFormalClassManagementV9(view, { ...selection, teachingUnitId: u.id }).classes).toEqual(classes.filter((c) => c.teachingUnitId === u.id))
    }
    const b = f.next.data.classes.find((c) => c.timetableId === 'preview-timetable-b')!
    expect(teachingScopeV11(f.next.data, p, 'preview-timetable-a', b.id, 'preview-subject-a')).toBeNull()
  })
  it('preserves per-teacher historical statistics and accepts only owned classes in actual fixed/one-off writes', async () => {
    const f = await migrated(), projectId = f.next.data.activeProjectId!, timetableId = 'preview-timetable-a', unit = f.next.data.teachingUnits[0]
    for (const teacher of ['preview-timetable-a', 'preview-timetable-b']) {
      expect(projectTeachingStatisticsV11(f.next.data, { projectId, timetableId: teacher })).toEqual(projectTeachingStatisticsV11(f.base.data, { projectId, timetableId: teacher }))
    }
    const c = f.next.data.classes.find((c) => c.timetableId === timetableId && c.teachingUnitId === unit.id)!, scope = { projectId, timetableId, teachingUnitId: unit.id }
    await f.targetHost.manage(f.next, (d) => createRecurringLessonV9(d, scope, { ...scope,
      classId: c.id, subjectId: 'preview-subject-a', day: 5, periodId: unit.periods[2].id, weekPattern: 'every', room: '' }, crypto.randomUUID()))
    let base = await f.targetHost.read()
    await f.targetHost.manage(base, (d) => createOneOffLessonV9(d, scope, { ...scope, classId: c.id, subjectId: 'preview-subject-a',
      date: '2026-03-20', purpose: 'extra', time: { mode: 'period', periodId: unit.periods[3].id } }, crypto.randomUUID()))
    base = await f.targetHost.read()
    const foreign = base.data.classes.find((c) => c.timetableId === 'preview-timetable-b')!, before = entries(f.target)
    await expect(f.targetHost.manage(base, (d) => createOneOffLessonV9(d, scope, { ...scope, classId: foreign.id, subjectId: 'preview-subject-a',
      date: '2026-03-20', purpose: 'extra', time: { mode: 'period', periodId: unit.periods[4].id } }, crypto.randomUUID()))).rejects.toThrow()
    expect(entries(f.target)).toEqual(before)
    expect(base.data.teachingSessions).toEqual(f.next.data.teachingSessions)
    expect(() => parseAppDataV11Raw(base.expected.raw)).toThrow('invalid-document')
  })
  it('uses owned Class IDs for plans, progress, comparison and teaching records without leaking peer history', async () => {
    const f = await migrated(), projectId = f.next.data.activeProjectId!, unit = f.next.data.teachingUnits[0]
    await f.targetHost.manage(f.next, (d) => createClassV9(createClassV9(d, projectId,
      { timetableId: 'preview-timetable-a', teachingUnitId: unit.id, grade: 1, classNumber: 13 }, 'a-113'), projectId,
      { timetableId: 'preview-timetable-b', teachingUnitId: unit.id, grade: 1, classNumber: 13 }, 'b-113'))
    let base = await f.targetHost.read()
    const scope = { projectId, timetableId: 'preview-timetable-a', teachingUnitId: unit.id, classId: 'a-113', subjectId: 'preview-subject-a' }
    const outlineId = crypto.randomUUID(), revisionId = crypto.randomUUID(), chapterId = crypto.randomUUID(), unitId = crypto.randomUUID(), assignmentId = crypto.randomUUID()
    await f.targetHost.createAssignedOutline(base, { ...scope, id: outlineId, revisionId, name: '獨立班級計畫', at: '2026-03-10T04:00:00.000Z',
      chapters: [{ id: chapterId, name: '單元', note: '', order: 0, units: [{ id: unitId, name: '章節', note: '', order: 0 }] }] },
    { id: assignmentId, scope, effectiveStart: '2026-03-01', at: '2026-03-10T04:00:00.000Z', expectedAffectedIds: [], confirmed: true })
    base = await f.targetHost.read()
    expect(selectTeachingClassPairsV11(base.data, scope).some((p) => p.scope.classId === 'a-113')).toBe(true)
    expect(selectTeachingClassPairsV11(base.data, { ...scope, timetableId: 'preview-timetable-b' }).some((p) => p.scope.classId === 'a-113')).toBe(false)
    expect(projectClassWorkspaceV11(base.data, { ...scope, date: '2026-03-10' })!.subjects.find((s) => s.subjectId === scope.subjectId)!.outlineId).toBe(outlineId)
    expect(projectClassWorkspaceV11(base.data, { ...scope, classId: 'b-113', date: '2026-03-10' })).toBeNull()
    expect(compareClassesV11(base.data, { ...scope, classIds: ['a-113', 'b-113'], date: '2026-03-10' }).comparable).toBe(false)
    await f.targetHost.createSession(base, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope, date: '2026-03-10',
      at: '2026-03-10T04:00:00.000Z', lesson: null, unitRefs: [{ assignmentId, unitId }], content: '甲班紀錄', note: '', nextPlan: null, actualMinutes: 40 })
    base = await f.targetHost.read()
    const before = entries(f.target)
    await expect(f.targetHost.assignOutline(base, { id: crypto.randomUUID(), scope: { ...scope, classId: 'b-113' }, outlineId, revisionId,
      effectiveStart: '2026-03-01', at: '2026-03-10T04:00:00.000Z', expectedAffectedIds: [], confirmed: true })).rejects.toThrow()
    await expect(f.targetHost.createSession(base, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope: { ...scope, classId: 'b-113' },
      date: '2026-03-10', at: '2026-03-10T04:00:00.000Z', lesson: null, unitRefs: [], content: '跨教師拒絕', note: '', nextPlan: null })).rejects.toThrow()
    expect(entries(f.target)).toEqual(before)
    expect(base.data.teachingSessions.filter((r) => r.timetableId === 'preview-timetable-b')).toEqual(f.next.data.teachingSessions.filter((r) => r.timetableId === 'preview-timetable-b'))
  })
  it('retains source drafts and preferences in verified migration evidence without replaying old Class IDs in V12', async () => {
    const f = await setup()
    f.source.setItem('toki-v11-teaching-local:source-draft', 'retained-source-draft')
    f.source.setItem('toki-v11-teaching-local:preferences', 'retained-source-preferences')
    const before = entries(f.source)
    await confirmClassMigrationV12(f.backend, f.source, f.preview, true)
    expect(entries(f.source)).toEqual(before)
    expect(f.target.getItem('toki-v11-teaching-local:source-draft')).toBeNull()
    const journal = JSON.parse(f.backend.getItem(V12_PREVIEW_PREFIX + '@class-migration')!)
    expect(journal.sourceEntries).toEqual(before)
    await rollbackClassMigrationV12(f.backend, f.source, f.preview.candidateRaw, true)
    expect(entries(f.source)).toEqual(before)
  })
  it('rejects cross-version Recovery candidates before any repair writes', async () => {
    const f = await migrated(), original = f.backend.setItem.getMockImplementation()!
    f.backend.setItem.mockImplementation((k, v) => { if (k === V12_PREVIEW_PREFIX + APP_DATA_V12_KEY) throw new Error('interrupted'); original(k, v) })
    await expect(f.targetHost.manage(f.next, (d) => ({ ...d, timetables: d.timetables.map((t) => ({ ...t, name: t.name + '更新' })) }))).rejects.toThrow()
    f.backend.setItem.mockImplementation(original)
    const metadata = JSON.parse(f.target.getItem(V11_ACTIVATION_KEY)!), evidence = JSON.parse(f.target.getItem(metadata.evidenceKey)!), digest = await fingerprintV7Raw(f.base.expected.raw)
    f.target.setItem(metadata.evidenceKey, JSON.stringify({ ...evidence, nextRaw: f.base.expected.raw, nextDigest: digest }))
    f.target.setItem(V11_ACTIVATION_KEY, JSON.stringify({ ...metadata, documentDigest: digest }))
    const before = entries(f.target), inspection = await inspectV11Recovery(f.target)
    expect(inspection.kind).toBe('conflict'); expect(inspection.canComplete).toBe(false)
    await expect(resolveV11Transaction(f.target, { identity: 'sha256:invalid', action: 'complete', acknowledged: true })).rejects.toThrow()
    expect(entries(f.target)).toEqual(before); expect(entries(f.source)).toEqual(f.before)
  })
  it('supports independent 911 classes in a shared junior-high TeachingUnit without changing school ownership', async () => {
    const f = await migrated(), p = f.next.data.activeProjectId!, unit = f.next.data.teachingUnits[0]
    await f.targetHost.manage(f.next, (d) => createTeachingUnitV9(d, p, { schoolId: unit.schoolId, name: '國中部', schoolLevel: 'junior-high', startDate: unit.startDate, endDate: unit.endDate, periods: unit.periods, weekCycle: unit.weekCycle }, 'v12-junior'))
    let base = await f.targetHost.read()
    for (const teacher of ['preview-timetable-a', 'preview-timetable-b']) {
      await f.targetHost.manage(base, (d) => createClassV9(d, p, { timetableId: teacher, teachingUnitId: 'v12-junior', grade: 9, classNumber: 11 }, crypto.randomUUID()))
      base = await f.targetHost.read()
    }
    const classes = base.data.classes.filter((c) => c.name === '911')
    expect(classes).toHaveLength(2); expect(new Set(classes.map((c) => c.id)).size).toBe(2)
    expect(new Set(classes.map((c) => c.timetableId)).size).toBe(2)
    expect(base.data.schools).toEqual(f.next.data.schools)
  })
  it('keeps Class ownership when copying to a new term through the established Project operation', async () => {
    const f = await migrated(), p = f.next.data.activeProjectId!
    await f.targetHost.manage(f.next, (d) => copyProjectV9(d, { sourceProjectId: p, name: '新學期', academicYear: 116, semester: 'first',
      units: d.teachingUnits.filter((u) => u.projectId === p).map((u) => ({ sourceUnitId: u.id, sourceEffectiveDate: '2026-03-10',
        startDate: '2027-03-01', endDate: '2027-06-30', anchorDate: '2027-03-01', anchorPattern: 'A' })) }, () => crypto.randomUUID()))
    const after = await f.targetHost.read(), newProject = after.data.activeProjectId!
    expect(after.data.classes.filter((c) => c.projectId === newProject)).toHaveLength(f.next.data.classes.filter((c) => c.projectId === p).length)
    expect(after.data.classes.every((c) => after.data.timetables.some((t) => t.id === c.timetableId && t.projectId === c.projectId))).toBe(true)
    expect(after.data.teachingSessions).toEqual(f.next.data.teachingSessions)
  })
  it('retains the source and target on rollback and rejects stale rollback acknowledgements', async () => {
    const f = await migrated(), targetBefore = entries(f.target)
    await expect(rollbackClassMigrationV12(f.backend, f.source, '{}', true)).rejects.toThrow('過期')
    const restored = await rollbackClassMigrationV12(f.backend, f.source, f.next.expected.raw, true)
    expect(restored.expected).toEqual(f.base.expected); expect(entries(f.source)).toEqual(f.before)
    expect(entries(f.target)).toEqual(targetBefore)
  })
  it('deletes only the V12 target classes and retains peer classes with the same name', async () => {
    const f = await migrated(), p = f.next.data.activeProjectId!, b = f.next.data.classes.filter((c) => c.timetableId === 'preview-timetable-b')
    await f.targetHost.deleteTimetable(f.next, { projectId: p, timetableId: 'preview-timetable-a', expectedRaw: f.next.expected.raw, confirmed: true })
    const after = await f.targetHost.read()
    expect(after.data.classes).toEqual(b); expect(isCompatibleTeachingData(after.data)).toBe(true)
    expect(after.data.schools).toEqual(f.next.data.schools); expect(entries(f.source)).toEqual(f.before)
  })
  it('opens an already-created fixture after reload without re-migration, and never accesses real V11 keys', async () => {
    const backend = memoryStorage(); backend.setItem('aster-timetable-data-v11', 'formal-sentinel')
    backend.setItem('toki-disposable-v11-preview:aster-timetable-data-v11', 'user-preview-sentinel')
    await initializeClassPreviewV12(backend)
    const target = scopedV12PreviewStore(backend), before = entries(target)
    await initializeClassPreviewV12(backend)
    expect(entries(target)).toEqual(before)
    expect(backend.getItem('aster-timetable-data-v11')).toBe('formal-sentinel')
    expect(backend.getItem('toki-disposable-v11-preview:aster-timetable-data-v11')).toBe('user-preview-sentinel')
  })
})
