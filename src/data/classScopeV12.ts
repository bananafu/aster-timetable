import type { ProjectClass } from '../types'

// In-memory capability for the established management adapters. JSON cannot forge or persist it.
export const TEACHER_CLASS_VIEW = Symbol('toki-v12-teacher-class-view')
export const isTeacherClassView = (value: object) => (value as { [TEACHER_CLASS_VIEW]?: true })[TEACHER_CLASS_VIEW] === true
export const hasTeacherClasses = (value: object) => isTeacherClassView(value) || [12, 13].includes((value as { schemaVersion?: number }).schemaVersion ?? 0)
export const classInTimetable = (data: object, row: ProjectClass, timetableId: string | null | undefined) =>
  !hasTeacherClasses(data) || !!timetableId && row.timetableId === timetableId
export const structuredClassIdentity = (data: object, row: ProjectClass) => JSON.stringify([
  ...(hasTeacherClasses(data) ? [row.timetableId] : []), row.teachingUnitId, row.grade, row.classNumber,
])
export function classOwnerFields(data: { timetables: Array<{ id: string; projectId: string }> }, projectId: string,
  draft: { timetableId?: string }, previous?: ProjectClass) {
  if (!hasTeacherClasses(data)) return {}
  const timetableId = previous?.timetableId ?? draft.timetableId
  if (!timetableId || !data.timetables.some((t) => t.id === timetableId && t.projectId === projectId)
    || draft.timetableId !== undefined && draft.timetableId !== timetableId) throw new Error('班級課表歸屬無效或已變更。')
  return { timetableId }
}

export function validTeacherClassView(data: { classes: ProjectClass[]; timetables: Array<{ id: string; projectId: string }>;
  recurringLessons: Array<{ classId: string; timetableId?: string }>; oneOffLessons: Array<{ classId: string; timetableId: string }>;
  teachingProgress: Array<{ classId: string; timetableId: string }>; overrides: Array<{ timetableId?: string | null; replacement?: { classId: string } }> }) {
  if (!isTeacherClassView(data)) return true
  const index = new Map(data.classes.map((c) => [c.id, c]))
  return data.classes.every((c) => !!c.timetableId && data.timetables.some((t) => t.id === c.timetableId && t.projectId === c.projectId))
    && [...data.recurringLessons, ...data.oneOffLessons, ...data.teachingProgress].every((r) => index.get(r.classId)?.timetableId === r.timetableId)
    && data.overrides.every((r) => !r.replacement || index.get(r.replacement.classId)?.timetableId === r.timetableId)
}
