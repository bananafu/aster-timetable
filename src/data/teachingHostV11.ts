import { archiveSubjectV13, relinkPlanSubjectV13, type ArchiveSubjectV13, type RelinkPlanV13 } from './subjectPlansV13'
import { outlineSubjectIdV13 } from './subjectBindingsV13'
import { changeOutlineSubjectV12, deleteSubjectPlansV12, type SubjectPlansDeletionV12 } from './subjectPlansV12'
import { enabledTeachingSubjectsV11, requireTeachingPairV11 } from './teachingClassRelationsV11'
import { deleteTimetableBundleV11, type TimetableDeletionAuthorizationV11 } from './timetableDeletionV11'
import { deleteUnusedOutlineV11, type OutlineDeletionAuthorizationV11 } from './outlineDeletionV11'
import type { AppDataV11 } from '../types/v11'
import type { AppDataV9 } from '../types/v9'
import { deleteAcademicResourceV9, type AcademicResourceDeleteAuthorizationV9 } from './managementV9'
import { managementOperationsV11, mergeManagementV11, type V11ManagementOperation } from './managementV11'
import { projectV11ToV9 } from './validators/v11'
import { prepareEventDeletionV9, type EventV9DeleteAuthorization } from './eventMutationsV9'
import { withV11StorageLock } from './v11StorageScope'
import { fingerprintV7Raw } from './activationV8'
import { checkV11Evidence, persistAppDataV11, type V11Expected, type V11Receipt,
  V11PersistenceError, prepareV11Replacement, importAppDataV11 } from './storageV11'
import { assignOutlineV11, copyOutlineV11, correctTeachingTimeV11, createOutlineV11,
  createTeachingSessionV11, editTeachingSessionV11, permanentlyDeleteTeachingSessionV11,
  publishOutlineRevisionV11, publishLinkedOutlineRevisionV11, renameOutlineV11, relinkTeachingSessionV11, relinkTeachingGroupV11, setManualAllocationV11,
  setTeachingSessionStatusV11, setUnitProgressV11 } from './teachingDomainV11'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
export interface V11HostSnapshot { data: AppDataV11; expected: V11Expected }
type First<T extends (data: AppDataV11, ...args: never[]) => AppDataV11> = Parameters<T>[1]
function todayInTaipei(): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric',
    month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** Isolated V11 Host port. No production composition mounts this during R5-D-5B. */
export function createTeachingHostV11(storage: Store) {
  async function read(): Promise<V11HostSnapshot> {
    const loaded = await checkV11Evidence(storage)
    if (loaded.status !== 'active' || !loaded.document || !loaded.raw
      || !loaded.metadata || !loaded.metadataRaw) throw new V11PersistenceError(loaded.status)
    return { data: loaded.document, expected: { raw: loaded.raw,
      metadataRaw: loaded.metadataRaw, revision: loaded.metadata.revision } }
  }
  async function apply(snapshot: V11HostSnapshot, mutation: (data: AppDataV11) => AppDataV11,
    highRisk = false): Promise<V11Receipt> {
    return persistAppDataV11(storage, snapshot.data, mutation, snapshot.expected,
      highRisk ? 'delete-teaching-session' : 'ordinary-update')
  }
  return {
    read,
    exportVerified: () => withV11StorageLock(storage, async () => {
      const base = await read(), digest = await fingerprintV7Raw(base.expected.raw)
      const after = await read()
      if (after.expected.raw !== base.expected.raw || after.expected.metadataRaw !== base.expected.metadataRaw) throw new Error('stale-export')
      return { raw: base.expected.raw, revision: base.expected.revision, digest }
    }),
    prepareImport: (snapshot: V11HostSnapshot, raw: string) => prepareV11Replacement(storage, raw, snapshot.expected),
    importJson: (snapshot: V11HostSnapshot, raw: string, identity: `sha256:${string}`) =>
      importAppDataV11(storage, snapshot.data, raw, snapshot.expected, { identity, acknowledged: true }),
    manage: async (snapshot: V11HostSnapshot, produce: (current: AppDataV9) => AppDataV9,
      operation: V11ManagementOperation = 'management-update') => {
      if (!managementOperationsV11.includes(operation) || ['delete-event', 'delete-school', 'delete-teaching-unit'].includes(operation)) throw new Error('use-authorized-management-operation')
      return persistAppDataV11(storage, snapshot.data,
        (data) => mergeManagementV11(data, produce(projectV11ToV9(data))), snapshot.expected, operation)
    },
    deleteAcademicResource: (snapshot: V11HostSnapshot, authorization: AcademicResourceDeleteAuthorizationV9) =>
      persistAppDataV11(storage, snapshot.data, (data) => {
        if (authorization.originalRevision !== snapshot.expected.revision) throw new Error('stale-academic-authorization')
        return mergeManagementV11(data, deleteAcademicResourceV9(projectV11ToV9(data), authorization))
      }, snapshot.expected, authorization.kind === 'school' ? 'delete-school' : 'delete-teaching-unit'),
    deleteEvent: (snapshot: V11HostSnapshot, authorization: EventV9DeleteAuthorization) =>
      persistAppDataV11(storage, snapshot.data, (data) => {
        if (authorization.originalRevision !== snapshot.expected.revision) throw new Error('stale-event-authorization')
        return mergeManagementV11(data, prepareEventDeletionV9(projectV11ToV9(data), authorization))
      }, snapshot.expected, 'delete-event'),
    createOutline: (snapshot: V11HostSnapshot, input: First<typeof createOutlineV11>) =>
      apply(snapshot, (data) => createOutlineV11(data, input)),
    // Creation and the explicitly confirmed current-class association share one receipt.
    createAssignedOutline: (snapshot: V11HostSnapshot, input: First<typeof createOutlineV11>,
      assignment: Omit<First<typeof assignOutlineV11>, 'outlineId' | 'revisionId'>) => apply(snapshot, (data) =>
      assignOutlineV11(createOutlineV11(data, input), { ...assignment, outlineId: input.id, revisionId: input.revisionId })),
    saveLinkedOutline: (snapshot: V11HostSnapshot, input: {
      outlineId: string; name?: string; subjectId?: string; expectedRaw: string; confirmed: true
      relink?: RelinkPlanV13
      revision?: First<typeof publishOutlineRevisionV11>
    }) => persistAppDataV11(storage, snapshot.data, (data) => {
      const outline = data.courseOutlines.find((item) => item.id === input.outlineId)
      if (!outline || JSON.stringify(outline) !== input.expectedRaw || input.confirmed !== true) throw new Error('stale-outline')
      if (data.projects.find((project) => project.id === outline.projectId)?.archivedAt) throw new Error('archived-project')
      const scoped = input.subjectId && input.subjectId !== outlineSubjectIdV13(data, outline)
        ? data.schemaVersion === 13 && input.relink ? relinkPlanSubjectV13(data, input.relink) : changeOutlineSubjectV12(data, { ...input, subjectId: input.subjectId }) : data
      const named = input.name === undefined ? scoped : renameOutlineV11(scoped, { ...input, expectedRaw: JSON.stringify(scoped.courseOutlines.find((o) => o.id === outline.id)), name: input.name })
      if (input.revision && input.revision.outlineId !== input.outlineId) throw new Error('invalid-outline-scope')
      return input.revision ? publishLinkedOutlineRevisionV11(named, { ...input.revision, idForAssignment: () => crypto.randomUUID() }) : named
    }, snapshot.expected, input.subjectId && snapshot.data.courseOutlines.some((o) => o.id === input.outlineId && outlineSubjectIdV13(snapshot.data, o) !== input.subjectId) ? snapshot.data.schemaVersion === 13 ? 'relink-outline-subject' : 'change-outline-subject' : 'ordinary-update'),
    archiveSubject: (snapshot: V11HostSnapshot, input: ArchiveSubjectV13) => persistAppDataV11(storage, snapshot.data, (data) => archiveSubjectV13(data, input), snapshot.expected, 'archive-subject'),
    deleteSubjectPlans: (snapshot: V11HostSnapshot, input: SubjectPlansDeletionV12) => persistAppDataV11(storage, snapshot.data, (data) => deleteSubjectPlansV12(data, input), snapshot.expected, 'delete-subject-outlines'),
    createScopedOutline: (snapshot: V11HostSnapshot, input: First<typeof createOutlineV11>, assignments: Array<Omit<First<typeof assignOutlineV11>, 'outlineId' | 'revisionId'>>) => apply(snapshot, (data) => {
      if (!enabledTeachingSubjectsV11(data, input.projectId, input.timetableId).some((s) => s.id === input.subjectId)) throw new Error('請選擇目前教師已啟用的科目。')
      assignments.forEach((a) => { if (a.scope.subjectId !== input.subjectId || a.scope.projectId !== input.projectId || a.scope.timetableId !== input.timetableId) throw new Error('invalid-outline-scope'); requireTeachingPairV11(data, a.scope) })
      return assignments.reduce((next, a) => assignOutlineV11(next, { ...a, outlineId: input.id, revisionId: input.revisionId }), createOutlineV11(data, input))
    }),
    assignTeachingOutlines: (snapshot: V11HostSnapshot, inputs: Array<First<typeof assignOutlineV11>>) => apply(snapshot, (data) => {
      inputs.forEach((a) => requireTeachingPairV11(data, a.scope)); return inputs.reduce((next, a) => assignOutlineV11(next, a), data)
    }),
    deleteTimetable: (snapshot: V11HostSnapshot, authorization: TimetableDeletionAuthorizationV11) =>
      persistAppDataV11(storage, snapshot.data, (data) => deleteTimetableBundleV11(data, authorization), snapshot.expected, 'delete-timetable'),
    deleteOutline: (snapshot: V11HostSnapshot, authorization: OutlineDeletionAuthorizationV11) =>
      persistAppDataV11(storage, snapshot.data, (data) => deleteUnusedOutlineV11(data, authorization), snapshot.expected, 'delete-course-outline'),
    renameOutline: (snapshot: V11HostSnapshot, input: First<typeof renameOutlineV11>) =>
      apply(snapshot, (data) => renameOutlineV11(data, input)),
    // A name and content edit share one backup, CAS and receipt.
    saveOutline: (snapshot: V11HostSnapshot, input: First<typeof renameOutlineV11> & {
      revision?: First<typeof publishOutlineRevisionV11>
    }) => apply(snapshot, (data) => {
      const named = renameOutlineV11(data, input)
      if (input.revision && input.revision.outlineId !== input.outlineId) throw new Error('invalid-outline-scope')
      return input.revision ? publishOutlineRevisionV11(named, input.revision) : named
    }),
    publishOutline: (snapshot: V11HostSnapshot, input: First<typeof publishOutlineRevisionV11>) =>
      apply(snapshot, (data) => publishOutlineRevisionV11(data, input)),
    copyOutline: (snapshot: V11HostSnapshot, input: First<typeof copyOutlineV11>) =>
      apply(snapshot, (data) => copyOutlineV11(data, input)),
    assignOutline: (snapshot: V11HostSnapshot, input: First<typeof assignOutlineV11>) =>
      apply(snapshot, (data) => assignOutlineV11(data, input)),
    // One user-confirmed class selection is persisted atomically through the same Host.
    assignOutlines: (snapshot: V11HostSnapshot, inputs: Array<First<typeof assignOutlineV11>>) =>
      apply(snapshot, (data) => inputs.reduce((next, input) => assignOutlineV11(next, input), data)),
    setUnitProgress: (snapshot: V11HostSnapshot, input: First<typeof setUnitProgressV11>) =>
      apply(snapshot, (data) => setUnitProgressV11(data, input)),
    createSession: (snapshot: V11HostSnapshot, input: Omit<First<typeof createTeachingSessionV11>, 'today'>) =>
      apply(snapshot, (data) => createTeachingSessionV11(data, { ...input, today: todayInTaipei() })),
    editSession: (snapshot: V11HostSnapshot, input: Omit<First<typeof editTeachingSessionV11>, 'today'>) =>
      apply(snapshot, (data) => editTeachingSessionV11(data, { ...input, today: todayInTaipei() })),
    setSessionStatus: (snapshot: V11HostSnapshot, input: First<typeof setTeachingSessionStatusV11>) =>
      apply(snapshot, (data) => setTeachingSessionStatusV11(data, input)),
    relinkSession: (snapshot: V11HostSnapshot, input: First<typeof relinkTeachingSessionV11>) =>
      apply(snapshot, (data) => relinkTeachingSessionV11(data, input)),
    relinkGroup: (snapshot: V11HostSnapshot, input: First<typeof relinkTeachingGroupV11>) =>
      apply(snapshot, (data) => relinkTeachingGroupV11(data, input)),
    correctTime: (snapshot: V11HostSnapshot, input: First<typeof correctTeachingTimeV11>) =>
      apply(snapshot, (data) => correctTeachingTimeV11(data, input)),
    setManualAllocation: (snapshot: V11HostSnapshot, input: First<typeof setManualAllocationV11>) =>
      apply(snapshot, (data) => setManualAllocationV11(data, input)),
    deleteSession: (snapshot: V11HostSnapshot, input: First<typeof permanentlyDeleteTeachingSessionV11>) =>
      apply(snapshot, (data) => permanentlyDeleteTeachingSessionV11(data, input), true),
  }
}
