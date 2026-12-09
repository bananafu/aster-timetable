import { describe, expect, it } from 'vitest'
import { applyTeachingMutationV10, readClassUnitProgressV10, queryClassTeachingHistoryV10,
  readTeachingSessionV10, queryLessonTeachingSessionsV10, queryTeachingLessonCandidatesV10,
  previewTeachingSessionRelinkV10, previewTeachingSessionDeletionV10, prepareTeachingSessionDeletionV10,
  type TeachingMutationV10 } from './teachingMutationsV10'
import { isCompatibleAppDataV10, isSafeAppDataV10Update } from './validators/v10'
import { mergeV9ResultIntoV10, projectV10ToV9 } from './v10Projection'
import { moveOccurrenceV9, swapOccurrencesV9, cancelOccurrenceV9, permanentlyUpdateLessonV9,
  createRecurringLessonV9, replaceOccurrenceV9 } from './lessonMutationsV9'
import { teachingFixture, snap, createSession, uid, at, later, last } from '../test/teachingV10Fixture'
import { archiveProjectV9, createClassV9 } from './managementV9'
import { createBlankProjectV9, createTeacherTimetableV9, createTeacherSubjectV9, configureTeacherSubjectV9 } from './teacherSubjectsV9'

describe('V10 teaching Domain CRUD', () => {
  it('reads legacy chapter, unit and history with unknown status and leaves it intact', () => {
    const { data, scope } = teachingFixture()
    const raw = JSON.stringify(data)
    const read = readClassUnitProgressV10(data, scope)
    expect(read.states).toEqual([])
    expect(read.legacy).toEqual([{ progress: data.teachingProgress[0], status: null }])
    read.legacy[0].progress.content.note = 'external edit'
    expect(JSON.stringify(data)).toBe(raw)
  })

  it('creates and updates exactly the three confirmed statuses without rewriting legacy progress', () => {
    const f = teachingFixture()
    let data = f.data
    for (const [index, status] of (['not-started', 'in-progress', 'completed'] as const).entries()) {
      const command: TeachingMutationV10 = { action: 'set-unit-status', scope: f.scope, snapshot: snap(data),
        id: uid(10), chapter: 'Chapter 1', unit: 'Unit 1', status, confirmed: true,
        at: [at, later, last][index] }
      data = applyTeachingMutationV10(data, command, 0)
      expect(readClassUnitProgressV10(data, f.scope).states[0].status).toBe(status)
      expect(data.teachingProgress).toEqual(f.data.teachingProgress)
    }
    expect(data.unitProgressStates).toHaveLength(1)
    expect(data.unitProgressStates[0].createdAt).toBe(at)
    expect(() => applyTeachingMutationV10(f.data, { action: 'set-unit-status', scope: f.scope,
      snapshot: snap(f.data), id: uid(10), chapter: 'C', unit: 'U', status: 'completed', confirmed: false, at }, 0))
      .toThrow('confirmation-required')
  })

  it('creates two independent same-day records and reads the exact lesson instance', () => {
    const { data, scope } = teachingFixture()
    const first = applyTeachingMutationV10(data, createSession(data), 0)
    const second = applyTeachingMutationV10(first, createSession(first, 1), 0)
    expect(queryClassTeachingHistoryV10(second, scope).map((item) => item.id)).toEqual([uid(1), uid(2)])
    expect(queryLessonTeachingSessionsV10(second, scope, second.teachingSessions[1].lesson)).toEqual([second.teachingSessions[1]])
    expect(second.unitProgressStates).toEqual([])
    expect(second.teachingProgress).toEqual(data.teachingProgress)
    expect(second.events).toEqual(data.events)
    expect(() => applyTeachingMutationV10(first, { ...createSession(first), id: uid(3) }, 0)).toThrow('unsafe-teaching-update')
  })

  it('edits, cancels and restores while retaining ID, original lesson, creation and append-only history', () => {
    const f = teachingFixture()
    let data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    const original = structuredClone(data.teachingSessions[0])
    const draft = { date: original.date, chapter: 'C2', unit: 'U2', content: 'Edited', note: 'Note' }
    data = applyTeachingMutationV10(data, { action: 'edit-session', scope: f.scope, snapshot: snap(data),
      id: original.id, content: draft, at: later }, 0)
    data = applyTeachingMutationV10(data, { action: 'cancel-session', scope: f.scope, snapshot: snap(data),
      id: original.id, confirmed: true, at: last }, 0)
    expect(queryClassTeachingHistoryV10(data, f.scope, true)).toEqual([])
    expect(queryClassTeachingHistoryV10(data, f.scope)).toHaveLength(1)
    expect(data.teachingSessions[0]).toMatchObject({ ...draft, id: original.id, originalLesson: original.lesson,
      createdAt: original.createdAt, status: 'cancelled', history: [{ at: later, action: 'edit' }, { at: last, action: 'cancel' }] })
    data = applyTeachingMutationV10(data, { action: 'restore-session', scope: f.scope, snapshot: snap(data),
      id: original.id, confirmed: true, at: '2026-10-20T04:00:00.000Z' }, 0)
    expect(queryClassTeachingHistoryV10(data, f.scope, true)).toHaveLength(1)
    expect(data.teachingSessions[0].history.at(-1)?.action).toBe('restore')
    expect(isSafeAppDataV10Update(data, { ...data, teachingSessions: [] })).toBe(false)
    expect(isSafeAppDataV10Update(data, { ...data, teachingSessions: [{ ...data.teachingSessions[0], history: [] }] })).toBe(false)
  })

  it.each(['cancel-session', 'restore-session', 'relink-session'] as const)('rejects unconfirmed %s', (action) => {
    const f = teachingFixture()
    const data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    expect(() => applyTeachingMutationV10(data, { action, scope: f.scope, snapshot: snap(data), id: uid(1),
      confirmed: false, at: later, lesson: { kind: 'one-off', lessonId: uid(100), occurrenceDate: '2026-10-20' },
      candidateDate: '2026-10-20' }, 0)).toThrow('confirmation-required')
  })

  it('relinks to a make-up lesson only after confirmation, preserving actual date and original history', () => {
    const f = teachingFixture()
    const data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    const preview = previewTeachingSessionRelinkV10(data, f.scope, uid(1), '2026-10-20', 7)
    expect(preview.originalLesson).toEqual(data.teachingSessions[0].originalLesson)
    expect(preview.candidates).toHaveLength(1)
    expect(preview.candidates[0].occurrence).toMatchObject({ kind: 'one-off', purpose: 'make-up', relatedRecurringLessonId: 'lesson-0' })
    const next = applyTeachingMutationV10(data, { action: 'relink-session', scope: f.scope, snapshot: preview.snapshot,
      id: uid(1), lesson: preview.candidates[0].lesson, candidateDate: '2026-10-20', confirmed: true, at: later }, 7)
    expect(next.teachingSessions[0]).toMatchObject({ date: '2026-10-19', originalLesson: data.teachingSessions[0].lesson,
      lesson: preview.candidates[0].lesson, history: [{ at: later, action: 'relink',
        previousLesson: data.teachingSessions[0].lesson, nextLesson: preview.candidates[0].lesson }] })
    expect(queryLessonTeachingSessionsV10(next, f.scope, data.teachingSessions[0].lesson, true)).toHaveLength(1)
    expect(next.unitProgressStates).toEqual(data.unitProgressStates)
  })

  it('offers moved targets and reciprocal swap instances while keeping the old session unchanged', () => {
    const f = teachingFixture()
    const data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    const moved = mergeV9ResultIntoV10(data, moveOccurrenceV9(projectV10ToV9(data), f.scope,
      'lesson-0', '2026-10-19', { date: '2026-10-21', periodId: f.unit.periods[0].id }, 'move'))
    expect(moved.teachingSessions).toEqual(data.teachingSessions)
    expect(queryTeachingLessonCandidatesV10(moved, f.scope, '2026-10-19').map((item) => item.lesson.lessonId)).toEqual(['lesson-1'])
    const target = queryTeachingLessonCandidatesV10(moved, f.scope, '2026-10-21')[0]
    expect(target.lesson).toEqual({ kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19', overrideId: 'move' })
    const relinked = applyTeachingMutationV10(moved, { action: 'relink-session', scope: f.scope, snapshot: snap(moved),
      id: uid(1), lesson: target.lesson, candidateDate: '2026-10-21', confirmed: true, at: later }, 0)
    expect(relinked.teachingSessions[0].date).toBe('2026-10-19')
    const swapped = mergeV9ResultIntoV10(data, swapOccurrencesV9(projectV10ToV9(data), f.scope,
      { firstLessonId: 'lesson-0', firstDate: '2026-10-19', secondLessonId: 'lesson-1', secondDate: '2026-10-19' },
      { groupId: 'swap', firstOverrideId: 'swap-a', secondOverrideId: 'swap-b' }))
    expect(queryTeachingLessonCandidatesV10(swapped, f.scope, '2026-10-19')).toHaveLength(2)
    expect(queryTeachingLessonCandidatesV10(swapped, f.scope, '2026-10-19').every((item) =>
      item.occurrence.kind === 'recurring' && item.occurrence.movementRole === 'target')).toBe(true)
    expect(swapped.teachingSessions).toEqual(data.teachingSessions)
  })

  it('does not offer cancelled, wrong-day, out-of-term or obsolete-version instances', () => {
    const f = teachingFixture()
    const data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    const cancelled = mergeV9ResultIntoV10(data, cancelOccurrenceV9(projectV10ToV9(data), f.scope,
      'lesson-0', '2026-10-19', 'cancel'))
    expect(queryTeachingLessonCandidatesV10(cancelled, f.scope, '2026-10-19').map((item) => item.lesson.lessonId)).toEqual(['lesson-1'])
    for (const date of ['2026-10-18', '2026-02-01', '2026-02-30']) {
      expect(queryTeachingLessonCandidatesV10(data, f.scope, date)).toEqual([])
    }
    const draft = { ...f.scope, day: 1 as const, periodId: f.unit.periods[0].id, weekPattern: 'every' as const }
    const versioned = mergeV9ResultIntoV10(data, permanentlyUpdateLessonV9(projectV10ToV9(data), f.scope,
      'lesson-0', '2026-10-26', draft, 'lesson-new'))
    expect(versioned.teachingSessions).toEqual(data.teachingSessions)
    expect(queryTeachingLessonCandidatesV10(versioned, f.scope, '2026-10-26').map((item) => item.lesson.lessonId)).toContain('lesson-new')
    const command = createSession(versioned)
    if (command.action !== 'create-session') throw new Error('fixture')
    expect(() => applyTeachingMutationV10(versioned, { ...command, id: uid(3),
      content: { ...command.content, date: '2026-10-26' }, lesson: { ...command.lesson, occurrenceDate: '2026-10-26' } }, 0))
      .toThrow('invalid-lesson-candidate')
  })

  it('separates Project/Timetable/Class/Subject ownership and archive reads from writes', () => {
    const f = teachingFixture()
    const data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    for (const scope of [{ ...f.scope, projectId: 'other' }, { ...f.scope, timetableId: 'teacher-b' },
      { ...f.scope, classId: 'other' }, { ...f.scope, teachingUnitId: 'other' }, { ...f.scope, subjectId: 'other' }]) {
      expect(() => queryClassTeachingHistoryV10(data, scope)).toThrow('invalid-scope')
      expect(() => applyTeachingMutationV10(data, { ...createSession(data, 1), scope }, 0)).toThrow('invalid-scope')
    }
    const archived = mergeV9ResultIntoV10(data, archiveProjectV9(projectV10ToV9(data), f.scope.projectId, later))
    expect(queryClassTeachingHistoryV10(archived, f.scope)).toHaveLength(1)
    expect(() => applyTeachingMutationV10(archived, createSession(archived, 1), 0)).toThrow('archived-project')
    expect(() => prepareTeachingSessionDeletionV10(archived, { action: 'delete-teaching-session', scope: f.scope,
      snapshot: snap(archived), id: uid(1), originalSessionRaw: JSON.stringify(data.teachingSessions[0]),
      confirmed: true, confirmationSessionId: uid(1) }, 0)).toThrow('archived-project')
  })

  it('rejects stale source/revision, timestamp rollback, invalid statuses and duplicate IDs', () => {
    const f = teachingFixture()
    const data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    expect(() => applyTeachingMutationV10(data, createSession(f.data, 1), 0)).toThrow('stale-snapshot')
    expect(() => applyTeachingMutationV10(data, createSession(data, 1), 1)).toThrow('stale-snapshot')
    expect(() => applyTeachingMutationV10(data, { action: 'cancel-session', scope: f.scope, snapshot: snap(data),
      id: uid(1), confirmed: true, at }, 0)).toThrow('unsafe-teaching-update')
    expect(() => applyTeachingMutationV10(data, { ...createSession(data, 1), id: uid(1) }, 0)).toThrow('unsafe-teaching-update')
    expect(isCompatibleAppDataV10({ ...data, teachingSessions: [{ ...data.teachingSessions[0], status: 'deleted' }] })).toBe(false)
    expect(() => applyTeachingMutationV10(data, { action: 'set-unit-status', scope: f.scope, snapshot: snap(data),
      id: uid(10), chapter: 'C', unit: 'U', status: 'paused' as never, confirmed: true, at }, 0)).toThrow('unsafe-teaching-update')
    expect(readTeachingSessionV10(data, f.scope, uid(1))).toEqual(data.teachingSessions[0])
  })

  it('requires separate delete authority and second confirmation; checks references and removes only one row', () => {
    const f = teachingFixture()
    let data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    data = applyTeachingMutationV10(data, createSession(data, 1), 0)
    const preview = previewTeachingSessionDeletionV10(data, f.scope, uid(1), 9)
    const authorization = { ...preview, confirmed: true, confirmationSessionId: uid(1) }
    expect(() => prepareTeachingSessionDeletionV10(data, { ...authorization, confirmed: false }, 9)).toThrow('confirmation-required')
    expect(() => prepareTeachingSessionDeletionV10(data, { ...authorization, confirmationSessionId: uid(2) }, 9)).toThrow('delete-authorization-required')
    expect(() => prepareTeachingSessionDeletionV10(data, { ...authorization, originalSessionRaw: '{}' }, 9)).toThrow('stale-session')
    const blocked = { ...data, migrationWarnings: [{ id: 'warning', entityType: 'lesson' as const,
      entityId: uid(1), message: 'Retained evidence' }] }
    expect(previewTeachingSessionDeletionV10(blocked, f.scope, uid(1), 9).references).toEqual(['warning'])
    expect(() => prepareTeachingSessionDeletionV10(blocked, { ...authorization, snapshot: snap(blocked, 9) }, 9)).toThrow('referenced-session')
    const next = prepareTeachingSessionDeletionV10(data, authorization, 9)
    expect(next).toEqual({ ...data, teachingSessions: [data.teachingSessions[1]] })
    expect(isSafeAppDataV10Update(data, next)).toBe(false)
  })

  it('isolates records between valid teacher scopes and valid Project scopes', () => {
    const f = teachingFixture()
    let data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    let legacy = createTeacherSubjectV9(projectV10ToV9(data), f.scope.projectId, 'teacher-b', {
      name: 'Other math', shortName: 'OM', color: '#123456', applicableSchoolLevels: [f.unit.schoolLevel] }, 'subject-b')
    legacy = configureTeacherSubjectV9(legacy, f.scope.projectId, 'teacher-b', f.unit.id, 'subject-b', 'relation-b')
    data = mergeV9ResultIntoV10(data, legacy)
    const otherTeacher = { ...f.scope, timetableId: 'teacher-b', subjectId: 'subject-b' }
    expect(queryClassTeachingHistoryV10(data, otherTeacher)).toEqual([])
    expect(readClassUnitProgressV10(data, otherTeacher)).toEqual({ states: [], legacy: [] })
    expect(() => readTeachingSessionV10(data, otherTeacher, uid(1))).toThrow('session-not-found')
    let serial = 0
    legacy = createBlankProjectV9(legacy, { name: 'Other project', academicYear: 115, semester: 'first',
      startDate: f.unit.startDate, endDate: f.unit.endDate }, () => `other-project-${++serial}`)
    const projectId = legacy.activeProjectId!
    const unit = legacy.teachingUnits.find((item) => item.projectId === projectId)!
    legacy = createTeacherTimetableV9(legacy, projectId, { name: 'Other', teacherName: 'Other' }, 'other-teacher')
    legacy = createTeacherSubjectV9(legacy, projectId, 'other-teacher', { name: 'Math', shortName: 'M',
      color: '#123456', applicableSchoolLevels: [unit.schoolLevel] }, 'other-subject')
    legacy = configureTeacherSubjectV9(legacy, projectId, 'other-teacher', unit.id, 'other-subject', 'other-relation')
    legacy = createClassV9(legacy, projectId, { teachingUnitId: unit.id, name: '101' }, 'other-class')
    data = mergeV9ResultIntoV10(data, legacy)
    const otherProject = { projectId, timetableId: 'other-teacher', teachingUnitId: unit.id,
      classId: 'other-class', subjectId: 'other-subject' }
    expect(queryClassTeachingHistoryV10(data, otherProject)).toEqual([])
    expect(() => applyTeachingMutationV10(data, { action: 'cancel-session', scope: otherProject,
      snapshot: snap(data), id: uid(1), confirmed: true, at: later }, 0)).toThrow('session-not-found')
  })

  it('creates a one-off make-up record independently of the cancelled original', () => {
    const f = teachingFixture()
    const data = mergeV9ResultIntoV10(f.data, cancelOccurrenceV9(projectV10ToV9(f.data), f.scope,
      'lesson-0', '2026-10-19', 'cancel'))
    const candidate = queryTeachingLessonCandidatesV10(data, f.scope, '2026-10-20')[0]
    const command = createSession(data)
    if (command.action !== 'create-session') throw new Error('fixture')
    const next = applyTeachingMutationV10(data, { ...command, lesson: candidate.lesson,
      content: { ...command.content, date: '2026-10-20' } }, 0)
    expect(next.teachingSessions[0].lesson.kind).toBe('one-off')
    expect(next.overrides).toEqual(data.overrides)
    expect(next.unitProgressStates).toEqual([])
  })

  it('uses effective replacement Class/Subject and rejects an unrelated override ID', () => {
    const f = teachingFixture()
    let legacy = createClassV9(projectV10ToV9(f.data), f.scope.projectId,
      { teachingUnitId: f.unit.id, name: '102' }, 'class-b')
    legacy = replaceOccurrenceV9(legacy, f.scope, 'lesson-0', '2026-10-19',
      { classId: 'class-b', subjectId: f.scope.subjectId }, 'replacement')
    const data = mergeV9ResultIntoV10(f.data, legacy)
    const scope = { ...f.scope, classId: 'class-b' }
    const candidate = queryTeachingLessonCandidatesV10(data, scope, '2026-10-19')[0]
    const command = createSession(data)
    if (command.action !== 'create-session') throw new Error('fixture')
    const next = applyTeachingMutationV10(data, { ...command, scope, lesson: candidate.lesson }, 0)
    expect(next.teachingSessions[0].classId).toBe('class-b')
    expect(isCompatibleAppDataV10({ ...next, teachingSessions: [{ ...next.teachingSessions[0],
      lesson: { ...candidate.lesson, overrideId: 'unrelated' } }] })).toBe(false)
  })

  it('respects A/B week instances when offering and creating records', () => {
    const f = teachingFixture()
    let legacy = projectV10ToV9(f.data)
    legacy = { ...legacy, teachingUnits: legacy.teachingUnits.map((item) => item.id === f.unit.id
      ? { ...item, weekCycle: { enabled: true, anchorDate: '2026-10-19', anchorPattern: 'A' as const } } : item) }
    legacy = createRecurringLessonV9(legacy, f.scope, { ...f.scope, day: 2, periodId: f.unit.periods[1].id, weekPattern: 'A' }, 'a-week')
    const data = mergeV9ResultIntoV10(f.data, legacy)
    expect(queryTeachingLessonCandidatesV10(data, f.scope, '2026-10-20').map((item) => item.lesson.lessonId)).toContain('a-week')
    expect(queryTeachingLessonCandidatesV10(data, f.scope, '2026-10-27')).toEqual([])
  })

  it.each([undefined, null, false, 'paused', ['completed'], { status: 'completed' }])(
    'rejects non-contract unit status %j without coercion', (status) => {
      const f = teachingFixture()
      expect(() => applyTeachingMutationV10(f.data, { action: 'set-unit-status', scope: f.scope,
        snapshot: snap(f.data), id: uid(10), chapter: 'C', unit: 'U', status: status as never,
        confirmed: true, at }, 0)).toThrow('unsafe-teaching-update')
    })

  it('rejects coerced session statuses and history actions during JSON validation', () => {
    const f = teachingFixture()
    const data = applyTeachingMutationV10(f.data, createSession(f.data), 0)
    const row = data.teachingSessions[0]
    expect(isCompatibleAppDataV10({ ...data, teachingSessions: [{ ...row, status: ['active'] }] })).toBe(false)
    expect(isCompatibleAppDataV10({ ...data, teachingSessions: [{ ...row, updatedAt: later,
      history: [{ at: later, action: ['edit'] }] }] })).toBe(false)
  })
})
