import { outlineSubjectIdV13 } from './subjectBindingsV13'
import type { AppDataV11 } from '../types/v11'
import { enabledTeachingSubjectsV11 } from './teachingClassRelationsV11'
import { inspectOutlineDeletionV11, deleteUnusedOutlineV11 } from './outlineDeletionV11'
import { deleteTeacherSubjectV9 } from './teacherSubjectsV9'
import { isCompatibleTeachingData, isSafeAppDataV11Update, projectV11ToV9 } from './validators/v11'

export function changeOutlineSubjectV12(data: AppDataV11, input: { outlineId: string; subjectId: string; expectedRaw: string; confirmed: true }) {
  const outline = data.courseOutlines.find((o) => o.id === input.outlineId)
  if (data.schemaVersion !== 12 || !outline || input.confirmed !== true || JSON.stringify(outline) !== input.expectedRaw) throw new Error('stale-outline-subject')
  if (!enabledTeachingSubjectsV11(data, outline.projectId, outline.timetableId).some((s) => s.id === input.subjectId)) throw new Error('請選擇目前教師已啟用的科目。')
  if (outline.subjectId === input.subjectId) return data
  const impact = inspectOutlineDeletionV11(data, outline.id)
  if (!impact.canDelete) throw new Error('此計畫已有班級配置、歷史或修復引用，不能直接更換科目；原關聯與歷史均保留。')
  const next = { ...data, courseOutlines: data.courseOutlines.map((o) => o.id === outline.id ? { ...o, subjectId: input.subjectId } : o) }
  if (!isCompatibleTeachingData(next)) throw new Error('invalid-outline-subject-result')
  return next
}
export function isSafeOutlineSubjectChangeV12(current: AppDataV11, next: AppDataV11) {
  try {
    const changed = current.courseOutlines.filter((o) => next.courseOutlines.some((n) => n.id === o.id && n.subjectId !== o.subjectId))
    if (changed.length !== 1) return false
    const outline = changed[0], subjectId = next.courseOutlines.find((o) => o.id === outline.id)!.subjectId
    const normalized = changeOutlineSubjectV12(current, { outlineId: outline.id, subjectId, expectedRaw: JSON.stringify(outline), confirmed: true })
    return isSafeAppDataV11Update(normalized, next) && Object.keys(current).every((key) =>
      ['courseOutlines', 'outlineRevisions'].includes(key) || JSON.stringify(current[key as keyof AppDataV11]) === JSON.stringify(next[key as keyof AppDataV11]))
      && JSON.stringify(current.courseOutlines.filter((o) => o.id !== outline.id)) === JSON.stringify(next.courseOutlines.filter((o) => o.id !== outline.id))
      && next.outlineRevisions.filter((r) => !current.outlineRevisions.some((o) => o.id === r.id)).every((r) => r.outlineId === outline.id)
  } catch { return false }
}
export type SubjectPlansDeletionV12 = { projectId: string; timetableId: string; subjectId: string; expectedRaw: string; confirmed: true }
export function deleteSubjectPlansV12(data: AppDataV11, input: SubjectPlansDeletionV12) {
  if (![12, 13].includes(data.schemaVersion) || input.confirmed !== true || JSON.stringify(data) !== input.expectedRaw) throw new Error('資料已變更，請重新開啟刪除確認。')
  let next = data
  const subject = data.subjects.find((s) => s.id === input.subjectId && s.projectId === input.projectId && s.timetableId === input.timetableId)
  if (!subject) throw new Error('科目不屬於目前教師課表。')
  const related = data.courseOutlines.filter((o) => o.subjectId === subject.id || data.outlineSubjectBindings?.some((b) => b.outlineId === o.id && b.subjectId === subject.id))
  if (data.schemaVersion === 13 && related.some((o) => outlineSubjectIdV13(data, o) !== subject.id)) throw new Error('此科目仍被其他現行科目或保留計畫的歷史關聯引用，不能永久刪除；可選擇保留計畫並封存科目。')
  for (const outline of related) {
    const impact = inspectOutlineDeletionV11(next, outline.id)
    if (!impact.canDelete) throw new Error(impact.reason)
    next = deleteUnusedOutlineV11(next, { outlineId: outline.id, projectId: outline.projectId, timetableId: outline.timetableId,
      subjectId: outline.subjectId, expectedOutlineRaw: JSON.stringify(outline), expectedRevisionsRaw: JSON.stringify(impact.revisions), confirmed: true })
  }
  // The established Subject guard still blocks configured Subjects and every Lesson/history reference.
  const projected = deleteTeacherSubjectV9(projectV11ToV9(next), input.projectId, input.timetableId, subject.id)
  next = { ...next, subjects: projected.subjects }
  if (!isCompatibleTeachingData(next)) throw new Error('invalid-subject-plan-deletion')
  return next
}
export function isSafeSubjectPlansDeletionV12(current: AppDataV11, next: AppDataV11) {
  try {
    const removed = current.subjects.filter((s) => !next.subjects.some((n) => n.id === s.id))
    if (removed.length !== 1) return false
    const subject = removed[0]
    return JSON.stringify(deleteSubjectPlansV12(current, { projectId: subject.projectId, timetableId: subject.timetableId, subjectId: subject.id, expectedRaw: JSON.stringify(current), confirmed: true })) === JSON.stringify(next)
  } catch { return false }
}
