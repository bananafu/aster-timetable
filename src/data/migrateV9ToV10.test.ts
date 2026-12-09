import { describe, expect, it } from 'vitest'
import { createEmptyAppDataV9 } from './storageV9'
import { migrateV9ToV10Candidate } from './migrateV9ToV10'
import { isCompatibleAppDataV10, isSafeAppDataV10Update } from './validators/v10'
import { configureTeacherSubjectV9, createBlankProjectV9, createTeacherSubjectV9,
  createTeacherTimetableV9 } from './teacherSubjectsV9'
import { createEventV9 } from './eventMutationsV9'
import { copyProjectV9, createClassV9 } from './managementV9'
import { mergeV9ResultIntoV10, projectV10ToV9 } from './v10Projection'
import { createRecurringLessonV9 } from './lessonMutationsV9'
import type { TeachingSessionV10, UnitProgressStateV10 } from '../types/v10'

describe('pure V9 to V10 candidate', () => {
  it('preserves all V9 entities and all-day Activity bytes while adding empty progress collections', () => {
    let serial = 0
    const id = () => `v10-candidate-${++serial}`
    let source = createBlankProjectV9(createEmptyAppDataV9(), { name: '原專案',
      academicYear: 115, semester: 'first', startDate: '2026-08-01', endDate: '2027-01-31' }, id)
    const projectId = source.activeProjectId!
    const unitId = source.teachingUnits[0].id
    source = createTeacherTimetableV9(source, projectId, { name: '教師', teacherName: '甲' }, id())
    source = createEventV9(source, { projectId, timetableId: source.timetables[0].id }, {
      teachingUnitId: unitId, type: 'activity', title: '全天', date: '2026-10-01',
      endDate: '2026-10-03', allDay: true, color: '#123456',
    }, id())
    const sourceRaw = JSON.stringify(source)
    const result = migrateV9ToV10Candidate(source)
    expect(isCompatibleAppDataV10(result)).toBe(true)
    expect(result.schemaVersion).toBe(10)
    expect(result.unitProgressStates).toEqual([])
    expect(result.teachingSessions).toEqual([])
    expect(result.events).toEqual(source.events)
    expect(result.events[0]).not.toHaveProperty('startTime')
    expect(JSON.stringify(source)).toBe(sourceRaw)
    const { schemaVersion: _version, unitProgressStates: _states, teachingSessions: _sessions, ...preserved } = result
    void _version; void _states; void _sessions
    const { schemaVersion: _oldVersion, ...original } = source
    void _oldVersion
    expect(preserved).toEqual(original)
  })

  it('rejects malformed V9 sources and malformed V10 progress status', () => {
    const source = createEmptyAppDataV9()
    expect(() => migrateV9ToV10Candidate({ ...source, schemaVersion: 8 } as never)).toThrow('invalid-v9-source')
    const migrated = migrateV9ToV10Candidate(source)
    expect(isCompatibleAppDataV10({ ...migrated, unitProgressStates: [{ status: 'paused' }] })).toBe(false)
    expect(isCompatibleAppDataV10({ ...migrated, teachingSessions: [{}] })).toBe(false)
  })

  it('accepts two distinct same-day sessions and protects ownership, state and history', () => {
    let serial = 0
    const id = () => `v10-teaching-${++serial}`
    let source = createBlankProjectV9(createEmptyAppDataV9(), { name: '教學專案',
      academicYear: 115, semester: 'first', startDate: '2026-08-01', endDate: '2027-01-31' }, id)
    const projectId = source.activeProjectId!
    const unit = source.teachingUnits[0]
    source = createTeacherTimetableV9(source, projectId, { name: '甲課表', teacherName: '甲' }, 'teacher-a')
    source = createTeacherSubjectV9(source, projectId, 'teacher-a', { name: '數學', shortName: '數',
      color: '#123456', applicableSchoolLevels: [unit.schoolLevel] }, 'subject-a')
    source = configureTeacherSubjectV9(source, projectId, 'teacher-a', unit.id, 'subject-a', 'relation-a')
    source = createClassV9(source, projectId, { teachingUnitId: unit.id, name: '一甲' }, 'class-a')
    source = createRecurringLessonV9(source, { projectId, timetableId: 'teacher-a', teachingUnitId: unit.id }, {
      projectId, timetableId: 'teacher-a', teachingUnitId: unit.id, classId: 'class-a',
      subjectId: 'subject-a', day: 1, periodId: unit.periods[0].id, weekPattern: 'every',
    }, 'lesson-a')
    source = createRecurringLessonV9(source, { projectId, timetableId: 'teacher-a', teachingUnitId: unit.id }, {
      projectId, timetableId: 'teacher-a', teachingUnitId: unit.id, classId: 'class-a',
      subjectId: 'subject-a', day: 1, periodId: unit.periods[1].id, weekPattern: 'every',
    }, 'lesson-b')
    const base = migrateV9ToV10Candidate(source)
    const at = '2026-10-20T01:00:00.000Z'
    const scope = { projectId, timetableId: 'teacher-a', teachingUnitId: unit.id,
      classId: 'class-a', subjectId: 'subject-a' }
    const state: UnitProgressStateV10 = { id: '123e4567-e89b-42d3-a456-426614174111', ...scope,
      chapter: '第一章', unit: '一', status: 'not-started', createdAt: at, updatedAt: at }
    const ref = { kind: 'recurring' as const, lessonId: 'lesson-a', occurrenceDate: '2026-10-19' }
    const first: TeachingSessionV10 = { id: '123e4567-e89b-42d3-a456-426614174112', ...scope,
      date: '2026-10-19', lesson: ref, originalLesson: ref, chapter: '第一章', unit: '一',
      content: '第一堂', note: '', status: 'active', createdAt: at, updatedAt: at, history: [] }
    const second = { ...first, id: '123e4567-e89b-42d3-a456-426614174113',
      lesson: { ...ref, lessonId: 'lesson-b' }, originalLesson: { ...ref, lessonId: 'lesson-b' },
      content: '第二堂' }
    const next = { ...base, unitProgressStates: [state], teachingSessions: [first, second] }
    expect(isCompatibleAppDataV10(next)).toBe(true)
    expect(isCompatibleAppDataV10({ ...next, teachingSessions: [first,
      { ...second, lesson: ref }] })).toBe(false)
    expect(isSafeAppDataV10Update(base, next)).toBe(true)
    expect(isCompatibleAppDataV10({ ...next, unitProgressStates: [{ ...state, status: 'paused' }] })).toBe(false)
    expect(isCompatibleAppDataV10({ ...next, teachingSessions: [{ ...first, timetableId: 'other' }] })).toBe(false)
    expect(isSafeAppDataV10Update(next, { ...next, teachingSessions: [first] })).toBe(false)
    const copied = copyProjectV9(projectV10ToV9(next), { sourceProjectId: projectId,
      name: '新學期', academicYear: 116, semester: 'second', units: [{ sourceUnitId: unit.id,
        sourceEffectiveDate: '2026-10-19', startDate: '2027-02-01', endDate: '2027-07-31',
        anchorDate: '2027-02-01', anchorPattern: 'A' }] }, id)
    const merged = mergeV9ResultIntoV10(next, copied)
    expect(merged.unitProgressStates).toEqual(next.unitProgressStates)
    expect(merged.teachingSessions).toEqual(next.teachingSessions)
    expect(isCompatibleAppDataV10(merged)).toBe(true)
  })
})
