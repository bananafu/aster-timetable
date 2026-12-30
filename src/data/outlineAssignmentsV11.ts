import { currentAssignmentV13 } from './subjectBindingsV13'
import type { AppDataV11, ClassOutlineAssignmentV11, TeachingScopeV11 } from '../types/v11'

export const sameTeachingScopeV11 = (a: TeachingScopeV11, b: TeachingScopeV11) =>
  a.projectId === b.projectId && a.timetableId === b.timetableId && a.teachingUnitId === b.teachingUnitId
  && a.classId === b.classId && a.subjectId === b.subjectId

/** Only content snapshots of the very same plan and assignment interval may coexist. */
export const sameOutlineAssignmentPeriodV11 = (a: ClassOutlineAssignmentV11, b: ClassOutlineAssignmentV11) =>
  sameTeachingScopeV11(a, b) && a.outlineId === b.outlineId && a.effectiveStart === b.effectiveStart
  && a.effectiveEnd === b.effectiveEnd && a.subjectBindingId === b.subjectBindingId

export function latestOutlineAssignmentsV11(data: AppDataV11, candidates: readonly ClassOutlineAssignmentV11[]) {
  const rank = new Map(data.outlineRevisions.map((revision, index) => [revision.id, index]))
  const result: ClassOutlineAssignmentV11[] = []
  for (const candidate of candidates) {
    const index = result.findIndex((previous) => sameOutlineAssignmentPeriodV11(previous, candidate))
    if (index < 0) result.push(candidate)
    else if (rank.get(candidate.revisionId)! > rank.get(result[index].revisionId)!) result[index] = candidate
  }
  return result
}

export function activeOutlineAssignmentV11(data: AppDataV11, scope: TeachingScopeV11, date: string) {
  return latestOutlineAssignmentsV11(data, data.classOutlineAssignments.filter((a) => currentAssignmentV13(data, a, date) && sameTeachingScopeV11(a, scope)
    && a.effectiveStart <= date && (!a.effectiveEnd || a.effectiveEnd >= date)))[0]
}

export function outlineAssignmentSnapshotIdsV11(data: AppDataV11, assignment: ClassOutlineAssignmentV11) {
  return new Set(data.classOutlineAssignments.filter((a) => sameOutlineAssignmentPeriodV11(a, assignment)).map((a) => a.id))
}

/** A status remains class-local and is never copied or rewritten during a plan publication. */
export function outlineUnitStateV11(data: AppDataV11, assignment: ClassOutlineAssignmentV11, unitId: string) {
  const ids = outlineAssignmentSnapshotIdsV11(data, assignment)
  const rank = new Map(data.classOutlineAssignments.map((a) => [a.id, data.outlineRevisions.findIndex((r) => r.id === a.revisionId)]))
  return data.unitProgressStates.flatMap((state) => state.kind === 'outline-unit' && ids.has(state.assignmentId) && state.unitId === unitId ? [state] : [])
    .sort((a, b) => rank.get(b.assignmentId)! - rank.get(a.assignmentId)! || b.updatedAt.localeCompare(a.updatedAt))[0]
}

export function linkedOutlineAssignmentsV11(data: AppDataV11, outlineId: string, date: string) {
  return latestOutlineAssignmentsV11(data, data.classOutlineAssignments.filter((assignment) => {
    const unit = data.teachingUnits.find((u) => u.id === assignment.teachingUnitId)!
    const selectedDate = date < unit.startDate ? unit.startDate : date > unit.endDate ? unit.endDate : date
    return currentAssignmentV13(data, assignment) && assignment.outlineId === outlineId && (!assignment.effectiveEnd || assignment.effectiveEnd >= selectedDate)
  }))
}
