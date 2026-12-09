import type { AppDataV9 } from '../../types/v9'
import type { AppDataV10, TeachingSessionLessonRefV10 } from '../../types/v10'
import { isCompatibleAppDataV9, isSafeAppDataV9Update } from './v9'
import { sameLessonRef, teachingCandidates } from '../teachingRelationsV10'

const obj = (value: unknown): value is Record<string, unknown> => value !== null
  && typeof value === 'object' && !Array.isArray(value)
const keys = (value: Record<string, unknown>, allowed: readonly string[]) =>
  Object.keys(value).every((key) => allowed.includes(key))
const named = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const date = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}
const instant = (value: unknown): value is string => typeof value === 'string'
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value
const uuid = (value: unknown): value is string => typeof value === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
const scopeKeys = ['projectId', 'timetableId', 'teachingUnitId', 'classId', 'subjectId'] as const
const stateKeys = ['id', ...scopeKeys, 'chapter', 'unit', 'status', 'createdAt', 'updatedAt']
const sessionKeys = ['id', ...scopeKeys, 'date', 'lesson', 'originalLesson', 'chapter', 'unit',
  'content', 'note', 'status', 'createdAt', 'updatedAt', 'history']
const lessonKeys = ['kind', 'lessonId', 'occurrenceDate', 'overrideId']
const historyKeys = ['at', 'action', 'previousLesson', 'nextLesson']

function owned(data: AppDataV10, row: Record<string, unknown>) {
  const project = data.projects.find((item) => item.id === row.projectId)
  const table = data.timetables.find((item) => item.id === row.timetableId && item.projectId === row.projectId)
  const unit = data.teachingUnits.find((item) => item.id === row.teachingUnitId && item.projectId === row.projectId)
  const schoolClass = data.classes.find((item) => item.id === row.classId && item.projectId === row.projectId
    && item.teachingUnitId === row.teachingUnitId)
  const subject = data.subjects.find((item) => item.id === row.subjectId && item.projectId === row.projectId
    && item.timetableId === row.timetableId)
  return Boolean(project?.term && table && unit && schoolClass && subject
    && data.teachingUnitSubjects.some((item) => item.projectId === row.projectId
      && item.teachingUnitId === row.teachingUnitId && item.subjectId === row.subjectId))
}

function lessonRef(data: AppDataV10, row: Record<string, unknown>, value: unknown): value is TeachingSessionLessonRefV10 {
  if (!obj(value) || !keys(value, lessonKeys) || !date(value.occurrenceDate)
    || !named(value.lessonId) || (value.overrideId !== undefined && !named(value.overrideId))) return false
  const unit = data.teachingUnits.find((item) => item.id === row.teachingUnitId)
  if (!unit || value.occurrenceDate < unit.startDate || value.occurrenceDate > unit.endDate) return false
  const override = value.overrideId === undefined ? undefined : data.overrides.find((item) =>
    item.id === value.overrideId && item.projectId === row.projectId && item.timetableId === row.timetableId
    && item.teachingUnitId === row.teachingUnitId && item.date === value.occurrenceDate
    && item.originalLessonId === value.lessonId)
  if (value.overrideId !== undefined && !override) return false
  if (value.kind === 'recurring') {
    const match = data.recurringLessons.find((item) => item.id === value.lessonId)
    if (!match || !scopeKeys.every((key) => (override?.action === 'replace' && (key === 'classId' || key === 'subjectId')
      ? override.replacement?.[key] : match[key]) === row[key])
      || value.occurrenceDate < match.effectiveStart
      || (match.effectiveEnd && value.occurrenceDate > match.effectiveEnd)) return false
  } else if (value.kind === 'one-off') {
    const match = data.oneOffLessons.find((item) => item.id === value.lessonId)
    if (!match || !scopeKeys.every((key) => match[key] === row[key])
      || match.date !== value.occurrenceDate || value.overrideId !== undefined) return false
  } else return false
  return true
}

export function isCompatibleAppDataV10(value: unknown): value is AppDataV10 {
  try {
    if (!obj(value) || value.schemaVersion !== 10 || !Array.isArray(value.unitProgressStates)
      || !Array.isArray(value.teachingSessions)) return false
    const data = value as unknown as AppDataV10
    const { unitProgressStates: _states, teachingSessions: _sessions, ...legacy } = data
    void _states; void _sessions
    if (!isCompatibleAppDataV9({ ...legacy, schemaVersion: 9 } as AppDataV9)) return false
    const ids = new Set([...data.projects, ...data.timetables, ...data.schools, ...data.teachingUnits,
      ...data.subjects, ...data.teachingUnitSubjects, ...data.classes, ...data.recurringLessons,
      ...data.oneOffLessons, ...data.events, ...data.overrides, ...data.teachingProgress,
      ...data.migrationWarnings].map((item) => item.id))
    data.recurringLessons.forEach((item) => ids.add(item.seriesId))
    const stateScopes = new Set<string>()
    for (const state of data.unitProgressStates) {
      if (!obj(state) || !keys(state, stateKeys) || !uuid(state.id) || ids.has(state.id)
        || !owned(data, state) || !named(state.chapter) || !named(state.unit)
        || typeof state.status !== 'string' || !['not-started', 'in-progress', 'completed'].includes(state.status)
        || !instant(state.createdAt) || !instant(state.updatedAt) || state.createdAt > state.updatedAt) return false
      const scope = JSON.stringify([...scopeKeys.map((key) => state[key]), state.chapter, state.unit])
      if (stateScopes.has(scope)) return false
      stateScopes.add(scope); ids.add(state.id)
    }
    const sessionInstances = new Set<string>()
    for (const session of data.teachingSessions) {
      if (!obj(session) || !keys(session, sessionKeys) || !uuid(session.id) || ids.has(session.id)
        || !owned(data, session) || !date(session.date) || !lessonRef(data, session, session.lesson)
        || !lessonRef(data, session, session.originalLesson)
        || typeof session.chapter !== 'string' || typeof session.unit !== 'string'
        || !named(session.content) || typeof session.note !== 'string'
        || typeof session.status !== 'string' || !['active', 'cancelled'].includes(session.status)
        || !instant(session.createdAt) || !instant(session.updatedAt)
        || session.createdAt > session.updatedAt || !Array.isArray(session.history)) return false
      const unit = data.teachingUnits.find((item) => item.id === session.teachingUnitId)!
      if (session.date < unit.startDate || session.date > unit.endDate) return false
      const instance = JSON.stringify([session.projectId, session.timetableId, session.lesson.kind,
        session.lesson.lessonId, session.lesson.occurrenceDate, session.lesson.overrideId ?? null])
      if (sessionInstances.has(instance)) return false
      sessionInstances.add(instance)
      let previousAt = session.createdAt
      for (const entry of session.history) {
        if (!obj(entry) || !keys(entry, historyKeys) || !instant(entry.at)
          || typeof entry.action !== 'string' || !['edit', 'cancel', 'restore', 'relink'].includes(entry.action)
          || entry.at <= previousAt || entry.at > session.updatedAt
          || (entry.previousLesson !== undefined && !lessonRef(data, session, entry.previousLesson))
          || (entry.nextLesson !== undefined && !lessonRef(data, session, entry.nextLesson))) return false
        if (entry.action === 'relink' ? !entry.previousLesson || !entry.nextLesson
          : entry.previousLesson !== undefined || entry.nextLesson !== undefined) return false
        previousAt = entry.at
      }
      ids.add(session.id)
    }
    return true
  } catch { return false }
}

const legacyV9 = (data: AppDataV10): AppDataV9 => {
  const { unitProgressStates: _states, teachingSessions: _sessions, ...rest } = data
  void _states; void _sessions
  return { ...rest, schemaVersion: 9 }
}

/** Ordinary writes cannot erase a V10 row or its historical evidence. */
export function isSafeAppDataV10Update(current: AppDataV10, next: AppDataV10): boolean {
  if (!isCompatibleAppDataV10(current) || !isCompatibleAppDataV10(next)
    || !isSafeAppDataV9Update(legacyV9(current), legacyV9(next))) return false
  const oldStates = new Map(current.unitProgressStates.map((item) => [item.id, item]))
  for (const state of next.unitProgressStates) {
    const previous = oldStates.get(state.id)
    if (!previous) {
      if (state.createdAt !== state.updatedAt
        || next.projects.find((item) => item.id === state.projectId)?.archivedAt) return false
      continue
    }
    if (JSON.stringify(previous) === JSON.stringify(state)) continue
    if (current.projects.find((item) => item.id === state.projectId)?.archivedAt
      || next.projects.find((item) => item.id === state.projectId)?.archivedAt) return false
    if (JSON.stringify([previous.projectId, previous.timetableId, previous.teachingUnitId,
      previous.classId, previous.subjectId, previous.chapter, previous.unit, previous.createdAt])
      !== JSON.stringify([state.projectId, state.timetableId, state.teachingUnitId,
        state.classId, state.subjectId, state.chapter, state.unit, state.createdAt])) return false
    if (previous.status === state.status ? previous.updatedAt !== state.updatedAt
      : previous.updatedAt >= state.updatedAt) return false
  }
  if (current.unitProgressStates.some((item) => !next.unitProgressStates.some((row) => row.id === item.id))) return false
  const oldSessions = new Map(current.teachingSessions.map((item) => [item.id, item]))
  for (const session of next.teachingSessions) {
    const previous = oldSessions.get(session.id)
    if (!previous) {
      if (session.status !== 'active' || session.history.length !== 0
        || session.createdAt !== session.updatedAt
        || !sameLessonRef(session.lesson, session.originalLesson)
        || !teachingCandidates(next, session, session.date).some((item) => sameLessonRef(item.lesson, session.lesson))
        || next.projects.find((item) => item.id === session.projectId)?.archivedAt) return false
      continue
    }
    if (JSON.stringify(previous) === JSON.stringify(session)) continue
    if (current.projects.find((item) => item.id === session.projectId)?.archivedAt
      || next.projects.find((item) => item.id === session.projectId)?.archivedAt) return false
    if (JSON.stringify([previous.projectId, previous.timetableId, previous.teachingUnitId,
      previous.classId, previous.subjectId, previous.originalLesson, previous.createdAt])
      !== JSON.stringify([session.projectId, session.timetableId, session.teachingUnitId,
        session.classId, session.subjectId, session.originalLesson, session.createdAt])
      || session.updatedAt <= previous.updatedAt
      || JSON.stringify(session.history.slice(0, previous.history.length)) !== JSON.stringify(previous.history)
      || session.history.length !== previous.history.length + 1
      || session.history.at(-1)?.at !== session.updatedAt) return false
    const action = session.history.at(-1)!
    if (action.action === 'relink') {
      const ref = session.lesson
      const override = next.overrides.find((item) => item.id === ref.overrideId)
      const candidateDate = override?.action === 'move' ? override.target!.date : ref.occurrenceDate
      if (!teachingCandidates(next, session, candidateDate)
        .some((item) => sameLessonRef(item.lesson, ref)) || sameLessonRef(previous.lesson, ref)) return false
    }
    if (action.action === 'cancel' && (previous.status !== 'active' || session.status !== 'cancelled')) return false
    if (action.action === 'restore' && (previous.status !== 'cancelled' || session.status !== 'active')) return false
    if (action.action === 'relink' && (previous.status !== session.status
      || JSON.stringify(action.previousLesson) !== JSON.stringify(previous.lesson)
      || JSON.stringify(action.nextLesson) !== JSON.stringify(session.lesson)
      || session.date !== previous.date || session.chapter !== previous.chapter
      || session.unit !== previous.unit || session.content !== previous.content
      || session.note !== previous.note)) return false
    if (action.action === 'edit' && previous.status !== session.status) return false
    if (action.action !== 'relink' && JSON.stringify(previous.lesson) !== JSON.stringify(session.lesson)) return false
    if ((action.action === 'cancel' || action.action === 'restore')
      && (session.date !== previous.date || session.chapter !== previous.chapter
        || session.unit !== previous.unit || session.content !== previous.content
        || session.note !== previous.note)) return false
  }
  return current.teachingSessions.every((item) => next.teachingSessions.some((row) => row.id === item.id))
}
