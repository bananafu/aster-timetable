import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage, stubTeachingLock } from '../test/teachingV10Fixture'
import { createV11PreviewFixture, initializeV11PreviewFixture, scopedV11PreviewStore } from './v11PreviewFixture'
import { createTeachingHostV11 } from './teachingHostV11'
import { createTeacherSubjectV9 } from './teacherSubjectsV9'
import { createClassV9, deleteClassV9, createSchoolV9, createTeachingUnitV9 } from './managementV9'
import { createDefaultPeriods } from './academicSettingsV4'
import { teachingCandidatesV11, teachingScopeV11 } from '../teachingUIV11'
import { createTeachingSessionV11, projectTeachingStatisticsV11, relinkTeachingGroupV11 } from './teachingDomainV11'
import { sameTeachingV11 } from './managementV11'
import { isSafeAppDataV11Update } from './validators/v11'

beforeEach(() => stubTeachingLock())
afterEach(() => vi.unstubAllGlobals())
async function ready() {
  const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store)
  return { backend, store, host, snapshot: await host.read() }
}
describe('R2 single V11 management transaction', () => {
  it('creates, updates and deletes unreferenced resources with V11 receipts and exact teaching history', async () => {
    const { host, snapshot, backend } = await ready()
    const p = snapshot.data.activeProjectId!, t = 'preview-timetable-a', unit = snapshot.data.teachingUnits[0]
    const r = await host.manage(snapshot, (d) => createTeacherSubjectV9(d, p, t,
      { name: 'R2', shortName: 'R2', color: '#647C88', applicableSchoolLevels: [unit.schoolLevel] }, 'r2-subject'))
    expect(r.operation).toBe('management-update'); expect(r.revision).toBe(snapshot.expected.revision + 1)
    let next = await host.read()
    expect(sameTeachingV11(snapshot.data, next.data)).toBe(true)
    await host.manage(next, (d) => ({ ...d, subjects: d.subjects.map((s) => s.id === 'r2-subject' ? { ...s, name: 'R2 edited' } : s) }))
    next = await host.read(); expect(next.data.subjects.find((s) => s.id === 'r2-subject')?.name).toBe('R2 edited')
    await host.manage(next, (d) => createClassV9(d, p, { teachingUnitId: unit.id, name: 'R2 class', room: '' }, 'r2-class'))
    next = await host.read()
    await host.manage(next, (d) => deleteClassV9(d, p, 'r2-class', true))
    expect((await host.read()).data.classes.some((c) => c.id === 'r2-class')).toBe(false)
    expect(backend.getItem('aster-timetable-data-v10')).toBeNull()
    expect(backend.getItem('aster-timetable-data-v11')).toBeNull()
  })
  it('rejects stale management before touching committed data', async () => {
    const { host, snapshot } = await ready()
    await host.manage(snapshot, (d) => ({ ...d, subjects: d.subjects.map((s) => s.id === 'preview-subject-a' ? { ...s, name: 'changed' } : s) }))
    const current = await host.read()
    await expect(host.manage(snapshot, (d) => d)).rejects.toThrow('stale-or-diverged')
    expect((await host.read()).expected).toEqual(current.expected)
  })
  it('protects V11 outline references even when there is no V9 course reference', async () => {
    const { host, snapshot } = await ready()
    const source = { ...snapshot.data, recurringLessons: [], oneOffLessons: [], overrides: [] }
    const raw = JSON.stringify(source), preview = await host.prepareImport(snapshot, raw)
    await host.importJson(snapshot, raw, preview.identity)
    const base = await host.read()
    await expect(host.manage(base, (d) => ({ ...d, subjects: d.subjects.filter((s) => s.id !== 'preview-subject-a'),
      teachingUnitSubjects: d.teachingUnitSubjects.filter((r) => r.subjectId !== 'preview-subject-a') }))).rejects.toThrow('v11-reference-conflict')
    expect((await host.read()).expected).toEqual(base.expected)
  })
  it('requires protected operations for structural deletion and keeps the ordinary teaching guard', async () => {
    const { host, snapshot } = await ready()
    await expect(host.manage(snapshot, (d) => ({ ...d, oneOffLessons: [] }))).rejects.toThrow('unsafe-update')
    expect((await host.read()).expected).toEqual(snapshot.expected)
    const r = await host.manage(snapshot, (d) => ({ ...d, oneOffLessons: [] }), 'delete-one-off-lesson')
    expect(r.operation).toBe('delete-one-off-lesson')
    expect(isSafeAppDataV11Update(snapshot.data, { ...snapshot.data, oneOffLessons: [] })).toBe(false)
  })
  it('rejects a failed management protection backup without changing the canonical snapshot', async () => {
    const { host, snapshot, store } = await ready()
    const original = store.setItem
    vi.spyOn(store, 'setItem').mockImplementation((key, value) => {
      if (key.startsWith('toki-v11-evidence:')) throw new Error('quota')
      original(key, value)
    })
    await expect(host.manage(snapshot, (d) => ({ ...d, oneOffLessons: [] }), 'delete-one-off-lesson')).rejects.toThrow('backup-failure')
    expect((await host.read()).expected).toEqual(snapshot.expected)
  })
})
describe('R3 protected academic resource deletion', () => {
  async function academic() {
    const state = await ready(), projectId = state.snapshot.data.activeProjectId!
    await state.host.manage(state.snapshot, (d) => createTeachingUnitV9(createSchoolV9(d, projectId,
      { name: 'R3', color: '#718B6C' }, 'r3-school'), projectId, { schoolId: 'r3-school', name: 'internal',
      schoolLevel: 'junior-high', startDate: '2026-03-01', endDate: '2026-06-30', periods: createDefaultPeriods('junior-high'),
      weekCycle: { enabled: true, anchorDate: '2026-03-02', anchorPattern: 'A' } }, 'r3-unit'))
    const base = await state.host.read()
    return { ...state, base, auth: { kind: 'teaching-unit' as const, projectId, id: 'r3-unit', confirmed: true as const,
      originalRaw: JSON.stringify(base.data.teachingUnits.find((u) => u.id === 'r3-unit')), originalRevision: base.expected.revision } }
  }
  it('requires native authorization and deletes exactly one unreferenced unit with retained protection evidence', async () => {
    const { host, base, auth, store } = await academic()
    await expect(host.manage(base, (d) => ({ ...d, teachingUnits: d.teachingUnits.filter((u) => u.id !== auth.id) }))).rejects.toThrow('unsafe-update')
    await expect(host.manage(base, (d) => d, 'delete-teaching-unit')).rejects.toThrow('use-authorized-management-operation')
    const r = await host.deleteAcademicResource(base, auth)
    expect(r.operation).toBe('delete-teaching-unit')
    const after = await host.read()
    expect(after.data).toEqual({ ...base.data, teachingUnits: base.data.teachingUnits.filter((u) => u.id !== auth.id) })
    expect(JSON.parse(store.getItem(r.evidenceKey)!).previousRaw).toBe(base.expected.raw)
  })
  it('rejects stale revision, entity raw and missing confirmation without any write', async () => {
    const { host, base, auth } = await academic()
    await expect(host.deleteAcademicResource(base, { ...auth, originalRevision: auth.originalRevision - 1 })).rejects.toThrow('stale-academic-authorization')
    await expect(host.deleteAcademicResource(base, { ...auth, originalRaw: '{}' })).rejects.toThrow('刪除對象已更新')
    await expect(host.deleteAcademicResource(base, { ...auth, confirmed: false as unknown as true })).rejects.toThrow('明確確認')
    expect((await host.read()).expected).toEqual(base.expected)
  })
  it('protects references and leaves the canonical snapshot untouched when deletion backup fails', async () => {
    const { host, base, auth, store } = await academic(), used = base.data.teachingUnits[0]
    await expect(host.deleteAcademicResource(base, { ...auth, id: used.id, originalRaw: JSON.stringify(used) })).rejects.toThrow('引用')
    const original = store.setItem
    vi.spyOn(store, 'setItem').mockImplementation((k, v) => { if (k.startsWith('toki-v11-evidence:')) throw new Error('quota'); original(k, v) })
    await expect(host.deleteAcademicResource(base, auth)).rejects.toThrow('backup-failure')
    expect((await host.read()).expected).toEqual(base.expected)
  })
})

describe('R2 complete measurement group relink', () => {
  function shared() {
    let data = createV11PreviewFixture()
    const scope = teachingScopeV11(data, data.activeProjectId!, 'preview-timetable-a', 'preview-class-a', 'preview-subject-a')!
    const lesson = teachingCandidatesV11(data, scope, '2026-03-03')[0].lesson
    for (let index = 0; index < 2; index++) data = createTeachingSessionV11(data, { scope, id: crypto.randomUUID(), groupId: crypto.randomUUID(),
      lesson, date: '2026-03-03', today: '2026-12-01', at: `2026-12-01T0${index}:00:00.000Z`, content: `record ${index}`, note: '', nextPlan: null, unitRefs: [] })
    return { data, scope, group: data.teachingTimeGroups[0], target: teachingCandidatesV11(data, scope, '2026-03-16')[0].lesson }
  }
  it('moves all records once while preserving measurement, dates, original sources and evidence', () => {
    const { data, scope, group, target } = shared()
    const next = relinkTeachingGroupV11(data, { groupId: group.id, expectedGroupRaw: JSON.stringify(group),
      expectedSessionsRaw: JSON.stringify(data.teachingSessions), newLesson: target, at: '2026-12-01T02:00:00.000Z', confirmed: true })
    expect(next.teachingTimeGroups).toHaveLength(1)
    expect(next.teachingTimeGroups[0].snapshot).toEqual(group.snapshot)
    expect(next.teachingTimeGroups[0].standardMinutes).toBe(group.standardMinutes)
    expect(next.teachingTimeGroups[0].allocationHistory).toEqual(group.allocationHistory)
    expect(projectTeachingStatisticsV11(next, scope)).toEqual(projectTeachingStatisticsV11(data, scope))
    for (const [index, session] of next.teachingSessions.entries()) {
      expect(session.lesson).toEqual(target); expect(session.date).toBe(data.teachingSessions[index].date)
      expect(session.originalLesson).toEqual(data.teachingSessions[index].originalLesson)
      expect(session.audit.at(-1)?.action).toBe('relink')
    }
  })
  it('rejects stale group membership before any partial result', () => {
    const { data, group, target } = shared()
    expect(() => relinkTeachingGroupV11(data, { groupId: group.id, expectedGroupRaw: JSON.stringify(group),
      expectedSessionsRaw: JSON.stringify(data.teachingSessions.slice(0, 1)), newLesson: target,
      at: '2026-12-01T02:00:00.000Z', confirmed: true })).toThrow('stale-time-group')
  })
  it('refuses to overwrite a target measurement group', () => {
    const { data, group, target, scope } = shared()
    const next = createTeachingSessionV11(data, { scope, id: crypto.randomUUID(), groupId: crypto.randomUUID(),
      lesson: target, date: '2026-03-16', today: '2026-12-01', at: '2026-12-01T02:00:00.000Z', content: 'target', note: '', nextPlan: null, unitRefs: [] })
    expect(() => relinkTeachingGroupV11(next, { groupId: group.id, expectedGroupRaw: JSON.stringify(group),
      expectedSessionsRaw: JSON.stringify(next.teachingSessions.filter((s) => s.timeGroupId === group.id)), newLesson: target,
      at: '2026-12-01T03:00:00.000Z', confirmed: true })).toThrow('target-time-group-conflict')
  })
})
