import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createV11PreviewFixture, initializeV11PreviewFixture, scopedV11PreviewStore } from './v11PreviewFixture'
import { createTeachingHostV11 } from './teachingHostV11'
import { assignOutlineV11, createOutlineV11, createTeachingSessionV11, publishLinkedOutlineRevisionV11,
  publishOutlineRevisionV11, projectTeachingStatisticsV11, setUnitProgressV11 } from './teachingDomainV11'
import { activeOutlineAssignmentV11, latestOutlineAssignmentsV11 } from './outlineAssignmentsV11'
import { compareClassesV11, projectClassWorkspaceV11 } from './teachingPresentationV11'
import { isCompatibleAppDataV11, isSafeAppDataV11Update } from './validators/v11'
import { memoryStorage, stubTeachingLock } from '../test/teachingV10Fixture'
import { teachingScopeV11 } from '../teachingUIV11'
import { APP_DATA_V11_KEY, checkV11Evidence } from './storageV11'
import { loadLegacyV11R4 } from '../test/legacyV11R4'
import type { AppDataV11 } from '../types/v11'

const at = '2026-12-28T02:00:00.000Z', id = () => crypto.randomUUID()
beforeEach(() => { stubTeachingLock() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
function fixture() {
  const data = createV11PreviewFixture(), first = data.classOutlineAssignments[0], second = data.classOutlineAssignments[1]
  return { data, first, second, outline: data.courseOutlines[0], revision: data.outlineRevisions[0] }
}
function publish(data: AppDataV11) {
  const outline = data.courseOutlines[0], current = data.outlineRevisions.find((r) => r.id === outline.currentRevisionId)!
  const chapters = current.chapters.map((c) => ({ ...c, name: 'Updated unit', plannedLessons: 8,
    units: [...c.units.map((u) => ({ ...u, plannedLessons: 2 })), { id: id(), name: 'Added chapter', note: '', order: c.units.length, plannedLessons: 4 }] }))
  return publishLinkedOutlineRevisionV11(data, { outlineId: outline.id, expectedRevisionId: outline.currentRevisionId,
    revisionId: id(), chapters, at, confirmed: true, idForAssignment: id })
}
const view = (data: AppDataV11, classId: string) => projectClassWorkspaceV11(data, {
  projectId: data.activeProjectId!, timetableId: 'preview-timetable-a', classId, date: '2026-12-28' })!.subjects[0]
async function persisted() {
  const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
  backend.setItem(APP_DATA_V11_KEY, 'formal-sentinel')
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store), snapshot = await host.read()
  return { backend, store, host, snapshot }
}
describe('R6-1C-R3 plan association and immutable revision snapshots', () => {
  it('establishes the root cause: creating a plan alone leaves the class unassigned', () => {
    const f = fixture(), scope = teachingScopeV11(f.data, f.first.projectId, f.first.timetableId, 'preview-class-empty', f.first.subjectId)!
    const next = createOutlineV11(f.data, { ...scope, id: id(), revisionId: id(), name: 'Unlinked', chapters: [], at })
    expect(next.courseOutlines).toHaveLength(2)
    expect(view(next, scope.classId).assignmentId).toBeNull()
  })
  it('creates a plan and only the current class association atomically with one verified receipt', async () => {
    const { backend, store, host, snapshot } = await persisted()
    const first = snapshot.data.classOutlineAssignments[0]
    const scope = teachingScopeV11(snapshot.data, first.projectId, first.timetableId, 'preview-class-empty', first.subjectId)!
    const outlineId = id(), revisionId = id()
    backend.setItem.mockClear()
    const receipt = await host.createAssignedOutline(snapshot, { ...scope, id: outlineId, revisionId, name: 'New linked plan',
      chapters: snapshot.data.outlineRevisions[0].chapters.map((c) => ({ ...c, id: id(), units: c.units.map((u) => ({ ...u, id: id() })) })), at },
    { id: id(), scope, effectiveStart: '2026-03-01', at, expectedAffectedIds: [], confirmed: true })
    const current = await createTeachingHostV11(store).read()
    expect(current.expected.raw).toBe(receipt.raw)
    expect(receipt.revision).toBe(snapshot.expected.revision + 1)
    expect(view(current.data, scope.classId)).toMatchObject({ outlineId, revisionId })
    expect(current.data.classOutlineAssignments.slice(0, 2)).toEqual(snapshot.data.classOutlineAssignments)
    expect(backend.setItem.mock.calls.filter(([key]) => key.endsWith(APP_DATA_V11_KEY))).toHaveLength(1)
    expect(backend.getItem(APP_DATA_V11_KEY)).toBe('formal-sentinel')
    expect((await checkV11Evidence(store)).status).toBe('active')
  })
  it('refuses a bad association without persisting an orphan plan', async () => {
    const { host, snapshot } = await persisted(), scope = snapshot.data.classOutlineAssignments[0]
    await expect(host.createAssignedOutline(snapshot, { ...scope, id: id(), revisionId: id(), name: 'Rejected', chapters: [], at },
      { id: id(), scope: { ...scope, subjectId: 'wrong' }, effectiveStart: '2026-03-01', at, expectedAffectedIds: [], confirmed: true })).rejects.toThrow()
    expect((await host.read()).expected).toEqual(snapshot.expected)
  })
  it('updates two linked classes through one shared plan and leaves an unlinked class alone', () => {
    const f = fixture(), next = publish(f.data)
    expect(next.courseOutlines).toHaveLength(1)
    expect(next.classOutlineAssignments).toHaveLength(4)
    expect(next.classOutlineAssignments.slice(0, 2)).toEqual(f.data.classOutlineAssignments)
    expect(next.outlineRevisions[0]).toEqual(f.revision)
    for (const classId of [f.first.classId, f.second.classId]) {
      expect(view(next, classId).chapters[0]).toMatchObject({ name: 'Updated unit', plannedLessons: 8 })
      expect(view(next, classId).chapters[0].units.at(-1)?.name).toBe('Added chapter')
    }
    expect(view(next, 'preview-class-empty').assignmentId).toBeNull()
    expect(isSafeAppDataV11Update(f.data, next)).toBe(true)
  })
  it('resolves repeated same-day publications by revision order, preserving all snapshots without exponential copies', () => {
    const f = fixture(), second = publish(f.data), third = publish(second)
    expect(third.classOutlineAssignments).toHaveLength(6)
    expect(third.classOutlineAssignments.slice(0, 4)).toEqual(second.classOutlineAssignments)
    expect(latestOutlineAssignmentsV11(third, third.classOutlineAssignments)).toHaveLength(2)
    expect(activeOutlineAssignmentV11(third, f.first, '2026-12-28')?.revisionId).toBe(third.courseOutlines[0].currentRevisionId)
    expect(isCompatibleAppDataV11(third)).toBe(true)
  })
  it('preserves each class status, records, frozen time, and exact actual totals across shared revisions', () => {
    const f = fixture(), unitId = f.revision.chapters[0].units[0].id
    let data = setUnitProgressV11(f.data, { id: id(), scope: f.first, assignmentId: f.first.id, unitId,
      status: 'in-progress', expectedStatus: null, at, confirmed: true })
    data = createTeachingSessionV11(data, { id: id(), groupId: id(), scope: f.first, date: '2026-03-03', today: '2026-12-28', at,
      lesson: null, unitRefs: [{ assignmentId: f.first.id, unitId }], content: 'History A', note: '', nextPlan: null, actualMinutes: 40 })
    const before = structuredClone(data), stats = projectTeachingStatisticsV11(data, f.first), next = publish(data)
    expect(next.teachingSessions).toEqual(before.teachingSessions)
    expect(next.teachingTimeGroups).toEqual(before.teachingTimeGroups)
    expect(next.unitProgressStates).toEqual(before.unitProgressStates)
    expect(projectTeachingStatisticsV11(next, f.first)).toEqual(stats)
    expect(view(next, f.first.classId).chapters[0].units[0].status).toBe('in-progress')
    expect(view(next, f.first.classId).chapters[0].units[0].actual?.lessons).toEqual(stats.units[0].lessons)
    expect(view(next, f.second.classId).chapters[0].units[0]).toMatchObject({ status: 'unknown', actual: null })
    const comparison = compareClassesV11(next, { ...f.first, classIds: [f.first.classId, f.second.classId], date: '2026-12-28' })
    expect(comparison.rows[0].classes.map((c) => c.status)).toEqual(['in-progress', 'unknown'])
    expect(comparison.rows[0].classes[0].actualLessons).toBe(stats.lessons.display)
    expect(comparison.rows[0].classes[1].actualLessons).toBe('0.00')
  })
  it('can record newly added chapters with the latest assignment without rewriting older records', () => {
    const f = fixture(), next = publish(f.data), assignment = activeOutlineAssignmentV11(next, f.first, '2026-12-28')!
    const child = view(next, f.first.classId).chapters[0].units.at(-1)!
    const recorded = createTeachingSessionV11(next, { id: id(), groupId: id(), scope: f.first, date: '2026-03-03', today: '2026-12-28', at,
      lesson: null, unitRefs: [{ assignmentId: assignment.id, unitId: child.id }], content: '', note: '', nextPlan: null })
    expect(recorded.teachingSessions[0].unitRefs).toEqual([{ assignmentId: assignment.id, unitId: child.id }])
    expect(isCompatibleAppDataV11(recorded)).toBe(true)
    expect(() => createTeachingSessionV11(next, { id: id(), groupId: id(), scope: f.first, date: '2026-03-03', today: '2026-12-28', at,
      lesson: null, unitRefs: [{ assignmentId: f.first.id, unitId: child.id }], content: '', note: '', nextPlan: null })).toThrow()
  })
  it('allows only distinct revisions of the same plan and identical interval to overlap', () => {
    const f = fixture(), next = publish(f.data), latest = next.classOutlineAssignments[2]
    expect(isCompatibleAppDataV11(next)).toBe(true)
    for (const patch of [{ revisionId: f.first.revisionId }, { effectiveStart: '2026-03-02' }, { effectiveEnd: '2026-06-01' }]) {
      const bad = structuredClone(next)
      bad.classOutlineAssignments[2] = { ...latest, ...patch }
      expect(isCompatibleAppDataV11(bad)).toBe(false)
    }
    const other = createOutlineV11(next, { ...f.first, id: id(), revisionId: id(), name: 'Other', chapters: [], at })
    const bad = { ...other, classOutlineAssignments: [...other.classOutlineAssignments, { ...f.first, id: id(),
      outlineId: other.courseOutlines.at(-1)!.id, revisionId: other.courseOutlines.at(-1)!.currentRevisionId }] }
    expect(isCompatibleAppDataV11(bad)).toBe(false)
  })
  it('continues rejecting rewrites and deletion of an old assignment or immutable revision', () => {
    const f = fixture(), next = publish(f.data)
    const rewrite = structuredClone(next); rewrite.classOutlineAssignments[0].revisionId = next.courseOutlines[0].currentRevisionId
    expect(isSafeAppDataV11Update(f.data, rewrite)).toBe(false)
    const erase = structuredClone(next); erase.classOutlineAssignments.shift()
    expect(isSafeAppDataV11Update(f.data, erase)).toBe(false)
    const revision = structuredClone(next); revision.outlineRevisions[0].chapters[0].name = 'Erased history'
    expect(isSafeAppDataV11Update(f.data, revision)).toBe(false)
  })
  it('explicitly applies an existing stable plan ID and does not choose a duplicate name', () => {
    const f = fixture(); f.data.courseOutlines[0].name = 'Same name'
    const sameName = createOutlineV11(f.data, { ...f.first, id: id(), revisionId: id(), name: 'Same name', chapters: [], at })
    const chosen = sameName.courseOutlines.at(-1)!, scope = teachingScopeV11(sameName, f.first.projectId, f.first.timetableId, 'preview-class-empty', f.first.subjectId)!
    const next = assignOutlineV11(sameName, { id: id(), scope, outlineId: chosen.id, revisionId: chosen.currentRevisionId,
      effectiveStart: '2026-03-01', expectedAffectedIds: [], confirmed: true, at })
    expect(view(next, scope.classId).outlineId).toBe(chosen.id)
    expect(next.courseOutlines).toEqual(sameName.courseOutlines)
    expect(next.classOutlineAssignments.slice(0, 2)).toEqual(f.data.classOutlineAssignments)
  })
  it('repairs an explicit legacy plan-version selection without overwriting its existing snapshot', () => {
    const f = fixture(), revisionId = id()
    const legacy = publishOutlineRevisionV11(f.data, { outlineId: f.outline.id, revisionId, expectedRevisionId: f.revision.id,
      chapters: f.revision.chapters, at, confirmed: true })
    expect(view(legacy, f.first.classId).revisionId).toBe(f.revision.id)
    const next = assignOutlineV11(legacy, { id: id(), scope: f.first, outlineId: f.outline.id, revisionId,
      effectiveStart: f.first.effectiveStart, expectedAffectedIds: [f.first.id], confirmed: true, at })
    expect(view(next, f.first.classId).revisionId).toBe(revisionId)
    expect(next.classOutlineAssignments[0]).toEqual(f.first)
    const repeated = assignOutlineV11(next, { id: id(), scope: f.first, outlineId: f.outline.id, revisionId,
      effectiveStart: f.first.effectiveStart, expectedAffectedIds: [f.first.id, next.classOutlineAssignments.at(-1)!.id], confirmed: true, at })
    expect(repeated).toBe(next)
  })
  it('does not attach a class that has switched away, or alter its closed historical assignment', () => {
    const f = fixture(), other = createOutlineV11(f.data, { ...f.first, id: id(), revisionId: id(), name: 'Other', chapters: [], at })
    const plan = other.courseOutlines.at(-1)!
    const switched = assignOutlineV11(other, { id: id(), scope: f.second, outlineId: plan.id, revisionId: plan.currentRevisionId,
      effectiveStart: '2026-03-02', expectedAffectedIds: [f.second.id], confirmed: true, at })
    const next = publish(switched)
    expect(next.classOutlineAssignments).toHaveLength(switched.classOutlineAssignments.length + 1)
    expect(view(next, f.second.classId).outlineId).toBe(plan.id)
    expect(next.classOutlineAssignments.slice(0, switched.classOutlineAssignments.length)).toEqual(switched.classOutlineAssignments)
  })
  it('refuses backup failure and stale confirmation without partially publishing linked snapshots', async () => {
    const { backend, host, snapshot } = await persisted(), outline = snapshot.data.courseOutlines[0]
    const input = { outlineId: outline.id, expectedRaw: JSON.stringify(outline), confirmed: true as const,
      revision: { outlineId: outline.id, revisionId: id(), expectedRevisionId: outline.currentRevisionId,
        chapters: snapshot.data.outlineRevisions[0].chapters, at, confirmed: true as const } }
    const originalSet = backend.setItem.getMockImplementation()!
    backend.setItem.mockImplementation((key, value) => { if (key.includes('toki-v11-evidence:')) throw new Error('quota'); originalSet(key, value) })
    await expect(host.saveLinkedOutline(snapshot, input)).rejects.toMatchObject({ code: 'backup-failure' })
    expect((await host.read()).expected).toEqual(snapshot.expected)
    backend.setItem.mockImplementation(originalSet)
    const receipt = await host.saveLinkedOutline(snapshot, input)
    expect((await host.read()).data.classOutlineAssignments).toHaveLength(4)
    await expect(host.saveLinkedOutline(snapshot, input)).rejects.toMatchObject({ code: 'stale-or-diverged' })
    expect((await host.read()).expected.raw).toBe(receipt.raw)
  })
  it('writes a current-snapshot status independently without changing its inherited historical status', () => {
    const f = fixture(), unitId = f.revision.chapters[0].units[0].id
    const original = setUnitProgressV11(f.data, { id: id(), scope: f.first, assignmentId: f.first.id, unitId,
      status: 'in-progress', expectedStatus: null, at, confirmed: true })
    const next = publish(original), current = activeOutlineAssignmentV11(next, f.first, '2026-12-28')!
    const changed = setUnitProgressV11(next, { id: id(), scope: f.first, assignmentId: current.id, unitId,
      status: 'completed', expectedStatus: null, at, confirmed: true })
    expect(changed.unitProgressStates[0]).toEqual(original.unitProgressStates[0])
    expect(view(changed, f.first.classId).chapters[0].units[0].status).toBe('completed')
    expect(view(changed, f.second.classId).chapters[0].units[0].status).toBe('unknown')
    expect(isSafeAppDataV11Update(next, changed)).toBe(true)
    const historical = setUnitProgressV11(changed, { id: original.unitProgressStates[0].id, scope: f.first,
      assignmentId: f.first.id, unitId, status: 'not-started', expectedStatus: 'in-progress',
      at: '2026-12-28T04:00:00.000Z', confirmed: true })
    expect(view(historical, f.first.classId).chapters[0].units[0].status).toBe('completed')
  })
  it('closes every old content snapshot together when explicitly changing to a different plan on a later date', () => {
    const f = fixture(), published = publish(f.data), otherId = id(), otherRevision = id()
    const other = createOutlineV11(published, { ...f.first, id: otherId, revisionId: otherRevision, name: 'Other', chapters: [], at })
    const ids = other.classOutlineAssignments.filter((a) => a.classId === f.first.classId).map((a) => a.id)
    const changed = assignOutlineV11(other, { id: id(), scope: f.first, outlineId: otherId, revisionId: otherRevision,
      effectiveStart: '2026-03-02', expectedAffectedIds: ids, confirmed: true, at })
    expect(changed.classOutlineAssignments.filter((a) => ids.includes(a.id)).map((a) => a.effectiveEnd)).toEqual(['2026-03-01', '2026-03-01'])
    expect(isSafeAppDataV11Update(other, changed)).toBe(true)
    expect(view(changed, f.first.classId).outlineId).toBe(otherId)
    expect(view(changed, f.second.classId).outlineId).toBe(f.outline.id)
  })
  it('preserves removed nodes and their actual time only in historical references, without remapping to new nodes', () => {
    const f = fixture(), unitId = f.revision.chapters[0].units[0].id
    const recorded = createTeachingSessionV11(f.data, { id: id(), groupId: id(), scope: f.first, date: '2026-03-03', today: '2026-12-28', at,
      lesson: null, unitRefs: [{ assignmentId: f.first.id, unitId }], content: 'Removed node history', note: '', nextPlan: null, actualMinutes: 25 })
    const next = publishLinkedOutlineRevisionV11(recorded, { outlineId: f.outline.id, expectedRevisionId: f.revision.id, revisionId: id(),
      at, confirmed: true, idForAssignment: id, chapters: [{ ...f.revision.chapters[0], units: f.revision.chapters[0].units.slice(1).map((u, order) => ({ ...u, order })) }] })
    expect(next.teachingSessions).toEqual(recorded.teachingSessions)
    expect(next.teachingTimeGroups).toEqual(recorded.teachingTimeGroups)
    expect(projectTeachingStatisticsV11(next, f.first)).toEqual(projectTeachingStatisticsV11(recorded, f.first))
    expect(view(next, f.first.classId).chapters[0].units.some((u) => u.id === unitId)).toBe(false)
    expect(view(next, f.first.classId).chapters[0].units[0].actual).toBeNull()
  })
  it('round-trips the new snapshots through existing verified JSON import and fresh Host reads', async () => {
    const { host, snapshot, store } = await persisted(), outline = snapshot.data.courseOutlines[0]
    await host.saveLinkedOutline(snapshot, { outlineId: outline.id, expectedRaw: JSON.stringify(outline), confirmed: true,
      revision: { outlineId: outline.id, revisionId: id(), expectedRevisionId: outline.currentRevisionId,
        chapters: snapshot.data.outlineRevisions[0].chapters, at, confirmed: true } })
    const saved = await host.read(), exported = await host.exportVerified(), preview = await host.prepareImport(saved, exported.raw)
    const receipt = await host.importJson(saved, exported.raw, preview.identity)
    const reloaded = await createTeachingHostV11(store).read()
    expect(reloaded.data).toEqual(saved.data)
    expect(reloaded.expected.raw).toBe(receipt.raw)
    expect((await checkV11Evidence(store)).status).toBe('active')
  })
  it('updates finite-period links when reviewing an already ended semester, while leaving closed replaced plans alone', () => {
    const f = fixture(), finite = { ...f.data, classOutlineAssignments: f.data.classOutlineAssignments.map((a) => ({ ...a,
      effectiveEnd: f.data.teachingUnits.find((u) => u.id === a.teachingUnitId)!.endDate })) }
    expect(isCompatibleAppDataV11(finite)).toBe(true)
    const next = publish(finite), end = finite.classOutlineAssignments[0].effectiveEnd
    const selected = projectClassWorkspaceV11(next, { projectId: f.first.projectId, timetableId: f.first.timetableId,
      classId: f.first.classId, date: end })!.subjects[0]
    expect(next.classOutlineAssignments).toHaveLength(4)
    expect(selected.revisionId).toBe(next.courseOutlines[0].currentRevisionId)
    expect(next.classOutlineAssignments.slice(0, 2)).toEqual(finite.classOutlineAssignments)
  })
  it('rejects same-day overlapping different plans atomically, preserving the original plan and association', async () => {
    const { host, snapshot } = await persisted(), current = snapshot.data.classOutlineAssignments[0]
    await expect(host.createAssignedOutline(snapshot, { ...current, id: id(), revisionId: id(), name: 'Different plan', chapters: [], at },
      { id: id(), scope: current, effectiveStart: current.effectiveStart, at, expectedAffectedIds: [current.id], confirmed: true }))
      .rejects.toThrow('same-day-assignment-conflict')
    expect((await host.read()).expected).toEqual(snapshot.expected)
  })
  it('makes the actual older V11 reader/writer fail closed on the newly approved snapshots', async () => {
    const { store, backend, host, snapshot } = await persisted(), legacy = await loadLegacyV11R4()
    expect(legacy.isCompatibleAppDataV11(snapshot.data)).toBe(true)
    const outline = snapshot.data.courseOutlines[0]
    await host.saveLinkedOutline(snapshot, { outlineId: outline.id, expectedRaw: JSON.stringify(outline), confirmed: true,
      revision: { outlineId: outline.id, revisionId: id(), expectedRevisionId: outline.currentRevisionId,
        chapters: snapshot.data.outlineRevisions[0].chapters, at, confirmed: true } })
    const current = await host.read(), before = [...backend.values]
    expect(legacy.isCompatibleAppDataV11(current.data)).toBe(false)
    await expect(legacy.createTeachingHostV11(store).read()).rejects.toThrow()
    await expect(legacy.persistAppDataV11(store, current.data, (data) => data, current.expected)).rejects.toThrow()
    expect([...backend.values]).toEqual(before)
  })
})
