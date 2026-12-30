import { establishAccountSpace, openAccountSpace } from './accountSpacesV11'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { timetableDeletionFixtureV11 } from '../test/timetableDeletionFixtureV11'
import { memoryStorage } from '../test/teachingV10Fixture'
import { entries, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from './v11PreviewFixture'
import { createTeachingHostV11 } from './teachingHostV11'
import { deleteTimetableBundleV11, isSafeTimetableDeletionV11, prepareTimetableDeletionV11 } from './timetableDeletionV11'
import { isCompatibleAppDataV11, isSafeAppDataV11Update, projectV11ToV9 } from './validators/v11'
import { isSafeManagementV11, teachingKeysV11 } from './managementV11'
import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY, persistAppDataV11 } from './storageV11'
import { inspectV11Recovery, resolveV11Transaction } from './recoveryV11'
import { createTeacherSubjectV9, createTeacherTimetableV9, updateTeacherTimetableV9 } from './teacherSubjectsV9'
import { createClassV9 } from './managementV9'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function setup() {
  const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
  backend.setItem(APP_DATA_V11_KEY, 'formal-sentinel')
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store), initial = await host.read(), raw = JSON.stringify(timetableDeletionFixtureV11())
  expect(isCompatibleAppDataV11(JSON.parse(raw))).toBe(true)
  const prepared = await host.prepareImport(initial, raw); await host.importJson(initial, raw, prepared.identity)
  const base = await host.read(), projectId = base.data.activeProjectId!, timetableId = 'preview-timetable-a'
  return { backend, store, host, base, projectId, timetableId,
    auth: { projectId, timetableId, expectedRaw: base.expected.raw, confirmed: true as const } }
}
describe('R6-1D atomic timetable deletion', () => {
  it('deletes the complete owned bundle in one receipt and preserves the other teacher and all shared entities', async () => {
    const f = await setup(), prepared = prepareTimetableDeletionV11(f.base.data, f.projectId, f.timetableId)
    expect(prepared.preview.blockedReason).toBeNull()
    expect(prepared.preview.retainedClasses).toBe(2)
    for (const name of ['科目', '固定課程版本', '課程異動', '單日課程', '課程計畫', '班級計畫配置', '教學紀錄', '章節進度', '授課時間群組', '會議', '活動']) {
      expect(prepared.preview.counts.find((r) => r.label === name)!.count).toBeGreaterThan(0)
    }
    const r = await f.host.deleteTimetable(f.base, f.auth), after = await f.host.read()
    expect(r.operation).toBe('delete-timetable'); expect(r.revision).toBe(f.base.expected.revision + 1)
    expect(after.data).toEqual(prepared.next); expect(isCompatibleAppDataV11(after.data)).toBe(true)
    for (const key of ['projects', 'schools', 'teachingUnits', 'classes'] as const) expect(after.data[key]).toEqual(f.base.data[key])
    for (const key of teachingKeysV11) {
      if (key === 'outlineRevisions') continue
      expect(after.data[key]).toEqual(f.base.data[key].filter((row) => row.timetableId !== f.timetableId))
    }
    expect(after.data.subjects.map((s) => s.id)).toEqual(['preview-subject-b'])
    expect(after.data.migrationWarnings.some((w) => w.id === 'r6-1d-owned-warning')).toBe(false)
    expect(after.data.migrationWarnings.some((w) => w.id === 'r6-1d-shared-warning')).toBe(true)
    expect(JSON.parse(f.store.getItem(r.evidenceKey)!).previousRaw).toBe(f.base.expected.raw)
    expect(f.backend.getItem(APP_DATA_V11_KEY)).toBe('formal-sentinel')
    expect((await createTeachingHostV11(f.store).read()).data).toEqual(after.data)
  })
  it('retains unresolved events without auto-assigning another teacher and removes only obsolete ownership candidates', async () => {
    const f = await setup(); await f.host.deleteTimetable(f.base, f.auth)
    const after = await f.host.read(), shared = after.data.events.find((e) => e.id === 'r6-1d-unresolved')!
    expect(shared).toEqual({ ...f.base.data.events.find((e) => e.id === shared.id), ownershipIssue: { reason: 'requires-confirmation', candidateTimetableIds: ['preview-timetable-b'] } })
    expect(shared.ownershipStatus).toBe('unresolved')
    expect(after.data.events.find((e) => e.id === 'r6-1d-b-meeting')).toEqual(f.base.data.events.find((e) => e.id === 'r6-1d-b-meeting'))
  })
  it('handles an empty timetable and a timetable with only a Subject library without prerequisite manual deletion', async () => {
    const f = await setup()
    const noShared = { ...f.base.data, events: f.base.data.events.filter((e) => e.ownershipStatus !== 'unresolved') }
    const raw = JSON.stringify(noShared), preview = await f.host.prepareImport(f.base, raw)
    await f.host.importJson(f.base, raw, preview.identity)
    let base = await f.host.read()
    await f.host.manage(base, (d) => createTeacherTimetableV9(d, f.projectId, { name: '空課表', teacherName: '丙老師' }, 'r6-1d-empty'))
    base = await f.host.read()
    await f.host.deleteTimetable(base, { ...f.auth, timetableId: 'r6-1d-empty', expectedRaw: base.expected.raw })
    base = await f.host.read()
    expect(base.data).toEqual(noShared)
    await f.host.manage(base, (d) => createTeacherSubjectV9(createTeacherTimetableV9(d, f.projectId,
      { name: '只有科目', teacherName: '丙老師' }, 'r6-1d-subject-only'), f.projectId, 'r6-1d-subject-only',
      { name: '丙科目', shortName: '丙', color: '#005CAF', applicableSchoolLevels: ['senior-high'] }, 'r6-1d-subject'))
    base = await f.host.read()
    await f.host.deleteTimetable(base, { ...f.auth, timetableId: 'r6-1d-subject-only', expectedRaw: base.expected.raw })
    expect((await f.host.read()).data.subjects.some((s) => s.id === 'r6-1d-subject')).toBe(false)
  })
  it('rejects partial bundles, unrelated changes, multiple timetables and ordinary-operation bypasses before any write', async () => {
    const f = await setup(), next = deleteTimetableBundleV11(f.base.data, f.auth), before = entries(f.store)
    expect(isSafeTimetableDeletionV11(f.base.data, next)).toBe(true)
    expect(isSafeManagementV11(f.base.data, next, 'delete-timetable')).toBe(true)
    expect(isSafeAppDataV11Update(f.base.data, next)).toBe(false)
    await expect(persistAppDataV11(f.store, f.base.data, () => next, f.base.expected)).rejects.toThrow('unsafe-update')
    for (const bad of [{ ...next, teachingSessions: f.base.data.teachingSessions }, { ...next, classes: [] },
      { ...next, schools: [] }, { ...next, timetables: [] }, { ...next, subjects: next.subjects.map((s) => ({ ...s, color: '#123456' })) }]) {
      expect(isSafeTimetableDeletionV11(f.base.data, bad)).toBe(false)
      await expect(persistAppDataV11(f.store, f.base.data, () => bad, f.base.expected, 'delete-timetable')).rejects.toThrow('unsafe-update')
    }
    expect(entries(f.store)).toEqual(before)
  })
  it('rejects stale document, missing confirmation, wrong project and archived projects without losing input data', async () => {
    const f = await setup(), before = entries(f.store)
    for (const auth of [{ ...f.auth, confirmed: false }, { ...f.auth, expectedRaw: '{}' }, { ...f.auth, projectId: 'other' }]) {
      await expect(f.host.deleteTimetable(f.base, auth as typeof f.auth)).rejects.toThrow()
    }
    expect(entries(f.store)).toEqual(before)
    await f.host.manage(f.base, (d) => updateTeacherTimetableV9(d, f.projectId, f.timetableId, { name: '已改名', teacherName: '甲老師' }))
    const newer = entries(f.store)
    await expect(f.host.deleteTimetable(f.base, f.auth)).rejects.toThrow('stale-or-diverged')
    expect(entries(f.store)).toEqual(newer)
    const archived = { ...f.base.data, activeProjectId: 'preview-empty-project', projects: f.base.data.projects.map((p) => p.id === f.projectId ? { ...p, archivedAt: new Date().toISOString() } : p) }
    expect(prepareTimetableDeletionV11(archived, f.projectId, f.timetableId).preview.blockedReason).toContain('封存')
  })
  it('protects valid legacy unassigned changes which still reference the target teacher instead of deleting or orphaning them', async () => {
    const f = await setup(), source = { ...f.base.data, overrides: [...f.base.data.overrides,
      { id: 'r6-1d-unassigned-change', projectId: null, timetableId: null, teachingUnitId: null,
        date: '2026-03-03', periodId: 1, action: 'cancel' as const, originalLessonId: 'preview-lesson-moved' }] }
    expect(isCompatibleAppDataV11(source)).toBe(true)
    const raw = JSON.stringify(source), preview = await f.host.prepareImport(f.base, raw)
    await f.host.importJson(f.base, raw, preview.identity)
    const base = await f.host.read(), before = entries(f.store)
    expect(prepareTimetableDeletionV11(base.data, f.projectId, f.timetableId).preview.blockedReason).toContain('1 筆非本課表專屬')
    await expect(f.host.deleteTimetable(base, { ...f.auth, expectedRaw: base.expected.raw })).rejects.toThrow('歸屬')
    expect(entries(f.store)).toEqual(before)
  })
  it('keeps the entire original document when the required protection backup fails', async () => {
    const f = await setup(), original = f.backend.setItem.getMockImplementation()!
    f.backend.setItem.mockImplementation((key, value) => { if (key.includes('toki-v11-evidence:')) throw new Error('denied'); original(key, value) })
    await expect(f.host.deleteTimetable(f.base, f.auth)).rejects.toThrow('backup-failure')
    expect((await f.host.read()).expected).toEqual(f.base.expected)
  })
  it('keeps complete old/new snapshots on interrupted finalization, never a half-deleted document or success receipt', async () => {
    const f = await setup(), original = f.backend.setItem.getMockImplementation()!
    f.backend.setItem.mockImplementation((key, value) => {
      if (key.endsWith(V11_ACTIVATION_KEY) && JSON.parse(value).status === 'active') throw new Error('interrupted')
      original(key, value)
    })
    await expect(f.host.deleteTimetable(f.base, f.auth)).rejects.toThrow()
    const recovery = await inspectV11Recovery(f.store), evidence = JSON.parse(f.store.getItem(recovery.evidenceKey!)!)
    expect(recovery.kind).toBe('preparing-new-document'); expect(evidence.previousRaw).toBe(f.base.expected.raw)
    expect(JSON.parse(evidence.nextRaw)).toEqual(prepareTimetableDeletionV11(f.base.data, f.projectId, f.timetableId).next)
    await expect(f.host.read()).rejects.toThrow()
    f.backend.setItem.mockImplementation(original)
    await resolveV11Transaction(f.store, { identity: recovery.identity!, action: 'complete', acknowledged: true })
    expect((await f.host.read()).expected.raw).toBe(evidence.nextRaw)
  })
  it('serializes repeated deletion, retains the high-risk backup through ordinary rotation, and never revives removed plans', async () => {
    const f = await setup(), results = await Promise.allSettled([f.host.deleteTimetable(f.base, f.auth), f.host.deleteTimetable(f.base, f.auth)])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const r = results.find((r) => r.status === 'fulfilled')!.value, evidence = f.store.getItem(r.evidenceKey)
    for (let i = 0; i < 11; i++) {
      const base = await f.host.read()
      await f.host.manage(base, (d) => updateTeacherTimetableV9(d, f.projectId, 'preview-timetable-b', { name: '乙課表 ' + i, teacherName: '乙老師' }))
    }
    expect(f.store.getItem(r.evidenceKey)).toBe(evidence)
    expect((await f.host.read()).data.courseOutlines.some((o) => o.timetableId === f.timetableId)).toBe(false)
  })
  it('keeps the anonymous source and another account namespace untouched while deleting in the selected account', async () => {
    const f = await setup(), owner = { projectId: 'firebase-dev', uid: 'delete-a' }
    const account = await establishAccountSpace(f.backend, owner, 'copy', () => true)
    const other = await establishAccountSpace(f.backend, { ...owner, uid: 'delete-b' }, 'copy', () => true)
    const beforeSource = entries(f.store), beforeOther = entries(other.store)
    const host = createTeachingHostV11(account.store), base = await host.read()
    await host.deleteTimetable(base, { ...f.auth, expectedRaw: base.expected.raw })
    expect(entries(f.store)).toEqual(beforeSource); expect(entries(other.store)).toEqual(beforeOther)
    account.close(); other.close()
    const reopened = await openAccountSpace(f.backend, owner, () => true)
    expect((await createTeachingHostV11(reopened.store).read()).data.timetables.some((t) => t.id === f.timetableId)).toBe(false)
    reopened.close()
  })
  it('deletes the last timetable, preserves its Project/shared setup, and remains empty after reopening', async () => {
    const f = await setup(); await f.host.deleteTimetable(f.base, f.auth)
    const base = await f.host.read()
    await f.host.deleteTimetable(base, { ...f.auth, timetableId: 'preview-timetable-b', expectedRaw: base.expected.raw })
    const reopened = await createTeachingHostV11(f.store).read()
    expect(reopened.data.timetables).toHaveLength(0); expect(reopened.data.projects).toEqual(f.base.data.projects)
    expect(reopened.data.classes).toEqual(f.base.data.classes); expect(isCompatibleAppDataV11(reopened.data)).toBe(true)
    await initializeV11PreviewFixture(f.store)
    expect((await f.host.read()).data).toEqual(reopened.data)
  })
})

it('records the existing Class ownership gap without modifying the V11 contract or migrating any data', () => {
  const data = timetableDeletionFixtureV11(), projectId = data.activeProjectId!, unit = data.teachingUnits[0]
  const v9 = projectV11ToV9(data), next = createTeacherTimetableV9({ ...v9, events: v9.events.filter((e) => e.ownershipStatus !== 'unresolved') }, projectId, { name: '新課表', teacherName: '新老師' }, 'r6-1d-new')
  expect(next.classes).toEqual(data.classes)
  const withClass = createClassV9(next, projectId, { teachingUnitId: unit.id, grade: 1, classNumber: 11 }, 'r6-1d-111-a')
  expect(() => createClassV9(withClass, projectId, { teachingUnitId: unit.id, grade: 1, classNumber: 11 }, 'r6-1d-111-b')).toThrow()
  expect(Object.keys(data.classes[0])).not.toContain('timetableId')
})
