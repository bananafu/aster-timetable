import type { AppDataV10, TeachingSessionLessonRefV10, TeachingSessionV10, UnitProgressStatusV10 } from '../types/v10'
import type { TeachingProgressScope } from '../types/v4'
import { isCompatibleAppDataV10, isSafeAppDataV10Update } from './validators/v10'
import { hasTeachingScope, sameLessonRef, sameTeachingScope, teachingCandidates } from './teachingRelationsV10'

export type TeachingScopeV10 = Readonly<TeachingProgressScope>
/** Exact editor/confirmation snapshot; revision alone does not identify the source document. */
export interface TeachingSnapshotV10 { revision: number; documentRaw: string }
type Context = { scope: TeachingScopeV10; snapshot: TeachingSnapshotV10 }
export type SessionContentV10 = Pick<TeachingSessionV10, 'date' | 'chapter' | 'unit' | 'content' | 'note'>
export type TeachingMutationV10 = Context & (
  | { action: 'set-unit-status'; id: string; chapter: string; unit: string;
      status: UnitProgressStatusV10; confirmed: boolean; at: string }
  | { action: 'create-session'; id: string; lesson: TeachingSessionLessonRefV10; content: SessionContentV10; at: string }
  | { action: 'edit-session'; id: string; content: SessionContentV10; at: string }
  | { action: 'cancel-session' | 'restore-session'; id: string; confirmed: boolean; at: string }
  | { action: 'relink-session'; id: string; lesson: TeachingSessionLessonRefV10;
      candidateDate: string; confirmed: boolean; at: string }
)
export interface TeachingSessionDeleteAuthorizationV10 extends Context {
  action: 'delete-teaching-session'
  id: string
  originalSessionRaw: string
  confirmed: boolean
  /** Second confirmation must name the exact record shown in the impact preview. */
  confirmationSessionId: string
}
export class TeachingV10Error extends Error {
  constructor(readonly code: string) { super(code); this.name = 'TeachingV10Error' }
}
const fail = (code: string): never => { throw new TeachingV10Error(code) }
const copy = <T>(value: T): T => structuredClone(value)

function context(data: AppDataV10, scope: TeachingScopeV10, writable = false) {
  if (!isCompatibleAppDataV10(data)) fail('invalid-document')
  if (!hasTeachingScope(data, scope)) fail('invalid-scope')
  if (writable && data.projects.find((item) => item.id === scope.projectId)?.archivedAt) fail('archived-project')
}
function snapshot(data: AppDataV10, expected: TeachingSnapshotV10, revision: number) {
  if (!expected || !Number.isSafeInteger(expected.revision) || expected.revision < 0
    || revision !== expected.revision || expected.documentRaw !== JSON.stringify(data)) fail('stale-snapshot')
}
function session(data: AppDataV10, scope: TeachingScopeV10, id: string) {
  const found = data.teachingSessions.find((item) => item.id === id && sameTeachingScope(item, scope))
  if (!found) return fail('session-not-found')
  return found
}
function candidate(data: AppDataV10, scope: TeachingScopeV10, date: string, ref: TeachingSessionLessonRefV10) {
  if (!teachingCandidates(data, scope, date).some((item) => sameLessonRef(item.lesson, ref))) fail('invalid-lesson-candidate')
}
function confirmed(value: boolean) { if (value !== true) fail('confirmation-required') }
function content(value: SessionContentV10): SessionContentV10 {
  if (!value || Object.keys(value).some((key) => !['date', 'chapter', 'unit', 'content', 'note'].includes(key))) {
    return fail('invalid-content')
  }
  return { date: value.date, chapter: value.chapter, unit: value.unit, content: value.content, note: value.note }
}

/** Legacy progress remains separate; missing status is explicitly unknown, never completed. */
export function readClassUnitProgressV10(data: AppDataV10, scope: TeachingScopeV10) {
  context(data, scope)
  return copy({ states: data.unitProgressStates.filter((item) => sameTeachingScope(item, scope)),
    legacy: data.teachingProgress.filter((item) => sameTeachingScope(item, scope))
      .map((item) => ({ progress: item, status: null })) })
}
/** History includes cancellations by default; effective progress must explicitly request activeOnly. */
export function queryClassTeachingHistoryV10(data: AppDataV10, scope: TeachingScopeV10, activeOnly = false) {
  context(data, scope)
  return copy(data.teachingSessions.filter((item) => sameTeachingScope(item, scope)
    && (!activeOnly || item.status === 'active'))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)))
}
export function readTeachingSessionV10(data: AppDataV10, scope: TeachingScopeV10, id: string) {
  context(data, scope)
  return copy(session(data, scope, id))
}
export function queryLessonTeachingSessionsV10(data: AppDataV10, scope: TeachingScopeV10,
  lesson: TeachingSessionLessonRefV10, includeOriginal = false) {
  return queryClassTeachingHistoryV10(data, scope).filter((item) => sameLessonRef(item.lesson, lesson)
    || (includeOriginal && sameLessonRef(item.originalLesson, lesson)))
}
export function queryTeachingLessonCandidatesV10(data: AppDataV10, scope: TeachingScopeV10, date: string) {
  context(data, scope)
  return copy(teachingCandidates(data, scope, date))
}
export function previewTeachingSessionRelinkV10(data: AppDataV10, scope: TeachingScopeV10,
  id: string, date: string, revision: number) {
  context(data, scope)
  const row = session(data, scope, id)
  return copy({ snapshot: { revision, documentRaw: JSON.stringify(data) },
    originalLesson: row.originalLesson, currentLesson: row.lesson,
    candidates: teachingCandidates(data, scope, date).filter((item) => !sameLessonRef(item.lesson, row.lesson)
      && !data.teachingSessions.some((other) => other.id !== id && sameTeachingScope(other, scope)
        && sameLessonRef(other.lesson, item.lesson))) })
}

/** Pure candidate builder. Only the sole Formal V10 Host persists its result. */
export function applyTeachingMutationV10(data: AppDataV10, command: TeachingMutationV10, revision: number): AppDataV10 {
  snapshot(data, command.snapshot, revision)
  context(data, command.scope, true)
  let next: AppDataV10
  if (command.action === 'set-unit-status') {
    confirmed(command.confirmed)
    const previous = data.unitProgressStates.find((item) => item.id === command.id)
    if (previous && (!sameTeachingScope(previous, command.scope) || previous.chapter !== command.chapter
      || previous.unit !== command.unit)) fail('invalid-scope')
    if (previous && previous.status === command.status) fail('no-change')
    const state = { id: command.id, ...command.scope, chapter: command.chapter, unit: command.unit,
      status: command.status, createdAt: previous?.createdAt ?? command.at, updatedAt: command.at }
    next = { ...data, unitProgressStates: previous
      ? data.unitProgressStates.map((item) => item.id === command.id ? state : item)
      : [...data.unitProgressStates, state] }
  } else if (command.action === 'create-session') {
    candidate(data, command.scope, command.content.date, command.lesson)
    const row: TeachingSessionV10 = { id: command.id, ...command.scope, ...content(command.content),
      lesson: copy(command.lesson), originalLesson: copy(command.lesson), status: 'active',
      createdAt: command.at, updatedAt: command.at, history: [] }
    next = { ...data, teachingSessions: [...data.teachingSessions, row] }
  } else {
    const previous = session(data, command.scope, command.id)
    let updated: TeachingSessionV10
    if (command.action === 'edit-session') {
      const draft = content(command.content)
      if (Object.entries(draft).every(([key, value]) => previous[key as keyof SessionContentV10] === value)) fail('no-change')
      updated = { ...previous, ...draft, updatedAt: command.at,
        history: [...previous.history, { at: command.at, action: 'edit' }] }
    } else if (command.action === 'cancel-session' || command.action === 'restore-session') {
      confirmed(command.confirmed)
      const status = command.action === 'cancel-session' ? 'cancelled' : 'active'
      if (previous.status === status) fail('no-change')
      updated = { ...previous, status, updatedAt: command.at,
        history: [...previous.history, { at: command.at, action: status === 'active' ? 'restore' : 'cancel' }] }
    } else if (command.action === 'relink-session') {
      confirmed(command.confirmed)
      candidate(data, command.scope, command.candidateDate, command.lesson)
      if (sameLessonRef(previous.lesson, command.lesson)) fail('no-change')
      updated = { ...previous, lesson: copy(command.lesson), updatedAt: command.at,
        history: [...previous.history, { at: command.at, action: 'relink',
          previousLesson: copy(previous.lesson), nextLesson: copy(command.lesson) }] }
    } else return fail('invalid-action')
    next = { ...data, teachingSessions: data.teachingSessions.map((item) => item.id === command.id ? updated : item) }
  }
  if (!isSafeAppDataV10Update(data, next)) fail('unsafe-teaching-update')
  return next
}

export function previewTeachingSessionDeletionV10(data: AppDataV10, scope: TeachingScopeV10,
  id: string, revision: number) {
  context(data, scope, true)
  const row = session(data, scope, id)
  // No V10 entity has a session foreign key. Migration evidence can still name any entity ID.
  const references = data.migrationWarnings.filter((item) => item.entityId === id).map((item) => item.id)
  return copy({ action: 'delete-teaching-session' as const, scope, id,
    snapshot: { revision, documentRaw: JSON.stringify(data) }, originalSessionRaw: JSON.stringify(row),
    references, session: row, canDelete: references.length === 0 })
}
export function prepareTeachingSessionDeletionV10(data: AppDataV10,
  authorization: TeachingSessionDeleteAuthorizationV10, revision: number): AppDataV10 {
  snapshot(data, authorization.snapshot, revision)
  context(data, authorization.scope, true)
  confirmed(authorization.confirmed)
  if (authorization.action !== 'delete-teaching-session' || authorization.confirmationSessionId !== authorization.id) {
    fail('delete-authorization-required')
  }
  const preview = previewTeachingSessionDeletionV10(data, authorization.scope, authorization.id, revision)
  if (!preview.canDelete) fail('referenced-session')
  if (preview.originalSessionRaw !== authorization.originalSessionRaw) fail('stale-session')
  const next = { ...data, teachingSessions: data.teachingSessions.filter((item) => item.id !== authorization.id) }
  if (!isCompatibleAppDataV10(next)) fail('unsafe-session-deletion')
  return next
}
