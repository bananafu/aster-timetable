import type { AppDataV10, TeachingSessionLessonRefV10 } from '../types/v10'
import type { TeachingProgressScope } from '../types/v4'
import { resolveV9Day, type V9ReadOccurrence } from '../lib/scheduleV9'
import { fromDateKey, toDateKey } from '../lib/date'

export const teachingScopeKeys = ['projectId', 'timetableId', 'teachingUnitId', 'classId', 'subjectId'] as const
export const sameTeachingScope = (a: TeachingProgressScope, b: TeachingProgressScope) =>
  teachingScopeKeys.every((key) => a[key] === b[key])
export const sameLessonRef = (a: TeachingSessionLessonRefV10, b: TeachingSessionLessonRefV10) =>
  a.kind === b.kind && a.lessonId === b.lessonId && a.occurrenceDate === b.occurrenceDate
  && a.overrideId === b.overrideId
export const validTeachingDate = (date: string) => typeof date === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(date) && toDateKey(fromDateKey(date)) === date

export function hasTeachingScope(data: AppDataV10, scope: TeachingProgressScope): boolean {
  const unit = data.teachingUnits.find((item) => item.id === scope.teachingUnitId && item.projectId === scope.projectId)
  const subject = data.subjects.find((item) => item.id === scope.subjectId
    && item.projectId === scope.projectId && item.timetableId === scope.timetableId)
  return Boolean(data.projects.some((item) => item.id === scope.projectId && item.term)
    && data.timetables.some((item) => item.id === scope.timetableId && item.projectId === scope.projectId)
    && unit && subject && subject.applicableSchoolLevels.includes(unit.schoolLevel)
    && data.classes.some((item) => item.id === scope.classId && item.projectId === scope.projectId
      && item.teachingUnitId === scope.teachingUnitId)
    && data.teachingUnitSubjects.some((item) => item.projectId === scope.projectId
      && item.teachingUnitId === scope.teachingUnitId && item.subjectId === scope.subjectId))
}

export function teachingLessonRef(occurrence: V9ReadOccurrence): TeachingSessionLessonRefV10 {
  return { kind: occurrence.kind, lessonId: occurrence.id,
    occurrenceDate: occurrence.kind === 'recurring' ? occurrence.sourceDate : occurrence.date,
    ...(occurrence.kind === 'recurring' && occurrence.overrideId ? { overrideId: occurrence.overrideId } : {}) }
}

/** Read projection only. The resolver supplies A/B weeks, dated versions, moves and swaps. */
export function teachingCandidates(data: AppDataV10, scope: TeachingProgressScope, date: string) {
  if (!validTeachingDate(date) || !hasTeachingScope(data, scope)) return []
  const unit = data.teachingUnits.find((item) => item.id === scope.teachingUnitId)!
  if (date < unit.startDate || date > unit.endDate) return []
  const { unitProgressStates: _states, teachingSessions: _sessions, ...legacy } = data
  void _states; void _sessions
  return resolveV9Day({ ...legacy, schemaVersion: 9 }, scope, fromDateKey(date),
    { teachingUnitId: scope.teachingUnitId })
    .filter((item) => sameTeachingScope(scope, item)
      && (item.kind === 'one-off' || (item.status !== 'cancelled' && item.movementRole !== 'source')))
    .map((item) => ({ lesson: teachingLessonRef(item), occurrence: item }))
}
