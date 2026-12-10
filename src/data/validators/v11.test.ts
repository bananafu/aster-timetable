import { describe, expect, it } from 'vitest'
import { at, teachingFixture, uid } from '../../test/teachingV10Fixture'
import { migrateV10ToV11Candidate } from '../migrateV10ToV11'
import { createTeachingSessionV11 } from '../teachingDomainV11'
import { isCompatibleAppDataV11, isSafeAppDataV11Update } from './v11'

describe('V11 canonical validation and immutable history', () => {
  it('rejects duplicate lesson time groups and fabricated historical time', () => {
    const { data: source, scope } = teachingFixture()
    const base = migrateV10ToV11Candidate(source)
    const recorded = createTeachingSessionV11(base, { id: uid(801), groupId: uid(802), scope,
      date: '2026-10-19', today: '2026-10-20', at,
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
      unitRefs: [], content: 'Lesson', note: '', nextPlan: null })
    expect(isCompatibleAppDataV11(recorded)).toBe(true)
    const duplicate = structuredClone(recorded)
    duplicate.teachingTimeGroups.push({ ...duplicate.teachingTimeGroups[0], id: uid(803) })
    expect(isCompatibleAppDataV11(duplicate)).toBe(false)
    const fabricated = structuredClone(recorded)
    fabricated.teachingTimeGroups[0].standardMinutes = null
    expect(isCompatibleAppDataV11(fabricated)).toBe(false)
    const rewritten = structuredClone(recorded)
    if (rewritten.teachingTimeGroups[0].snapshot.kind !== 'scheduled') throw new Error('fixture')
    rewritten.teachingTimeGroups[0].snapshot.durationMinutes = 45
    expect(isCompatibleAppDataV11(rewritten)).toBe(false)
  })

  it('does not treat an imported historical revision rewrite as an ordinary safe update', () => {
    const { data: source } = teachingFixture()
    const base = migrateV10ToV11Candidate(source)
    const changed = structuredClone(base)
    changed.projects[0].name = 'Changed old project'
    expect(isCompatibleAppDataV11(changed)).toBe(true)
    expect(isSafeAppDataV11Update(base, changed)).toBe(false)
  })
})
