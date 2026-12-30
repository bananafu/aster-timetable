import { beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { subjectPlansFixtureV12, EARTH, GEO } from '../test/subjectPlansFixtureV12'
import { inspectPlanSubjectChangeV12, inspectSubjectArchiveV12 } from './planSubjectChangePreflightV12'
import { assignOutlineV11, createOutlineV11, createTeachingSessionV11 } from './teachingDomainV11'
import { isCompatibleTeachingData, isSafeAppDataV11Update } from './validators/v11'
import { projectTeachingStatisticsV11 } from './teachingDomainV11'
import { teachingScopeV11 } from '../teachingUIV11'
import type { AppDataV11 } from '../types/v11'
beforeEach(() => vi.stubGlobal('crypto', webcrypto))
const date = '2026-03-17', at = '2026-03-17T04:00:00.000Z'
async function fixture(history = false) {
  let data: AppDataV11 = await subjectPlansFixtureV12()
  const outline = data.courseOutlines.find((o) => o.name === '待修正計畫')!
  const classes = data.classes.filter((c) => c.timetableId === 'preview-timetable-a')
  const assignments: string[] = []
  for (const c of classes) {
    const scope = teachingScopeV11(data, outline.projectId, outline.timetableId, c.id, EARTH)!, id = crypto.randomUUID()
    // Explicitly seed the known old form's incorrect assignment, in memory only.
    data = assignOutlineV11(data, { id, scope, outlineId: outline.id, revisionId: outline.currentRevisionId,
      effectiveStart: '2026-03-17', at, expectedAffectedIds: data.classOutlineAssignments.filter((a) => a.classId === c.id && a.subjectId === EARTH && !a.effectiveEnd).map((a) => a.id), confirmed: true })
    assignments.push(id)
  }
  if (history) {
    const assignment = data.classOutlineAssignments.find((a) => a.id === assignments.find((id) => data.classOutlineAssignments.find((a) => a.id === id)?.classId === classes.find((c) => c.name === '803')!.id))!
    const unitId = data.outlineRevisions.find((r) => r.id === outline.currentRevisionId)!.chapters[0].units[0].id
    data = createTeachingSessionV11(data, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope: assignment,
      date, today: date, at, lesson: null, unitRefs: [{ assignmentId: assignment.id, unitId }], content: '原始歷史內容', note: '保留備註', nextPlan: '原始下次進度', actualMinutes: 35 })
  }
  const input = { projectId: outline.projectId, timetableId: outline.timetableId, outlineId: outline.id, targetSubjectId: GEO, date }
  return { data, outline, input, classes, assignments }
}
describe('R6-1F-R3 V12 contract evidence and read-only impact', () => {
  it('rejects changing the current Subject of an assigned plan even without teaching records', async () => {
    const f = await fixture(), next = { ...f.data, courseOutlines: f.data.courseOutlines.map((o) => o.id === f.outline.id ? { ...o, subjectId: GEO } : o) }
    expect(isCompatibleTeachingData(f.data)).toBe(true); expect(isCompatibleTeachingData(next)).toBe(false)
  })
  it('rejects rewriting immutable assignment Subjects and preserves original history identities', async () => {
    const f = await fixture(true), ids = new Set(f.assignments)
    const next = { ...f.data, courseOutlines: f.data.courseOutlines.map((o) => o.id === f.outline.id ? { ...o, subjectId: GEO } : o),
      classOutlineAssignments: f.data.classOutlineAssignments.map((a) => ids.has(a.id) ? { ...a, subjectId: GEO } : a) }
    expect(isCompatibleTeachingData(next)).toBe(false); expect(isSafeAppDataV11Update(f.data, next)).toBe(false)
  })
  it('does not accept an archived Subject field, a missing Subject, or an unassociated plan in V12', async () => {
    const { data, outline } = await fixture()
    expect(isCompatibleTeachingData({ ...data, subjects: data.subjects.map((s) => s.id === EARTH ? { ...s, archivedAt: at } : s) })).toBe(false)
    expect(isCompatibleTeachingData({ ...data, subjects: data.subjects.filter((s) => s.id !== EARTH) })).toBe(false)
    expect(isCompatibleTeachingData({ ...data, courseOutlines: data.courseOutlines.map((o) => o.id === outline.id ? { ...o, subjectId: null } : o) })).toBe(false)
  })
  it('cannot replace archive with unchecking configurations used by historical scopes', async () => {
    const { data } = await fixture(true)
    expect(isCompatibleTeachingData({ ...data, teachingUnitSubjects: data.teachingUnitSubjects.filter((r) => r.subjectId !== EARTH) })).toBe(false)
  })
  it('previews the synthetic 803 correction and same-plan legal/illegal classes using IDs only', async () => {
    const f = await fixture(), before = JSON.stringify(f.data), result = inspectPlanSubjectChangeV12(f.data, f.input)
    expect(result.changes.filter((c) => c.action === 'reassign').map((c) => c.className)).toEqual(['911', '803'])
    const invalid = f.classes.find((c) => c.id === 'preview-class-empty')!
    expect(result.changes.find((c) => c.classId === invalid.id)?.action).toBe('end-current')
    expect(result.requiresContractUpgrade).toBe(true); expect(result.canUseExistingV12Change).toBe(false)
    expect(JSON.stringify(f.data)).toBe(before)
  })
  it('includes historical sessions, states, snapshots and minutes without mutating or reclassifying them', async () => {
    const f = await fixture(true), before = JSON.stringify(f.data)
    const statistics = projectTeachingStatisticsV11(f.data, { projectId: f.input.projectId, timetableId: f.input.timetableId, subjectId: EARTH })
    const result = inspectPlanSubjectChangeV12(f.data, f.input)
    expect(result.preservedSessionIds).toContain(f.data.teachingSessions.find((s) => s.content === '原始歷史內容')!.id)
    expect(result.preservedTimeGroupIds.length).toBe(1)
    expect(projectTeachingStatisticsV11(f.data, { projectId: f.input.projectId, timetableId: f.input.timetableId, subjectId: EARTH })).toEqual(statistics)
    expect(JSON.stringify(f.data)).toBe(before)
  })
  it('reports target-plan conflicts without replacing another legitimate plan', async () => {
    const f = await fixture(), scope = teachingScopeV11(f.data, f.input.projectId, f.input.timetableId, f.classes.find((c) => c.name === '803')!.id, GEO)!
    const outlineId = crypto.randomUUID(), revisionId = crypto.randomUUID()
    let data = createOutlineV11(f.data, { id: outlineId, revisionId, ...scope, name: '合法目標計畫', chapters: [], at })
    data = assignOutlineV11(data, { id: crypto.randomUUID(), scope, outlineId, revisionId, effectiveStart: date, at, confirmed: true, expectedAffectedIds: [] })
    const before = JSON.stringify(data), result = inspectPlanSubjectChangeV12(data, f.input)
    expect(result.changes.find((c) => c.classId === scope.classId)?.action).toBe('conflict')
    expect(result.hasConfigurationConflict).toBe(true); expect(JSON.stringify(data)).toBe(before)
  })
  it('does not infer ownership from changed class, subject or plan names', async () => {
    const f = await fixture(), changed = { ...f.data, classes: f.data.classes.map((c) => ({ ...c, name: '任意班名' })),
      courseOutlines: f.data.courseOutlines.map((o) => ({ ...o, name: '任意計畫名稱' })) }
    const before = inspectPlanSubjectChangeV12(f.data, f.input), after = inspectPlanSubjectChangeV12(changed, f.input)
    expect(after.changes.map((c) => [c.classId, c.targetSubjectId, c.action])).toEqual(before.changes.map((c) => [c.classId, c.targetSubjectId, c.action]))
  })
  it('rejects another teacher and a disabled target Subject', async () => {
    const f = await fixture()
    expect(() => inspectPlanSubjectChangeV12(f.data, { ...f.input, timetableId: 'preview-timetable-b' })).toThrow()
    expect(() => inspectPlanSubjectChangeV12(f.data, { ...f.input, targetSubjectId: 'preview-subject-b' })).toThrow()
    expect(() => inspectPlanSubjectChangeV12(f.data, { ...f.input, targetSubjectId: 'r2-unused-subject' })).toThrow()
  })
  it('leaves unreferenced V12 corrections available and requires a real lifecycle for archive', async () => {
    const data = await subjectPlansFixtureV12(), outline = data.courseOutlines.find((o) => o.name === '待修正計畫')!, before = JSON.stringify(data)
    const input = { projectId: outline.projectId, timetableId: outline.timetableId, outlineId: outline.id, targetSubjectId: GEO, date }
    expect(inspectPlanSubjectChangeV12(data, input).canUseExistingV12Change).toBe(true)
    const impact = inspectSubjectArchiveV12(data, { ...input, subjectId: EARTH })
    expect(impact.canArchiveWithExistingV12).toBe(false); expect(impact.plans.some((p) => p.id === outline.id)).toBe(true)
    expect(JSON.stringify(data)).toBe(before)
  })
})
