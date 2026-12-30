import { currentAssignmentV13, outlineSubjectIdV13 } from './subjectBindingsV13'
import { classInTimetable } from './classScopeV12'
import { linkedOutlineAssignmentsV11 } from './outlineAssignmentsV11'
import type { AppDataV10, TeachingSessionLessonRefV10 } from '../types/v10'
import type { AppDataV11, ClassOutlineAssignmentV11, CourseOutlineV11, OutlineChapterV11,
  OutlineRevisionV11, SessionUnitRefV11, TeachingScopeV11, TeachingSessionV11, TeachingTimeGroupV11,
  TimeSnapshotV11, UnitStatusV11 } from '../types/v11'
import { teachingCandidates } from './teachingRelationsV10'
import { isCompatibleTeachingData, projectV11ToV9 } from './validators/v11'

export class TeachingDomainErrorV11 extends Error {
  constructor(readonly code: string) { super(code); this.name = 'TeachingDomainErrorV11' }
}
function fail(code: string): never { throw new TeachingDomainErrorV11(code) }
const exact = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const safeId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)
  && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
const validAt = (v: string) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v
const minutes = (v: number) => Number.isSafeInteger(v) && v >= 0
const positiveMinutes = (v: number) => minutes(v) && v > 0
const scopeKeys = ['projectId', 'timetableId', 'teachingUnitId', 'classId', 'subjectId'] as const
const scopeFields = ({ projectId, timetableId, teachingUnitId, classId, subjectId }: TeachingScopeV11): TeachingScopeV11 =>
  ({ projectId, timetableId, teachingUnitId, classId, subjectId })
const sameScope = (a: TeachingScopeV11, b: TeachingScopeV11) => scopeKeys.every((key) => a[key] === b[key])
const refKey = (ref: TeachingSessionLessonRefV10) => JSON.stringify([ref.kind, ref.lessonId,
  ref.occurrenceDate, ref.overrideId ?? null])
const unitKey = (ref: SessionUnitRefV11) => `${ref.assignmentId}:${ref.unitId}`
const durable = (data: AppDataV11) => {
  if (!isCompatibleTeachingData(data)) fail('invalid-v11-result')
  return data
}
function writable(data: AppDataV11, projectId: string) {
  if (data.projects.find((p) => p.id === projectId)?.archivedAt) fail('archived-project')
  if (!data.projects.some((p) => p.id === projectId && p.term)) fail('invalid-project')
}
function allIds(data: AppDataV11): Set<string> {
  return new Set([...data.projects, ...data.timetables, ...data.schools, ...data.teachingUnits,
    ...data.subjects, ...data.teachingUnitSubjects, ...data.classes, ...data.recurringLessons,
    ...data.oneOffLessons, ...data.overrides, ...data.events, ...data.teachingProgress,
    ...data.migrationWarnings, ...data.courseOutlines, ...data.outlineRevisions,
    ...data.classOutlineAssignments, ...data.unitProgressStates, ...data.teachingSessions,
    ...data.teachingTimeGroups, ...(data.outlineSubjectBindings ?? [])].map((x) => x.id))
}
function newId(data: AppDataV11, id: string) {
  if (!safeId(id) || allIds(data).has(id)) fail('duplicate-or-invalid-id')
}
function stamp(at: string) { if (!validAt(at)) fail('invalid-timestamp') }
function subjectOwner(data: AppDataV11, projectId: string, timetableId: string, subjectId: string) {
  writable(data, projectId)
  if (!data.subjects.some((s) => s.id === subjectId && s.projectId === projectId
    && s.timetableId === timetableId && !s.archivedAt)) fail('invalid-subject-scope')
}
function sourceAsV10(data: AppDataV11): AppDataV10 {
  return { ...projectV11ToV9(data), schemaVersion: 10, unitProgressStates: [], teachingSessions: [] }
}
function lessonOccurrence(data: AppDataV11, scope: TeachingScopeV11,
  lesson: TeachingSessionLessonRefV10, date: string) {
  const candidate = teachingCandidates(sourceAsV10(data), scope, date)
    .find((item) => refKey(item.lesson) === refKey(lesson))
  if (!candidate) fail('invalid-lesson-association')
  return candidate.occurrence
}
function minuteSpan(start: string, end: string) {
  const value = (Number(end.slice(0, 2)) * 60 + Number(end.slice(3)))
    - (Number(start.slice(0, 2)) * 60 + Number(start.slice(3)))
  if (!positiveMinutes(value)) fail('invalid-lesson-duration')
  return value
}
function standardBasis(data: AppDataV11, scope: TeachingScopeV11,
  selected?: number): { minutes: number; source: 'configuration' | 'teacher' } {
  const unit = data.teachingUnits.find((x) => x.id === scope.teachingUnitId && x.projectId === scope.projectId)
  if (!unit) fail('invalid-teaching-unit')
  const lengths = [...new Set(unit.periods.map((p) => minuteSpan(p.startTime, p.endTime)))]
  if (lengths.length === 1) {
    if (selected !== undefined && selected !== lengths[0]) fail('basis-conflicts-with-configuration')
    return { minutes: lengths[0], source: 'configuration' }
  }
  if (!positiveMinutes(selected ?? 0)) fail('basis-selection-required')
  if (!lengths.includes(selected!)) fail('invalid-basis-selection')
  return { minutes: selected!, source: 'teacher' }
}
function validScope(data: AppDataV11, scope: TeachingScopeV11) {
  subjectOwner(data, scope.projectId, scope.timetableId, scope.subjectId)
  if (!data.classes.some((x) => x.id === scope.classId && x.projectId === scope.projectId
    && x.teachingUnitId === scope.teachingUnitId && classInTimetable(data, x, scope.timetableId))
    || !data.teachingUnitSubjects.some((x) => x.projectId === scope.projectId
      && x.teachingUnitId === scope.teachingUnitId && x.subjectId === scope.subjectId)) fail('invalid-teaching-scope')
}

/** A published revision is immutable; creating a new one updates only the outline pointer. */
export function createOutlineV11(data: AppDataV11, input: {
  id: string; revisionId: string; projectId: string; timetableId: string; subjectId: string
  name: string; chapters: OutlineChapterV11[]; at: string
}): AppDataV11 {
  subjectOwner(data, input.projectId, input.timetableId, input.subjectId)
  if (typeof input.name !== 'string' || !input.name.trim()) fail('outline-name-required')
  stamp(input.at); newId(data, input.id); newId(data, input.revisionId)
  if (input.id === input.revisionId) fail('duplicate-or-invalid-id')
  const outline: CourseOutlineV11 = { id: input.id, name: input.name.trim(), projectId: input.projectId,
    timetableId: input.timetableId, subjectId: input.subjectId,
    currentRevisionId: input.revisionId, createdAt: input.at }
  const binding = data.schemaVersion === 13 ? { id: crypto.randomUUID(), outlineId: input.id, subjectId: input.subjectId, previousBindingId: null, effectiveFrom: null, createdAt: input.at } : null
  if (binding) outline.currentSubjectBindingId = binding.id
  const revision: OutlineRevisionV11 = { id: input.revisionId, outlineId: input.id,
    createdAt: input.at, chapters: structuredClone(input.chapters) }
  return durable({ ...data, ...(binding ? { outlineSubjectBindings: [...data.outlineSubjectBindings!, binding] } : {}), courseOutlines: [...data.courseOutlines, outline],
    outlineRevisions: [...data.outlineRevisions, revision] })
}

/** Name belongs to the stable plan, not its immutable teaching content revisions. */
export function renameOutlineV11(data: AppDataV11, input: {
  outlineId: string; name: string; expectedRaw: string; confirmed: true
}): AppDataV11 {
  const outline = data.courseOutlines.find((x) => x.id === input.outlineId)
  if (!outline || JSON.stringify(outline) !== input.expectedRaw || input.confirmed !== true) fail('stale-outline')
  writable(data, outline.projectId)
  if (typeof input.name !== 'string' || !input.name.trim()) fail('outline-name-required')
  return durable({ ...data, courseOutlines: data.courseOutlines.map((x) => x.id === outline.id
    ? { ...x, name: input.name.trim() } : x) })
}

export function publishOutlineRevisionV11(data: AppDataV11, input: {
  outlineId: string; revisionId: string; expectedRevisionId: string
  chapters: OutlineChapterV11[]; at: string; confirmed: true
}): AppDataV11 {
  const outline = data.courseOutlines.find((x) => x.id === input.outlineId)
  if (!outline || outline.currentRevisionId !== input.expectedRevisionId || !input.confirmed) fail('stale-outline')
  writable(data, outline.projectId); stamp(input.at); newId(data, input.revisionId)
  const revision: OutlineRevisionV11 = { id: input.revisionId, outlineId: outline.id,
    createdAt: input.at, chapters: structuredClone(input.chapters) }
  return durable({ ...data,
    courseOutlines: data.courseOutlines.map((x) => x.id === outline.id
      ? { ...x, currentRevisionId: input.revisionId } : x),
    outlineRevisions: [...data.outlineRevisions, revision] })
}

/** Publish once and append immutable revision snapshots for already linked classes only. */
export function publishLinkedOutlineRevisionV11(data: AppDataV11, input: Parameters<typeof publishOutlineRevisionV11>[1]
  & { idForAssignment: () => string }): AppDataV11 {
  const published = publishOutlineRevisionV11(data, input)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(input.at))
  const date = ['year', 'month', 'day'].map((key) => parts.find((p) => p.type === key)!.value).join('-')
  const linked = linkedOutlineAssignmentsV11(data, input.outlineId, date)
  const added = linked.map((assignment) => ({ ...assignment, id: input.idForAssignment(),
    revisionId: input.revisionId, createdAt: input.at }))
  return durable({ ...published, classOutlineAssignments: [...published.classOutlineAssignments, ...added] })
}

/** Copy supplies fresh IDs for all nodes; no class state, assignment or session is copied. */
export function copyOutlineV11(data: AppDataV11, input: {
  sourceOutlineId: string; outlineId: string; revisionId: string; at: string; name: string
  idForNode: (oldId: string) => string
}): AppDataV11 {
  const source = data.courseOutlines.find((x) => x.id === input.sourceOutlineId)
  const revision = data.outlineRevisions.find((x) => x.id === source?.currentRevisionId)
  if (!source || !revision) fail('missing-outline')
  const chapters = revision.chapters.map((c) => ({ ...c, id: input.idForNode(c.id),
    units: c.units.map((u) => ({ ...u, id: input.idForNode(u.id) })) }))
  return createOutlineV11(data, { id: input.outlineId, revisionId: input.revisionId, name: input.name,
    projectId: source.projectId, timetableId: source.timetableId, subjectId: outlineSubjectIdV13(data, source) ?? source.subjectId,
    chapters, at: input.at })
}

export function previewOutlineAssignmentV11(data: AppDataV11, scope: TeachingScopeV11,
  effectiveStart: string) {
  const affected = data.classOutlineAssignments.filter((a) => currentAssignmentV13(data, a, effectiveStart) && sameScope(a, scope)
    && a.effectiveStart <= effectiveStart && (!a.effectiveEnd || a.effectiveEnd >= effectiveStart))
  return { affected, sessions: data.teachingSessions.filter((s) => sameScope(s, scope)
    && s.unitRefs.some((ref) => affected.some((a) => a.id === ref.assignmentId))) }
}

export function assignOutlineV11(data: AppDataV11, input: {
  id: string; scope: TeachingScopeV11; outlineId: string; revisionId: string
  effectiveStart: string; at: string; expectedAffectedIds: string[]; confirmed: true
}): AppDataV11 {
  validScope(data, input.scope); stamp(input.at); newId(data, input.id)
  if (!validDate(input.effectiveStart) || !input.confirmed) fail('confirmation-required')
  const outline = data.courseOutlines.find((x) => x.id === input.outlineId)
  if (!outline || outline.projectId !== input.scope.projectId
    || outline.timetableId !== input.scope.timetableId || outlineSubjectIdV13(data, outline) !== input.scope.subjectId
    || !data.outlineRevisions.some((r) => r.id === input.revisionId && r.outlineId === outline.id)) {
    fail('invalid-outline-reference')
  }
  const impact = previewOutlineAssignmentV11(data, input.scope, input.effectiveStart)
  if (!exact(impact.affected.map((x) => x.id).sort(), [...input.expectedAffectedIds].sort())) fail('stale-assignment-preview')
  if (impact.affected.length && impact.affected.every((a) => a.outlineId === input.outlineId && a.effectiveStart === input.effectiveStart)) {
    if (impact.affected.some((a) => a.revisionId === input.revisionId)) return data
    const previous = impact.affected[0]
    return durable({ ...data, classOutlineAssignments: [...data.classOutlineAssignments,
      { ...previous, id: input.id, revisionId: input.revisionId, createdAt: input.at }] })
  }
  if (impact.affected.some((a) => a.effectiveStart === input.effectiveStart)) fail('same-day-assignment-conflict')
  const priorDay = new Date(`${input.effectiveStart}T00:00:00Z`)
  priorDay.setUTCDate(priorDay.getUTCDate() - 1)
  const previousEnd = priorDay.toISOString().slice(0, 10)
  const assignment: ClassOutlineAssignmentV11 = { id: input.id, ...scopeFields(input.scope),
    outlineId: outline.id, revisionId: input.revisionId, ...(data.schemaVersion === 13 ? { subjectBindingId: outline.currentSubjectBindingId! } : {}),
    effectiveStart: input.effectiveStart, createdAt: input.at }
  return durable({ ...data, classOutlineAssignments: [
    ...data.classOutlineAssignments.map((a) => impact.affected.some((x) => x.id === a.id)
      ? { ...a, effectiveEnd: previousEnd } : a), assignment] })
}

export function setUnitProgressV11(data: AppDataV11, input: {
  id: string; scope: TeachingScopeV11; assignmentId: string; unitId: string
  status: UnitStatusV11; at: string; expectedStatus: UnitStatusV11 | null; confirmed: true
}): AppDataV11 {
  validScope(data, input.scope); stamp(input.at)
  if (!input.confirmed) fail('confirmation-required')
  const assignment = data.classOutlineAssignments.find((x) => x.id === input.assignmentId)
  if (!assignment || !sameScope(assignment, input.scope)
    || !data.outlineRevisions.find((x) => x.id === assignment.revisionId)?.chapters
      .some((c) => c.units.some((u) => u.id === input.unitId))) fail('invalid-unit-reference')
  const previous = data.unitProgressStates.find((x) => x.kind === 'outline-unit'
    && x.assignmentId === input.assignmentId && x.unitId === input.unitId)
  if ((previous?.status ?? null) !== input.expectedStatus) fail('stale-progress')
  if (!previous) newId(data, input.id)
  return durable({ ...data, unitProgressStates: previous
    ? data.unitProgressStates.map((x) => x.id === previous.id ? { ...x, status: input.status, updatedAt: input.at } : x)
    : [...data.unitProgressStates, { kind: 'outline-unit', id: input.id, ...scopeFields(input.scope),
      assignmentId: input.assignmentId, unitId: input.unitId, status: input.status,
      createdAt: input.at, updatedAt: input.at }] })
}

export interface GroupImpactConfirmationV11 {
  before: string
  approved: true
  manualAllocation?: Array<SessionUnitRefV11 & { minutes: number }>
}
const duration = (snapshot: TimeSnapshotV11): number | null =>
  snapshot.kind === 'scheduled' || snapshot.kind === 'unlinked-minutes'
    ? snapshot.durationMinutes : null
const refSet = (data: AppDataV11, groupId: string) => {
  const keys = new Map<string, SessionUnitRefV11>()
  for (const session of data.teachingSessions) {
    if (session.timeGroupId !== groupId || session.status !== 'active') continue
    for (const ref of session.unitRefs) keys.set(unitKey(ref), ref)
  }
  return [...keys.values()]
}
function unitOrder(data: AppDataV11, ref: SessionUnitRefV11): string {
  const assignment = data.classOutlineAssignments.find((x) => x.id === ref.assignmentId)
  const revision = data.outlineRevisions.find((x) => x.id === assignment?.revisionId)
  for (const chapter of revision?.chapters ?? []) {
    const unit = chapter.units.find((x) => x.id === ref.unitId)
    if (unit) return `${String(chapter.order).padStart(8, '0')}:${String(unit.order).padStart(8, '0')}:${unit.id}`
  }
  return `zzzz:${ref.unitId}`
}
export function averageUnitMinutesV11(data: AppDataV11, refs: SessionUnitRefV11[], total: number) {
  if (!minutes(total)) fail('invalid-minutes')
  const ordered = [...refs].sort((a, b) => unitOrder(data, a).localeCompare(unitOrder(data, b))
    || unitKey(a).localeCompare(unitKey(b)))
  if (!ordered.length) return []
  const base = Math.floor(total / ordered.length)
  const remainder = total % ordered.length
  return ordered.map((ref, index) => ({ ...ref, minutes: base + (index < remainder ? 1 : 0) }))
}

function adjustGroup(data: AppDataV11, groupId: string, at: string,
  confirmation?: GroupImpactConfirmationV11): AppDataV11 {
  const group = data.teachingTimeGroups.find((x) => x.id === groupId)
  if (!group) fail('missing-time-group')
  const refs = refSet(data, groupId)
  const refKeys = new Set(refs.map(unitKey))
  const total = duration(group.snapshot)
  let next = group.unitMinutes
  if (group.allocationMode === 'auto' && total !== null) {
    next = averageUnitMinutesV11(data, refs, total)
  } else if (group.allocationMode === 'manual') {
    // Orphaned minutes become unallocated. Existing manual values remain untouched.
    next = group.unitMinutes.filter((x) => refKeys.has(unitKey(x)))
    const added = refs.some((x) => !next.some((y) => unitKey(x) === unitKey(y)))
    if (added) {
      if (!confirmation?.manualAllocation) fail('manual-allocation-confirmation-required')
      next = structuredClone(confirmation.manualAllocation)
      for (const old of group.unitMinutes.filter((x) => refKeys.has(unitKey(x)))) {
        if (!next.some((x) => unitKey(x) === unitKey(old) && x.minutes === old.minutes)) {
          fail('manual-allocation-overwritten')
        }
      }
    }
  }
  if (exact(next, group.unitMinutes)) return data
  if (!confirmation?.approved || confirmation.before !== JSON.stringify(group)) fail('allocation-preview-required')
  const changed: TeachingTimeGroupV11 = { ...group, unitMinutes: next,
    allocationHistory: [...group.allocationHistory, { at,
      action: group.allocationMode === 'manual' ? 'orphan' : 'auto',
      previous: structuredClone(group.unitMinutes), next: structuredClone(next) }], updatedAt: at }
  return { ...data, teachingTimeGroups: data.teachingTimeGroups.map((x) => x.id === groupId ? changed : x) }
}

export function previewGroupImpactV11(data: AppDataV11, groupId: string) {
  const group = data.teachingTimeGroups.find((x) => x.id === groupId)
  if (!group) fail('missing-time-group')
  return { before: JSON.stringify(group), activeUnitRefs: refSet(data, groupId),
    allocatedMinutes: group.unitMinutes.reduce((sum, x) => sum + x.minutes, 0),
    unallocatedMinutes: duration(group.snapshot) === null ? null
      : duration(group.snapshot)! - group.unitMinutes.reduce((sum, x) => sum + x.minutes, 0) }
}

export function createTeachingSessionV11(data: AppDataV11, input: {
  id: string; groupId: string; scope: TeachingScopeV11; date: string; today: string; at: string
  lesson: TeachingSessionLessonRefV10 | null; unitRefs: SessionUnitRefV11[]
  content: string; note: string; nextPlan: string | null
  actualMinutes?: number; selectedStandardMinutes?: number
  confirmation?: GroupImpactConfirmationV11
}): AppDataV11 {
  validScope(data, input.scope); stamp(input.at); newId(data, input.id)
  if (!validDate(input.date) || !validDate(input.today) || input.date > input.today) fail('future-or-invalid-session-date')
  if (!input.unitRefs.length && !input.content.trim()) fail('unit-or-content-required')
  const occurrence = input.lesson === null ? null : lessonOccurrence(data, input.scope, input.lesson, input.date)
  if (occurrence && input.date === input.today
    && Date.parse(`${input.date}T${occurrence.startTime}:00+08:00`) > Date.parse(input.at)) fail('future-session')
  const existing = input.lesson === null ? undefined : data.teachingTimeGroups.find((g) =>
    !g.retiredAt && sameScope(g, input.scope) && g.association.kind === 'lesson'
    && refKey(g.association.lesson) === refKey(input.lesson!))
  const groupId = existing?.id ?? input.groupId
  const at = input.at
  let groups = data.teachingTimeGroups
  if (!existing) {
    newId(data, groupId)
    if (groupId === input.id) fail('duplicate-or-invalid-id')
    let snapshot: TimeSnapshotV11
    if (input.lesson !== null) {
      snapshot = { kind: 'scheduled', startTime: occurrence!.startTime, endTime: occurrence!.endTime,
        timezone: 'Asia/Taipei', durationMinutes: minuteSpan(occurrence!.startTime, occurrence!.endTime), capturedAt: at }
      if (input.actualMinutes !== undefined) fail('linked-duration-is-scheduled')
    } else {
      if (input.actualMinutes !== undefined && !positiveMinutes(input.actualMinutes)) fail('invalid-minutes')
      snapshot = input.actualMinutes === undefined ? { kind: 'none' }
        : { kind: 'unlinked-minutes', durationMinutes: input.actualMinutes }
    }
    const basis = duration(snapshot) === null ? null
      : standardBasis(data, input.scope, input.selectedStandardMinutes)
    const group: TeachingTimeGroupV11 = { id: groupId, ...scopeFields(input.scope),
      association: input.lesson === null ? { kind: 'unlinked', sessionId: input.id }
        : { kind: 'lesson', lesson: structuredClone(input.lesson) },
      sourceLesson: input.lesson === null ? null : structuredClone(input.lesson), snapshot,
      standardMinutes: basis?.minutes ?? null, standardSource: basis?.source ?? 'legacy-unknown',
      allocationMode: 'auto', unitMinutes: [], allocationHistory: [], timeHistory: [],
      createdAt: at, updatedAt: at }
    groups = [...groups, group]
  } else if (input.actualMinutes !== undefined || input.selectedStandardMinutes !== undefined) {
    fail('existing-group-has-frozen-time')
  }
  const session: TeachingSessionV11 = { id: input.id, ...scopeFields(input.scope), date: input.date,
    lesson: input.lesson === null ? null : structuredClone(input.lesson),
    originalLesson: input.lesson === null ? null : structuredClone(input.lesson),
    timeGroupId: groupId, unitRefs: structuredClone(input.unitRefs), content: input.content,
    note: input.note, nextPlan: input.nextPlan, status: 'active', createdAt: at, updatedAt: at,
    history: [], audit: [{ at, action: 'create', previousRaw: null, detail: '' }] }
  const candidate = { ...data, teachingTimeGroups: groups,
    teachingSessions: [...data.teachingSessions, session] }
  return durable(adjustGroup(candidate, groupId, at, existing ? input.confirmation
    : { approved: true, before: JSON.stringify(groups.at(-1)) }))
}

export function editTeachingSessionV11(data: AppDataV11, input: {
  id: string; expectedRaw: string; at: string; today: string
  content: string; note: string; nextPlan: string | null; unitRefs: SessionUnitRefV11[]
  confirmation?: GroupImpactConfirmationV11
}): AppDataV11 {
  const old = data.teachingSessions.find((x) => x.id === input.id)
  if (!old || JSON.stringify(old) !== input.expectedRaw || old.status !== 'active') fail('stale-session')
  writable(data, old.projectId); stamp(input.at)
  if (old.date > input.today || !validDate(input.today)) fail('future-session')
  if (!input.unitRefs.length && !input.content.trim()) fail('unit-or-content-required')
  const next: TeachingSessionV11 = { ...old, content: input.content, note: input.note,
    nextPlan: input.nextPlan, unitRefs: structuredClone(input.unitRefs), updatedAt: input.at,
    audit: [...old.audit, { at: input.at, action: 'edit', previousRaw: input.expectedRaw, detail: '' }] }
  return durable(adjustGroup({ ...data, teachingSessions: data.teachingSessions.map((x) => x.id === old.id ? next : x) },
    old.timeGroupId, input.at, input.confirmation))
}

export function setTeachingSessionStatusV11(data: AppDataV11, input: {
  id: string; expectedRaw: string; status: 'active' | 'cancelled'; at: string
  confirmation?: GroupImpactConfirmationV11
}): AppDataV11 {
  const old = data.teachingSessions.find((x) => x.id === input.id)
  if (!old || JSON.stringify(old) !== input.expectedRaw || old.status === input.status) fail('stale-session')
  writable(data, old.projectId); stamp(input.at)
  const action = input.status === 'active' ? 'restore' : 'cancel'
  const next: TeachingSessionV11 = { ...old, status: input.status, updatedAt: input.at,
    audit: [...old.audit, { at: input.at, action, previousRaw: input.expectedRaw, detail: '' }] }
  return durable(adjustGroup({ ...data, teachingSessions: data.teachingSessions.map((x) => x.id === old.id ? next : x) },
    old.timeGroupId, input.at, input.confirmation))
}

export function setManualAllocationV11(data: AppDataV11, input: {
  groupId: string; expectedGroupRaw: string; allocations: Array<SessionUnitRefV11 & { minutes: number }>
  at: string; confirmed: true
}): AppDataV11 {
  const group = data.teachingTimeGroups.find((x) => x.id === input.groupId)
  if (!group || JSON.stringify(group) !== input.expectedGroupRaw || !input.confirmed) fail('stale-group')
  writable(data, group.projectId); stamp(input.at)
  const refs = new Set(refSet(data, group.id).map(unitKey))
  const seen = new Set<string>()
  let total = 0
  for (const item of input.allocations) {
    if (!refs.has(unitKey(item)) || seen.has(unitKey(item)) || !minutes(item.minutes)) fail('invalid-allocation')
    seen.add(unitKey(item)); total += item.minutes
  }
  const available = duration(group.snapshot)
  if (available === null || total > available) fail('invalid-allocation-total')
  const next: TeachingTimeGroupV11 = { ...group, allocationMode: 'manual',
    unitMinutes: structuredClone(input.allocations), updatedAt: input.at,
    allocationHistory: [...group.allocationHistory, { at: input.at, action: 'manual',
      previous: structuredClone(group.unitMinutes), next: structuredClone(input.allocations) }] }
  return durable({ ...data, teachingTimeGroups: data.teachingTimeGroups.map((x) => x.id === group.id ? next : x) })
}

/** Relink retains the original date and measurement. A populated target group is a conflict. */
export function relinkTeachingSessionV11(data: AppDataV11, input: {
  id: string; expectedRaw: string; newLesson: TeachingSessionLessonRefV10 | null
  newGroupId: string; at: string; confirmed: true
  sourceConfirmation?: GroupImpactConfirmationV11
}): AppDataV11 {
  const old = data.teachingSessions.find((x) => x.id === input.id)
  if (!old || JSON.stringify(old) !== input.expectedRaw || !input.confirmed) fail('stale-session')
  writable(data, old.projectId); stamp(input.at)
  if (input.newLesson !== null) {
    const override = data.overrides.find((x) => x.id === input.newLesson?.overrideId)
    const targetDate = override?.action === 'move' ? override.target!.date : input.newLesson.occurrenceDate
    lessonOccurrence(data, old, input.newLesson, targetDate)
  }
  if (exact(old.lesson, input.newLesson)) fail('same-lesson')
  const existing = data.teachingTimeGroups.find((g) => !g.retiredAt && sameScope(g, old)
    && (input.newLesson === null ? g.association.kind === 'unlinked' && g.association.sessionId === old.id
      : g.association.kind === 'lesson' && refKey(g.association.lesson) === refKey(input.newLesson)))
  if (existing) fail('target-time-group-conflict')
  newId(data, input.newGroupId)
  const source = data.teachingTimeGroups.find((g) => g.id === old.timeGroupId)
  if (!source) fail('missing-time-group')
  // A split would clone the full historical duration into both groups. Even a
  // cancelled sibling could later restore and double-count that measurement.
  if ((duration(source.snapshot) ?? 0) > 0 && data.teachingSessions.some((s) =>
    s.id !== old.id && s.timeGroupId === source.id)) fail('source-time-group-split-conflict')
  const target: TeachingTimeGroupV11 = { ...structuredClone(source), id: input.newGroupId,
    association: input.newLesson === null ? { kind: 'unlinked', sessionId: old.id }
      : { kind: 'lesson', lesson: structuredClone(input.newLesson) },
    unitMinutes: source.allocationMode === 'manual'
      ? source.unitMinutes.filter((x) => old.unitRefs.some((r) => unitKey(r) === unitKey(x))) : [],
    allocationHistory: [...source.allocationHistory],
    createdAt: input.at, updatedAt: input.at }
  if (!exact(target.unitMinutes, source.unitMinutes)) target.allocationHistory.push({ at: input.at,
    action: 'orphan', previous: structuredClone(source.unitMinutes), next: structuredClone(target.unitMinutes) })
  const next: TeachingSessionV11 = { ...old, lesson: input.newLesson === null ? null : structuredClone(input.newLesson),
    timeGroupId: target.id, updatedAt: input.at,
    audit: [...old.audit, { at: input.at, action: 'relink', previousRaw: input.expectedRaw,
      detail: JSON.stringify({ from: old.lesson, to: input.newLesson, originalTimeGroupId: source.id }) }] }
  let candidate: AppDataV11 = { ...data, teachingTimeGroups: [...data.teachingTimeGroups, target],
    teachingSessions: data.teachingSessions.map((s) => s.id === old.id ? next : s) }
  candidate = adjustGroup(candidate, source.id, input.at, input.sourceConfirmation)
  candidate = adjustGroup(candidate, target.id, input.at,
    { before: JSON.stringify(candidate.teachingTimeGroups.find((g) => g.id === target.id)), approved: true })
  if (!candidate.teachingSessions.some((s) => s.timeGroupId === source.id)) {
    candidate = { ...candidate, teachingTimeGroups: candidate.teachingTimeGroups.map((g) => g.id === source.id
      ? { ...g, retiredAt: input.at } : g) }
  }
  return durable(candidate)
}

/** Relink every member of one measurement atomically; measurement and original evidence remain unchanged. */
export function relinkTeachingGroupV11(data: AppDataV11, input: {
  groupId: string; expectedGroupRaw: string; expectedSessionsRaw: string
  newLesson: TeachingSessionLessonRefV10; at: string; confirmed: true
}): AppDataV11 {
  const group = data.teachingTimeGroups.find((g) => g.id === input.groupId && !g.retiredAt)
  const sessions = data.teachingSessions.filter((s) => s.timeGroupId === input.groupId)
  if (!group || !sessions.length || input.confirmed !== true || JSON.stringify(group) !== input.expectedGroupRaw
    || JSON.stringify(sessions) !== input.expectedSessionsRaw) fail('stale-time-group')
  writable(data, group.projectId); stamp(input.at)
  if (group.association.kind !== 'lesson' || exact(group.association.lesson, input.newLesson)) fail('same-or-unlinked-group')
  const override = data.overrides.find((o) => o.id === input.newLesson.overrideId)
  const targetDate = override?.action === 'move' ? override.target!.date : input.newLesson.occurrenceDate
  lessonOccurrence(data, group, input.newLesson, targetDate)
  if (data.teachingTimeGroups.some((g) => g.id !== group.id && !g.retiredAt && sameScope(g, group)
    && g.association.kind === 'lesson' && refKey(g.association.lesson) === refKey(input.newLesson))) fail('target-time-group-conflict')
  if (sessions.some((s) => input.at <= s.updatedAt)) fail('stale-session-time')
  return durable({ ...data,
    teachingTimeGroups: data.teachingTimeGroups.map((g) => g.id === group.id ? { ...g,
      association: { kind: 'lesson', lesson: structuredClone(input.newLesson) }, updatedAt: input.at } : g),
    teachingSessions: data.teachingSessions.map((s) => s.timeGroupId !== group.id ? s : { ...s,
      lesson: structuredClone(input.newLesson), updatedAt: input.at,
      audit: [...s.audit, { at: input.at, action: 'relink', previousRaw: JSON.stringify(s),
        detail: JSON.stringify({ groupId: group.id, previousGroup: input.expectedGroupRaw,
          sessionIds: sessions.map((member) => member.id), from: group.association, to: input.newLesson }) }] }),
  })
}

/** Time correction is separate from relink and retains the former measurement as evidence. */
export function correctTeachingTimeV11(data: AppDataV11, input: {
  groupId: string; expectedGroupRaw: string; snapshot: TimeSnapshotV11
  standardMinutes: number | null; standardSource: 'configuration' | 'teacher' | 'legacy-unknown'
  at: string; confirmed: true; allocationConfirmation?: GroupImpactConfirmationV11
}): AppDataV11 {
  const group = data.teachingTimeGroups.find((g) => g.id === input.groupId)
  if (!group || JSON.stringify(group) !== input.expectedGroupRaw || !input.confirmed) fail('stale-group')
  writable(data, group.projectId); stamp(input.at)
  if (duration(input.snapshot) === null) {
    if (input.standardMinutes !== null || input.standardSource !== 'legacy-unknown') fail('invalid-basis')
  } else {
    const basis = standardBasis(data, group, input.standardMinutes ?? undefined)
    if (basis.minutes !== input.standardMinutes || basis.source !== input.standardSource) fail('invalid-basis')
  }
  if (group.association.kind === 'lesson' && input.snapshot.kind === 'unlinked-minutes'
    || group.association.kind === 'unlinked' && input.snapshot.kind === 'scheduled') fail('invalid-time-kind')
  const next: TeachingTimeGroupV11 = { ...group, snapshot: structuredClone(input.snapshot),
    standardMinutes: input.standardMinutes, standardSource: input.standardSource, updatedAt: input.at,
    timeHistory: [...group.timeHistory, { at: input.at,
      previousSnapshot: structuredClone(group.snapshot), previousStandardMinutes: group.standardMinutes,
      nextSnapshot: structuredClone(input.snapshot), nextStandardMinutes: input.standardMinutes }] }
  if (group.allocationMode === 'legacy-unverified' && duration(input.snapshot) !== null) {
    next.allocationMode = 'auto'
  }
  const candidate = { ...data, teachingTimeGroups: data.teachingTimeGroups.map((g) => g.id === group.id ? next : g) }
  const adjustedConfirmation = input.allocationConfirmation?.before === input.expectedGroupRaw
    ? { ...input.allocationConfirmation, before: JSON.stringify(next) } : input.allocationConfirmation
  return durable(adjustGroup(candidate, group.id, input.at, adjustedConfirmation))
}

/** Independent high-risk route; the Host must persist with delete-teaching-session evidence. */
export function permanentlyDeleteTeachingSessionV11(data: AppDataV11, input: {
  id: string; expectedRaw: string; at: string; acknowledged: true
  confirmation?: GroupImpactConfirmationV11
}): AppDataV11 {
  const old = data.teachingSessions.find((x) => x.id === input.id)
  if (!old || JSON.stringify(old) !== input.expectedRaw || !input.acknowledged) fail('stale-or-unconfirmed-delete')
  writable(data, old.projectId); stamp(input.at)
  if (data.migrationWarnings.some((w) => w.entityId === old.id)) fail('historical-reference-protected')
  let candidate = { ...data, teachingSessions: data.teachingSessions.filter((s) => s.id !== old.id) }
  candidate = adjustGroup(candidate, old.timeGroupId, input.at, input.confirmation)
  if (!candidate.teachingSessions.some((s) => s.timeGroupId === old.timeGroupId)) {
    candidate = { ...candidate, teachingTimeGroups: candidate.teachingTimeGroups.map((g) => g.id === old.timeGroupId
      ? { ...g, retiredAt: input.at } : g) }
  }
  return durable(candidate)
}

interface Fraction { numerator: bigint; denominator: bigint }
const gcd = (a: bigint, b: bigint): bigint => b === 0n ? a : gcd(b, a % b)
function addRatio(a: Fraction, minutesValue: number, basis: number): Fraction {
  const numerator = a.numerator * BigInt(basis) + BigInt(minutesValue) * a.denominator
  const denominator = a.denominator * BigInt(basis)
  const divisor = gcd(numerator, denominator)
  return { numerator: numerator / divisor, denominator: denominator / divisor }
}
const emptyFraction = (): Fraction => ({ numerator: 0n, denominator: 1n })
function displayFraction(value: Fraction): string {
  const cents = (value.numerator * 200n + value.denominator) / (2n * value.denominator)
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`
}
export interface TeachingStatisticsV11 {
  totalMinutes: number
  unallocatedMinutes: number
  lessons: { numerator: string; denominator: string; display: string }
  unknownTimeGroups: string[]
  units: Array<{ assignmentId: string; unitId: string; minutes: number;
    lessons: { numerator: string; denominator: string; display: string } }>
  chapters: Array<{ assignmentId: string; chapterId: string; minutes: number;
    lessons: { numerator: string; denominator: string; display: string } }>
}
const fractionView = (value: Fraction) => ({ numerator: String(value.numerator),
  denominator: String(value.denominator), display: displayFraction(value) })

/** Sum already-projected snapshot amounts exactly; never rewrite or reallocate source minutes. */
export function sumTeachingAmountsV11(values: readonly { minutes: number; lessons: { numerator: string; denominator: string } }[]) {
  if (!values.length) return null
  let total = emptyFraction(), minutes = 0
  for (const value of values) {
    minutes += value.minutes
    if (!Number.isSafeInteger(minutes)) fail('statistics-overflow')
    const numerator = total.numerator * BigInt(value.lessons.denominator) + BigInt(value.lessons.numerator) * total.denominator
    const denominator = total.denominator * BigInt(value.lessons.denominator)
    const divisor = gcd(numerator, denominator)
    total = { numerator: numerator / divisor, denominator: denominator / divisor }
  }
  return { minutes, lessons: fractionView(total) }
}

/** One authoritative projection: each active group contributes its time once. */
export function projectTeachingStatisticsV11(data: AppDataV11, filter: {
  projectId: string; timetableId: string; classId?: string; subjectId?: string
}): TeachingStatisticsV11 {
  if (!isCompatibleTeachingData(data)) fail('invalid-v11-document')
  let totalMinutes = 0
  let unallocatedMinutes = 0
  let lessons = emptyFraction()
  const unknownTimeGroups: string[] = []
  const units = new Map<string, { ref: SessionUnitRefV11; minutes: number; lessons: Fraction }>()
  const chapters = new Map<string, { assignmentId: string; chapterId: string;
    minutes: number; lessons: Fraction }>()
  for (const group of data.teachingTimeGroups) {
    if (group.retiredAt || group.projectId !== filter.projectId || group.timetableId !== filter.timetableId
      || filter.classId && group.classId !== filter.classId
      || filter.subjectId && group.subjectId !== filter.subjectId
      || !data.teachingSessions.some((s) => s.timeGroupId === group.id && s.status === 'active')) continue
    const value = duration(group.snapshot)
    if (value === null || group.standardMinutes === null) {
      if (group.snapshot.kind === 'legacy-unknown') unknownTimeGroups.push(group.id)
      continue
    }
    if (!Number.isSafeInteger(totalMinutes + value)) fail('statistics-overflow')
    totalMinutes += value
    lessons = addRatio(lessons, value, group.standardMinutes)
    const activeRefs = new Set(refSet(data, group.id).map(unitKey))
    let allocated = 0
    for (const allocation of group.unitMinutes) {
      if (!activeRefs.has(unitKey(allocation))) continue
      if (!Number.isSafeInteger(allocated + allocation.minutes)) fail('statistics-overflow')
      allocated += allocation.minutes
      const key = unitKey(allocation)
      const prior = units.get(key) ?? { ref: allocation, minutes: 0, lessons: emptyFraction() }
      if (!Number.isSafeInteger(prior.minutes + allocation.minutes)) fail('statistics-overflow')
      units.set(key, { ref: prior.ref, minutes: prior.minutes + allocation.minutes,
        lessons: addRatio(prior.lessons, allocation.minutes, group.standardMinutes) })
      const assignment = data.classOutlineAssignments.find((x) => x.id === allocation.assignmentId)
      const chapter = data.outlineRevisions.find((x) => x.id === assignment?.revisionId)?.chapters
        .find((x) => x.units.some((u) => u.id === allocation.unitId))
      if (chapter) {
        const chapterKey = `${allocation.assignmentId}:${chapter.id}`
        const previous = chapters.get(chapterKey) ?? { assignmentId: allocation.assignmentId,
          chapterId: chapter.id, minutes: 0, lessons: emptyFraction() }
        if (!Number.isSafeInteger(previous.minutes + allocation.minutes)) fail('statistics-overflow')
        chapters.set(chapterKey, { ...previous, minutes: previous.minutes + allocation.minutes,
          lessons: addRatio(previous.lessons, allocation.minutes, group.standardMinutes) })
      }
    }
    if (!Number.isSafeInteger(unallocatedMinutes + value - allocated)) fail('statistics-overflow')
    unallocatedMinutes += value - allocated
  }
  return { totalMinutes, unallocatedMinutes, lessons: fractionView(lessons), unknownTimeGroups,
    units: [...units.values()].map((x) => ({ assignmentId: x.ref.assignmentId, unitId: x.ref.unitId,
      minutes: x.minutes, lessons: fractionView(x.lessons) })),
    chapters: [...chapters.values()].map((x) => ({ assignmentId: x.assignmentId,
      chapterId: x.chapterId, minutes: x.minutes, lessons: fractionView(x.lessons) })) }
}

export function classTeachingSessionsV11(data: AppDataV11, filter: {
  projectId: string; timetableId: string; classId?: string; subjectId?: string
  from?: string; through?: string; includeCancelled?: boolean; search?: string
}): TeachingSessionV11[] {
  return data.teachingSessions.filter((s) => s.projectId === filter.projectId
    && s.timetableId === filter.timetableId && (!filter.classId || s.classId === filter.classId)
    && (!filter.subjectId || s.subjectId === filter.subjectId)
    && (!filter.from || s.date >= filter.from) && (!filter.through || s.date <= filter.through)
    && (filter.includeCancelled || s.status === 'active')
    && (!filter.search || `${s.content} ${s.note} ${s.nextPlan ?? ''}`.toLocaleLowerCase()
      .includes(filter.search.toLocaleLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      || a.id.localeCompare(b.id))
}
