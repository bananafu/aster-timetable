import { beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { subjectPlansFixtureV13 } from '../test/subjectPlansFixtureV13'
import { GEO, EARTH, UNUSED } from '../test/subjectPlansFixtureV12'
import { archiveSubjectV13, relinkPlanSubjectV13, safeV13Ordinary, noArchivedWritesV13 } from './subjectPlansV13'
import { inspectPlanSubjectChangeV12 } from './planSubjectChangePreflightV12'
import { isCompatibleTeachingData } from './validators/v11'
import { currentAssignmentV13, outlineSubjectIdV13 } from './subjectBindingsV13'
import { comparisonOutlinesV11, projectTeachingTimelineV11 } from './teachingPresentationV11'
import { publishLinkedOutlineRevisionV11, assignOutlineV11, projectTeachingStatisticsV11 } from './teachingDomainV11'
import { teachingScopeV11 } from '../teachingUIV11'
import { deleteSubjectPlansV12 } from './subjectPlansV12'
import { deleteUnusedOutlineV11 } from './outlineDeletionV11'
import { listTeacherSubjectsV9, unconfigureTeacherSubjectV9 } from './teacherSubjectsV9'
import { projectV11ToV9 } from './validators/v11'
import { findProjectSubject, selectSubjectsForTeachingUnit } from './subjectSelectorsV8'
import type { AppDataV11 } from '../types/v11'
beforeEach(() => vi.stubGlobal('crypto', webcrypto))
const at = '2026-03-17T04:00:00.000Z', date = '2026-03-17'
function relink(data: AppDataV11, outlineId: string, targetSubjectId: string) {
 const outline = data.courseOutlines.find((o) => o.id === outlineId)!, input = { projectId: outline.projectId, timetableId: outline.timetableId, outlineId, targetSubjectId, date }
 const impact = inspectPlanSubjectChangeV12(data, input)
 return relinkPlanSubjectV13(data, { ...input, at, bindingId: crypto.randomUUID(), assignmentIds: Object.fromEntries(impact.changes.map((c) => [c.assignmentId, crypto.randomUUID()])), expectedRaw: JSON.stringify(data), confirmed: true })
}
function archive(data: AppDataV11) {
 const s = data.subjects.find((s) => s.id === UNUSED)!
 return archiveSubjectV13(data, { projectId: s.projectId, timetableId: s.timetableId, subjectId: s.id, date, at,
  bindingIds: Object.fromEntries(data.courseOutlines.filter((o) => outlineSubjectIdV13(data, o) === s.id).map((o) => [o.id, crypto.randomUUID()])), expectedRaw: JSON.stringify(data), confirmed: true })
}
describe('V13 immutable binding and archived Subject safety', () => {
 it.each(['duplicate', 'missing-pointer', 'foreign-subject', 'fork', 'bad-assignment'] as const)('rejects invalid %s binding evidence', async (kind) => {
  const d = await subjectPlansFixtureV13(), b = d.outlineSubjectBindings[0]
  if (kind === 'duplicate') d.outlineSubjectBindings.push({ ...b })
  if (kind === 'missing-pointer') d.courseOutlines[0].currentSubjectBindingId = crypto.randomUUID()
  if (kind === 'foreign-subject') b.subjectId = d.subjects.find((s) => s.timetableId !== d.courseOutlines[0].timetableId)!.id
  if (kind === 'fork') d.outlineSubjectBindings.push({ ...b, id: crypto.randomUUID() })
  if (kind === 'bad-assignment') d.classOutlineAssignments[0].subjectBindingId = crypto.randomUUID()
  expect(isCompatibleTeachingData(d)).toBe(false)
 })
 it('preserves original historical Subjects and amounts through same-day A-B-A bindings', async () => {
  const before = await subjectPlansFixtureV13(), o = before.courseOutlines[0]
  const first = relink(before, o.id, GEO), second = relink(first, o.id, EARTH)
  expect(isCompatibleTeachingData(second)).toBe(true)
  expect(second.teachingSessions).toEqual(before.teachingSessions); expect(second.teachingTimeGroups).toEqual(before.teachingTimeGroups)
  expect(second.classOutlineAssignments.slice(0, before.classOutlineAssignments.length)).toEqual(before.classOutlineAssignments)
  expect(second.outlineSubjectBindings!.slice(0, before.outlineSubjectBindings.length)).toEqual(before.outlineSubjectBindings)
  expect(second.classOutlineAssignments.filter((a) => a.outlineId === o.id && currentAssignmentV13(second, a))).toHaveLength(1)
 })
 it('keeps archived plans editable with stable node identities and permits an explicit new binding', async () => {
  const before = await subjectPlansFixtureV13(), archived = archive(before), o = archived.courseOutlines.find((o) => o.name === '保留計畫甲')!
  const rev = archived.outlineRevisions.find((r) => r.id === o.currentRevisionId)!
  const edited = publishLinkedOutlineRevisionV11(archived, { outlineId: o.id, revisionId: crypto.randomUUID(), expectedRevisionId: rev.id,
   chapters: rev.chapters.map((c) => ({ ...c, note: '保留計畫可編輯' })), at, confirmed: true, idForAssignment: () => crypto.randomUUID() })
  expect(safeV13Ordinary(archived, edited)).toBe(true)
  const reused = relink(edited, o.id, GEO)
  expect(outlineSubjectIdV13(reused, reused.courseOutlines.find((n) => n.id === o.id)!)).toBe(GEO)
  expect(reused.outlineRevisions).toEqual(edited.outlineRevisions)
  expect(reused.teachingSessions).toEqual(before.teachingSessions)
 })
 it('rejects raw binding mutation and new archived Subject references while preserving source history', async () => {
  const before = await subjectPlansFixtureV13(), archived = archive(before), tampered = structuredClone(archived)
  tampered.outlineSubjectBindings![0].createdAt = at
  expect(safeV13Ordinary(archived, tampered)).toBe(false)
  const invalid = { ...archived, recurringLessons: [...archived.recurringLessons, { ...archived.recurringLessons[0], id: 'forbidden-new', subjectId: UNUSED }] }
  expect(noArchivedWritesV13(archived, invalid)).toBe(false)
  expect(archived.teachingSessions).toEqual(before.teachingSessions)
 })
 it('uses current binding for comparison and historical assignment for the timeline', async () => {
  const before = await subjectPlansFixtureV13(), o = before.courseOutlines.find((o) => o.name === '待修正計畫')!, next = relink(before, o.id, GEO)
  const c = next.classes.find((c) => c.name === '803')!, input = { projectId: o.projectId, timetableId: o.timetableId, subjectId: GEO, classIds: [c.id], date }
  expect(comparisonOutlinesV11(next, input).map((o) => o.id)).toContain(o.id)
  expect(comparisonOutlinesV11(next, { ...input, subjectId: EARTH })).toEqual([])
  expect(projectTeachingTimelineV11(next, { ...input, subjectId: EARTH }).some((s) => s.content === '803 原始科目歷史紀錄')).toBe(true)
 })
 it('rejects invalid archive dates, stale previews and a cancelled confirmation without source changes', async () => {
  const before = await subjectPlansFixtureV13(), raw = JSON.stringify(before), s = before.subjects.find((s) => s.id === UNUSED)!
  const input = { projectId: s.projectId, timetableId: s.timetableId, subjectId: s.id, date, at, bindingIds: {}, expectedRaw: raw, confirmed: true as const }
  expect(() => archiveSubjectV13(before, { ...input, date: '2026-02-30' })).toThrow()
  expect(() => archiveSubjectV13(before, { ...input, expectedRaw: '{}' })).toThrow()
  expect(() => archiveSubjectV13(before, { ...input, confirmed: false as true })).toThrow()
  expect(JSON.stringify(before)).toBe(raw)
 })
 it('blocks conflicting target assignments and foreign or disabled Subjects without changing the source', async () => {
  let d: AppDataV11 = await subjectPlansFixtureV13()
  const plan = d.courseOutlines.find((o) => o.name === '待修正計畫')!, target = d.courseOutlines.find((o) => o.name === '保留計畫甲')!
  d = relink(d, target.id, GEO)
  const c = d.classes.find((c) => c.name === '803')!, scope = teachingScopeV11(d, plan.projectId, plan.timetableId, c.id, GEO)!
  d = assignOutlineV11(d, { id: crypto.randomUUID(), scope, outlineId: target.id, revisionId: target.currentRevisionId,
    effectiveStart: date, at, expectedAffectedIds: [], confirmed: true })
  const raw = JSON.stringify(d)
  expect(() => relink(d, plan.id, GEO)).toThrow('衝突')
  expect(() => relink(d, plan.id, 'preview-subject-other-teacher')).toThrow()
  const disabled = { ...d, teachingUnitSubjects: d.teachingUnitSubjects.filter((r) => r.subjectId !== UNUSED) }
  expect(() => relink(disabled, plan.id, UNUSED)).toThrow()
  expect(JSON.stringify(d)).toBe(raw)
 })
 it('filters archived Subjects from all current catalogs while retaining exact historical name and color', async () => {
  const before = await subjectPlansFixtureV13(), d = archive(before), s = before.subjects.find((s) => s.id === UNUSED)!, projected = projectV11ToV9(d)
  expect(listTeacherSubjectsV9(projected, s.projectId, s.timetableId).some((s) => s.id === UNUSED)).toBe(false)
  expect(selectSubjectsForTeachingUnit(projected as never, s.projectId, d.teachingUnits[0].id).some((s) => s.id === UNUSED)).toBe(false)
  expect(findProjectSubject(projected as never, s.projectId, s.id)).toMatchObject({ id: s.id, name: s.name, color: s.color })
 })
 it('deleting only a plan preserves the Subject and disabling a Subject never archives or deletes plans', async () => {
  const d = await subjectPlansFixtureV13(), o = d.courseOutlines.find((o) => o.name === '保留計畫甲')!
  const next = deleteUnusedOutlineV11(d, { outlineId: o.id, projectId: o.projectId, timetableId: o.timetableId, subjectId: o.subjectId,
   expectedOutlineRaw: JSON.stringify(o), expectedRevisionsRaw: JSON.stringify(d.outlineRevisions.filter((r) => r.outlineId === o.id)), confirmed: true })
  expect(next.subjects).toEqual(d.subjects); expect(next.teachingUnitSubjects).toEqual(d.teachingUnitSubjects)
  const config = d.teachingUnitSubjects.find((r) => r.subjectId === UNUSED)!
  const disabled = unconfigureTeacherSubjectV9(projectV11ToV9(d), config.projectId, o.timetableId, config.teachingUnitId, UNUSED)
  expect(disabled.subjects).toEqual(d.subjects); expect(disabled.subjects.some((s) => s.archivedAt)).toBe(false)
  const withoutConfig = { ...d, teachingUnitSubjects: disabled.teachingUnitSubjects }
  const deleted = deleteSubjectPlansV12(withoutConfig, { projectId: o.projectId, timetableId: o.timetableId, subjectId: UNUSED, expectedRaw: JSON.stringify(withoutConfig), confirmed: true })
  expect(deleted.courseOutlines.some((p) => p.subjectId === UNUSED)).toBe(false)
  expect(deleted.teachingSessions).toEqual(d.teachingSessions); expect(isCompatibleTeachingData(deleted)).toBe(true)
 })

 it('archives a past Subject without losing its original records, minutes, name, color or references', async () => {
  const before = await subjectPlansFixtureV13(), s = before.subjects.find((s) => s.id === EARTH)!
  const data = archiveSubjectV13(before, { projectId: s.projectId, timetableId: s.timetableId, subjectId: s.id, date: '2026-07-01', at: '2026-07-01T04:00:00.000Z',
   expectedRaw: JSON.stringify(before), confirmed: true, bindingIds: Object.fromEntries(before.courseOutlines.filter((o) => o.subjectId === EARTH).map((o) => [o.id, crypto.randomUUID()])) })
  const input = { projectId: s.projectId, timetableId: s.timetableId, subjectId: EARTH }
  expect(projectTeachingTimelineV11(data, input)).toEqual(projectTeachingTimelineV11(before, input))
  expect(projectTeachingStatisticsV11(data, input)).toEqual(projectTeachingStatisticsV11(before, input))
  expect(data.classOutlineAssignments).toEqual(before.classOutlineAssignments)
  expect(findProjectSubject(projectV11ToV9(data) as never, s.projectId, s.id)).toMatchObject({ id: s.id, name: s.name, color: s.color })
 })

 it('never cascades deletion into a plan now owned by another Subject and deletes an eligible relinked bundle using its origin identity', async () => {
  let d: AppDataV11 = await subjectPlansFixtureV13()
  const original = d.subjects.find((s) => s.id === UNUSED)!, targetId = 'v13-unused-target'
  d = { ...d, subjects: [...d.subjects, { ...original, id: targetId, name: '重新關聯測試科目', shortName: '重' }],
   teachingUnitSubjects: [...d.teachingUnitSubjects, { ...d.teachingUnitSubjects.find((r) => r.subjectId === UNUSED)!, id: crypto.randomUUID(), subjectId: targetId }] }
  const plan = d.courseOutlines.find((o) => o.name === '保留計畫甲')!
  d = relink(d, plan.id, targetId)
  const raw = JSON.stringify(d)
  expect(() => deleteSubjectPlansV12(d, { projectId: plan.projectId, timetableId: plan.timetableId, subjectId: UNUSED, expectedRaw: raw, confirmed: true })).toThrow('其他現行科目')
  expect(JSON.stringify(d)).toBe(raw)
  const unconfigured = { ...d, teachingUnitSubjects: d.teachingUnitSubjects.filter((r) => r.subjectId !== targetId) }
  const deleted = deleteSubjectPlansV12(unconfigured, { projectId: plan.projectId, timetableId: plan.timetableId, subjectId: targetId, expectedRaw: JSON.stringify(unconfigured), confirmed: true })
  expect(deleted.courseOutlines.some((o) => o.id === plan.id)).toBe(false)
  expect(deleted.subjects.some((s) => s.id === UNUSED)).toBe(true)
  expect(deleted.teachingSessions).toEqual(d.teachingSessions); expect(isCompatibleTeachingData(deleted)).toBe(true)
 })

})
