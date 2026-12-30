import type { AppDataV11, ClassOutlineAssignmentV11, CourseOutlineV11, OutlineSubjectBindingV13 } from '../types/v11'
/** In-memory capability for the existing V9 management projection; never serialized. */
export const SUBJECT_HISTORY_VIEW = Symbol('v13-subject-history-view')
export const isSubjectHistoryView = (data: object) => (data as { [SUBJECT_HISTORY_VIEW]?: true })[SUBJECT_HISTORY_VIEW] === true
export function outlineBindingV13(data: AppDataV11, outline: CourseOutlineV11, date?: string): OutlineSubjectBindingV13 | undefined {
  const rows = data.outlineSubjectBindings?.filter((b) => b.outlineId === outline.id) ?? []
  return date ? rows.filter((b) => b.effectiveFrom === null || b.effectiveFrom <= date).at(-1)
    : rows.find((b) => b.id === outline.currentSubjectBindingId)
}
export function outlineSubjectIdV13(data: AppDataV11, outline: CourseOutlineV11): string | null {
  return data.schemaVersion === 13 ? outlineBindingV13(data, outline)?.subjectId ?? null : outline.subjectId
}
export function outlineDisplaySubjectIdV13(data: AppDataV11, outline: CourseOutlineV11): string {
  return outlineSubjectIdV13(data, outline) ?? data.outlineSubjectBindings?.filter((b) => b.outlineId === outline.id && b.subjectId !== null).at(-1)?.subjectId ?? outline.subjectId
}
export function currentAssignmentV13(data: AppDataV11, assignment: ClassOutlineAssignmentV11, date?: string) {
  if (data.schemaVersion !== 13) return true
  const outline = data.courseOutlines.find((o) => o.id === assignment.outlineId)
  return !!outline && !data.subjects.find((s) => s.id === assignment.subjectId)?.archivedAt
    && outlineBindingV13(data, outline, date)?.id === assignment.subjectBindingId
}
export function assignmentIntervalV13(data: AppDataV11, a: ClassOutlineAssignmentV11) {
  let start = a.effectiveStart, end = a.effectiveEnd ?? data.teachingUnits.find((u) => u.id === a.teachingUnitId)!.endDate
  if (data.schemaVersion === 13) {
    const rows = data.outlineSubjectBindings!.filter((b) => b.outlineId === a.outlineId), index = rows.findIndex((b) => b.id === a.subjectBindingId)
    const from = rows[index]?.effectiveFrom, until = rows[index + 1]?.effectiveFrom
    if (from && from > start) start = from
    if (until) { const d = new Date(until + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); const prior = d.toISOString().slice(0, 10); if (prior < end) end = prior }
  }
  return { start, end }
}
