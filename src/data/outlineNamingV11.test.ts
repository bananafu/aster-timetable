import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { at, memoryStorage, readyTeachingV10, stubTeachingLock, uid, teachingFixture, createSession } from '../test/teachingV10Fixture'
import { loadLegacyV11R4 } from '../test/legacyV11R4'
import { activateV11FromV10, preflightV11Migration, exportV11ExactJson, prepareV11Replacement,
  importAppDataV11, restoreAppDataV11, checkV11Evidence, exportV11RecoveryEvidence } from './storageV11'
import { createTeachingHostV11 } from './teachingHostV11'
import { assignOutlineV11, createOutlineV11, createTeachingSessionV11, renameOutlineV11,
  setUnitProgressV11, projectTeachingStatisticsV11 } from './teachingDomainV11'
import { isCompatibleAppDataV11, isSafeAppDataV11Update } from './validators/v11'
import { inspectV11Recovery, resolveV11Transaction } from './recoveryV11'
import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY } from './v11Keys'
import { inspectFormalRuntime } from '../formalRuntime'
import { teachingOutlineNameV11 } from '../teachingUIV11'
import { parseOutlinePlanningPayloadV11 } from './outlinePlanningV11'
import { checkV10Evidence, persistTeachingMutationV10 } from './storageV10'

let legacy: Awaited<ReturnType<typeof loadLegacyV11R4>>
beforeAll(async () => { legacy = await loadLegacyV11R4() })
beforeEach(stubTeachingLock)
afterEach(() => vi.unstubAllGlobals())

async function ready() {
  const store = memoryStorage()
  await readyTeachingV10(store)
  await activateV11FromV10(store, await preflightV11Migration(store))
  const host = createTeachingHostV11(store), base = await host.read()
  const scope = teachingFixture().scope
  let data = createOutlineV11(base.data, { ...scope, id: uid(801), revisionId: uid(802), name: 'Temporary fixture name', at,
    chapters: [{ id: uid(803), name: 'Unit', note: '', order: 0, units: [0, 1].map((i) =>
      ({ id: uid(804 + i), name: `Section ${i}`, note: '', order: i })) }] })
  // Reproduce the exact old shape. No default display label is ever persisted.
  delete data.courseOutlines[0].name
  data = assignOutlineV11(data, { scope, id: uid(806), outlineId: uid(801), revisionId: uid(802),
    at, effectiveStart: '2026-08-01', expectedAffectedIds: [], confirmed: true })
  data = setUnitProgressV11(data, { scope, assignmentId: uid(806), unitId: uid(804), id: uid(807),
    status: 'in-progress', at, expectedStatus: null, confirmed: true })
  data = createTeachingSessionV11(data, { scope, id: uid(808), groupId: uid(809), date: '2026-10-19',
    today: '2026-10-20', at, lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
    unitRefs: [804, 805].map((id) => ({ assignmentId: uid(806), unitId: uid(id) })), content: '', note: '', nextPlan: null })
  const raw = JSON.stringify(data), preview = await prepareV11Replacement(store, raw, base.expected)
  await importAppDataV11(store, base.data, raw, base.expected, { identity: preview.identity, acknowledged: true })
  return { store, host, scope, base: await host.read() }
}
const rename = (data: Parameters<typeof renameOutlineV11>[0], name = '學期閱讀計畫') =>
  ({ outlineId: data.courseOutlines[0].id, name, expectedRaw: JSON.stringify(data.courseOutlines[0]), confirmed: true as const })

describe('R5 independent outline naming safety', () => {
  it('reads legacy bytes unchanged, names the stable plan and preserves all history, assignments and multi-unit totals', async () => {
    const { store, host, base, scope } = await ready()
    expect(legacy.isCompatibleAppDataV11(base.data)).toBe(true)
    expect(teachingOutlineNameV11(base.data.courseOutlines[0])).toBe('未命名課程計畫')
    expect((await legacy.createTeachingHostV11(store).read()).expected.raw).toBe(base.expected.raw)
    expect(store.getItem(APP_DATA_V11_KEY)).toBe(base.expected.raw)
    const receipt = await host.renameOutline(base, rename(base.data))
    const next = await host.read()
    expect(next.data.courseOutlines[0]).toEqual({ ...base.data.courseOutlines[0], name: '學期閱讀計畫' })
    expect(next.data).toEqual({ ...base.data, courseOutlines: next.data.courseOutlines })
    expect(projectTeachingStatisticsV11(next.data, scope)).toEqual(projectTeachingStatisticsV11(base.data, scope))
    expect(next.expected.revision).toBe(base.expected.revision + 1)
    expect(next.expected.raw).toBe(receipt.raw)
    const evidence = JSON.parse(store.getItem(receipt.evidenceKey)!)
    expect(evidence.previousRaw).toBe(base.expected.raw)
    expect(evidence.nextRaw).toBe(receipt.raw)
    const second = await host.renameOutline(next, rename(next.data, '重新命名'))
    expect(JSON.parse(second.raw).outlineRevisions).toEqual(base.data.outlineRevisions)
  })

  it('rejects blank names, unknown fields, name erasure, stale confirmation and archived edits', async () => {
    const { host, base } = await ready()
    for (const name of ['', ' \t\n']) {
      await expect(host.renameOutline(base, rename(base.data, name))).rejects.toThrow('outline-name-required')
      await expect(host.createOutline(base, { ...teachingFixture().scope, id: uid(820), revisionId: uid(821), name, chapters: [], at })).rejects.toThrow('outline-name-required')
    }
    const named = renameOutlineV11(base.data, rename(base.data))
    const erased = structuredClone(named); delete erased.courseOutlines[0].name
    expect(isSafeAppDataV11Update(named, erased)).toBe(false)
    for (const name of ['', ' ', null, 42]) {
      const malformed = structuredClone(named) as unknown as { courseOutlines: Array<{ name: unknown }> }
      malformed.courseOutlines[0].name = name
      expect(isCompatibleAppDataV11(malformed)).toBe(false)
    }
    expect(isCompatibleAppDataV11({ ...named, courseOutlines: [{ ...named.courseOutlines[0], unexpected: 'x' }] })).toBe(false)
    const archived = { ...base.data, projects: base.data.projects.map((p) => ({ ...p, archivedAt: at })) }
    expect(() => renameOutlineV11(archived, rename(archived))).toThrow('archived-project')
    expect(isSafeAppDataV11Update(archived, { ...archived, courseOutlines: named.courseOutlines })).toBe(false)
    await host.renameOutline(base, rename(base.data))
    await expect(host.renameOutline(base, rename(base.data, 'Stale'))).rejects.toThrow('stale-or-diverged')
    expect(() => renameOutlineV11(named, rename(base.data))).toThrow('stale-outline')
  })

  it('creates distinct same-name identities and atomically saves name/content without mutating an old revision', async () => {
    const { host, base } = await ready()
    await host.createOutline(base, { ...teachingFixture().scope, id: uid(820), revisionId: uid(821), name: 'Same name', chapters: [], at })
    let current = await host.read()
    await host.createOutline(current, { ...teachingFixture().scope, id: uid(822), revisionId: uid(823), name: 'Same name', chapters: [], at })
    current = await host.read()
    expect(current.data.courseOutlines.filter((o) => o.name === 'Same name').map((o) => o.id)).toEqual([uid(820), uid(822)])
    await host.saveOutline(current, { ...rename(current.data), revision: { outlineId: uid(801), revisionId: uid(824),
      expectedRevisionId: uid(802), chapters: [], at, confirmed: true } })
    const after = await host.read()
    expect(after.data.outlineRevisions.slice(0, -1)).toEqual(current.data.outlineRevisions)
    expect(after.data.classOutlineAssignments).toEqual(current.data.classOutlineAssignments)
    expect(after.data.teachingSessions).toEqual(current.data.teachingSessions)
    expect(after.expected.revision).toBe(current.expected.revision + 1)
  })

  it('old R4 readers, cached writers, import, restore and activation fail closed on named bytes', async () => {
    const { store, host, base } = await ready()
    await host.renameOutline(base, rename(base.data))
    const named = await host.read(), unchanged = [...store.values]
    expect(legacy.isCompatibleAppDataV11(named.data)).toBe(false)
    expect((await legacy.checkV11Evidence(store)).status).toBe('corrupt')
    await expect(legacy.persistAppDataV11(store, base.data, (d) => d, base.expected)).rejects.toThrow('stale-or-diverged')
    await expect(legacy.importAppDataV11(store, named.data, base.expected.raw, named.expected,
      { identity: 'sha256:unused', acknowledged: true })).rejects.toThrow('stale-snapshot')
    await expect(legacy.restoreAppDataV11(store, named.data, base.expected.raw, named.expected,
      { identity: 'sha256:unused', acknowledged: true })).rejects.toThrow('stale-snapshot')
    await expect(legacy.activateV11FromV10(store, await preflightV11Migration(store))).rejects.toThrow('unresolved-v11-evidence')
    expect((await legacy.inspectV11Recovery(store)).canComplete).toBe(false)
    expect([...store.values]).toEqual(unchanged)
  })

  it('round trips named JSON, verified backups, restore and recovery evidence without losing names', async () => {
    const { store, host, base } = await ready()
    await host.renameOutline(base, rename(base.data))
    const named = await host.read(), raw = await exportV11ExactJson(store)
    expect(raw).toBe(named.expected.raw)
    await host.renameOutline(named, rename(named.data, 'Changed'))
    let current = await host.read()
    const preview = await prepareV11Replacement(store, raw, current.expected)
    await restoreAppDataV11(store, current.data, raw, current.expected, { identity: preview.identity, acknowledged: true })
    current = await host.read()
    expect(current.data).toEqual(named.data)
    const imported = await prepareV11Replacement(store, raw, current.expected)
    await importAppDataV11(store, current.data, raw, current.expected, { identity: imported.identity, acknowledged: true })
    expect(await exportV11ExactJson(store)).toBe(raw)
    expect(JSON.parse(exportV11RecoveryEvidence(store)).entries).toContainEqual([APP_DATA_V11_KEY, raw])
    expect((await inspectFormalRuntime(store)).runtime).toBe('blocked-v11')
  })

  it('backs up before writes, rejects bad readback and completes an interrupted rename only with the new reader', async () => {
    const { store, host, base } = await ready()
    const originalSet = store.setItem.getMockImplementation()!
    store.setItem.mockImplementation((key, value) => {
      if (key.startsWith('toki-v11-evidence:')) throw new Error('quota')
      originalSet(key, value)
    })
    await expect(host.renameOutline(base, rename(base.data))).rejects.toThrow('backup-failure')
    expect(store.getItem(APP_DATA_V11_KEY)).toBe(base.expected.raw)
    store.setItem.mockImplementation((key, value) => {
      if (key.startsWith('toki-v11-evidence:')) return
      originalSet(key, value)
    })
    await expect(host.renameOutline(base, rename(base.data))).rejects.toThrow('backup-failure-readback')
    store.setItem.mockImplementation((key, value) => {
      if (key === V11_ACTIVATION_KEY && JSON.parse(value).status === 'active') throw new Error('interrupted')
      originalSet(key, value)
    })
    await expect(host.renameOutline(base, rename(base.data))).rejects.toThrow('activation-failure')
    store.setItem.mockImplementation(originalSet)
    const interrupted = [...store.values]
    expect((await legacy.inspectV11Recovery(store)).canComplete).toBe(false)
    expect([...store.values]).toEqual(interrupted)
    const preview = await inspectV11Recovery(store)
    expect(preview.kind).toBe('preparing-new-document')
    expect((await resolveV11Transaction(store, { identity: preview.identity!, action: 'complete', acknowledged: true })).kind).toBe('committed')
    expect((await checkV11Evidence(store)).document?.courseOutlines[0].name).toBe('學期閱讀計畫')
  })

  it('restores names in non-authoritative planning drafts, while old drafts remain readable', () => {
    const old = { kind: 'outline-planning', selected: null, chapters: [], pending: [], batch: '' }
    expect(parseOutlinePlanningPayloadV11(old)).toEqual(old)
    expect(parseOutlinePlanningPayloadV11({ ...old, name: 'Draft plan' })?.name).toBe('Draft plan')
    expect(parseOutlinePlanningPayloadV11({ ...old, name: 42 })).toBeNull()
  })

  it('retains a named document and stops writing after an actual V10 writer changes its bound source', async () => {
    const { store, host, base } = await ready()
    await host.renameOutline(base, rename(base.data))
    const named = await host.read(), v10 = await checkV10Evidence(store)
    await persistTeachingMutationV10(store, v10.document!, createSession(v10.document!, 0, v10.metadata!.revision), {
      raw: v10.raw!, metadataRaw: v10.metadataRaw!, revision: v10.metadata!.revision })
    expect((await checkV11Evidence(store)).status).toBe('source-changed')
    await expect(host.renameOutline(named, rename(named.data, 'Cannot overwrite'))).rejects.toThrow('stale-or-diverged')
    expect(store.getItem(APP_DATA_V11_KEY)).toBe(named.expected.raw)
    expect((await inspectV11Recovery(store)).kind).toBe('source-changed')
    expect((await checkV10Evidence(store)).status).toBe('active')
    expect((await inspectFormalRuntime(store)).runtime).toBe('blocked-v11')
  })

  it('keeps names in protected evidence before the document write and refuses old Recovery completion', async () => {
    const { store, host, base } = await ready()
    const originalSet = store.setItem.getMockImplementation()!
    store.setItem.mockImplementation((key, value) => {
      if (key === APP_DATA_V11_KEY) throw new Error('interrupted-document')
      originalSet(key, value)
    })
    await expect(host.renameOutline(base, rename(base.data))).rejects.toThrow('candidate-failure')
    store.setItem.mockImplementation(originalSet)
    const preview = await inspectV11Recovery(store), unchanged = [...store.values]
    expect(preview.kind).toBe('preparing-old-document')
    await expect(legacy.resolveV11Transaction(store, { identity: preview.identity!, action: 'complete', acknowledged: true })).rejects.toThrow('stale-or-unsafe-recovery')
    expect([...store.values]).toEqual(unchanged)
    await resolveV11Transaction(store, { identity: preview.identity!, action: 'complete', acknowledged: true })
    expect((await host.read()).data.courseOutlines[0].name).toBe('學期閱讀計畫')
  })
})
