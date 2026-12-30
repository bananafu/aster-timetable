import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from './v11PreviewFixture'
import { createTeachingHostV11 } from './teachingHostV11'
import { deleteUnusedOutlineV11, inspectOutlineDeletionV11, isSafeOutlineDeletionV11, type OutlineDeletionAuthorizationV11 } from './outlineDeletionV11'
import { persistAppDataV11, checkV11Evidence, APP_DATA_V11_KEY } from './storageV11'
import { inspectV11Recovery, resolveV11Transaction } from './recoveryV11'
import { V11_ACTIVATION_KEY } from './v11Keys'
import { isSafeAppDataV11Update, isCompatibleAppDataV11 } from './validators/v11'
import { projectTeachingStatisticsV11 } from './teachingDomainV11'
import { memoryStorage } from '../test/teachingV10Fixture'
import { entries, queuedSpaceLocks } from '../test/accountSpaceFixture'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function setup() {
  const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
  backend.setItem(APP_DATA_V11_KEY, 'formal-sentinel')
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store), original = await host.read(), owner = original.data.courseOutlines[0]
  await host.createOutline(original, { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), projectId: owner.projectId,
    timetableId: owner.timetableId, subjectId: owner.subjectId, name: 'Unused plan', chapters: [], at: new Date().toISOString() })
  const base = await host.read(), outline = base.data.courseOutlines.at(-1)!
  const authorization: OutlineDeletionAuthorizationV11 = { outlineId: outline.id, projectId: outline.projectId,
    timetableId: outline.timetableId, subjectId: outline.subjectId, expectedOutlineRaw: JSON.stringify(outline),
    expectedRevisionsRaw: JSON.stringify(base.data.outlineRevisions.filter((r) => r.outlineId === outline.id)), confirmed: true }
  return { backend, store, host, base, outline, authorization }
}
describe('unused course plan deletion through the existing V11 Host', () => {
  it('commits exactly one unused content bundle with a verified receipt and protected full backup', async () => {
    const f = await setup(), source = f.base.data, receipt = await f.host.deleteOutline(f.base, f.authorization)
    expect(receipt.operation).toBe('delete-course-outline')
    const saved = await f.host.read()
    expect(saved.expected.revision).toBe(f.base.expected.revision + 1)
    expect(saved.data.courseOutlines.some((o) => o.id === f.outline.id)).toBe(false)
    expect(saved.data.outlineRevisions.some((r) => r.outlineId === f.outline.id)).toBe(false)
    expect({ ...saved.data, courseOutlines: source.courseOutlines, outlineRevisions: source.outlineRevisions }).toEqual(source)
    expect(isCompatibleAppDataV11(saved.data)).toBe(true)
    expect(isSafeOutlineDeletionV11(source, saved.data)).toBe(true)
    expect(isSafeAppDataV11Update(source, saved.data)).toBe(false)
    const backup = JSON.parse(f.store.getItem(receipt.evidenceKey)!)
    expect(backup.previousRaw).toBe(f.base.expected.raw); expect(backup.operation).toBe('delete-course-outline')
    expect((await checkV11Evidence(f.store)).status).toBe('active')
    expect(f.backend.getItem(APP_DATA_V11_KEY)).toBe('formal-sentinel')
    for (let i = 0; i < 11; i++) {
      const base = await f.host.read(), remaining = base.data.courseOutlines[0]
      await f.host.renameOutline(base, { outlineId: remaining.id, name: 'Plan ' + i, expectedRaw: JSON.stringify(remaining), confirmed: true })
    }
    expect(f.store.getItem(receipt.evidenceKey)).toBe(JSON.stringify(backup))
  })
  it('rejects referenced plans including historical assignments, keeping actual minutes and every teaching record', async () => {
    const f = await setup(), scope = f.base.data.classOutlineAssignments[0]
    await f.host.createSession(f.base, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope, date: '2026-03-03', lesson: null,
      unitRefs: [{ assignmentId: scope.id, unitId: f.base.data.outlineRevisions[0].chapters[0].units[0].id }],
      content: 'History survives', note: '', nextPlan: null, actualMinutes: 40, at: new Date().toISOString() })
    const base = await f.host.read(), outline = base.data.courseOutlines[0], before = entries(f.store), stats = projectTeachingStatisticsV11(base.data, scope)
    const impact = inspectOutlineDeletionV11(base.data, outline.id)
    expect(impact.canDelete).toBe(false); expect(impact.assignments).toHaveLength(2); expect(impact.sessions).toHaveLength(1)
    await expect(f.host.deleteOutline(base, { ...f.authorization, outlineId: outline.id, expectedOutlineRaw: JSON.stringify(outline),
      expectedRevisionsRaw: JSON.stringify(impact.revisions) })).rejects.toThrow('引用保護')
    expect(entries(f.store)).toEqual(before)
    const ended = { ...base.data, classOutlineAssignments: base.data.classOutlineAssignments.map((a) => ({ ...a, effectiveEnd: '2026-03-04' })) }
    expect(isCompatibleAppDataV11(ended)).toBe(true)
    expect(() => deleteUnusedOutlineV11(ended, { ...f.authorization, outlineId: outline.id,
      expectedOutlineRaw: JSON.stringify(outline), expectedRevisionsRaw: JSON.stringify(impact.revisions) })).toThrow('引用保護')
    expect(projectTeachingStatisticsV11((await f.host.read()).data, scope)).toEqual(stats)
  })
  it('keeps ordinary deletion forbidden and refuses unrelated edits or multiple plan removals through the new operation', async () => {
    const f = await setup(), candidate = deleteUnusedOutlineV11(f.base.data, f.authorization), before = entries(f.store)
    await expect(persistAppDataV11(f.store, f.base.data, () => candidate, f.base.expected)).rejects.toThrow('unsafe-update')
    const changedSchool = { ...candidate, schools: candidate.schools.map((s, i) => i ? s : { ...s, color: '#123456' }) }
    await expect(persistAppDataV11(f.store, f.base.data, () => changedSchool, f.base.expected, 'delete-course-outline')).rejects.toThrow('unsafe-update')
    const missingHistory = { ...candidate, classOutlineAssignments: [], teachingSessions: [], teachingTimeGroups: [], unitProgressStates: [] }
    expect(isSafeOutlineDeletionV11(f.base.data, missingHistory)).toBe(false)
    expect(entries(f.store)).toEqual(before)
  })
  it('refuses stale, unconfirmed or other-scope confirmation without writing any bytes', async () => {
    const f = await setup(), before = entries(f.store)
    for (const authorization of [{ ...f.authorization, confirmed: false }, { ...f.authorization, subjectId: 'other' },
      { ...f.authorization, expectedOutlineRaw: '{}' }, { ...f.authorization, expectedRevisionsRaw: '[]' }]) {
      await expect(f.host.deleteOutline(f.base, authorization as OutlineDeletionAuthorizationV11)).rejects.toThrow('stale-or-unconfirmed')
    }
    expect(entries(f.store)).toEqual(before)
    await f.host.renameOutline(f.base, { outlineId: f.outline.id, name: 'New name', expectedRaw: JSON.stringify(f.outline), confirmed: true })
    const newer = entries(f.store)
    await expect(f.host.deleteOutline(f.base, f.authorization)).rejects.toThrow('stale-or-diverged')
    expect(entries(f.store)).toEqual(newer)
  })
  it('preserves the original canonical data when backup storage fails', async () => {
    const f = await setup(), original = f.backend.setItem.getMockImplementation()!
    f.backend.setItem.mockImplementation((key, value) => { if (key.includes('toki-v11-evidence:')) throw new Error('backup-denied'); original(key, value) })
    await expect(f.host.deleteOutline(f.base, f.authorization)).rejects.toThrow()
    expect((await f.host.read()).expected).toEqual(f.base.expected)
    expect(f.store.getItem(APP_DATA_V11_KEY)).toBe(f.base.expected.raw)
  })
  it('keeps full recovery evidence and refuses a receipt if interrupted after writing the candidate', async () => {
    const f = await setup(), original = f.backend.setItem.getMockImplementation()!
    f.backend.setItem.mockImplementation((key, value) => {
      if (key.endsWith(V11_ACTIVATION_KEY) && JSON.parse(value).status === 'active') throw new Error('interrupted-finalization')
      original(key, value)
    })
    await expect(f.host.deleteOutline(f.base, f.authorization)).rejects.toThrow()
    const recovery = await inspectV11Recovery(f.store)
    expect(recovery.kind).toBe('preparing-new-document')
    expect(JSON.parse(f.store.getItem(recovery.evidenceKey!)!).previousRaw).toBe(f.base.expected.raw)
    await expect(f.host.read()).rejects.toThrow()
    f.backend.setItem.mockImplementation(original)
    await resolveV11Transaction(f.store, { identity: recovery.identity!, action: 'complete', acknowledged: true })
    expect((await f.host.read()).data).toEqual(deleteUnusedOutlineV11(f.base.data, f.authorization))
  })
  it('rejects archived data and serializes racing duplicate deletions to exactly one commit', async () => {
    const f = await setup(), archived = { ...f.base.data, activeProjectId: f.base.data.projects.find((p) => p.id !== f.outline.projectId)!.id, projects: f.base.data.projects.map((p) => p.id === f.outline.projectId ? { ...p, archivedAt: new Date().toISOString() } : p) }
    expect(isCompatibleAppDataV11(archived)).toBe(true)
    expect(() => deleteUnusedOutlineV11(archived, f.authorization)).toThrow('封存')
    const results = await Promise.allSettled([f.host.deleteOutline(f.base, f.authorization), f.host.deleteOutline(f.base, f.authorization)])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect((await f.host.read()).expected.revision).toBe(f.base.expected.revision + 1)
  })
})
