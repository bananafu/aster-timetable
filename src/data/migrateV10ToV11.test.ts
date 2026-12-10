import { describe, expect, it } from 'vitest'
import { teachingFixture, createSession, at, uid } from '../test/teachingV10Fixture'
import { applyTeachingMutationV10 } from './teachingMutationsV10'
import { migrateV10ToV11Candidate } from './migrateV10ToV11'
import { isCompatibleAppDataV11 } from './validators/v11'

describe('V10 to V11 pure migration', () => {
  it('preserves every old canonical collection and builds an empty V11 teaching contract', () => {
    const source = teachingFixture().data
    const candidate = migrateV10ToV11Candidate(source)
    expect(isCompatibleAppDataV11(candidate)).toBe(true)
    for (const key of Object.keys(source)) {
      if (key === 'schemaVersion' || key === 'unitProgressStates' || key === 'teachingSessions') continue
      expect(candidate[key as keyof typeof candidate]).toEqual(source[key as keyof typeof source])
    }
    expect(candidate.courseOutlines).toEqual([])
    expect(candidate.teachingTimeGroups).toEqual([])
    expect(migrateV10ToV11Candidate(source)).toEqual(candidate)
    const originalName = source.projects[0].name
    candidate.projects[0].name = 'candidate-only mutation'
    expect(source.projects[0].name).toBe(originalName)
  })

  it('keeps legacy text and lesson history without inventing minutes, basis or outline IDs', () => {
    const base = teachingFixture().data
    const source = applyTeachingMutationV10(base, createSession(base), 0)
    const candidate = migrateV10ToV11Candidate(source)
    expect(isCompatibleAppDataV11(candidate)).toBe(true)
    expect(candidate.teachingSessions[0]).toMatchObject({ id: source.teachingSessions[0].id,
      legacyText: { chapter: 'Chapter 1', unit: 'Unit 1' }, unitRefs: [], nextPlan: null })
    expect(candidate.teachingSessions[0].history).toEqual(source.teachingSessions[0].history)
    expect(candidate.teachingTimeGroups[0]).toMatchObject({ snapshot: { kind: 'legacy-unknown' },
      standardMinutes: null, standardSource: 'legacy-unknown', unitMinutes: [] })
    expect(migrateV10ToV11Candidate(source)).toEqual(candidate)
  })

  it('retains legacy progress IDs and explicit status without assigning an outline unit', () => {
    const { data, scope } = teachingFixture()
    const source = { ...data, unitProgressStates: [{ id: uid(601), ...scope,
      chapter: 'Same name', unit: 'Same name', status: 'completed' as const,
      createdAt: at, updatedAt: at }] }
    const candidate = migrateV10ToV11Candidate(source)
    expect(candidate.unitProgressStates).toEqual([{ ...source.unitProgressStates[0], kind: 'legacy-text' }])
    expect(candidate.classOutlineAssignments).toEqual([])
  })

  it('rejects an unresolved old lesson reference instead of dropping the session', () => {
    const base = teachingFixture().data
    const source = applyTeachingMutationV10(base, createSession(base), 0)
    source.teachingSessions[0].lesson.lessonId = 'missing-lesson'
    expect(() => migrateV10ToV11Candidate(source)).toThrow('invalid-v10-source')
  })

  it('preserves archived source rows and keeps them read-only after migration', () => {
    const source = teachingFixture().data
    const archivedAt = '2027-02-01T00:00:00.000Z'
    source.projects[0].archivedAt = archivedAt
    source.activeProjectId = null
    const candidate = migrateV10ToV11Candidate(source)
    expect(candidate.projects[0]).toEqual(source.projects[0])
    expect(candidate.activeProjectId).toBeNull()
    expect(candidate.subjects).toEqual(source.subjects)
    expect(isCompatibleAppDataV11(candidate)).toBe(true)
  })

  it('keeps identical legacy unit names distinct across class IDs', () => {
    const { data: source, scope } = teachingFixture()
    source.classes.push({ ...source.classes[0], id: 'class-b', name: '102' })
    source.unitProgressStates = [{ id: uid(611), ...scope,
      chapter: 'Fractions', unit: 'Introduction', status: 'in-progress',
      createdAt: at, updatedAt: at },
    { id: uid(612), ...scope, classId: 'class-b',
      chapter: 'Fractions', unit: 'Introduction', status: 'completed',
      createdAt: at, updatedAt: at }]
    const candidate = migrateV10ToV11Candidate(source)
    expect(candidate.unitProgressStates.map((x) => ({ id: x.id, classId: x.classId, status: x.status })))
      .toEqual(source.unitProgressStates.map((x) => ({ id: x.id, classId: x.classId,
        status: x.status })))
    expect(isCompatibleAppDataV11(candidate)).toBe(true)
  })
})
