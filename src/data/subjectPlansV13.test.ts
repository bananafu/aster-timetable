import { beforeEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { subjectPlansFixtureV13, subjectPlansSourceV12 } from '../test/subjectPlansFixtureV13'
import { GEO, UNUSED } from '../test/subjectPlansFixtureV12'
import { migrateV12ToV13, verifyV13Migration } from './migrateV12ToV13'
import { isCompatibleTeachingData, isCompatibleAppDataV11 } from './validators/v11'
import { archiveSubjectV13, relinkPlanSubjectV13, isSafeArchiveV13, isSafeRelinkV13 } from './subjectPlansV13'
import { inspectPlanSubjectChangeV12 } from './planSubjectChangePreflightV12'
import { outlineSubjectIdV13 } from './subjectBindingsV13'
import { selectTeachingClassPairsV11 } from './teachingClassRelationsV11'
import { projectTeachingStatisticsV11 } from './teachingDomainV11'
beforeEach(() => vi.stubGlobal('crypto', webcrypto))
const date = '2026-03-17', at = '2026-03-17T04:00:00.000Z'
describe('V13 binding, archive and source-preserving migration', () => {
 it('migrates all identities and exact V12 content without guessing the wrong Subject', async () => {
  const source = await subjectPlansSourceV12(), before = JSON.stringify(source), data = migrateV12ToV13(source)
  expect(isCompatibleTeachingData(data)).toBe(true); expect(isCompatibleAppDataV11(data)).toBe(false)
  expect(verifyV13Migration(source, data)).toBe(true); expect(JSON.stringify(source)).toBe(before)
  expect(data.teachingSessions).toEqual(source.teachingSessions); expect(data.teachingTimeGroups).toEqual(source.teachingTimeGroups)
 })
 it('corrects the current 803 plan without moving historical Subjects or minutes', async () => {
  const data = await subjectPlansFixtureV13(), outline = data.courseOutlines.find((o) => o.name === '待修正計畫')!
  const input = { projectId: outline.projectId, timetableId: outline.timetableId, outlineId: outline.id, targetSubjectId: GEO, date }
  const impact = inspectPlanSubjectChangeV12(data, input)
  const next = relinkPlanSubjectV13(data, { ...input, at, bindingId: crypto.randomUUID(), assignmentIds: Object.fromEntries(impact.changes.map((c) => [c.assignmentId, crypto.randomUUID()])), expectedRaw: JSON.stringify(data), confirmed: true })
  expect(isSafeRelinkV13(data, next)).toBe(true)
  expect(next.teachingSessions).toEqual(data.teachingSessions); expect(next.teachingTimeGroups).toEqual(data.teachingTimeGroups)
  expect(next.outlineRevisions).toEqual(data.outlineRevisions); expect(next.classOutlineAssignments.slice(0, data.classOutlineAssignments.length)).toEqual(data.classOutlineAssignments)
  expect(outlineSubjectIdV13(next, next.courseOutlines.find((o) => o.id === outline.id)!)).toBe(GEO)
  const pairs = selectTeachingClassPairsV11(next, input)
  expect(pairs.filter((p) => p.schoolClass.name === '803').map((p) => p.subject.id)).toEqual([GEO])
  const classId = next.classes.find((c) => c.name === '803')!.id
  expect(projectTeachingStatisticsV11(next, { projectId: outline.projectId, timetableId: outline.timetableId, classId, subjectId: GEO }).totalMinutes).toBe(50)
  expect(projectTeachingStatisticsV11(next, { projectId: outline.projectId, timetableId: outline.timetableId, classId, subjectId: outline.subjectId }).totalMinutes).toBe(35)
  for (const subjectId of [GEO, outline.subjectId]) expect(projectTeachingStatisticsV11(next, { projectId: outline.projectId, timetableId: outline.timetableId, subjectId })).toEqual(projectTeachingStatisticsV11(data, { projectId: outline.projectId, timetableId: outline.timetableId, subjectId }))
 })
 it('archives an unused Subject, preserves plans and revisions, and rejects active-course archival', async () => {
  const data = await subjectPlansFixtureV13(), subject = data.subjects.find((s) => s.id === UNUSED)!
  const plans = data.courseOutlines.filter((o) => o.subjectId === subject.id)
  const next = archiveSubjectV13(data, { projectId: subject.projectId, timetableId: subject.timetableId, subjectId: subject.id, date, at,
    bindingIds: Object.fromEntries(plans.map((o) => [o.id, crypto.randomUUID()])), expectedRaw: JSON.stringify(data), confirmed: true })
  expect(isSafeArchiveV13(data, next)).toBe(true); expect(next.outlineRevisions).toEqual(data.outlineRevisions)
  expect(plans.every((o) => outlineSubjectIdV13(next, next.courseOutlines.find((n) => n.id === o.id)!) === null)).toBe(true)
  expect(() => archiveSubjectV13(data, { projectId: subject.projectId, timetableId: subject.timetableId, subjectId: GEO, date, at, bindingIds: {}, expectedRaw: JSON.stringify(data), confirmed: true })).toThrow('有效課程')
 })
})
