import { SUBJECT_HISTORY_VIEW } from './subjectBindingsV13'
import { TEACHER_CLASS_VIEW } from './classScopeV12'
import { isSafeTimetableDeletionV11 } from './timetableDeletionV11'
import type { AppDataV9 } from '../types/v9'
import type { AppDataV11 } from '../types/v11'
import type { V9HighRiskOperation } from './storageV9'
import { isCompatibleTeachingData, projectV11ToV9 } from './validators/v11'
import { isSafeAppDataV9Update, isExactAppDataV9EventDeletion } from './validators/v9'
import { deleteAcademicResourceV9 } from './managementV9'

export type V11ManagementOperation = 'management-update' | Exclude<V9HighRiskOperation, 'import-json'> | 'delete-event' | 'delete-school' | 'delete-teaching-unit'
export const managementOperationsV11: V11ManagementOperation[] = ['management-update', 'delete-recurring-lesson',
  'permanently-update-lesson', 'permanently-end-lesson', 'permanently-swap-lessons',
  'delete-one-off-lesson', 'delete-project', 'delete-timetable', 'delete-event', 'delete-school', 'delete-teaching-unit']
export const teachingKeysV11 = ['courseOutlines', 'outlineRevisions', 'classOutlineAssignments',
  'unitProgressStates', 'teachingSessions', 'teachingTimeGroups'] as const
export const sameTeachingV11 = (a: AppDataV11, b: AppDataV11) =>
  teachingKeysV11.every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]))
    && JSON.stringify(a.outlineSubjectBindings) === JSON.stringify(b.outlineSubjectBindings)

/** A temporary V9 domain result is merged into the same V11 document, never an older store. */
export function mergeManagementV11(current: AppDataV11, result: AppDataV9): AppDataV11 {
  const next = { ...current, ...result, schemaVersion: current.schemaVersion }
  delete (next as { [TEACHER_CLASS_VIEW]?: true })[TEACHER_CLASS_VIEW]
  delete (next as { [SUBJECT_HISTORY_VIEW]?: true })[SUBJECT_HISTORY_VIEW]
  if (!isCompatibleTeachingData(next)) throw new Error('v11-reference-conflict')
  return next
}

/** Separate management guard; the ordinary teaching safe-update contract remains unchanged. */
export function isSafeManagementV11(current: AppDataV11, next: AppDataV11, operation: V11ManagementOperation) {
  if (current.schemaVersion !== next.schemaVersion || current.schemaVersion >= 12 && current.classes.some((c) => next.classes.some((n) => n.id === c.id && n.timetableId !== c.timetableId))) return false
  if (operation === 'delete-timetable') return isSafeTimetableDeletionV11(current, next)
  if (!isCompatibleTeachingData(current) || !isCompatibleTeachingData(next) || !sameTeachingV11(current, next)) return false
  const before = projectV11ToV9(current), after = projectV11ToV9(next)
  if (operation === 'delete-school' || operation === 'delete-teaching-unit') {
    const key = operation === 'delete-school' ? 'schools' : 'teachingUnits'
    const removed = before[key].filter((row) => !after[key].some((item) => item.id === row.id))
    if (removed.length !== 1) return false
    try {
      return JSON.stringify(deleteAcademicResourceV9(before, { kind: operation === 'delete-school' ? 'school' : 'teaching-unit',
        projectId: removed[0].projectId, id: removed[0].id, originalRaw: JSON.stringify(removed[0]),
        originalRevision: 0, confirmed: true })) === JSON.stringify(after)
    } catch { return false }
  }
  if (operation === 'delete-event') {
    const removed = before.events.filter((e) => !after.events.some((n) => n.id === e.id))
    return removed.length === 1 && isExactAppDataV9EventDeletion(before, after, removed[0].id)
  }
  if (!isSafeAppDataV9Update(before, after)) return false
  if (operation === 'management-update' && before.recurringLessons.some((old) => {
    const row = after.recurringLessons.find((nextRow) => nextRow.id === old.id)
    return row && (row.seriesId !== old.seriesId || row.effectiveStart !== old.effectiveStart || row.effectiveEnd !== old.effectiveEnd)
  })) return false
  // Destructive structures must use their protected operation rather than an ordinary update.
  for (const [key, required] of [['projects', 'delete-project'], ['timetables', 'delete-timetable'],
    ['recurringLessons', 'delete-recurring-lesson'], ['oneOffLessons', 'delete-one-off-lesson'],
    ['schools', 'delete-school'], ['teachingUnits', 'delete-teaching-unit']] as const) {
    if (before[key].some((row) => !after[key].some((n) => n.id === row.id)) && operation !== required) return false
  }
  return true
}
