import { outlineSubjectIdV13 } from './subjectBindingsV13'
export { selectTeachingClassPairsV11 } from './teachingClassRelationsV11'
import { classInTimetable } from './classScopeV12'
import { activeOutlineAssignmentV11, linkedOutlineAssignmentsV11, outlineAssignmentSnapshotIdsV11, outlineUnitStateV11 } from './outlineAssignmentsV11'
import { displayPlannedLessonSumV11 } from './outlineLessonPlanningV11'
import type { TeachingSessionLessonRefV10 } from '../types/v10'
import type { AppDataV11, ClassOutlineAssignmentV11, TeachingSessionV11,
  OutlineChapterV11, UnitStatusV11 } from '../types/v11'
import { classTeachingSessionsV11, projectTeachingStatisticsV11, sumTeachingAmountsV11 } from './teachingDomainV11'

const refKey = (ref: TeachingSessionLessonRefV10) => JSON.stringify([ref.kind, ref.lessonId,
  ref.occurrenceDate, ref.overrideId ?? null])

export function previewOutlineBatchV11(data: AppDataV11, outlineId: string,
  chapters: OutlineChapterV11[], date?: string) {
  const outline = data.courseOutlines.find((x) => x.id === outlineId)
  if (!outline) return null
  const current = data.outlineRevisions.find((x) => x.id === outline.currentRevisionId)
  const oldIds = new Set(current?.chapters.flatMap((c) => [c.id, ...c.units.map((u) => u.id)]) ?? [])
  const newIds = new Set(chapters.flatMap((c) => [c.id, ...c.units.map((u) => u.id)]))
  return { outlineId, expectedRevisionId: outline.currentRevisionId,
    chapterCount: chapters.length, unitCount: chapters.reduce((sum, c) => sum + c.units.length, 0),
    removedNodeIds: [...oldIds].filter((id) => !newIds.has(id)),
    affectedClassIds: [...new Set((date ? linkedOutlineAssignmentsV11(data, outlineId, date) : data.classOutlineAssignments.filter((a) => a.outlineId === outlineId))
      .map((a) => a.classId))] }
}

export function projectClassWorkspaceV11(data: AppDataV11, input: {
  projectId: string; timetableId: string; classId: string; date: string
}) {
  const schoolClass = data.classes.find((x) => x.id === input.classId && x.projectId === input.projectId && classInTimetable(data, x, input.timetableId))
  if (!schoolClass) return null
  const subjects = data.subjects.filter((subject) => !subject.archivedAt && subject.projectId === input.projectId
    && subject.timetableId === input.timetableId
    && data.teachingUnitSubjects.some((r) => r.teachingUnitId === schoolClass.teachingUnitId
      && r.subjectId === subject.id))
  return { classId: input.classId, subjects: subjects.map((subject) => {
    const assignment = activeOutlineAssignmentV11(data, { ...input, subjectId: subject.id, teachingUnitId: schoolClass.teachingUnitId }, input.date)
    const revision = data.outlineRevisions.find((x) => x.id === assignment?.revisionId)
    const snapshotIds = assignment ? outlineAssignmentSnapshotIdsV11(data, assignment) : new Set<string>()
    const stateFor = (unitId: string) => assignment ? outlineUnitStateV11(data, assignment, unitId) : undefined
    const summary = revision?.chapters.flatMap((chapter) => chapter.units.filter((unit) => stateFor(unit.id)?.status === 'in-progress').map((unit) => unit.id)) ?? []
    const statistics = projectTeachingStatisticsV11(data, { projectId: input.projectId,
      timetableId: input.timetableId, classId: input.classId, subjectId: subject.id })
    return { subjectId: subject.id, name: subject.name, assignmentId: assignment?.id ?? null,
      outlineId: assignment?.outlineId ?? null, revisionId: assignment?.revisionId ?? null,
      chapters: revision?.chapters.map((chapter) => ({ ...chapter,
        unitPlannedSum: displayPlannedLessonSumV11(chapter.units),
        actual: sumTeachingAmountsV11(statistics.chapters.filter((x) => snapshotIds.has(x.assignmentId) && x.chapterId === chapter.id)),
        units: chapter.units.map((unit) => ({ ...unit,
          status: stateFor(unit.id)?.status
            ?? 'unknown' as UnitStatusV11 | 'unknown',
          actual: sumTeachingAmountsV11(statistics.units.filter((x) => snapshotIds.has(x.assignmentId) && x.unitId === unit.id)) })) })) ?? [],
      inProgressUnitIds: summary, statistics,
      recentSessions: classTeachingSessionsV11(data, { projectId: input.projectId,
        timetableId: input.timetableId, classId: input.classId, subjectId: subject.id }).slice(0, 5) }
  }) }
}

type ComparisonScopeV11 = { projectId: string; timetableId: string; subjectId: string; classIds: string[]; date: string }

function comparisonAssignmentsV11(data: AppDataV11, input: ComparisonScopeV11) {
  return [...new Set(input.classIds)].map((classId) => {
    const schoolClass = data.classes.find((c) => c.id === classId && c.projectId === input.projectId && classInTimetable(data, c, input.timetableId))
    const unit = data.teachingUnits.find((u) => u.id === schoolClass?.teachingUnitId)
    if (!schoolClass || !unit) return undefined
    const date = input.date < unit.startDate ? unit.startDate : input.date > unit.endDate ? unit.endDate : input.date
    return activeOutlineAssignmentV11(data, { ...input, classId, teachingUnitId: schoolClass.teachingUnitId }, date)
  })
}

/** Only plans currently assigned within the comparison scope are selectable. */
export function comparisonOutlinesV11(data: AppDataV11, input: ComparisonScopeV11) {
  const ids = new Set(comparisonAssignmentsV11(data, input).map((a) => a?.outlineId))
  return data.courseOutlines.filter((o) => o.projectId === input.projectId && o.timetableId === input.timetableId
    && outlineSubjectIdV13(data, o) === input.subjectId && ids.has(o.id))
}

/** Historical revisions contribute options only when a compared class still actively uses them. */
export function comparisonChaptersV11(data: AppDataV11, input: ComparisonScopeV11 & { outlineId: string }) {
  const revisionIds = new Set(comparisonAssignmentsV11(data, input).filter((a) => a?.outlineId === input.outlineId).map((a) => a!.revisionId))
  const chapters = new Map<string, OutlineChapterV11>()
  // Canonical revision order gives current names/order priority without name-based merging.
  for (const revision of data.outlineRevisions.filter((r) => r.outlineId === input.outlineId && revisionIds.has(r.id))) {
    for (const chapter of revision.chapters) {
      const units = new Map(chapters.get(chapter.id)?.units.map((u) => [u.id, u]))
      chapter.units.forEach((u) => units.set(u.id, { ...u }))
      chapters.set(chapter.id, { ...chapter, units: [...units.values()].sort((a, b) => a.order - b.order) })
    }
  }
  return [...chapters.values()].sort((a, b) => a.order - b.order)
}

export const comparisonNodeValueV11 = (outlineId: string, kind: 'chapter' | 'unit', id: string) =>
  JSON.stringify([outlineId, kind, id])

/** Comparison is identity-based. Different outlines are intentionally not aligned by name. */
export function compareClassesV11(data: AppDataV11, input: {
  projectId: string; timetableId: string; subjectId: string; classIds: string[]; date: string
}) {
  const assignments = comparisonAssignmentsV11(data, input)
  const outlineId = assignments[0]?.outlineId
  if (!outlineId || assignments.some((x) => !x || x.outlineId !== outlineId)) {
    return { comparable: false as const, reason: 'different-outline-or-unassigned' as const, rows: [] }
  }
  const units = new Map(comparisonChaptersV11(data, { ...input, outlineId }).flatMap((chapter) => chapter.units.map((unit) => [unit.id, unit.name] as const)))
  const statistics = new Map((assignments as ClassOutlineAssignmentV11[]).map((assignment) =>
    [assignment.id, projectTeachingStatisticsV11(data, { ...input, classId: assignment.classId })]))
  return { comparable: true as const, outlineId,
    rows: [...units].map(([unitId, name]) => ({ unitId, name,
      classes: (assignments as ClassOutlineAssignmentV11[]).map((assignment) => {
        const unit = data.outlineRevisions.find((r) => r.id === assignment.revisionId)?.chapters
          .flatMap((c) => c.units).find((u) => u.id === unitId)
        const snapshotIds = outlineAssignmentSnapshotIdsV11(data, assignment)
        const actual = sumTeachingAmountsV11(statistics.get(assignment.id)!.units
          .filter((u) => snapshotIds.has(u.assignmentId) && u.unitId === unitId))
        return { classId: assignment.classId, assignmentId: assignment.id,
        applicable: !!unit, plannedLessons: unit?.plannedLessons ?? null,
        actualLessons: actual?.lessons.display ?? '0.00',
        status: outlineUnitStateV11(data, assignment, unitId)?.status ?? 'unknown' }
      }) })) }
}

export function projectLessonTeachingV11(data: AppDataV11, input: {
  projectId: string; timetableId: string; classId: string; subjectId: string
  lesson: TeachingSessionLessonRefV10; date: string
}) {
  const records = data.teachingSessions.filter((s) => s.projectId === input.projectId
    && s.timetableId === input.timetableId && s.classId === input.classId
    && s.subjectId === input.subjectId && s.lesson && refKey(s.lesson) === refKey(input.lesson))
  const active = records.filter((s) => s.status === 'active')
  const earlier = classTeachingSessionsV11(data, { projectId: input.projectId,
    timetableId: input.timetableId, classId: input.classId, subjectId: input.subjectId })
    .filter((s) => s.date < input.date)
  return { records, activeCount: active.length,
    status: active.length ? 'recorded' as const : records.length ? 'cancelled-only' as const : 'unrecorded' as const,
    lastActiveRecord: earlier[0] ?? null, lastNextPlan: earlier.find((s) => s.nextPlan)?.nextPlan ?? null,
    allocation: active.length ? data.teachingTimeGroups.find((g) => g.id === active[0].timeGroupId) ?? null : null }
}

export function projectTeachingTimelineV11(data: AppDataV11, input: {
  projectId: string; timetableId: string; classId?: string; subjectId?: string
  from?: string; through?: string; includeCancelled?: boolean; search?: string
  unitId?: string; chapterId?: string; oldestFirst?: boolean
}): TeachingSessionV11[] {
  const all = classTeachingSessionsV11(data, input).filter((session) => {
    if (input.unitId && !session.unitRefs.some((x) => x.unitId === input.unitId)) return false
    if (input.chapterId && !session.unitRefs.some((ref) => {
      const assignment = data.classOutlineAssignments.find((x) => x.id === ref.assignmentId)
      return data.outlineRevisions.find((x) => x.id === assignment?.revisionId)?.chapters
        .some((chapter) => chapter.id === input.chapterId && chapter.units.some((u) => u.id === ref.unitId))
    })) return false
    return true
  })
  // Change date-group order only; retain the established ordering within each day.
  return input.oldestFirst ? all.sort((a, b) => a.date.localeCompare(b.date)) : all
}
