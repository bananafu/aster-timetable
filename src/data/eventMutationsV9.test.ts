import { describe, expect, it, vi } from 'vitest'
import { createEmptyAppDataV8 } from './storageV8'
import { createBlankProjectV9, createTeacherSubjectV9, createTeacherTimetableV9,
  configureTeacherSubjectV9 } from './teacherSubjectsV9'
import { createClassV9 } from './managementV9'
import { createRecurringLessonV9 } from './lessonMutationsV9'
import { createEventV9, prepareEventDeletionV9, updateEventV9, type EventV9Draft,
  type EventV9DeleteAuthorization, type EventV9Scope } from './eventMutationsV9'
import { fingerprintV7Raw } from './activationV8'
import { V9_AUTO_BACKUP_PREFIX } from './storageV9'
import { asV8ValidationProjection, isCompatibleAppDataV9, isExactAppDataV9EventDeletion,
  isSafeAppDataV9Update } from './validators/v9'
import { selectV9ResolvedEvents } from '../lib/scheduleV9'
import { createFormalEventManagementV9Controller } from '../formalEventManagementV9'
import type { FormalV9HostPort } from '../formalRuntime'
import type { AppDataV9 } from '../types/v9'

const empty = (): AppDataV9 => ({ ...createEmptyAppDataV8(), schemaVersion: 9, subjects: [] })
const draft = (teachingUnitId: string, change: Partial<EventV9Draft> = {}): EventV9Draft => ({
  teachingUnitId, title: '教學會議', type: 'meeting', date: '2026-09-07',
  startTime: '09:00', endTime: '10:00', color: '#647C88', ...change,
})
function fixture() {
  let serial = 0
  const id = () => `event-fixture-${++serial}`
  const project = (name: string) => ({ name, academicYear: 115, semester: 'first' as const,
    startDate: '2026-08-01', endDate: '2027-01-31' })
  let data = createBlankProjectV9(empty(), project('甲專案'), id)
  const projectA = data.activeProjectId!
  const unitA = data.teachingUnits.find((unit) => unit.projectId === projectA)!
  data = createTeacherTimetableV9(data, projectA, { name: '甲課表', teacherName: '甲' }, 'teacher-a')
  data = createTeacherTimetableV9(data, projectA, { name: '乙課表', teacherName: '乙' }, 'teacher-b')
  data = createBlankProjectV9(data, project('乙專案'), id)
  const projectB = data.activeProjectId!
  const unitB = data.teachingUnits.find((unit) => unit.projectId === projectB)!
  data = createTeacherTimetableV9(data, projectB, { name: '丙課表', teacherName: '丙' }, 'teacher-c')
  const scope: EventV9Scope = { projectId: projectA, timetableId: 'teacher-a' }
  return { data, scope, projectA, projectB, unitA, unitB }
}
const code = (operation: () => unknown) => {
  try { operation() } catch (cause) { return (cause as { code?: string }).code }
  return 'no-error'
}

describe('Formal V9 one-day Event domain', () => {
  it('keeps one Activity ID for all-day spans and timed overnight spans without persisted placeholder times', () => {
    const f = fixture()
    const { startTime: _start, endTime: _end, ...base } = draft(f.unitA.id,
      { type: 'activity', date: '2026-09-06' })
    void _start; void _end
    const allDay = createEventV9(f.data, f.scope,
      { ...base, endDate: '2026-09-09', allDay: true }, 'all-day')
    expect(allDay.events[0]).toMatchObject({ id: 'all-day', date: '2026-09-06',
      endDate: '2026-09-09', allDay: true })
    expect('startTime' in allDay.events[0]).toBe(false)
    expect('endTime' in allDay.events[0]).toBe(false)
    expect(selectV9ResolvedEvents(allDay, { ...f.scope, teachingUnitId: null }, '2026-09-08')
      .map((item) => item.id)).toEqual(['all-day'])
    expect(selectV9ResolvedEvents(allDay,
      { projectId: f.projectA, timetableId: 'teacher-b', teachingUnitId: null }, '2026-09-08')).toEqual([])
    expect(selectV9ResolvedEvents(allDay,
      { projectId: f.projectB, timetableId: 'teacher-c', teachingUnitId: null }, '2026-09-08')).toEqual([])
    const projected = asV8ValidationProjection(allDay)
    expect(projected.events[0]).toMatchObject({ startTime: '00:00', endTime: '23:59' })
    expect('startTime' in allDay.events[0]).toBe(false)
    const timed = createEventV9(allDay, f.scope, draft(f.unitA.id, {
      type: 'activity', date: '2026-09-07', endDate: '2026-09-08',
      startTime: '23:30', endTime: '00:15',
    }), 'overnight')
    expect(isCompatibleAppDataV9(timed)).toBe(true)
    expect(timed.events[1]).toMatchObject({ id: 'overnight', endDate: '2026-09-08',
      startTime: '23:30', endTime: '00:15' })
    expect(isSafeAppDataV9Update(allDay, timed)).toBe(true)
    const edited = updateEventV9(timed, f.scope, 'all-day', draft(f.unitA.id,
      { type: 'activity', date: '2026-09-07', startTime: '09:00', endTime: '10:00' }))
    expect(edited.events[0]).toMatchObject({ id: 'all-day', startTime: '09:00', endTime: '10:00' })
    expect('allDay' in edited.events[0]).toBe(false)
    expect('endDate' in edited.events[0]).toBe(false)
    expect(edited.events[1]).toEqual(timed.events[1])
  })

  it('rejects invalid span endpoints, all-day times, and multi-day Meetings', () => {
    const f = fixture()
    const activity = draft(f.unitA.id, { type: 'activity' })
    for (const changed of [{ endDate: '2026-09-06' }, { endDate: '2027-02-01' },
      { endDate: '2026-02-30' }, { endDate: '2026-09-08', startTime: '25:00' }]) {
      expect(code(() => createEventV9(f.data, f.scope, { ...activity, ...changed }, 'invalid')))
        .not.toBe('no-error')
    }
    expect(code(() => createEventV9(f.data, f.scope,
      { ...activity, allDay: true }, 'invalid'))).toBe('invalid-draft')
    expect(code(() => createEventV9(f.data, f.scope,
      { ...activity, endDate: '2026-09-08', type: 'meeting' }, 'invalid'))).toBe('invalid-draft')
    expect(code(() => createEventV9(f.data, f.scope,
      { ...activity, endTime: '08:00' }, 'invalid'))).toBe('invalid-draft')
  })
  it('keeps an all-day Activity intact through a V8-backed Lesson mutation', () => {
    const f = fixture()
    const { startTime: _start, endTime: _end, ...fields } = draft(f.unitA.id,
      { type: 'activity', title: '跨日全天', date: '2026-09-07' })
    void _start; void _end
    let data = createEventV9(f.data, f.scope,
      { ...fields, endDate: '2026-09-09', allDay: true }, 'protected-activity')
    const original = data.events[0]
    data = createTeacherSubjectV9(data, f.projectA, 'teacher-a', {
      name: '數學', shortName: '數', color: '#223344',
      applicableSchoolLevels: [f.unitA.schoolLevel] }, 'new-subject')
    data = createClassV9(data, f.projectA, { teachingUnitId: f.unitA.id, name: '一甲' }, 'new-class')
    data = configureTeacherSubjectV9(data, f.projectA, 'teacher-a', f.unitA.id,
      'new-subject', 'new-relation')
    data = createRecurringLessonV9(data,
      { projectId: f.projectA, timetableId: 'teacher-a', teachingUnitId: f.unitA.id }, {
        projectId: f.projectA, timetableId: 'teacher-a', teachingUnitId: f.unitA.id,
        subjectId: 'new-subject', classId: 'new-class', day: 1,
        periodId: f.unitA.periods[0].id, weekPattern: 'every',
      }, 'new-lesson')
    expect(data.events).toEqual([original])
    expect(data.events[0]).not.toHaveProperty('startTime')
    expect(isCompatibleAppDataV9(data)).toBe(true)
  })
  it.each(['meeting', 'activity'] as const)('prepares only the authorized %s disappearance', (type) => {
    const f = fixture()
    const owned = createEventV9(f.data, f.scope, draft(f.unitA.id, { type }), 'target')
    const withOther = createEventV9(owned, { projectId: f.projectB, timetableId: 'teacher-c' },
      draft(f.unitB.id, { title: '其他專案' }), 'other')
    const authorization = { eventId: 'target', eventType: type, projectId: f.projectA,
      timetableId: 'teacher-a', teachingUnitId: f.unitA.id, originalRevision: 7,
      originalEventRaw: JSON.stringify(withOther.events[0]), ownershipStatus: 'resolved' as const }
    const deleted = prepareEventDeletionV9(withOther, authorization)
    expect(deleted.events).toEqual([withOther.events[1]])
    expect(deleted.recurringLessons).toEqual(withOther.recurringLessons)
    expect(deleted.oneOffLessons).toEqual(withOther.oneOffLessons)
    expect(deleted.projects).toEqual(withOther.projects)
    expect(deleted.timetables).toEqual(withOther.timetables)
    expect(isCompatibleAppDataV9(deleted)).toBe(true)
    expect(isExactAppDataV9EventDeletion(withOther, deleted, 'target')).toBe(true)
    expect(isSafeAppDataV9Update(withOther, deleted)).toBe(false)
    expect(isExactAppDataV9EventDeletion(withOther,
      { ...deleted, events: [] }, 'target')).toBe(false)
    expect(isExactAppDataV9EventDeletion(withOther,
      { ...deleted, projects: deleted.projects.map((item) => ({ ...item, name: 'changed' })) },
      'target')).toBe(false)
    expect(code(() => prepareEventDeletionV9(withOther,
      { ...authorization, eventId: 'other' }))).toBe('invalid-authorization')
  })

  it('rejects changed identity, foreign ownership, unresolved Event and migration evidence', () => {
    const f = fixture()
    const owned = createEventV9(f.data, f.scope, draft(f.unitA.id), 'target')
    const base = { eventId: 'target', eventType: 'meeting' as const, projectId: f.projectA,
      timetableId: 'teacher-a', teachingUnitId: f.unitA.id, originalRevision: 3,
      originalEventRaw: JSON.stringify(owned.events[0]), ownershipStatus: 'resolved' as const }
    for (const changed of [
      { eventId: '' }, { eventId: 'missing' }, { eventType: 'activity' as const },
      { projectId: f.projectB }, { timetableId: 'teacher-b' }, { teachingUnitId: f.unitB.id },
      { originalEventRaw: '{}' },
    ]) expect(code(() => prepareEventDeletionV9(owned, { ...base, ...changed }))).not.toBe('no-error')
    const unresolved = { ...owned, events: [{ ...owned.events[0], ownershipStatus: 'unresolved' as const,
      timetableId: undefined, ownershipIssue: { reason: 'missing-timetable' as const,
        candidateTimetableIds: [] } }] } as AppDataV9
    expect(code(() => prepareEventDeletionV9(unresolved, base))).not.toBe('no-error')
    const withWarning = { ...owned, migrationWarnings: [{ id: 'warning', entityType: 'event' as const,
      entityId: 'target', message: 'historical evidence' }] }
    expect(code(() => prepareEventDeletionV9(withWarning, base))).toBe('referenced-warning')
    const ambiguous = { ...owned, migrationWarnings: [{ id: 'warning', entityType: 'lesson' as const,
      entityId: 'target', message: 'ambiguous evidence' }] }
    expect(code(() => prepareEventDeletionV9(ambiguous, base))).toBe('referenced-warning')
    const unrelated = { ...owned, migrationWarnings: [{ id: 'warning', entityType: 'event' as const,
      entityId: 'other', message: 'other evidence' }] }
    expect(prepareEventDeletionV9(unrelated,
      { ...base, originalEventRaw: JSON.stringify(unrelated.events[0]) }).migrationWarnings)
      .toEqual(unrelated.migrationWarnings)
  })

  it('rejects a Lesson change attached to the one-Event candidate', () => {
    const f = fixture()
    let data = createTeacherSubjectV9(f.data, f.projectA, 'teacher-a', {
      name: '數學', shortName: '數', color: '#223344',
      applicableSchoolLevels: [f.unitA.schoolLevel] }, 'subject')
    data = createClassV9(data, f.projectA, { teachingUnitId: f.unitA.id, name: '一甲' }, 'class')
    data = configureTeacherSubjectV9(data, f.projectA, 'teacher-a', f.unitA.id, 'subject', 'relation')
    const lessonScope = { projectId: f.projectA, timetableId: 'teacher-a', teachingUnitId: f.unitA.id }
    data = createRecurringLessonV9(data, lessonScope, { ...lessonScope, subjectId: 'subject',
      classId: 'class', day: 1, periodId: f.unitA.periods[0].id, weekPattern: 'every' }, 'lesson')
    data = createEventV9(data, f.scope, draft(f.unitA.id), 'target')
    const authorization = { eventId: 'target', eventType: 'meeting' as const,
      projectId: f.projectA, timetableId: 'teacher-a', teachingUnitId: f.unitA.id,
      originalRevision: 4, originalEventRaw: JSON.stringify(data.events[0]),
      ownershipStatus: 'resolved' as const }
    const candidate = prepareEventDeletionV9(data, authorization)
    expect(candidate.recurringLessons).toEqual(data.recurringLessons)
    expect(isExactAppDataV9EventDeletion(data, { ...candidate, recurringLessons: [] }, 'target'))
      .toBe(false)
  })
  it('creates resolved Meeting and Activity without changing other owners or the schema', () => {
    const f = fixture()
    const meeting = createEventV9(f.data, f.scope, draft(f.unitA.id), 'meeting-a')
    const activity = createEventV9(meeting, f.scope,
      draft(f.unitA.id, { type: 'activity', title: '校慶' }), 'activity-a')
    expect(isCompatibleAppDataV9(activity)).toBe(true)
    expect(activity.schemaVersion).toBe(9)
    expect(activity.events).toMatchObject([
      { id: 'meeting-a', projectId: f.projectA, timetableId: 'teacher-a',
        teachingUnitId: f.unitA.id, ownershipStatus: 'resolved', type: 'meeting', origin: 'user' },
      { id: 'activity-a', projectId: f.projectA, timetableId: 'teacher-a',
        teachingUnitId: f.unitA.id, ownershipStatus: 'resolved', type: 'activity', origin: 'user' },
    ])
    expect(selectV9ResolvedEvents(activity, { ...f.scope, teachingUnitId: null },
      '2026-09-07').map((item) => item.id)).toEqual(['meeting-a', 'activity-a'])
    expect(selectV9ResolvedEvents(activity, { projectId: f.projectA, timetableId: 'teacher-b',
      teachingUnitId: null })).toEqual([])
    expect(selectV9ResolvedEvents(activity, { projectId: f.projectB, timetableId: 'teacher-c',
      teachingUnitId: null })).toEqual([])
    expect(selectV9ResolvedEvents(activity, { ...f.scope, teachingUnitId: null },
      '2026-09-08')).toEqual([])
    expect(f.data.events).toEqual([])
  })

  it.each(['meeting', 'activity'] as const)('edits %s by ID while preserving identity and other Events', (type) => {
    const f = fixture()
    const first = createEventV9(f.data, f.scope, draft(f.unitA.id, { type }), 'target')
    const withOther = createEventV9(first, { projectId: f.projectB, timetableId: 'teacher-c' },
      draft(f.unitB.id, { title: '其他專案' }), 'other')
    const changed = updateEventV9(withOther, f.scope, 'target', draft(f.unitA.id, {
      type, title: '更新名稱', date: '2026-09-08', startTime: '13:15', endTime: '14:45',
      location: '會議室', notes: '備註', color: '#A66D52',
    }))
    expect(changed.events[0]).toMatchObject({ id: 'target', type, title: '更新名稱',
      date: '2026-09-08', startTime: '13:15', endTime: '14:45',
      projectId: f.projectA, timetableId: 'teacher-a', teachingUnitId: f.unitA.id })
    expect(changed.events[1]).toEqual(withOther.events[1])
    expect(selectV9ResolvedEvents(changed, { ...f.scope, teachingUnitId: null },
      '2026-09-08').map((item) => item.id)).toEqual(['target'])
    expect(selectV9ResolvedEvents(changed, { ...f.scope, teachingUnitId: null },
      '2026-09-07')).toEqual([])
    expect(isCompatibleAppDataV9(changed)).toBe(true)
  })

  it('rejects absent scope, unset term, invalid date/time, unsupported recurrence and duplicate IDs', () => {
    const f = fixture()
    const original = JSON.stringify(f.data)
    expect(code(() => createEventV9(f.data, { projectId: null, timetableId: 'teacher-a' },
      draft(f.unitA.id), 'new'))).toBe('invalid-scope')
    expect(code(() => createEventV9(f.data, { projectId: f.projectA, timetableId: null },
      draft(f.unitA.id), 'new'))).toBe('invalid-scope')
    expect(code(() => createEventV9(f.data, f.scope, draft(f.unitB.id), 'new'))).toBe('invalid-scope')
    expect(code(() => createEventV9(f.data, f.scope,
      draft(f.unitA.id, { date: '2026-02-30' }), 'new'))).toBe('invalid-date')
    expect(code(() => createEventV9(f.data, f.scope,
      draft(f.unitA.id, { date: '2027-02-01' }), 'new'))).toBe('invalid-date')
    expect(code(() => createEventV9(f.data, f.scope,
      draft(f.unitA.id, { startTime: '10:00', endTime: '09:00' }), 'new'))).toBe('invalid-draft')
    expect(code(() => createEventV9(f.data, f.scope,
      draft(f.unitA.id, { startTime: '25:00' }), 'new'))).toBe('invalid-draft')
    expect(code(() => createEventV9(f.data, f.scope,
      { ...draft(f.unitA.id), recurrence: 'weekly' } as EventV9Draft, 'new'))).toBe('invalid-draft')
    expect(code(() => createEventV9(f.data, f.scope, draft(f.unitA.id, { type: 'task' }), 'new')))
      .toBe('invalid-draft')
    expect(code(() => createEventV9(f.data, f.scope, draft(f.unitA.id), f.unitA.id)))
      .toBe('id-collision')
    const unset = { ...f.data, projects: f.data.projects.map((item) => item.id === f.projectA
      ? { ...item, term: null } : item) }
    expect(code(() => createEventV9(unset, f.scope, draft(f.unitA.id), 'new'))).toBe('invalid-scope')
    expect(JSON.stringify(f.data)).toBe(original)
  })

  it('blocks missing, unresolved, cross-owner and ownership-changing edits', () => {
    const f = fixture()
    const owned = createEventV9(f.data, f.scope, draft(f.unitA.id), 'owned')
    const unresolved = { ...owned, events: [...owned.events, {
      id: 'unresolved', projectId: f.projectA, teachingUnitId: null, title: '待確認',
      type: 'meeting' as const, date: '2026-09-07', startTime: '09:00', endTime: '10:00',
      color: '#647C88', ownershipStatus: 'unresolved' as const,
      ownershipIssue: { reason: 'missing-teaching-unit' as const,
        candidateTimetableIds: ['teacher-a', 'teacher-b'] },
    }] }
    expect(isCompatibleAppDataV9(unresolved)).toBe(true)
    const unchanged = JSON.stringify(unresolved.events)
    expect(code(() => updateEventV9(unresolved, f.scope, 'absent', draft(f.unitA.id)))).toBe('not-found')
    expect(code(() => updateEventV9(unresolved, f.scope, 'unresolved', draft(f.unitA.id))))
      .toBe('invalid-scope')
    expect(code(() => updateEventV9(unresolved,
      { projectId: f.projectA, timetableId: 'teacher-b' }, 'owned', draft(f.unitA.id))))
      .toBe('invalid-scope')
    expect(code(() => updateEventV9(unresolved,
      { projectId: f.projectB, timetableId: 'teacher-c' }, 'owned', draft(f.unitA.id))))
      .toBe('invalid-scope')
    expect(code(() => updateEventV9(unresolved, f.scope, 'owned', draft(f.unitB.id))))
      .toBe('invalid-scope')
    expect(code(() => updateEventV9(unresolved, f.scope, 'owned',
      draft(f.unitA.id, { type: 'activity' })))).toBe('invalid-scope')
    expect(JSON.stringify(unresolved.events)).toBe(unchanged)
  })
})

function hostFixture(initial: AppDataV9) {
  let document = initial
  let revision = 0
  let writable = true
  let pending = false
  let reject = false
  let wrongReceipt = false
  let hold: Promise<void> | null = null
  const update = vi.fn(async (produce: (current: AppDataV9) => AppDataV9) => {
    const next = produce(document)
    if (hold) await hold
    if (reject) throw new Error('persistence-rejected')
    if (wrongReceipt) return { raw: JSON.stringify(next), revision: revision + 2, attemptId: 'bad' }
    document = next; revision += 1
    return { raw: JSON.stringify(next), revision, attemptId: `event-${revision}` }
  })
  const deleteResolvedEventInternal = vi.fn(async (authorization: EventV9DeleteAuthorization) => {
    const before = document
    const beforeRevision = revision
    const next = prepareEventDeletionV9(before, authorization)
    if (hold) await hold
    if (reject) throw new Error('persistence-rejected')
    if (document !== before || revision !== beforeRevision) throw new Error('stale-snapshot')
    if (wrongReceipt) return { raw: JSON.stringify(next), revision: revision + 2, attemptId: 'bad' }
    document = next; revision += 1
    const raw = JSON.stringify(before)
    const mutationAttemptId = '00000000-0000-4000-8000-000000000001'
    return { raw: JSON.stringify(next), revision, attemptId: `event-${revision}`,
      mutationAttemptId, preMutationBackup: { key: `${V9_AUTO_BACKUP_PREFIX}${mutationAttemptId}`,
        mutationAttemptId, operation: 'delete-event' as const, revision: beforeRevision,
        digest: await fingerprintV7Raw(raw), rawDocument: raw } }
  })
  const host = { get document() { return document }, status: 'active' as const,
    get writable() { return writable }, get pending() { return pending },
    receipt: null, get revision() { return revision }, errorCode: null, update,
    deleteResolvedEventInternal,
  } satisfies FormalV9HostPort
  return { host, update, deleteResolvedEventInternal, document: () => document, revision: () => revision,
    replace(next: AppDataV9) { document = next; revision += 1 },
    revoke() { writable = false }, busy() { pending = true },
    reject() { reject = true }, mismatch() { wrongReceipt = true },
    hold(promise: Promise<void>) { hold = promise },
  }
}

describe('Formal V9 Event controller', () => {
  it('creates and edits through ordinary Host receipts', async () => {
    const f = fixture()
    const state = hostFixture(f.data)
    const actions = createFormalEventManagementV9Controller(state.host, () => 'new-event', f.scope)
    const created = await actions.createMeeting(draft(f.unitA.id))
    expect(created).toMatchObject({ affectedId: 'new-event', selection: f.scope,
      receipt: { revision: 1, attemptId: 'event-1' } })
    expect(state.update).toHaveBeenCalledTimes(1)
    const next = createFormalEventManagementV9Controller(state.host, () => 'unused', f.scope)
    const edited = await next.updateMeeting('new-event', draft(f.unitA.id, { title: '改名' }))
    expect(edited.document.events[0].title).toBe('改名')
    expect(state.revision()).toBe(2)
    const activity = await createFormalEventManagementV9Controller(state.host,
      () => 'activity', f.scope).createActivity(draft(f.unitA.id))
    expect(activity.document.events[1].type).toBe('activity')
    const updated = await createFormalEventManagementV9Controller(state.host,
      () => 'unused', f.scope).updateActivity('activity', draft(f.unitA.id, { title: '活動改名' }))
    expect(updated.document.events[1].title).toBe('活動改名')
  })

  it('fails closed for stale selection/revision, readonly, pending and persistence rejection', async () => {
    const f = fixture()
    let selected: EventV9Scope = f.scope
    const selection = hostFixture(f.data)
    const held = createFormalEventManagementV9Controller(selection.host, () => 'new', f.scope,
      () => selected)
    selected = { projectId: f.projectB, timetableId: 'teacher-c' }
    await expect(held.createMeeting(draft(f.unitA.id))).rejects.toMatchObject({ code: 'invalid-scope' })
    expect(selection.update).not.toHaveBeenCalled()
    const stale = hostFixture(f.data)
    const old = createFormalEventManagementV9Controller(stale.host, () => 'new', f.scope)
    stale.replace({ ...f.data, events: [] })
    await expect(old.createMeeting(draft(f.unitA.id))).rejects.toMatchObject({ code: 'stale-document' })
    const readonly = hostFixture(f.data)
    readonly.revoke()
    await expect(createFormalEventManagementV9Controller(readonly.host, () => 'new', f.scope)
      .createMeeting(draft(f.unitA.id))).rejects.toMatchObject({ code: 'not-writable' })
    const pending = hostFixture(f.data)
    pending.busy()
    await expect(createFormalEventManagementV9Controller(pending.host, () => 'new', f.scope)
      .createMeeting(draft(f.unitA.id))).rejects.toMatchObject({ code: 'duplicate-submit' })
    const rejected = hostFixture(f.data)
    rejected.reject()
    await expect(createFormalEventManagementV9Controller(rejected.host, () => 'new', f.scope)
      .createMeeting(draft(f.unitA.id))).rejects.toThrow('persistence-rejected')
    expect(rejected.document()).toBe(f.data)
    expect(rejected.revision()).toBe(0)
    const mismatch = hostFixture(f.data)
    mismatch.mismatch()
    await expect(createFormalEventManagementV9Controller(mismatch.host, () => 'new', f.scope)
      .createMeeting(draft(f.unitA.id))).rejects.toMatchObject({ code: 'receipt-mismatch' })
    expect(mismatch.document()).toBe(f.data)
  })

  it('rejects a second submit while the first Host write is pending', async () => {
    const f = fixture()
    const state = hostFixture(f.data)
    let release!: () => void
    state.hold(new Promise<void>((resolve) => { release = resolve }))
    const actions = createFormalEventManagementV9Controller(state.host,
      () => 'first', f.scope)
    const first = actions.createMeeting(draft(f.unitA.id))
    await expect(actions.createMeeting(draft(f.unitA.id))).rejects.toMatchObject({ code: 'duplicate-submit' })
    release()
    await expect(first).resolves.toMatchObject({ affectedId: 'first' })
    expect(state.update).toHaveBeenCalledTimes(1)
  })

  it('rejects invalid domain candidates before persistence', async () => {
    const f = fixture()
    const state = hostFixture(f.data)
    await expect(createFormalEventManagementV9Controller(state.host, () => 'new', f.scope)
      .createActivity(draft(f.unitA.id, { date: '2027-02-01' })))
      .rejects.toMatchObject({ code: 'invalid-date' })
    expect(state.document()).toBe(f.data)
    expect(state.revision()).toBe(0)
  })
})

function deletionFixture() {
  const f = fixture()
  let data = createEventV9(f.data, f.scope, draft(f.unitA.id), 'meeting')
  data = createEventV9(data, f.scope, draft(f.unitA.id, { type: 'activity' }), 'activity')
  data = createEventV9(data, { projectId: f.projectA, timetableId: 'teacher-b' },
    draft(f.unitA.id), 'other-teacher')
  data = createEventV9(data, { projectId: f.projectB, timetableId: 'teacher-c' },
    draft(f.unitB.id), 'other-project')
  return { ...f, data }
}

describe('Formal V9 protected Event deletion controller', () => {
  it.each([['meeting', 'deleteMeeting'], ['activity', 'deleteActivity']] as const)(
    'deletes only %s through the protected Host receipt', async (eventId, action) => {
      const f = deletionFixture()
      const state = hostFixture(f.data)
      const actions = createFormalEventManagementV9Controller(state.host, () => 'unused', f.scope)
      const result = await actions[action](eventId)
      expect(result).toMatchObject({ affectedId: eventId, selection: f.scope,
        selectionCurrent: true, receipt: { revision: 1,
          preMutationBackup: { operation: 'delete-event', revision: 0 } } })
      expect(result.document.events.map((item) => item.id))
        .toEqual(f.data.events.filter((item) => item.id !== eventId).map((item) => item.id))
      expect(selectV9ResolvedEvents(result.document, { ...f.scope, teachingUnitId: null })
        .some((item) => item.id === eventId)).toBe(false)
      expect(state.deleteResolvedEventInternal).toHaveBeenCalledTimes(1)
      expect(state.update).not.toHaveBeenCalled()
      const repeated = createFormalEventManagementV9Controller(state.host, () => 'unused', f.scope)
      await expect(repeated[action](eventId)).rejects.toMatchObject({ code: 'not-found' })
    })

  it('rejects missing, wrong kind, foreign scope, unresolved and referenced Events', async () => {
    const f = deletionFixture()
    const state = hostFixture(f.data)
    const actions = createFormalEventManagementV9Controller(state.host, () => 'unused', f.scope)
    await expect(actions.deleteMeeting('')).rejects.toMatchObject({ code: 'invalid-authorization' })
    await expect(actions.deleteMeeting('missing')).rejects.toMatchObject({ code: 'not-found' })
    await expect(actions.deleteMeeting('activity')).rejects.toMatchObject({ code: 'invalid-authorization' })
    await expect(actions.deleteActivity('meeting')).rejects.toMatchObject({ code: 'invalid-authorization' })
    await expect(actions.deleteMeeting('other-teacher')).rejects.toMatchObject({ code: 'invalid-authorization' })
    await expect(actions.deleteMeeting('other-project')).rejects.toMatchObject({ code: 'invalid-authorization' })
    const wrongTable = createFormalEventManagementV9Controller(state.host, () => 'unused',
      { projectId: f.projectA, timetableId: 'teacher-b' })
    await expect(wrongTable.deleteMeeting('meeting')).rejects.toMatchObject({ code: 'invalid-authorization' })
    const wrongProject = createFormalEventManagementV9Controller(state.host, () => 'unused',
      { projectId: f.projectB, timetableId: 'teacher-c' })
    await expect(wrongProject.deleteMeeting('meeting')).rejects.toMatchObject({ code: 'invalid-authorization' })
    const unresolved = { ...f.data, events: [...f.data.events, {
      id: 'unresolved', projectId: f.projectA, teachingUnitId: null, title: '待確認',
      type: 'meeting' as const, date: '2026-09-07', startTime: '09:00', endTime: '10:00',
      color: '#647C88', ownershipStatus: 'unresolved' as const,
      ownershipIssue: { reason: 'missing-teaching-unit' as const,
        candidateTimetableIds: ['teacher-a', 'teacher-b'] },
    }] }
    const unresolvedState = hostFixture(unresolved)
    await expect(createFormalEventManagementV9Controller(unresolvedState.host, () => 'unused', f.scope)
      .deleteMeeting('unresolved')).rejects.toMatchObject({ code: 'invalid-authorization' })
    const warned = { ...f.data, migrationWarnings: [{ id: 'warning', entityType: 'event' as const,
      entityId: 'meeting', message: 'historical evidence' }] }
    const warnedState = hostFixture(warned)
    await expect(createFormalEventManagementV9Controller(warnedState.host, () => 'unused', f.scope)
      .deleteMeeting('meeting')).rejects.toMatchObject({ code: 'referenced-warning' })
    expect(state.deleteResolvedEventInternal).not.toHaveBeenCalled()
    expect(unresolvedState.deleteResolvedEventInternal).not.toHaveBeenCalled()
    expect(warnedState.deleteResolvedEventInternal).not.toHaveBeenCalled()
  })

  it('blocks stale, readonly, pending and Hosts without protected deletion', async () => {
    const f = deletionFixture()
    const stale = hostFixture(f.data)
    const old = createFormalEventManagementV9Controller(stale.host, () => 'unused', f.scope)
    stale.replace({ ...f.data, projects: [...f.data.projects] })
    await expect(old.deleteMeeting('meeting')).rejects.toMatchObject({ code: 'stale-document' })
    const readonly = hostFixture(f.data)
    readonly.revoke()
    await expect(createFormalEventManagementV9Controller(readonly.host, () => 'unused', f.scope)
      .deleteMeeting('meeting')).rejects.toMatchObject({ code: 'not-writable' })
    const pending = hostFixture(f.data)
    pending.busy()
    await expect(createFormalEventManagementV9Controller(pending.host, () => 'unused', f.scope)
      .deleteMeeting('meeting')).rejects.toMatchObject({ code: 'duplicate-submit' })
    const absent = hostFixture(f.data)
    const withoutCapability: FormalV9HostPort = { ...absent.host, deleteResolvedEventInternal: undefined }
    await expect(createFormalEventManagementV9Controller(withoutCapability, () => 'unused', f.scope)
      .deleteMeeting('meeting')).rejects.toMatchObject({ code: 'backup-required' })
  })

  it.each(['project', 'timetable'] as const)('rejects a captured callback after %s changes', async (kind) => {
    const f = deletionFixture()
    const state = hostFixture(f.data)
    let selected: EventV9Scope = f.scope
    const old = createFormalEventManagementV9Controller(state.host, () => 'unused', f.scope,
      () => selected)
    selected = kind === 'project'
      ? { projectId: f.projectB, timetableId: 'teacher-c' }
      : { projectId: f.projectA, timetableId: 'teacher-b' }
    await expect(old.deleteMeeting('meeting')).rejects.toMatchObject({ code: 'invalid-scope' })
    expect(state.deleteResolvedEventInternal).not.toHaveBeenCalled()
  })

  it.each(['project', 'timetable'] as const)(
    'reports persisted deletion for its captured scope when %s changes during the write', async (kind) => {
      const f = deletionFixture()
      const state = hostFixture(f.data)
      let selected: EventV9Scope = f.scope
      let release!: () => void
      state.hold(new Promise<void>((resolve) => { release = resolve }))
      const actions = createFormalEventManagementV9Controller(state.host, () => 'unused', f.scope,
        () => selected)
      const first = actions.deleteMeeting('meeting')
      await expect(actions.deleteMeeting('meeting')).rejects.toMatchObject({ code: 'duplicate-submit' })
      selected = kind === 'project'
        ? { projectId: f.projectB, timetableId: 'teacher-c' }
        : { projectId: f.projectA, timetableId: 'teacher-b' }
      release()
      const result = await first
      expect(result).toMatchObject({ affectedId: 'meeting', selection: f.scope,
        selectionCurrent: false, receipt: { revision: 1 } })
      expect(state.document().events.some((item) => item.id === 'meeting')).toBe(false)
    })

  it('rejects an external revision during the pending protected write', async () => {
    const f = deletionFixture()
    const state = hostFixture(f.data)
    let release!: () => void
    state.hold(new Promise<void>((resolve) => { release = resolve }))
    const actions = createFormalEventManagementV9Controller(state.host, () => 'unused', f.scope)
    const first = actions.deleteMeeting('meeting')
    state.replace({ ...f.data, projects: [...f.data.projects] })
    release()
    await expect(first).rejects.toThrow('stale-snapshot')
    expect(state.document().events.some((item) => item.id === 'meeting')).toBe(true)
  })

  it('propagates persistence failures and rejects a mismatched deletion receipt', async () => {
    const f = deletionFixture()
    for (const message of ['backup-failure', 'backup-readback-failure', 'write-failure',
      'rollback-failure', 'post-write-state-unknown']) {
      const state = hostFixture(f.data)
      state.deleteResolvedEventInternal.mockRejectedValueOnce(new Error(message))
      await expect(createFormalEventManagementV9Controller(state.host, () => 'unused', f.scope)
        .deleteMeeting('meeting')).rejects.toThrow(message)
      expect(state.document()).toBe(f.data)
    }
    const mismatch = hostFixture(f.data)
    mismatch.mismatch()
    await expect(createFormalEventManagementV9Controller(mismatch.host, () => 'unused', f.scope)
      .deleteMeeting('meeting')).rejects.toMatchObject({ code: 'receipt-mismatch' })
  })
})
