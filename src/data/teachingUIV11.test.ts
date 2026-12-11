import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage, stubTeachingLock } from '../test/teachingV10Fixture'
import { createV11PreviewFixture, initializeV11PreviewFixture, scopedV11PreviewStore, V11_PREVIEW_PREFIX } from './v11PreviewFixture'
import { createTeachingHostV11 } from './teachingHostV11'
import { assignOutlineV11, createTeachingSessionV11, projectTeachingStatisticsV11,
  relinkTeachingSessionV11 } from './teachingDomainV11'
import { compareClassesV11, projectClassWorkspaceV11, projectTeachingTimelineV11 } from './teachingPresentationV11'
import { isCompatibleAppDataV11 } from './validators/v11'
import { readTeachingPreferencesV11, saveTeachingPreferencesV11, type TeachingViewPreferencesV11 } from './teachingLocalV11'
import { teachingCandidatesV11, teachingScopeV11 } from '../teachingUIV11'
import { APP_DATA_V11_KEY } from './storageV11'

beforeEach(() => stubTeachingLock())
afterEach(() => vi.unstubAllGlobals())
const at = '2026-12-01T00:00:00.000Z'
const uuid = () => crypto.randomUUID()
function fixture() {
  const data = createV11PreviewFixture()
  const scope = teachingScopeV11(data, data.activeProjectId!, 'preview-timetable-a', 'preview-class-a', 'preview-subject-a')!
  const refs = data.classOutlineAssignments.filter((a) => a.classId === scope.classId).flatMap((a) =>
    data.outlineRevisions.find((r) => r.id === a.revisionId)!.chapters.flatMap((c) => c.units.map((u) => ({ assignmentId: a.id, unitId: u.id }))))
  return { data, scope, refs }
}
describe('R5-D-5C isolated teaching presentation', () => {
  it('uses validator-backed synthetic data and leaves the empty class unassigned', () => {
    const { data, scope } = fixture()
    expect(isCompatibleAppDataV11(data)).toBe(true)
    const view = projectClassWorkspaceV11(data, { ...scope, date: '2026-03-03' })!
    expect(view.subjects[0].chapters[0]).toMatchObject({ plannedLessons: 12, unitPlannedSum: 10 })
    expect(view.subjects[0].chapters[0].units.map((u) => u.status)).toEqual(['unknown', 'unknown'])
    expect(projectClassWorkspaceV11(data, { ...scope, classId: 'preview-class-empty', date: '2026-03-03' })?.subjects[0].assignmentId).toBeNull()
  })

  it('cannot infer a class or subject from another timetable or project', () => {
    const { data, scope } = fixture()
    expect(teachingScopeV11(data, scope.projectId, 'preview-timetable-b', scope.classId, scope.subjectId)).toBeNull()
    expect(teachingScopeV11(data, 'preview-empty-project', scope.timetableId, scope.classId, scope.subjectId)).toBeNull()
    expect(compareClassesV11(data, { ...scope, timetableId: 'preview-timetable-b', classIds: [scope.classId], date: '2026-03-03' }).comparable).toBe(false)
  })

  it('distinguishes absent units in different revisions from unknown unit status', () => {
    const { data, scope, refs } = fixture()
    const outline = data.courseOutlines[0], revision = data.outlineRevisions[0]
    const nextRevision = { ...revision, id: uuid(), chapters: revision.chapters.map((c) => ({ ...c, units: c.units.slice(0, 1) })) }
    const next = { ...data, outlineRevisions: [...data.outlineRevisions, nextRevision] }
    const other = next.classOutlineAssignments.find((a) => a.classId === 'preview-class-b')!
    const swapped = assignOutlineV11(next, { id: uuid(), scope: other, outlineId: outline.id,
      revisionId: nextRevision.id, effectiveStart: '2026-03-02', expectedAffectedIds: [other.id], at, confirmed: true })
    const comparison = compareClassesV11(swapped, { ...scope, classIds: [scope.classId, other.classId], date: '2026-03-03' })
    expect(comparison.comparable).toBe(true)
    expect(comparison.rows.find((r) => r.unitId === refs[1].unitId)?.classes[1]).toMatchObject({ applicable: false })
    expect(comparison.rows.find((r) => r.unitId === refs[0].unitId)?.classes[1]).toMatchObject({ applicable: true, status: 'unknown', actualLessons: '0.00' })
  })

  it('persists all approved local filters without placing them in canonical data', () => {
    const { data, scope } = fixture(), store = memoryStorage()
    const prefs: TeachingViewPreferencesV11 = { version: 1, ...scope, view: 'timeline', classId: scope.classId,
      subjectId: scope.subjectId, sort: 'oldest', includeCancelled: true, updatedAt: at,
      filters: { from: '2026-03-01', through: '2026-03-31', search: '內容', chapterId: '', unitId: '', recordStatus: 'cancelled', association: 'unlinked' } }
    saveTeachingPreferencesV11(store, prefs)
    expect(readTeachingPreferencesV11(store, data, scope.projectId, scope.timetableId).preferences).toEqual(prefs)
    expect(readTeachingPreferencesV11(store, data, scope.projectId, 'preview-timetable-b').preferences).toBeNull()
    expect(store.getItem(APP_DATA_V11_KEY)).toBeNull()
  })

  it('clears stale chapter/unit filters and reports them without deleting raw preferences', () => {
    const { data, scope } = fixture(), store = memoryStorage()
    saveTeachingPreferencesV11(store, { version: 1, ...scope, view: 'timeline', classId: scope.classId,
      subjectId: scope.subjectId, sort: 'newest', includeCancelled: false, updatedAt: at,
      filters: { from: '', through: '', search: '', chapterId: 'deleted', unitId: 'deleted', recordStatus: 'active', association: 'all' } } as TeachingViewPreferencesV11)
    const original = [...store.values]
    expect(readTeachingPreferencesV11(store, data, scope.projectId, scope.timetableId).staleFields).toEqual(['chapterId', 'unitId'])
    expect([...store.values]).toEqual(original)
  })

  it('keeps preference read failures non-destructive and separate from canonical data', () => {
    const { data, scope } = fixture(), store = memoryStorage()
    store.getItem.mockImplementation(() => { throw new Error('fixture-read-denied') })
    expect(readTeachingPreferencesV11(store, data, scope.projectId, scope.timetableId))
      .toEqual({ preferences: null, staleFields: ['read-error'] })
    expect(store.setItem).not.toHaveBeenCalled(); expect(store.removeItem).not.toHaveBeenCalled()
  })

  it('routes all preview store access to a separate namespace including enumeration', () => {
    const backend = memoryStorage()
    backend.setItem(APP_DATA_V11_KEY, 'formal-sentinel')
    const store = scopedV11PreviewStore(backend)
    expect(store.length).toBe(0); expect(store.getItem(APP_DATA_V11_KEY)).toBeNull()
    store.setItem(APP_DATA_V11_KEY, 'fixture')
    expect(store.length).toBe(1); expect(store.key(0)).toBe(APP_DATA_V11_KEY)
    store.removeItem(APP_DATA_V11_KEY)
    expect(backend.getItem(APP_DATA_V11_KEY)).toBe('formal-sentinel')
    expect(backend.getItem(V11_PREVIEW_PREFIX + APP_DATA_V11_KEY)).toBeNull()
  })

  it('initializes through verified persistence, survives reload, and never resets incomplete evidence', async () => {
    const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
    await initializeV11PreviewFixture(store)
    const host = createTeachingHostV11(store), snapshot = await host.read()
    expect(snapshot.data.courseOutlines).toHaveLength(1)
    await initializeV11PreviewFixture(store)
    expect((await host.read()).expected.raw).toBe(snapshot.expected.raw)
    expect(backend.getItem(APP_DATA_V11_KEY)).toBeNull()
    const broken = memoryStorage(); broken.setItem('toki-v11-evidence:incomplete', 'retained')
    await initializeV11PreviewFixture(broken)
    expect(broken.values.size).toBe(1)
    expect(broken.getItem('toki-v11-evidence:incomplete')).toBe('retained')
  })

  it('keeps a multi-class assignment atomic when any class fails validation', async () => {
    const store = scopedV11PreviewStore(memoryStorage())
    await initializeV11PreviewFixture(store)
    const host = createTeachingHostV11(store), snapshot = await host.read()
    const old = snapshot.data.classOutlineAssignments[0]
    const good = { id: uuid(), scope: old, outlineId: old.outlineId, revisionId: old.revisionId,
      effectiveStart: '2026-03-02', expectedAffectedIds: [old.id], at, confirmed: true as const }
    const bad = { ...good, id: uuid(), scope: { ...old, timetableId: 'wrong' } }
    await expect(host.assignOutlines(snapshot, [good, bad])).rejects.toThrow('invalid-subject-scope')
    expect((await host.read()).expected).toEqual(snapshot.expected)
    await host.assignOutlines(snapshot, [good])
    expect((await host.read()).data.classOutlineAssignments).toHaveLength(3)
  })

  it('rejects splitting a measured shared group instead of duplicating lesson minutes', () => {
    const { data, scope, refs } = fixture()
    const lesson = teachingCandidatesV11(data, scope, '2026-03-03')[0].lesson
    const first = createTeachingSessionV11(data, { id: uuid(), groupId: uuid(), scope, lesson,
      date: '2026-03-03', today: '2026-12-01', at, content: 'one', note: '', nextPlan: null, unitRefs: [refs[0]] })
    const second = createTeachingSessionV11(first, { id: uuid(), groupId: uuid(), scope, lesson,
      date: '2026-03-03', today: '2026-12-01', at: '2026-12-01T01:00:00.000Z', content: 'two', note: '', nextPlan: null, unitRefs: [refs[0]] })
    const originalStats = projectTeachingStatisticsV11(second, scope)
    expect(originalStats.lessons.display).toBe('1.00')
    const record = second.teachingSessions[0]
    expect(() => relinkTeachingSessionV11(second, { id: record.id, expectedRaw: JSON.stringify(record), newLesson: null,
      newGroupId: uuid(), at: '2026-12-01T02:00:00.000Z', confirmed: true })).toThrow('source-time-group-split-conflict')
    expect(projectTeachingStatisticsV11(second, scope)).toEqual(originalStats)
    expect(projectTeachingTimelineV11(second, { ...scope, search: 'two' })).toHaveLength(1)
  })

  it('changes timeline date order without reversing the established same-day record order', () => {
    const { data, scope } = fixture()
    const first = createTeachingSessionV11(data, { id: uuid(), groupId: uuid(), scope, lesson: null,
      date: '2026-03-03', today: '2026-12-01', at, content: 'early-created', note: '', nextPlan: null, unitRefs: [] })
    const second = createTeachingSessionV11(first, { id: uuid(), groupId: uuid(), scope, lesson: null,
      date: '2026-03-03', today: '2026-12-01', at: '2026-12-01T01:00:00.000Z', content: 'later-created', note: '', nextPlan: null, unitRefs: [] })
    const earlierDate = createTeachingSessionV11(second, { id: uuid(), groupId: uuid(), scope, lesson: null,
      date: '2026-03-02', today: '2026-12-01', at: '2026-12-01T02:00:00.000Z', content: 'earlier-date', note: '', nextPlan: null, unitRefs: [] })
    expect(projectTeachingTimelineV11(earlierDate, { ...scope }).map((s) => s.content))
      .toEqual(['later-created', 'early-created', 'earlier-date'])
    expect(projectTeachingTimelineV11(earlierDate, { ...scope, oldestFirst: true }).map((s) => s.content))
      .toEqual(['earlier-date', 'later-created', 'early-created'])
  })

  it('rejects a later lesson today, and revalidates the source even for an existing time group', () => {
    const { data, scope } = fixture()
    const candidate = teachingCandidatesV11(data, scope, '2026-03-03')[0]
    const starts = Date.parse(`2026-03-03T${candidate.occurrence.startTime}:00+08:00`)
    const input = { id: uuid(), groupId: uuid(), scope, lesson: candidate.lesson,
      date: '2026-03-03', today: '2026-03-03', at: new Date(starts - 1).toISOString(),
      content: 'future today', note: '', nextPlan: null, unitRefs: [] }
    expect(() => createTeachingSessionV11(data, input)).toThrow('future-session')
    const first = createTeachingSessionV11(data, { ...input, at: new Date(starts).toISOString() })
    const changed = { ...first, overrides: first.overrides.map((o) => o.id === candidate.lesson.overrideId
      && o.action === 'move' ? { ...o, target: { ...o.target!, date: '2026-03-04' } } : o) }
    expect(isCompatibleAppDataV11(changed)).toBe(true)
    expect(() => createTeachingSessionV11(changed, { ...input, id: uuid(), groupId: uuid(), at: new Date(starts).toISOString() }))
      .toThrow('invalid-lesson-association')
  })
})
