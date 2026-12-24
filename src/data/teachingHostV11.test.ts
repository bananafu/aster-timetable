import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { at, memoryStorage, readyTeachingV10, stubTeachingLock, uid } from '../test/teachingV10Fixture'
import { activateV11FromV10, preflightV11Migration, checkV11Evidence } from './storageV11'
import { createTeachingHostV11 } from './teachingHostV11'
import { projectClassWorkspaceV11, projectLessonTeachingV11, projectTeachingTimelineV11 } from './teachingPresentationV11'
import { clearTeachingDraftAfterReceiptV11, readTeachingDraftV11, saveTeachingDraftV11 } from './teachingLocalV11'
import { teachingFixture } from '../test/teachingV10Fixture'
import { migrateV10ToV11Candidate } from './migrateV10ToV11'
import { createTeachingSessionV11 } from './teachingDomainV11'

beforeEach(() => stubTeachingLock())
afterEach(() => vi.unstubAllGlobals())

describe('V11 isolated Host and presentation ports', () => {
  it('projects class, lesson and timeline views from the same canonical records', () => {
    const { data: v10, scope } = teachingFixture()
    const base = migrateV10ToV11Candidate(v10)
    const earlier = createTeachingSessionV11(base, { id: uid(701), groupId: uid(702), scope,
      date: '2026-10-12', today: '2026-10-20', at,
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-12' },
      unitRefs: [], content: 'Earlier topic', note: '', nextPlan: 'Next topic' })
    const latest = createTeachingSessionV11(earlier, { id: uid(703), groupId: uid(704), scope,
      date: '2026-10-19', today: '2026-10-20', at: '2026-10-20T02:00:00.000Z',
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
      unitRefs: [], content: 'Current topic', note: '', nextPlan: null })
    const classView = projectClassWorkspaceV11(latest, { projectId: scope.projectId,
      timetableId: scope.timetableId, classId: scope.classId, date: '2026-10-20' })
    expect(classView?.subjects.find((x) => x.subjectId === scope.subjectId)?.recentSessions.map((x) => x.id))
      .toEqual([uid(703), uid(701)])
    const lessonView = projectLessonTeachingV11(latest, { projectId: scope.projectId,
      timetableId: scope.timetableId, classId: scope.classId, subjectId: scope.subjectId,
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
      date: '2026-10-19' })
    expect(lessonView).toMatchObject({ status: 'recorded', activeCount: 1,
      lastActiveRecord: { id: uid(701) }, lastNextPlan: 'Next topic' })
    expect(projectTeachingTimelineV11(latest, { projectId: scope.projectId,
      timetableId: scope.timetableId, search: 'Earlier' }).map((x) => x.id))
      .toEqual([uid(701)])
  })

  it('routes a command through one Host, verifies receipt and rejects stale snapshots', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    await activateV11FromV10(store, await preflightV11Migration(store))
    const host = createTeachingHostV11(store)
    const snapshot = await host.read()
    const source = snapshot.data
    const scope = { projectId: source.activeProjectId!, timetableId: 'teacher-a',
      teachingUnitId: source.teachingUnits[0].id, classId: 'class-a', subjectId: 'subject-a' }
    const receipt = await host.createOutline(snapshot, { name: 'Test plan', id: uid(401), revisionId: uid(402),
      projectId: scope.projectId, timetableId: scope.timetableId, subjectId: scope.subjectId,
      chapters: [{ id: uid(403), name: 'Geometry', note: '', order: 0,
        units: [{ id: uid(404), name: 'Triangles', note: '', order: 0 }] }], at })
    expect(receipt.revision).toBe(snapshot.expected.revision + 1)
    expect((await checkV11Evidence(store)).status).toBe('active')
    await expect(host.createOutline(snapshot, { name: 'Test plan', id: uid(405), revisionId: uid(406),
      projectId: scope.projectId, timetableId: scope.timetableId, subjectId: scope.subjectId,
      chapters: [], at })).rejects.toMatchObject({ code: 'stale-or-diverged' })
    const current = await host.read()
    await host.assignOutline(current, { id: uid(407), scope, outlineId: uid(401),
      revisionId: uid(402), effectiveStart: '2026-08-01', at,
      expectedAffectedIds: [], confirmed: true })
    const workspace = projectClassWorkspaceV11((await host.read()).data, {
      projectId: scope.projectId, timetableId: scope.timetableId, classId: scope.classId,
      date: '2026-10-20' })
    expect(workspace?.subjects.find((x) => x.subjectId === scope.subjectId)?.chapters[0].units[0].status)
      .toBe('unknown')
    expect(projectTeachingTimelineV11((await host.read()).data, {
      projectId: scope.projectId, timetableId: scope.timetableId })).toEqual([])
    expect(projectLessonTeachingV11((await host.read()).data, { ...scope,
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
      date: '2026-10-19' }).status).toBe('unrecorded')
  })

  it('keeps a stale local draft separate from the canonical document', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    const receipt = await activateV11FromV10(store, await preflightV11Migration(store))
    const loaded = await checkV11Evidence(store)
    const data = loaded.document!
    const draft = { version: 1 as const, draftId: uid(501), projectId: data.activeProjectId!,
      timetableId: 'teacher-a', classId: 'class-a', subjectId: 'subject-a', mode: 'create' as const,
      baseRevision: loaded.metadata!.revision, baseDigest: loaded.metadata!.documentDigest,
      lessonSourceDigest: null, updatedAt: at, payload: { content: 'Unsaved' } }
    const raw = saveTeachingDraftV11(store, draft, null)
    expect(readTeachingDraftV11(store, { projectId: draft.projectId, timetableId: draft.timetableId,
      draftId: draft.draftId, currentRevision: draft.baseRevision, currentDigest: draft.baseDigest,
      lessonSourceDigest: null, data }).status).toBe('ready')
    expect(readTeachingDraftV11(store, { projectId: draft.projectId, timetableId: draft.timetableId,
      draftId: draft.draftId, currentRevision: draft.baseRevision + 1, currentDigest: draft.baseDigest,
      lessonSourceDigest: null, data }).status).toBe('stale')
    expect(() => saveTeachingDraftV11(store, draft, null)).toThrow('stale-draft')
    expect(data.teachingSessions).toEqual([])
    await clearTeachingDraftAfterReceiptV11(store, draft, raw, receipt)
    expect(store.getItem('toki-v11-teaching-local:' + encodeURIComponent(draft.projectId)
      + ':teacher-a:draft:' + draft.draftId)).toBeNull()
  })

  it('backs up before permanent deletion and leaves the session intact on backup failure', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    await activateV11FromV10(store, await preflightV11Migration(store))
    const host = createTeachingHostV11(store)
    const initial = await host.read()
    const scope = { projectId: initial.data.activeProjectId!, timetableId: 'teacher-a',
      teachingUnitId: initial.data.teachingUnits[0].id, classId: 'class-a', subjectId: 'subject-a' }
    await host.createSession(initial, { id: uid(601), groupId: uid(602), scope,
      date: '2026-10-20', at, lesson: null,
      unitRefs: [], content: 'Kept evidence', note: '', nextPlan: null })
    const before = await host.read()
    const session = before.data.teachingSessions[0]
    const original = store.setItem.getMockImplementation()!
    store.setItem.mockImplementation((key, value) => {
      if (key.startsWith('toki-v11-evidence:')) throw new Error('quota fixture')
      original(key, value)
    })
    await expect(host.deleteSession(before, { id: session.id, expectedRaw: JSON.stringify(session),
      at: '2026-10-20T02:00:00.000Z', acknowledged: true }))
      .rejects.toMatchObject({ code: 'backup-failure' })
    store.setItem.mockImplementation(original)
    expect((await host.read()).data.teachingSessions.map((x) => x.id)).toEqual([session.id])
    await host.deleteSession(before, { id: session.id, expectedRaw: JSON.stringify(session),
      at: '2026-10-20T02:00:00.000Z', acknowledged: true })
    expect((await host.read()).data.teachingSessions).toEqual([])
  })
})
