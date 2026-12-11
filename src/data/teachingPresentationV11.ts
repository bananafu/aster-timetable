import type { TeachingSessionLessonRefV10 } from '../types/v10'
import type { AppDataV11, ClassOutlineAssignmentV11, TeachingSessionV11,
  OutlineChapterV11, UnitStatusV11 } from '../types/v11'
import { classTeachingSessionsV11, projectTeachingStatisticsV11 } from './teachingDomainV11'

const refKey = (ref: TeachingSessionLessonRefV10) => JSON.stringify([ref.kind, ref.lessonId,
  ref.occurrenceDate, ref.overrideId ?? null])
const activeAssignment = (data: AppDataV11, classId: string, subjectId: string, date: string) =>
  data.classOutlineAssignments.find((a) => a.classId === classId && a.subjectId === subjectId
    && a.effectiveStart <= date && (!a.effectiveEnd || a.effectiveEnd >= date))

export function previewOutlineBatchV11(data: AppDataV11, outlineId: string,
  chapters: OutlineChapterV11[]) {
  const outline = data.courseOutlines.find((x) => x.id === outlineId)
  if (!outline) return null
  const current = data.outlineRevisions.find((x) => x.id === outline.currentRevisionId)
  const oldIds = new Set(current?.chapters.flatMap((c) => [c.id, ...c.units.map((u) => u.id)]) ?? [])
  const newIds = new Set(chapters.flatMap((c) => [c.id, ...c.units.map((u) => u.id)]))
  return { outlineId, expectedRevisionId: outline.currentRevisionId,
    chapterCount: chapters.length, unitCount: chapters.reduce((sum, c) => sum + c.units.length, 0),
    removedNodeIds: [...oldIds].filter((id) => !newIds.has(id)),
    affectedClassIds: [...new Set(data.classOutlineAssignments.filter((a) => a.outlineId === outlineId)
      .map((a) => a.classId))] }
}

export function projectClassWorkspaceV11(data: AppDataV11, input: {
  projectId: string; timetableId: string; classId: string; date: string
}) {
  const schoolClass = data.classes.find((x) => x.id === input.classId && x.projectId === input.projectId)
  if (!schoolClass) return null
  const subjects = data.subjects.filter((subject) => subject.projectId === input.projectId
    && subject.timetableId === input.timetableId
    && data.teachingUnitSubjects.some((r) => r.teachingUnitId === schoolClass.teachingUnitId
      && r.subjectId === subject.id))
  return { classId: input.classId, subjects: subjects.map((subject) => {
    const assignment = activeAssignment(data, input.classId, subject.id, input.date)
    const revision = data.outlineRevisions.find((x) => x.id === assignment?.revisionId)
    const states = data.unitProgressStates.filter((s) => s.kind === 'outline-unit'
      && s.assignmentId === assignment?.id)
    const summary = states.flatMap((s) => s.kind === 'outline-unit' && s.status === 'in-progress'
      ? [s.unitId] : [])
    const statistics = projectTeachingStatisticsV11(data, { projectId: input.projectId,
      timetableId: input.timetableId, classId: input.classId, subjectId: subject.id })
    return { subjectId: subject.id, name: subject.name, assignmentId: assignment?.id ?? null,
      outlineId: assignment?.outlineId ?? null, revisionId: assignment?.revisionId ?? null,
      chapters: revision?.chapters.map((chapter) => ({ ...chapter,
        unitPlannedSum: chapter.units.reduce((sum, u) => sum + (u.plannedLessons ?? 0), 0),
        actual: statistics.chapters.find((x) => x.assignmentId === assignment?.id
          && x.chapterId === chapter.id) ?? null,
        units: chapter.units.map((unit) => ({ ...unit,
          status: states.find((s) => s.kind === 'outline-unit' && s.unitId === unit.id)?.status
            ?? 'unknown' as UnitStatusV11 | 'unknown',
          actual: statistics.units.find((x) => x.assignmentId === assignment?.id && x.unitId === unit.id)
            ?? null })) })) ?? [],
      inProgressUnitIds: summary, statistics,
      recentSessions: classTeachingSessionsV11(data, { projectId: input.projectId,
        timetableId: input.timetableId, classId: input.classId, subjectId: subject.id }).slice(0, 5) }
  }) }
}

/** Comparison is identity-based. Different outlines are intentionally not aligned by name. */
export function compareClassesV11(data: AppDataV11, input: {
  projectId: string; timetableId: string; subjectId: string; classIds: string[]; date: string
}) {
  const assignments = input.classIds.map((classId) => data.classOutlineAssignments.find((a) =>
    a.projectId === input.projectId && a.timetableId === input.timetableId
    && a.classId === classId && a.subjectId === input.subjectId
    && a.effectiveStart <= input.date && (!a.effectiveEnd || a.effectiveEnd >= input.date)))
  const outlineId = assignments[0]?.outlineId
  if (!outlineId || assignments.some((x) => !x || x.outlineId !== outlineId)) {
    return { comparable: false as const, reason: 'different-outline-or-unassigned' as const, rows: [] }
  }
  const units = new Map<string, string>()
  for (const assignment of assignments as ClassOutlineAssignmentV11[]) {
    const revision = data.outlineRevisions.find((x) => x.id === assignment.revisionId)
    for (const chapter of revision?.chapters ?? []) for (const unit of chapter.units) units.set(unit.id, unit.name)
  }
  const statistics = new Map((assignments as ClassOutlineAssignmentV11[]).map((assignment) =>
    [assignment.id, projectTeachingStatisticsV11(data, { ...input, classId: assignment.classId })]))
  return { comparable: true as const, outlineId,
    rows: [...units].map(([unitId, name]) => ({ unitId, name,
      classes: (assignments as ClassOutlineAssignmentV11[]).map((assignment) => {
        const unit = data.outlineRevisions.find((r) => r.id === assignment.revisionId)?.chapters
          .flatMap((c) => c.units).find((u) => u.id === unitId)
        const actual = statistics.get(assignment.id)!.units
          .find((u) => u.assignmentId === assignment.id && u.unitId === unitId)
        return { classId: assignment.classId, assignmentId: assignment.id,
        applicable: !!unit, plannedLessons: unit?.plannedLessons ?? null,
        actualLessons: actual?.lessons.display ?? '0.00',
        status: data.unitProgressStates.find((s) => s.kind === 'outline-unit'
          && s.assignmentId === assignment.id && s.unitId === unitId)?.status ?? 'unknown' }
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
