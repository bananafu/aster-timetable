import { currentAssignmentV13 } from './subjectBindingsV13'
import { classInTimetable } from './classScopeV12'
import { addDays, fromDateKey, toDateKey } from '../lib/date'
import { getTeachingUnitWeekPattern } from '../lib/scheduleV4'
import type { AppDataV11, TeachingScopeV11 } from '../types/v11'

/** Explicit teaching relationships for one semester/teacher, never a Class x Subject product. */
export function selectTeachingClassPairsV11(data: AppDataV11, input: { projectId: string; timetableId: string }) {
  const project = data.projects.find((p) => p.id === input.projectId)
  const units = new Map(data.teachingUnits.filter((u) => u.projectId === input.projectId).map((u) => [u.id, u]))
  const classes = new Map(data.classes.filter((c) => c.projectId === input.projectId && classInTimetable(data, c, input.timetableId))
    .map((schoolClass, order) => [schoolClass.id, { schoolClass, order }]))
  const subjects = new Map(data.subjects.filter((s) => s.projectId === input.projectId && s.timetableId === input.timetableId && !s.archivedAt)
    .map((subject, order) => [subject.id, { subject, order }]))
  const configured = new Set(data.teachingUnitSubjects.filter((r) => r.projectId === input.projectId)
    .map((r) => JSON.stringify([r.teachingUnitId, r.subjectId])))
  const pairs = new Map<string, { scope: TeachingScopeV11; schoolClass: AppDataV11['classes'][number]; subject: AppDataV11['subjects'][number] }>()
  if (!project?.term || !data.timetables.some((t) => t.id === input.timetableId && t.projectId === input.projectId)) return []
  const add = (source: { projectId: string | null; timetableId?: string | null; teachingUnitId: string | null; classId: string; subjectId: string }) => {
    if (source.projectId !== input.projectId || source.timetableId !== input.timetableId || !source.teachingUnitId) return
    const unit = units.get(source.teachingUnitId), schoolClass = classes.get(source.classId)?.schoolClass
    const subject = subjects.get(source.subjectId)?.subject
    if (!unit || !schoolClass || schoolClass.teachingUnitId !== unit.id || !subject
      || !subject.applicableSchoolLevels.includes(unit.schoolLevel)
      || !configured.has(JSON.stringify([unit.id, subject.id]))) return
    pairs.set(JSON.stringify([schoolClass.id, subject.id]), { schoolClass, subject,
      scope: { projectId: input.projectId, timetableId: input.timetableId,
        teachingUnitId: unit.id, classId: schoolClass.id, subjectId: subject.id } })
  }
  const lessons = data.recurringLessons.filter((l) => l.projectId === input.projectId && l.timetableId === input.timetableId)
  const occursOn = (lesson: AppDataV11['recurringLessons'][number], date: string) => {
    const unit = units.get(lesson.teachingUnitId), day = fromDateKey(date)
    return !!unit && date >= unit.startDate && date <= unit.endDate && date >= lesson.effectiveStart
      && date <= (lesson.effectiveEnd ?? unit.endDate) && day.getDay() === lesson.day
      && unit.periods.some((p) => p.id === lesson.periodId)
      && (lesson.weekPattern === 'every' || getTeachingUnitWeekPattern(day, unit) === lesson.weekPattern)
  }
  for (const lesson of lessons) {
    const unit = units.get(lesson.teachingUnitId)
    if (!unit) continue
    const start = fromDateKey(lesson.effectiveStart > unit.startDate ? lesson.effectiveStart : unit.startDate)
    const first = addDays(start, (lesson.day - start.getDay() + 7) % 7)
    // Two consecutive occurrences cover both A/B patterns; retain any version taught in the term.
    if (occursOn(lesson, toDateKey(first)) || occursOn(lesson, toDateKey(addDays(first, 7)))) add(lesson)
  }
  for (const lesson of data.oneOffLessons) {
    const unit = units.get(lesson.teachingUnitId)
    if (unit && lesson.date >= unit.startDate && lesson.date <= unit.endDate) add(lesson)
  }
  for (const override of data.overrides) {
    if (override.projectId !== input.projectId || override.timetableId !== input.timetableId
      || override.action !== 'replace' || !override.replacement) continue
    const sources = lessons.filter((l) => l.teachingUnitId === override.teachingUnitId
      && l.periodId === override.periodId && occursOn(l, override.date))
    if (override.originalLessonId ? sources.some((l) => l.id === override.originalLessonId) : sources.length === 1) {
      add({ ...override, ...override.replacement })
    }
  }
  // Explicit historical scopes stay readable after schedule edits; no histories are moved or rewritten.
  if (data.schemaVersion === 13) {
    for (const assignment of data.classOutlineAssignments.filter((a) => currentAssignmentV13(data, a))) add(assignment)
  } else for (const scope of [...data.classOutlineAssignments, ...data.teachingSessions, ...data.unitProgressStates,
    ...data.teachingTimeGroups, ...data.teachingProgress]) add(scope)
  return [...pairs.values()].sort((a, b) => subjects.get(a.subject.id)!.order - subjects.get(b.subject.id)!.order
    || classes.get(a.schoolClass.id)!.order - classes.get(b.schoolClass.id)!.order)
}

export function enabledTeachingSubjectsV11(data: AppDataV11, projectId: string, timetableId: string) {
  return data.subjects.filter((s) => s.projectId === projectId && s.timetableId === timetableId && !s.archivedAt
    && data.teachingUnitSubjects.some((r) => r.projectId === projectId && r.subjectId === s.id))
}
export function requireTeachingPairV11(data: AppDataV11, scope: TeachingScopeV11) {
  if (!selectTeachingClassPairsV11(data, scope).some((p) => p.scope.classId === scope.classId
    && p.scope.subjectId === scope.subjectId && p.scope.teachingUnitId === scope.teachingUnitId)) {
    throw new Error('請選擇此科目已有明確任教關係的班級。')
  }
}
