import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage, stubTeachingLock } from '../test/teachingV10Fixture'
import { initializeV11PreviewFixture, scopedV11PreviewStore, createV11PreviewFixture } from './v11PreviewFixture'
import { createTeachingHostV11 } from './teachingHostV11'
import { updateTeachingUnitV9, createSchoolV9, createTeachingUnitV9 } from './managementV9'
import { projectV11ToV9 } from './validators/v11'
import { isSafeAppDataV9Update } from './validators/v9'
import { updateTeachingUnitV8 } from './academicSettingsV8'
import { asV8ValidationProjection } from './validators/v9'
import { teachingCandidatesV11, teachingScopeV11 } from '../teachingUIV11'
import { groupPendingChaptersV11, parseOutlinePlanningPayloadV11 } from './outlinePlanningV11'

beforeEach(() => stubTeachingLock())
afterEach(() => vi.unstubAllGlobals())
async function ready() {
  const store = scopedV11PreviewStore(memoryStorage())
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store)
  return { store, host, base: await host.read() }
}
const draft = (u: ReturnType<typeof createV11PreviewFixture>['teachingUnits'][number]) => ({
  schoolId: u.schoolId, name: u.name, schoolLevel: u.schoolLevel, startDate: u.startDate, endDate: u.endDate,
  weekCycle: u.weekCycle, periods: u.periods,
})

describe('R3 integrated referenced period updates', () => {
  it('reproduces the old blanket guard and permits exact period edits without changing historical teaching snapshots', async () => {
    const { host, base } = await ready(), unit = base.data.teachingUnits[0]
    const scope = teachingScopeV11(base.data, base.data.activeProjectId!, 'preview-timetable-a', 'preview-class-a', 'preview-subject-a')!
    const lesson = teachingCandidatesV11(base.data, scope, '2026-03-03')[0].lesson
    await host.createSession(base, { scope, id: crypto.randomUUID(), groupId: crypto.randomUUID(), lesson,
      date: '2026-03-03', at: '2026-03-04T00:00:00.000Z', content: 'history', note: '', nextPlan: null, unitRefs: [] })
    const before = await host.read(), periods = unit.periods.map((p, i) => i === 0 ? { ...p, label: '早課', startTime: '08:00' } : p)
    expect(() => updateTeachingUnitV8(asV8ValidationProjection(projectV11ToV9(before.data)), unit.projectId, unit.id, { ...draft(unit), periods })).toThrow('引用')
    await host.manage(before, (d) => updateTeachingUnitV9(d, unit.projectId, unit.id, { ...draft(unit), periods }))
    const after = await host.read()
    expect(after.data.teachingUnits[0].periods).toEqual(periods)
    expect(after.data.teachingUnits[1]).toEqual(before.data.teachingUnits[1])
    expect(after.data.teachingSessions).toEqual(before.data.teachingSessions)
    expect(after.data.teachingTimeGroups).toEqual(before.data.teachingTimeGroups)
    expect(after.data.recurringLessons).toEqual(before.data.recurringLessons)
  })
  it('allows safe addition/removal but rejects source/target/OneOff reference deletion and structural changes', async () => {
    const { host, base } = await ready(), u = base.data.teachingUnits[0], p = u.periods
    const extra = { id: 900, order: 900, label: '晚課', startTime: '20:00', endTime: '20:45' }
    await host.manage(base, (d) => updateTeachingUnitV9(d, u.projectId, u.id, { ...draft(u), periods: [...p, extra] }))
    const added = await host.read()
    await host.manage(added, (d) => updateTeachingUnitV9(d, u.projectId, u.id, draft(u)))
    const current = await host.read()
    for (const period of p.slice(0, 2)) await expect(host.manage(current, (d) => updateTeachingUnitV9(d, u.projectId, u.id,
      { ...draft(u), periods: p.filter((x) => x.id !== period.id) }))).rejects.toThrow()
    await expect(host.manage(current, (d) => updateTeachingUnitV9(d, u.projectId, u.id,
      { ...draft(u), weekCycle: { ...u.weekCycle, anchorPattern: 'B' } }))).rejects.toThrow('引用')
    const v9 = projectV11ToV9(current.data)
    expect(isSafeAppDataV9Update(v9, { ...v9, teachingUnits: v9.teachingUnits.map((x) => x.id === u.id
      ? { ...x, periods: p.map((x, i) => i === 0 ? { ...x, endTime: '23:55' } : x) } : x) })).toBe(false)
    expect((await host.read()).expected).toEqual(current.expected)
  })
  it('rejects a newly introduced cross-school teacher collision and arbitrary edits bundled with periods', async () => {
    const { host, base } = await ready(), u = base.data.teachingUnits[0]
    await host.manage(base, (d) => ({ ...d, oneOffLessons: [...d.oneOffLessons, { ...d.oneOffLessons[0], id: 'collision',
      date: '2026-03-16', time: { mode: 'custom', startTime: '07:30', endTime: '08:05' } }] }))
    const current = await host.read(), periods = u.periods.map((p, i) => i === 0 ? { ...p, startTime: '07:30' } : p)
    await expect(host.manage(current, (d) => updateTeachingUnitV9(d, u.projectId, u.id, { ...draft(u), periods }))).rejects.toThrow('衝堂')
    const v9 = projectV11ToV9(current.data)
    expect(isSafeAppDataV9Update(v9, { ...v9, events: [], teachingUnits: v9.teachingUnits.map((x) => x.id === u.id ? { ...x, periods } : x) })).toBe(false)
    expect((await host.read()).expected).toEqual(current.expected)
  })
})

describe('R3 atomic school and owned configuration deletion', () => {
  it.each([0, 1, 2])('removes a school with %i unreferenced levels with one revision and complete backup', async (count) => {
    const { host, base, store } = await ready(), p = base.data.activeProjectId!, source = base.data.teachingUnits[0]
    await host.manage(base, (d) => {
      let next = createSchoolV9(d, p, { name: 'delete school', color: '#123456' }, 'delete-school')
      for (let i = 0; i < count; i++) next = createTeachingUnitV9(next, p,
        { ...draft(source), schoolId: 'delete-school', schoolLevel: i === 0 ? 'junior-high' : 'senior-high' }, `delete-unit-${i}`)
      return next
    })
    const before = await host.read(), auth = { kind: 'school' as const, projectId: p, id: 'delete-school',
      originalRaw: JSON.stringify(before.data.schools.find((s) => s.id === 'delete-school')), originalRevision: before.expected.revision, confirmed: true as const }
    const r = await host.deleteAcademicResource(before, auth), after = await host.read()
    expect(r.revision).toBe(before.expected.revision + 1)
    expect(after.data).toEqual({ ...before.data, schools: before.data.schools.filter((s) => s.id !== 'delete-school'),
      teachingUnits: before.data.teachingUnits.filter((u) => u.schoolId !== 'delete-school') })
    expect(JSON.parse(store.getItem(r.evidenceKey)!).previousRaw).toBe(before.expected.raw)
  })
  it('refuses referenced school deletion and backup failure atomically', async () => {
    const { host, base, store } = await ready(), school = base.data.schools[0]
    const auth = { kind: 'school' as const, projectId: school.projectId, id: school.id, originalRaw: JSON.stringify(school), originalRevision: base.expected.revision, confirmed: true as const }
    await expect(host.deleteAcademicResource(base, auth)).rejects.toThrow('引用')
    await host.manage(base, (d) => createSchoolV9(d, school.projectId, { name: 'empty', color: '#123456' }, 'empty'))
    const before = await host.read(), empty = before.data.schools.find((s) => s.id === 'empty')!
    const original = store.setItem
    vi.spyOn(store, 'setItem').mockImplementation((k, v) => { if (k.startsWith('toki-v11-evidence:')) throw new Error('quota'); original(k, v) })
    await expect(host.deleteAcademicResource(before, { ...auth, id: empty.id, originalRaw: JSON.stringify(empty), originalRevision: before.expected.revision })).rejects.toThrow('backup-failure')
    expect((await host.read()).expected).toEqual(before.expected)
  })
})

describe('R3 plan terminology preserves canonical identity', () => {
  it('groups only selected pending IDs, preserves duplicate names as distinct items, and prevents regrouping', () => {
    const pending = [0, 1, 2].map((i) => ({ id: `chapter-${i}`, name: 'same name', note: '', order: i }))
    const result = groupPendingChaptersV11([], pending, ['chapter-1', 'chapter-0'], 'upper unit', 'parent')
    expect(result.chapters[0].units.map((u) => u.id)).toEqual(['chapter-0', 'chapter-1'])
    expect(result.pending.map((u) => u.id)).toEqual(['chapter-2'])
    expect(() => groupPendingChaptersV11(result.chapters, result.pending, ['chapter-0'], 'bad', 'parent2')).toThrow()
    expect(parseOutlinePlanningPayloadV11({ kind: 'outline-planning', selected: null, chapters: result.chapters, pending: result.pending, batch: '' })).not.toBeNull()
    expect(parseOutlinePlanningPayloadV11({ kind: 'outline-planning', selected: null, chapters: result.chapters, pending, batch: '' })).toBeNull()
  })
})
