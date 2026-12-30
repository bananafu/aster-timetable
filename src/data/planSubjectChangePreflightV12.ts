import { outlineSubjectIdV13, outlineDisplaySubjectIdV13, currentAssignmentV13 } from './subjectBindingsV13'
import type { AppDataV11, TeachingScopeV11 } from '../types/v11'
import { enabledTeachingSubjectsV11, selectTeachingClassPairsV11 } from './teachingClassRelationsV11'
import { latestOutlineAssignmentsV11, sameTeachingScopeV11 } from './outlineAssignmentsV11'
import { inspectOutlineDeletionV11 } from './outlineDeletionV11'
import { isCompatibleTeachingData } from './validators/v11'

function verifySource(data: AppDataV11, date: string) {
  if (![12, 13].includes(data.schemaVersion) || !isCompatibleTeachingData(data)) throw new Error('需要完整有效的 V12 來源資料。')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00Z'))
    || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) throw new Error('預檢日期無效。')
}
/** Read-only impact evidence, never a migration candidate or authorization to mutate V12. */
export function inspectPlanSubjectChangeV12(data: AppDataV11, input: {
  projectId: string; timetableId: string; outlineId: string; targetSubjectId: string; date: string
}) {
  verifySource(data, input.date)
  const outline = data.courseOutlines.find((o) => o.id === input.outlineId && o.projectId === input.projectId && o.timetableId === input.timetableId)
  if (!outline) throw new Error('課程計畫不屬於目前教師課表。')
  const sourceSubject = data.subjects.find((s) => s.id === outlineDisplaySubjectIdV13(data, outline))!
  const targetSubject = enabledTeachingSubjectsV11(data, input.projectId, input.timetableId).find((s) => s.id === input.targetSubjectId)
  if (!targetSubject) throw new Error('目標科目必須是目前教師已啟用的科目。')
  const assignments = data.classOutlineAssignments.filter((a) => a.outlineId === outline.id)
  const assignmentIds = new Set(assignments.map((a) => a.id))
  const relations = selectTeachingClassPairsV11(data, input).filter((p) => p.scope.subjectId === targetSubject.id)
  const changes = latestOutlineAssignmentsV11(data, data.schemaVersion === 13 ? assignments.filter((a) => a.subjectBindingId === (data.outlineSubjectBindings!.filter((b) => b.outlineId === outline.id && b.subjectId !== null).at(-1)?.id)) : assignments).filter((a) =>
    (a.effectiveEnd ?? data.teachingUnits.find((u) => u.id === a.teachingUnitId)!.endDate) >= input.date).map((assignment) => {
    const target = relations.find((p) => p.scope.classId === assignment.classId && p.scope.teachingUnitId === assignment.teachingUnitId)
    const targetScope: TeachingScopeV11 | null = target?.scope ?? null
    const unit = data.teachingUnits.find((u) => u.id === assignment.teachingUnitId)!
    const effectiveStart = input.date > assignment.effectiveStart ? input.date : assignment.effectiveStart
    const effectiveEnd = assignment.effectiveEnd ?? unit.endDate
    const conflicts = targetScope ? latestOutlineAssignmentsV11(data, data.classOutlineAssignments.filter((a) =>
      currentAssignmentV13(data, a) && a.outlineId !== outline.id && sameTeachingScopeV11(a, targetScope)
      && a.effectiveStart <= effectiveEnd && (a.effectiveEnd ?? unit.endDate) >= effectiveStart)) : []
    return { assignmentId: assignment.id, classId: assignment.classId,
      className: data.classes.find((c) => c.id === assignment.classId)!.name,
      sourceSubjectId: assignment.subjectId, targetSubjectId: targetScope?.subjectId ?? null,
      originalStart: assignment.effectiveStart, originalEnd: assignment.effectiveEnd ?? null,
      proposedStart: effectiveStart, proposedEnd: effectiveEnd,
      action: !target ? 'end-current' as const : conflicts.length ? 'conflict' as const : 'reassign' as const,
      conflictingAssignmentIds: conflicts.map((a) => a.id) }
  })
  const sessions = data.teachingSessions.filter((s) => s.unitRefs.some((r) => assignmentIds.has(r.assignmentId)))
  const states = data.unitProgressStates.filter((s) => s.kind === 'outline-unit' && assignmentIds.has(s.assignmentId))
  const groups = data.teachingTimeGroups.filter((g) => g.unitMinutes.some((r) => assignmentIds.has(r.assignmentId))
    || g.allocationHistory.some((h) => [...h.previous, ...h.next].some((r) => assignmentIds.has(r.assignmentId))))
  const impact = inspectOutlineDeletionV11(data, outline.id)
  const requiresUpgrade = data.schemaVersion === 12 && sourceSubject.id !== targetSubject.id && !impact.canDelete
  return { contractVersion: data.schemaVersion, readOnly: true as const, outlineId: outline.id,
    sourceSubjectId: sourceSubject.id, sourceSubjectName: sourceSubject.name,
    targetSubjectId: targetSubject.id, targetSubjectName: targetSubject.name,
    assignmentIds: assignments.map((a) => a.id), changes,
    preservedSessionIds: sessions.map((s) => s.id), preservedStateIds: states.map((s) => s.id),
    preservedTimeGroupIds: groups.map((g) => g.id),
    requiresContractUpgrade: requiresUpgrade,
    canUseExistingV12Change: data.schemaVersion === 12 && !requiresUpgrade && !data.projects.find((p) => p.id === outline.projectId)?.archivedAt,
    hasConfigurationConflict: changes.some((c) => c.action === 'conflict') }
}

/** A disabled configuration is not an archived Subject. This function writes nothing. */
export function inspectSubjectArchiveV12(data: AppDataV11, input: {
  projectId: string; timetableId: string; subjectId: string; date: string
}) {
  verifySource(data, input.date)
  const subject = data.subjects.find((s) => s.id === input.subjectId && s.projectId === input.projectId && s.timetableId === input.timetableId)
  if (!subject) throw new Error('科目不屬於目前教師課表。')
  const plans = data.courseOutlines.filter((o) => outlineSubjectIdV13(data, o) === subject.id)
  const configuredIds = data.teachingUnitSubjects.filter((r) => r.subjectId === subject.id).map((r) => r.id)
  // Report all original references; do not classify ambiguous or historical courses as disposable.
  const lessonIds = [...data.recurringLessons, ...data.oneOffLessons].filter((l) => l.subjectId === subject.id).map((l) => l.id)
  return { contractVersion: data.schemaVersion, readOnly: true as const, subjectId: subject.id,
    subjectName: subject.name, plans: plans.map((p) => ({ id: p.id, name: p.name ?? '未命名課程計畫' })),
    configurationIds: configuredIds, lessonReferenceIds: lessonIds,
    preservedSessionIds: data.teachingSessions.filter((s) => s.subjectId === subject.id).map((s) => s.id),
    requiresContractUpgrade: true as const, canArchiveWithExistingV12: false as const }
}
