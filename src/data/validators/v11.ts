import { SUBJECT_HISTORY_VIEW, assignmentIntervalV13 } from '../subjectBindingsV13'
import { TEACHER_CLASS_VIEW } from '../classScopeV12'
import { sameOutlineAssignmentPeriodV11 } from '../outlineAssignmentsV11'
import type { AppDataV9 } from '../../types/v9'
import type { AppDataV11, ClassOutlineAssignmentV11, SessionUnitRefV11, TeachingScopeV11 } from '../../types/v11'
import { isCompatibleAppDataV9 } from './v9'

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const shape = (v: Record<string, unknown>, allowed: readonly string[]) => Object.keys(v).every((k) => allowed.includes(k))
const text = (v: unknown): v is string => typeof v === 'string'
const named = (v: unknown): v is string => text(v) && v.trim().length > 0
const uuid = (v: unknown): v is string => text(v) && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)
const iso = (v: unknown): v is string => text(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v
const date = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
const minute = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0
const positiveMinute = (v: unknown): v is number => minute(v) && v > 0
const scopeKeys = ['projectId', 'timetableId', 'teachingUnitId', 'classId', 'subjectId'] as const
const scope = (a: TeachingScopeV11, b: TeachingScopeV11) => scopeKeys.every((key) => a[key] === b[key])
const refKey = (ref: { kind: string; lessonId: string; occurrenceDate: string; overrideId?: string }) =>
  JSON.stringify([ref.kind, ref.lessonId, ref.occurrenceDate, ref.overrideId ?? null])
const unitKey = (ref: SessionUnitRefV11) => JSON.stringify([ref.assignmentId, ref.unitId])
const exact = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function projectV11ToV9(data: AppDataV11): AppDataV9 {
  const { unitProgressStates: _s, teachingSessions: _t, courseOutlines: _o,
    outlineRevisions: _r, classOutlineAssignments: _a, teachingTimeGroups: _g, outlineSubjectBindings: _b, ...base } = data
  void _s; void _t; void _o; void _r; void _a; void _g; void _b
  return { ...base, schemaVersion: 9, ...([12, 13].includes(data.schemaVersion) ? { [TEACHER_CLASS_VIEW]: true as const } : {}), ...(data.schemaVersion === 13 ? { [SUBJECT_HISTORY_VIEW]: true as const } : {}) }
}

function validScope(data: AppDataV11, row: TeachingScopeV11): boolean {
  const unit = data.teachingUnits.find((x) => x.id === row.teachingUnitId && x.projectId === row.projectId)
  const subject = data.subjects.find((x) => x.id === row.subjectId && x.projectId === row.projectId
    && x.timetableId === row.timetableId)
  return !!(data.projects.find((x) => x.id === row.projectId)?.term
    && data.timetables.some((x) => x.id === row.timetableId && x.projectId === row.projectId)
    && unit && subject && subject.applicableSchoolLevels.includes(unit.schoolLevel)
    && data.classes.some((x) => x.id === row.classId && x.projectId === row.projectId
      && x.teachingUnitId === row.teachingUnitId)
    && data.teachingUnitSubjects.some((x) => x.projectId === row.projectId
      && x.teachingUnitId === row.teachingUnitId && x.subjectId === row.subjectId))
}

function validLesson(data: AppDataV11, row: TeachingScopeV11, value: unknown): boolean {
  if (!record(value) || !shape(value, ['kind', 'lessonId', 'occurrenceDate', 'overrideId'])
    || !named(value.lessonId) || !date(value.occurrenceDate)
    || value.overrideId !== undefined && !named(value.overrideId)) return false
  const unit = data.teachingUnits.find((x) => x.id === row.teachingUnitId)
  if (!unit || value.occurrenceDate < unit.startDate || value.occurrenceDate > unit.endDate) return false
  if (value.kind === 'recurring') {
    const lesson = data.recurringLessons.find((x) => x.id === value.lessonId)
    const override = value.overrideId === undefined ? undefined : data.overrides.find((x) =>
      x.id === value.overrideId && x.projectId === row.projectId && x.timetableId === row.timetableId
      && x.teachingUnitId === row.teachingUnitId && x.date === value.occurrenceDate
      && x.originalLessonId === value.lessonId)
    return !!lesson && (value.overrideId === undefined || !!override)
      && scopeKeys.every((key) => (override?.action === 'replace' && (key === 'classId' || key === 'subjectId')
        ? override.replacement?.[key] : lesson[key]) === row[key])
      && lesson.effectiveStart <= value.occurrenceDate
      && (!lesson.effectiveEnd || value.occurrenceDate <= lesson.effectiveEnd)
      && (value.overrideId === undefined || data.overrides.some((x) => x.id === value.overrideId))
  }
  if (value.kind === 'one-off') {
    const lesson = data.oneOffLessons.find((x) => x.id === value.lessonId)
    return !!lesson && scopeKeys.every((key) => lesson[key] === row[key])
      && lesson.date === value.occurrenceDate && value.overrideId === undefined
  }
  return false
}

function validRevision(value: unknown, ids: Set<string>, outlineId: string): boolean {
  if (!record(value) || !shape(value, ['id', 'outlineId', 'createdAt', 'chapters'])
    || !uuid(value.id) || ids.has(value.id) || value.outlineId !== outlineId
    || !iso(value.createdAt) || !Array.isArray(value.chapters)) return false
  ids.add(value.id)
  const validItems = (items: unknown[], chapter: boolean): boolean => items.every((item, index) => {
    if (!record(item) || !shape(item, chapter
      ? ['id', 'name', 'note', 'plannedLessons', 'order', 'units']
      : ['id', 'name', 'note', 'plannedLessons', 'order'])
      || !uuid(item.id) || ids.has(item.id) || !named(item.name) || !text(item.note)
      || item.order !== index || item.plannedLessons !== undefined
        && (typeof item.plannedLessons !== 'number' || !Number.isFinite(item.plannedLessons)
          || item.plannedLessons < 0)) return false
    ids.add(item.id)
    return !chapter || Array.isArray(item.units) && validItems(item.units, false)
  })
  return validItems(value.chapters, true)
}

function validAssignment(data: AppDataV11, row: ClassOutlineAssignmentV11): boolean {
  const outline = data.courseOutlines.find((x) => x.id === row.outlineId)
  const rev = data.outlineRevisions.find((x) => x.id === row.revisionId && x.outlineId === row.outlineId)
  const unit = data.teachingUnits.find((x) => x.id === row.teachingUnitId)
  return validScope(data, row) && !!outline && !!rev && !!unit
    && outline.projectId === row.projectId && outline.timetableId === row.timetableId
    && (data.schemaVersion === 13 ? data.outlineSubjectBindings!.some((b) => b.id === row.subjectBindingId && b.outlineId === row.outlineId && b.subjectId === row.subjectId) : outline.subjectId === row.subjectId) && date(row.effectiveStart)
    && (!row.effectiveEnd || date(row.effectiveEnd) && row.effectiveEnd >= row.effectiveStart)
    && row.effectiveStart >= unit.startDate && (row.effectiveEnd ?? unit.endDate) <= unit.endDate
    && iso(row.createdAt)
}

function validUnitRef(data: AppDataV11, row: TeachingScopeV11, ref: unknown): ref is SessionUnitRefV11 {
  if (!record(ref) || !named(ref.assignmentId) || !named(ref.unitId)) return false
  const assignment = data.classOutlineAssignments.find((x) => x.id === ref.assignmentId)
  if (!assignment || !scope(assignment, row)) return false
  return !!data.outlineRevisions.find((x) => x.id === assignment.revisionId)?.chapters
    .some((chapter) => chapter.units.some((unit) => unit.id === ref.unitId))
}

/** Strict V11 validation; legacy V9 collections are checked by their established validator. */
export function isCompatibleTeachingData(value: unknown): value is AppDataV11 {
  try {
    if (!record(value) || (![11, 12, 13].includes(value.schemaVersion as number)) || !Array.isArray(value.courseOutlines)
      || !Array.isArray(value.outlineRevisions) || !Array.isArray(value.classOutlineAssignments)
      || !Array.isArray(value.unitProgressStates) || !Array.isArray(value.teachingSessions)
      || !Array.isArray(value.teachingTimeGroups)) return false
    const data = value as unknown as AppDataV11
    if (data.schemaVersion !== 13 && (data.outlineSubjectBindings !== undefined || data.subjects.some((s) => s.archivedAt !== undefined))) return false
    if (!isCompatibleAppDataV9(projectV11ToV9(data))) return false
    if (data.schemaVersion === 12 || data.schemaVersion === 13) {
      if (data.classes.some((c) => !named(c.timetableId) || !data.timetables.some((t) => t.id === c.timetableId && t.projectId === c.projectId))) return false
      const classes = new Map(data.classes.map((c) => [c.id, c]))
      const rows = [...data.recurringLessons, ...data.oneOffLessons, ...data.teachingProgress,
        ...data.classOutlineAssignments, ...data.unitProgressStates, ...data.teachingSessions, ...data.teachingTimeGroups]
      if (rows.some((r) => classes.get(r.classId)?.timetableId !== r.timetableId)
        || data.overrides.some((r) => r.replacement && classes.get(r.replacement.classId)?.timetableId !== r.timetableId)) return false
    }
    const ids = new Set([...data.projects, ...data.timetables, ...data.schools, ...data.teachingUnits,
      ...data.subjects, ...data.teachingUnitSubjects, ...data.classes, ...data.recurringLessons,
      ...data.oneOffLessons, ...data.overrides, ...data.events, ...data.teachingProgress,
      ...data.migrationWarnings].map((x) => x.id))
    data.recurringLessons.forEach((x) => ids.add(x.seriesId))
    for (const outline of data.courseOutlines) {
      if (!record(outline) || !shape(outline, ['id', 'name', 'projectId', 'timetableId', 'subjectId', 'currentRevisionId', 'createdAt', ...(data.schemaVersion === 13 ? ['currentSubjectBindingId'] : [])])
        || 'name' in outline && !named(outline.name)
        || !uuid(outline.id) || ids.has(outline.id) || !iso(outline.createdAt)
        || !data.subjects.some((x) => x.id === outline.subjectId && x.projectId === outline.projectId
          && x.timetableId === outline.timetableId)) return false
      ids.add(outline.id)
    }
    // Chapter/unit IDs remain stable across revisions of the same outline. A revision may repeat them.
    const nodeOwners = new Map<string, string>()
    for (const revision of data.outlineRevisions) {
      const outline = data.courseOutlines.find((x) => x.id === revision.outlineId)
      if (!outline) return false
      const localIds = new Set(ids)
      if (!validRevision(revision, localIds, outline.id)) return false
      ids.add(revision.id)
      for (const chapter of revision.chapters) {
        for (const node of [chapter, ...chapter.units]) {
          const owner = nodeOwners.get(node.id)
          if (owner && owner !== outline.id || ids.has(node.id)) return false
          nodeOwners.set(node.id, outline.id)
        }
      }
    }
    for (const id of nodeOwners.keys()) ids.add(id)
    if (data.courseOutlines.some((x) => !data.outlineRevisions.some((r) => r.id === x.currentRevisionId && r.outlineId === x.id))) return false
    if (data.schemaVersion === 13) {
      if (!Array.isArray(data.outlineSubjectBindings)) return false
      const chains = new Map<string, typeof data.outlineSubjectBindings>()
      for (const binding of data.outlineSubjectBindings) {
        if (!record(binding) || !shape(binding, ['id', 'outlineId', 'subjectId', 'previousBindingId', 'effectiveFrom', 'createdAt'])
          || !uuid(binding.id) || ids.has(binding.id) || !iso(binding.createdAt)) return false
        const outline = data.courseOutlines.find((o) => o.id === binding.outlineId)
        if (!outline || binding.subjectId !== null && !data.subjects.some((s) => s.id === binding.subjectId && s.projectId === outline.projectId && s.timetableId === outline.timetableId)) return false
        const previous = chains.get(outline.id)?.at(-1)
        if (!previous ? binding.previousBindingId !== null || binding.effectiveFrom !== null || binding.subjectId !== outline.subjectId
          : binding.previousBindingId !== previous.id || !date(binding.effectiveFrom) || previous.effectiveFrom !== null && binding.effectiveFrom < previous.effectiveFrom || binding.createdAt < previous.createdAt) return false
        chains.set(outline.id, [...(chains.get(outline.id) ?? []), binding]); ids.add(binding.id)
      }
      if (data.courseOutlines.some((o) => { const last = chains.get(o.id)?.at(-1); return !last || last.id !== o.currentSubjectBindingId
        || last.subjectId !== null && !!data.subjects.find((s) => s.id === last.subjectId)?.archivedAt })) return false
    }
    for (const assignment of data.classOutlineAssignments) {
      if (!record(assignment) || !shape(assignment, ['id', ...scopeKeys, 'outlineId', 'revisionId', 'effectiveStart', 'effectiveEnd', 'createdAt', ...(data.schemaVersion === 13 ? ['subjectBindingId'] : [])])
        || !uuid(assignment.id) || ids.has(assignment.id) || !validAssignment(data, assignment)) return false
      ids.add(assignment.id)
    }
    for (const [index, a] of data.classOutlineAssignments.entries()) {
      const left = assignmentIntervalV13(data, a)
      if (data.classOutlineAssignments.slice(index + 1).some((b) => {
        const right = assignmentIntervalV13(data, b)
        return scope(a, b) && left.start <= left.end && right.start <= right.end && left.start <= right.end && right.start <= left.end
          && (!sameOutlineAssignmentPeriodV11(a, b) || a.revisionId === b.revisionId)
      })) return false
    }
    const stateKeys = new Set<string>()
    for (const state of data.unitProgressStates) {
      if (!record(state) || !shape(state, state.kind === 'legacy-text'
        ? ['kind', 'id', ...scopeKeys, 'chapter', 'unit', 'status', 'createdAt', 'updatedAt']
        : ['kind', 'id', ...scopeKeys, 'assignmentId', 'unitId', 'status', 'createdAt', 'updatedAt'])
        || !uuid(state.id) || ids.has(state.id) || !validScope(data, state)
        || !['not-started', 'in-progress', 'completed'].includes(state.status)
        || !iso(state.createdAt) || !iso(state.updatedAt) || state.createdAt > state.updatedAt) return false
      let key: string
      if (state.kind === 'legacy-text') {
        if (!named(state.chapter) || !named(state.unit)) return false
        key = JSON.stringify([...scopeKeys.map((k) => state[k]), state.chapter, state.unit])
      } else if (state.kind === 'outline-unit' && validUnitRef(data, state, state)) {
        key = JSON.stringify([state.assignmentId, state.unitId])
      } else return false
      if (stateKeys.has(key)) return false
      stateKeys.add(key); ids.add(state.id)
    }
    const groupAssociations = new Set<string>()
    for (const group of data.teachingTimeGroups) {
      if (!record(group) || !shape(group, ['id', ...scopeKeys, 'association', 'sourceLesson', 'snapshot',
        'standardMinutes', 'standardSource', 'allocationMode', 'unitMinutes', 'allocationHistory', 'timeHistory', 'createdAt', 'updatedAt', 'retiredAt'])
        || !uuid(group.id) || ids.has(group.id) || !validScope(data, group)
        || !iso(group.createdAt) || !iso(group.updatedAt) || group.createdAt > group.updatedAt
        || group.retiredAt !== undefined && (!iso(group.retiredAt) || group.retiredAt < group.updatedAt)
        || !record(group.association) || !record(group.snapshot)
        || group.sourceLesson !== null && !validLesson(data, group, group.sourceLesson)
        || !['auto', 'manual', 'legacy-unverified'].includes(group.allocationMode)
        || !['configuration', 'teacher', 'legacy-unknown'].includes(group.standardSource)
        || !Array.isArray(group.unitMinutes) || !Array.isArray(group.allocationHistory)
        || !Array.isArray(group.timeHistory)) return false
      const association = group.association.kind === 'lesson'
        ? validLesson(data, group, group.association.lesson) && shape(group.association, ['kind', 'lesson'])
          ? JSON.stringify([...scopeKeys.map((k) => group[k]), refKey(group.association.lesson)]) : null
        : group.association.kind === 'unlinked' && shape(group.association, ['kind', 'sessionId'])
          && named(group.association.sessionId) ? JSON.stringify(['unlinked', group.association.sessionId]) : null
      if (!association || !group.retiredAt && groupAssociations.has(association)) return false
      if (!group.retiredAt) groupAssociations.add(association)
      const snap = group.snapshot
      let duration: number | null = null
      if (snap.kind === 'scheduled') {
        if (!shape(snap, ['kind', 'startTime', 'endTime', 'timezone', 'durationMinutes', 'capturedAt'])
          || !/^([01]\d|2[0-3]):[0-5]\d$/.test(snap.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(snap.endTime)
          || snap.timezone !== 'Asia/Taipei' || !positiveMinute(snap.durationMinutes) || !iso(snap.capturedAt)
          || (Number(snap.endTime.slice(0, 2)) * 60 + Number(snap.endTime.slice(3)))
            - (Number(snap.startTime.slice(0, 2)) * 60 + Number(snap.startTime.slice(3))) !== snap.durationMinutes) return false
        duration = snap.durationMinutes
      } else if (snap.kind === 'unlinked-minutes') {
        if (!shape(snap, ['kind', 'durationMinutes']) || !positiveMinute(snap.durationMinutes)) return false
        duration = snap.durationMinutes
      } else if (!['none', 'legacy-unknown'].includes(snap.kind) || !shape(snap, ['kind'])) return false
      if (duration === null ? group.standardMinutes !== null || group.standardSource !== 'legacy-unknown'
        : !positiveMinute(group.standardMinutes) || group.standardSource === 'legacy-unknown') return false
      if (duration === null && group.allocationMode === 'manual') return false
      const units = new Set<string>()
      let total = 0
      for (const item of group.unitMinutes) {
        if (!record(item) || !shape(item, ['assignmentId', 'unitId', 'minutes'])
          || !validUnitRef(data, group, item) || !minute(item.minutes)
          || units.has(unitKey(item))) return false
        units.add(unitKey(item)); total += item.minutes
      }
      if (duration === null ? total !== 0 : total > duration) return false
      if (group.allocationMode === 'legacy-unverified' && snap.kind !== 'legacy-unknown') return false
      for (const [index, entry] of group.allocationHistory.entries()) {
        if (!record(entry) || !shape(entry, ['at', 'action', 'previous', 'next']) || !iso(entry.at)
          || entry.at > group.updatedAt
          || !['create', 'auto', 'manual', 'orphan', 'restore', 'time-correction'].includes(entry.action)
          || !Array.isArray(entry.previous) || !Array.isArray(entry.next)) return false
        if (index > 0 && (entry.at < group.allocationHistory[index - 1].at
          || JSON.stringify(entry.previous) !== JSON.stringify(group.allocationHistory[index - 1].next))) return false
        if ([...entry.previous, ...entry.next].some((item) => !record(item)
          || !shape(item, ['assignmentId', 'unitId', 'minutes']) || !validUnitRef(data, group, item)
          || !minute(item.minutes))) return false
      }
      if (group.allocationHistory.length
        && JSON.stringify(group.allocationHistory.at(-1)?.next) !== JSON.stringify(group.unitMinutes)) return false
      for (const entry of group.timeHistory) {
        if (!record(entry) || !shape(entry, ['at', 'previousSnapshot', 'previousStandardMinutes',
          'nextSnapshot', 'nextStandardMinutes']) || !iso(entry.at) || entry.at > group.updatedAt
          || !record(entry.previousSnapshot) || !record(entry.nextSnapshot)
          || entry.previousStandardMinutes !== null && !positiveMinute(entry.previousStandardMinutes)
          || entry.nextStandardMinutes !== null && !positiveMinute(entry.nextStandardMinutes)) return false
      }
      if (group.timeHistory.length) {
        const last = group.timeHistory.at(-1)!
        if (JSON.stringify(last.nextSnapshot) !== JSON.stringify(group.snapshot)
          || last.nextStandardMinutes !== group.standardMinutes) return false
        for (let i = 1; i < group.timeHistory.length; i++) {
          if (JSON.stringify(group.timeHistory[i].previousSnapshot)
            !== JSON.stringify(group.timeHistory[i - 1].nextSnapshot)
            || group.timeHistory[i].previousStandardMinutes
              !== group.timeHistory[i - 1].nextStandardMinutes) return false
        }
      }
      ids.add(group.id)
    }
    for (const session of data.teachingSessions) {
      if (!record(session) || !shape(session, ['id', ...scopeKeys, 'date', 'lesson', 'originalLesson',
        'timeGroupId', 'unitRefs', 'legacyText', 'content', 'note', 'nextPlan', 'status',
        'createdAt', 'updatedAt', 'history', 'audit'])
        || !uuid(session.id) || ids.has(session.id) || !validScope(data, session)
        || !date(session.date) || !text(session.content) || !text(session.note)
        || session.nextPlan !== null && !text(session.nextPlan)
        || !['active', 'cancelled'].includes(session.status)
        || !iso(session.createdAt) || !iso(session.updatedAt) || session.createdAt > session.updatedAt
        || !Array.isArray(session.unitRefs) || !Array.isArray(session.history) || !Array.isArray(session.audit)
        || session.lesson !== null && !validLesson(data, session, session.lesson)
        || session.originalLesson !== null && !validLesson(data, session, session.originalLesson)
        || !data.teachingTimeGroups.some((g) => g.id === session.timeGroupId && scope(g, session))) return false
      const unit = data.teachingUnits.find((x) => x.id === session.teachingUnitId)!
      if (session.date < unit.startDate || session.date > unit.endDate) return false
      const group = data.teachingTimeGroups.find((g) => g.id === session.timeGroupId)!
      if (group.retiredAt) return false
      if (group.association.kind === 'lesson'
        ? session.lesson === null || refKey(group.association.lesson) !== refKey(session.lesson)
        : session.lesson !== null || group.association.sessionId !== session.id) return false
      if (session.legacyText !== undefined && (!record(session.legacyText)
        || !shape(session.legacyText, ['chapter', 'unit']) || !text(session.legacyText.chapter)
        || !text(session.legacyText.unit))) return false
      if (!session.unitRefs.length && !named(session.content)
        && !named(session.legacyText?.chapter) && !named(session.legacyText?.unit)) return false
      const refs = new Set<string>()
      for (const ref of session.unitRefs) {
        if (!record(ref) || !shape(ref, ['assignmentId', 'unitId'])
          || !validUnitRef(data, session, ref) || refs.has(unitKey(ref))) return false
        refs.add(unitKey(ref))
      }
      let historyAt = session.createdAt
      for (const h of session.history) {
        if (!record(h) || !shape(h, ['at', 'action', 'previousLesson', 'nextLesson']) || !iso(h.at)
          || h.at <= historyAt || h.at > session.updatedAt
          || !['edit', 'cancel', 'restore', 'relink'].includes(h.action)
          || h.previousLesson !== undefined && !validLesson(data, session, h.previousLesson)
          || h.nextLesson !== undefined && !validLesson(data, session, h.nextLesson)
          || (h.action === 'relink' ? !h.previousLesson || !h.nextLesson
            : h.previousLesson !== undefined || h.nextLesson !== undefined)) return false
        historyAt = h.at
      }
      if (session.audit.some((a) => !record(a) || !shape(a, ['at', 'action', 'previousRaw', 'detail']) || !iso(a.at)
        || !['create', 'edit', 'cancel', 'restore', 'relink', 'time-correction', 'delete'].includes(a.action)
        || a.previousRaw !== null && !text(a.previousRaw) || !text(a.detail))) return false
      for (let i = 0; i < session.audit.length; i++) {
        const audit = session.audit[i]
        if (audit.at < session.createdAt || audit.at > session.updatedAt
          || i > 0 && audit.at <= session.audit[i - 1].at) return false
      }
      ids.add(session.id)
    }
    if (data.teachingTimeGroups.some((g) => !g.retiredAt
      && !data.teachingSessions.some((s) => s.timeGroupId === g.id))) return false
    return true
  } catch { return false }
}

/** General updates may not alter old V9 entities or erase historical V11 rows. */
export function isCompatibleAppDataV11(value: unknown): value is AppDataV11 {
  return record(value) && value.schemaVersion === 11 && isCompatibleTeachingData(value)
}

export function isSafeAppDataV11Update(current: AppDataV11, next: AppDataV11): boolean {
  if (current.schemaVersion !== next.schemaVersion || !isCompatibleTeachingData(current) || !isCompatibleTeachingData(next)
    || !exact(projectV11ToV9(current), projectV11ToV9(next))) return false
  const oldRevision = new Map(current.outlineRevisions.map((x) => [x.id, x]))
  if (next.outlineRevisions.some((x) => oldRevision.has(x.id) && !exact(oldRevision.get(x.id), x))) return false
  const oldOutline = new Map(current.courseOutlines.map((x) => [x.id, x]))
  if (next.courseOutlines.some((x) => {
    const old = oldOutline.get(x.id)
    return old && (old.name !== undefined && x.name === undefined
      || !exact([old.id, old.projectId, old.timetableId, old.subjectId, old.createdAt],
      [x.id, x.projectId, x.timetableId, x.subjectId, x.createdAt])
      || old.currentRevisionId !== x.currentRevisionId
        && current.outlineRevisions.some((r) => r.id === x.currentRevisionId))
  })) return false
  const oldAssignments = new Map(current.classOutlineAssignments.map((x) => [x.id, x]))
  if (next.classOutlineAssignments.some((x) => {
    const old = oldAssignments.get(x.id)
    if (!old) return false
    const { effectiveEnd: _oldEnd, ...oldFixed } = old
    const { effectiveEnd: _newEnd, ...newFixed } = x
    void _oldEnd; void _newEnd
    return !exact(oldFixed, newFixed) || old.effectiveEnd !== undefined && old.effectiveEnd !== x.effectiveEnd
      || old.effectiveEnd === undefined && x.effectiveEnd !== undefined
        && !next.classOutlineAssignments.some((a) => a.id !== x.id
          && a.projectId === x.projectId && a.timetableId === x.timetableId
          && a.classId === x.classId && a.subjectId === x.subjectId
          && a.effectiveStart > x.effectiveEnd!)
  })) return false
  const oldStates = new Map(current.unitProgressStates.map((x) => [x.id, x]))
  if (next.unitProgressStates.some((x) => {
    const old = oldStates.get(x.id)
    if (!old) return false
    const { status: _a, updatedAt: _b, ...oldFixed } = old
    const { status: _c, updatedAt: _d, ...newFixed } = x
    void _a; void _b; void _c; void _d
    return !exact(oldFixed, newFixed) || x.updatedAt < old.updatedAt
  })) return false
  const oldSessions = new Map(current.teachingSessions.map((x) => [x.id, x]))
  if (next.teachingSessions.some((x) => {
    const old = oldSessions.get(x.id)
    if (!old) return false
    return !exact([old.id, ...scopeKeys.map((k) => old[k]), old.date, old.originalLesson,
      old.createdAt, old.history],
    [x.id, ...scopeKeys.map((k) => x[k]), x.date, x.originalLesson, x.createdAt, x.history])
      || !exact(old.audit, x.audit.slice(0, old.audit.length))
      || !exact(old, x) && x.audit.length === old.audit.length
      || x.updatedAt < old.updatedAt
  })) return false
  const oldGroups = new Map(current.teachingTimeGroups.map((x) => [x.id, x]))
  if (next.teachingTimeGroups.some((x) => {
    const old = oldGroups.get(x.id)
    if (!old) return false
    return !exact([old.id, ...scopeKeys.map((k) => old[k]), old.sourceLesson, old.createdAt],
      [x.id, ...scopeKeys.map((k) => x[k]), x.sourceLesson, x.createdAt])
      || !exact(old.allocationHistory, x.allocationHistory.slice(0, old.allocationHistory.length))
      || !exact(old.timeHistory, x.timeHistory.slice(0, old.timeHistory.length))
      || x.allocationHistory.length > old.allocationHistory.length
        && !exact(x.allocationHistory[old.allocationHistory.length].previous, old.unitMinutes)
      || x.timeHistory.length > old.timeHistory.length
        && (!exact(x.timeHistory[old.timeHistory.length].previousSnapshot, old.snapshot)
          || x.timeHistory[old.timeHistory.length].previousStandardMinutes !== old.standardMinutes)
      || x.updatedAt < old.updatedAt
      || !exact(old.snapshot, x.snapshot) && x.timeHistory.length === old.timeHistory.length
      || old.retiredAt !== undefined && old.retiredAt !== x.retiredAt
  })) return false
  for (const key of ['courseOutlines', 'outlineRevisions', 'classOutlineAssignments',
    'unitProgressStates', 'teachingSessions', 'teachingTimeGroups'] as const) {
    if (next[key].some((row) => {
      const old = current[key].find((entry) => entry.id === row.id)
      const projectId = 'projectId' in row ? row.projectId
        : next.courseOutlines.find((o) => o.id === row.outlineId)?.projectId
      return !!next.projects.find((p) => p.id === projectId)?.archivedAt
        && (!old || !exact(old, row))
    })) return false
  }
  for (const key of ['courseOutlines', 'outlineRevisions', 'classOutlineAssignments',
    'unitProgressStates', 'teachingSessions', 'teachingTimeGroups'] as const) {
    const nextIds = new Set(next[key].map((x) => x.id))
    if (current[key].some((x) => !nextIds.has(x.id))) return false
  }
  return true
}
