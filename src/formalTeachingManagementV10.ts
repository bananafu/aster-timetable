import { fingerprintV7Raw } from './data/activationV8'
import { checkV10Evidence, parseAppDataV10Raw, parseV10ActivationRaw, parseV10EvidenceRaw,
  V10_BACKUP_PREFIX, type V10Receipt } from './data/storageV10'
import { applyTeachingMutationV10, prepareTeachingSessionDeletionV10, previewTeachingSessionDeletionV10,
  previewTeachingSessionRelinkV10, queryClassTeachingHistoryV10, queryLessonTeachingSessionsV10,
  queryTeachingLessonCandidatesV10, readClassUnitProgressV10, readTeachingSessionV10,
  type SessionContentV10, type TeachingMutationV10, type TeachingScopeV10,
  type TeachingSessionDeleteAuthorizationV10, type TeachingSnapshotV10 } from './data/teachingMutationsV10'
import { sameLessonRef } from './data/teachingRelationsV10'
import { isCompatibleAppDataV10 } from './data/validators/v10'
import type { AppDataV10, TeachingSessionLessonRefV10, UnitProgressStatusV10 } from './types/v10'

export type TeachingSelectionV10 = { projectId: string | null; timetableId: string | null }
export interface TeachingWriteExpectationV10 {
  previousRaw: string
  nextRaw: string
  revision: number
  operation: 'ordinary-update' | 'delete-teaching-session'
}
export interface FormalTeachingHostV10 {
  readonly data: AppDataV10 | null
  readonly status: string
  readonly writable: boolean
  readonly pending: boolean
  readonly revision: number
  mutateTeaching(command: TeachingMutationV10): Promise<V10Receipt>
  deleteTeachingSession(authorization: TeachingSessionDeleteAuthorizationV10): Promise<V10Receipt>
  verifyTeachingReceipt(receipt: V10Receipt, expected: TeachingWriteExpectationV10): Promise<boolean>
}
export class FormalTeachingV10Error extends Error {
  constructor(readonly code: string) { super(code); this.name = 'FormalTeachingV10Error' }
}
const fail = (code: string): never => { throw new FormalTeachingV10Error(code) }
const copy = <T>(value: T): T => structuredClone(value)
const snapshot = (data: AppDataV10, revision: number): TeachingSnapshotV10 => ({ revision, documentRaw: JSON.stringify(data) })

/** Read-only receipt check invoked by the existing Host under its existing Web Lock. */
export async function verifyTeachingReceiptV10(storage: Pick<Storage, 'getItem'>, receipt: V10Receipt,
  expected: TeachingWriteExpectationV10): Promise<boolean> {
  try {
    if (receipt.operation !== expected.operation || receipt.raw !== expected.nextRaw
      || receipt.revision !== expected.revision + 1
      || receipt.evidenceKey !== `${V10_BACKUP_PREFIX}${receipt.attemptId}`
      || receipt.digest !== await fingerprintV7Raw(receipt.raw)) return false
    const loaded = await checkV10Evidence(storage)
    if (loaded.status !== 'active' || loaded.raw !== receipt.raw || !loaded.metadata
      || loaded.metadata.revision !== receipt.revision || loaded.metadata.attemptId !== receipt.attemptId
      || loaded.metadata.evidenceKey !== receipt.evidenceKey || loaded.metadata.documentDigest !== receipt.digest) return false
    const evidenceRaw = storage.getItem(receipt.evidenceKey)
    if (!evidenceRaw) return false
    const evidence = parseV10EvidenceRaw(evidenceRaw, loaded.metadata)
    if (evidence.operation !== expected.operation || !evidence.previousRaw || !evidence.previousMetadataRaw
      || JSON.stringify(parseAppDataV10Raw(evidence.previousRaw)) !== expected.previousRaw
      || evidence.nextRaw !== expected.nextRaw || evidence.nextDigest !== receipt.digest) return false
    const previous = parseV10ActivationRaw(evidence.previousMetadataRaw)
    if (previous.status !== 'active' || previous.revision !== expected.revision
      || previous.documentDigest !== await fingerprintV7Raw(evidence.previousRaw)) return false
    const rechecked = await checkV10Evidence(storage)
    return rechecked.status === 'active' && rechecked.raw === loaded.raw
      && rechecked.metadataRaw === loaded.metadataRaw && storage.getItem(receipt.evidenceKey) === evidenceRaw
  } catch { return false }
}

export interface TeachingEditorV10 {
  mode: 'create' | 'edit'
  scope: TeachingScopeV10
  snapshot: TeachingSnapshotV10
  id: string
  content: SessionContentV10
  lesson: TeachingSessionLessonRefV10 | null
}
type ConfirmableCommand = Extract<TeachingMutationV10, { confirmed: boolean }>
export interface PreparedTeachingChangeV10 { command: ConfirmableCommand; previousStatus: string | null }
export type PreparedTeachingDeleteV10 = ReturnType<typeof previewTeachingSessionDeletionV10>
export type PreparedTeachingRelinkV10 = ReturnType<typeof previewTeachingSessionRelinkV10> & {
  scope: TeachingScopeV10
  record: ReturnType<typeof readTeachingSessionV10>
  candidateDate: string
  originalCourse: ReturnType<typeof course>
  currentCourse: ReturnType<typeof course>
}

/** Version and override evidence for presentation; internal TeachingUnit labels are never needed. */
function course(data: AppDataV10, ref: TeachingSessionLessonRefV10) {
  const source = ref.kind === 'recurring' ? data.recurringLessons.find((row) => row.id === ref.lessonId)
    : data.oneOffLessons.find((row) => row.id === ref.lessonId)
  return copy({ reference: ref, source: source ?? null,
    override: data.overrides.find((row) => row.id === ref.overrideId) ?? null })
}

/** Presentation operations delegate to R5-D-3 Domain and the sole Formal V10 Host. */
export function createFormalTeachingManagementV10Controller(host: FormalTeachingHostV10,
  readSelection: () => TeachingSelectionV10,
  createId: () => string = () => crypto.randomUUID(), now: () => string = () => new Date().toISOString()) {
  let pending = false
  const data = () => {
    if (!host.data || !isCompatibleAppDataV10(host.data)) return fail('invalid-document')
    return host.data
  }
  const requireSelection = (scope: TeachingScopeV10) => {
    const selected = readSelection()
    if (selected.projectId !== scope.projectId || selected.timetableId !== scope.timetableId) fail('selection-changed')
  }
  const guard = (scope: TeachingScopeV10, expected?: TeachingSnapshotV10) => {
    requireSelection(scope)
    const current = data()
    if (expected && (expected.revision !== host.revision || expected.documentRaw !== JSON.stringify(current))) fail('stale-document')
    return current
  }
  const commit = async (scope: TeachingScopeV10, expected: TeachingSnapshotV10,
    command: TeachingMutationV10 | TeachingSessionDeleteAuthorizationV10) => {
    if (pending || host.pending) fail('duplicate-submit')
    if (host.status !== 'active' || !host.writable) fail('not-writable')
    const current = guard(scope, expected)
    const deleting = command.action === 'delete-teaching-session'
    const next = deleting ? prepareTeachingSessionDeletionV10(current, command, host.revision)
      : applyTeachingMutationV10(current, command, host.revision)
    pending = true
    try {
      const receipt = deleting ? await host.deleteTeachingSession(copy(command)) : await host.mutateTeaching(copy(command))
      if (!(await host.verifyTeachingReceipt(receipt, { previousRaw: expected.documentRaw,
        nextRaw: JSON.stringify(next), revision: expected.revision,
        operation: deleting ? 'delete-teaching-session' : 'ordinary-update' }))) fail('receipt-mismatch')
      const selected = readSelection()
      return { document: next, receipt, affectedId: command.id,
        selectionCurrent: selected.projectId === scope.projectId && selected.timetableId === scope.timetableId }
    } finally { pending = false }
  }
  return {
    readProgress: (scope: TeachingScopeV10) => readClassUnitProgressV10(guard(scope), scope),
    readHistory: (scope: TeachingScopeV10, activeOnly = false) => queryClassTeachingHistoryV10(guard(scope), scope, activeOnly),
    readLesson: (scope: TeachingScopeV10, ref: TeachingSessionLessonRefV10) =>
      queryLessonTeachingSessionsV10(guard(scope), scope, ref, true),
    candidates: (scope: TeachingScopeV10, date: string) => queryTeachingLessonCandidatesV10(guard(scope), scope, date),
    openCreate: (scope: TeachingScopeV10, date: string, lesson: TeachingSessionLessonRefV10 | null = null): TeachingEditorV10 => {
      const current = guard(scope)
      readClassUnitProgressV10(current, scope)
      if (lesson && !queryTeachingLessonCandidatesV10(current, scope, date).some((item) => sameLessonRef(item.lesson, lesson))) {
        fail('invalid-lesson-candidate')
      }
      return copy({ mode: 'create', scope, snapshot: snapshot(current, host.revision), id: createId(),
        lesson, content: { date, chapter: '', unit: '', content: '', note: '' } })
    },
    openEdit: (scope: TeachingScopeV10, id: string): TeachingEditorV10 => {
      const current = guard(scope)
      const row = readTeachingSessionV10(current, scope, id)
      return copy({ mode: 'edit', scope, snapshot: snapshot(current, host.revision), id,
        lesson: row.lesson, content: { date: row.date, chapter: row.chapter, unit: row.unit, content: row.content, note: row.note } })
    },
    saveEditor: (editor: TeachingEditorV10, content: SessionContentV10,
      lesson: TeachingSessionLessonRefV10 | null = editor.lesson) => {
      const base = { scope: editor.scope, snapshot: editor.snapshot, id: editor.id, at: now(), content }
      if (editor.mode === 'create') {
        if (!lesson) return fail('lesson-selection-required')
        return commit(editor.scope, editor.snapshot, { ...base, action: 'create-session', lesson })
      }
      // Editing content never changes the lesson association; relink has its own confirmation route.
      return commit(editor.scope, editor.snapshot, { ...base, action: 'edit-session' })
    },
    prepareUnitStatus: (scope: TeachingScopeV10, chapter: string, unit: string,
      status: UnitProgressStatusV10): PreparedTeachingChangeV10 => {
      const current = guard(scope)
      const previous = readClassUnitProgressV10(current, scope).states.find((row) => row.chapter === chapter && row.unit === unit)
      return copy({ command: { action: 'set-unit-status', scope, snapshot: snapshot(current, host.revision),
        id: previous?.id ?? createId(), chapter, unit, status, at: now(), confirmed: false }, previousStatus: previous?.status ?? null })
    },
    prepareSessionStatus: (scope: TeachingScopeV10, id: string, action: 'cancel-session' | 'restore-session'): PreparedTeachingChangeV10 => {
      const current = guard(scope)
      const row = readTeachingSessionV10(current, scope, id)
      return copy({ command: { action, scope, snapshot: snapshot(current, host.revision), id, at: now(), confirmed: false },
        previousStatus: row.status })
    },
    confirmChange: (prepared: PreparedTeachingChangeV10, acknowledged: boolean) => {
      if (acknowledged !== true) return fail('confirmation-required')
      return commit(prepared.command.scope, prepared.command.snapshot, { ...prepared.command, confirmed: true })
    },
    prepareRelink: (scope: TeachingScopeV10, id: string, candidateDate: string): PreparedTeachingRelinkV10 => {
      const current = guard(scope)
      const record = readTeachingSessionV10(current, scope, id)
      return copy({ ...previewTeachingSessionRelinkV10(current, scope, id, candidateDate, host.revision),
        scope, record, candidateDate, originalCourse: course(current, record.originalLesson), currentCourse: course(current, record.lesson) })
    },
    confirmRelink: (prepared: PreparedTeachingRelinkV10, lesson: TeachingSessionLessonRefV10, acknowledged: boolean) => {
      if (acknowledged !== true) return fail('confirmation-required')
      if (!prepared.candidates.some((item) => sameLessonRef(item.lesson, lesson))) return fail('invalid-lesson-candidate')
      return commit(prepared.scope, prepared.snapshot, { action: 'relink-session', scope: prepared.scope,
        snapshot: prepared.snapshot, id: prepared.record.id, lesson, candidateDate: prepared.candidateDate, confirmed: true, at: now() })
    },
    prepareDelete: (scope: TeachingScopeV10, id: string) =>
      previewTeachingSessionDeletionV10(guard(scope), scope, id, host.revision),
    confirmDelete: (prepared: PreparedTeachingDeleteV10, acknowledged: boolean, confirmationSessionId: string) => {
      if (acknowledged !== true) return fail('confirmation-required')
      return commit(prepared.scope, prepared.snapshot, { action: 'delete-teaching-session', scope: prepared.scope,
        snapshot: prepared.snapshot, id: prepared.id, originalSessionRaw: prepared.originalSessionRaw,
        confirmed: true, confirmationSessionId })
    },
  }
}
