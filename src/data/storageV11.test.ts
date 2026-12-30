import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSession, memoryStorage, readyTeachingV10, stubTeachingLock, uid, at } from '../test/teachingV10Fixture'
import { inspectFormalRuntime } from '../formalRuntime'
import { checkV10Evidence, persistTeachingMutationV10 } from './storageV10'
import { activateV11FromV10, preflightV11Migration, checkV11Evidence, exportV11ExactJson, initializeFreshV11,
  importAppDataV11, persistAppDataV11, prepareV11Replacement,
  restoreAppDataV11, V11PersistenceError } from './storageV11'
import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY, V11_BACKUP_PREFIX } from './v11Keys'
import { inspectV11Recovery, resolveV11Transaction } from './recoveryV11'
import { createOutlineV11 } from './teachingDomainV11'

beforeEach(() => stubTeachingLock())
afterEach(() => vi.unstubAllGlobals())

describe('V11 fixture-only activation and cross-version safety', () => {
  it('rejects a V10 revision changed after a read-only migration preview', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    const preview = await preflightV11Migration(store)
    expect(await preflightV11Migration(store)).toEqual(preview)
    const v10 = await checkV10Evidence(store)
    await persistTeachingMutationV10(store, v10.document!, createSession(v10.document!, 0, v10.metadata!.revision), {
      raw: v10.raw!, metadataRaw: v10.metadataRaw!, revision: v10.metadata!.revision })
    await expect(activateV11FromV10(store, preview)).rejects.toMatchObject({ code: 'invalid-v10-source' })
    expect(store.getItem(APP_DATA_V11_KEY)).toBeNull()
  })

  it('retains protection evidence when V10 changes during activation', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    const preview = await preflightV11Migration(store)
    const concurrent = memoryStorage()
    for (const [key, value] of store.values) concurrent.values.set(key, value)
    const old = await checkV10Evidence(concurrent)
    await persistTeachingMutationV10(concurrent, old.document!, createSession(old.document!, 0, old.metadata!.revision), {
      raw: old.raw!, metadataRaw: old.metadataRaw!, revision: old.metadata!.revision })
    const originalSet = store.setItem.getMockImplementation()!
    let injected = false
    store.setItem.mockImplementation((key, value) => {
      originalSet(key, value)
      if (key.startsWith(V11_BACKUP_PREFIX) && !injected) {
        injected = true
        for (const [sourceKey, sourceValue] of concurrent.values) {
          if (sourceKey === 'aster-timetable-data-v10'
            || sourceKey === 'aster-timetable-data-v10-activation-v1'
            || sourceKey.startsWith('toki-v10-evidence:')) store.values.set(sourceKey, sourceValue)
        }
      }
    })
    await expect(activateV11FromV10(store, preview)).rejects.toMatchObject({ code: 'source-changed' })
    expect(store.getItem(APP_DATA_V11_KEY)).toBeNull()
    expect(store.getItem(V11_ACTIVATION_KEY)).toBeNull()
    expect([...store.values.keys()].some((key) => key.startsWith(V11_BACKUP_PREFIX))).toBe(true)
    expect((await inspectFormalRuntime(store)).runtime).toBe('blocked-v11')
  })
  it('initializes only a truly empty disposable store', async () => {
    const empty = memoryStorage()
    const receipt = await initializeFreshV11(empty)
    expect(receipt.revision).toBe(0)
    expect((await checkV11Evidence(empty)).document?.projects).toEqual([])
    const orphan = memoryStorage()
    orphan.setItem('aster-timetable-data-v8', 'legacy bytes')
    await expect(initializeFreshV11(orphan)).rejects.toMatchObject({ code: 'existing-source-evidence' })
    expect(orphan.getItem(APP_DATA_V11_KEY)).toBeNull()
    empty.setItem('aster-timetable-data-v8', 'late old writer bytes')
    expect((await checkV11Evidence(empty)).status).toBe('source-changed')
  })
  it('migrates a disposable V10 source without altering its bytes and requires explicit V12 upgrade without mounting a V11 writer', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    const before = await checkV10Evidence(store)
    const first = await activateV11FromV10(store, await preflightV11Migration(store))
    expect(first.revision).toBe(0)
    expect((await checkV11Evidence(store)).status).toBe('active')
    expect(await activateV11FromV10(store, await preflightV11Migration(store))).toEqual(first)
    expect((await checkV10Evidence(store)).raw).toBe(before.raw)
    expect((await checkV10Evidence(store)).metadataRaw).toBe(before.metadataRaw)
    expect(await exportV11ExactJson(store)).toBe(first.raw)
    expect((await inspectFormalRuntime(store)).runtime).toBe('upgrade-v11')
  })

  it('detects an actual V10 writer after V11 has new history and refuses further V11 writes', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    await activateV11FromV10(store, await preflightV11Migration(store))
    const v11 = await checkV11Evidence(store)
    const updated = await persistAppDataV11(store, v11.document!, (d) => createOutlineV11(d, { name: 'Test plan',
      id: uid(701), revisionId: uid(702), projectId: d.activeProjectId!, timetableId: 'teacher-a',
      subjectId: 'subject-a', chapters: [], at }), {
      raw: v11.raw!, metadataRaw: v11.metadataRaw!, revision: v11.metadata!.revision })
    const v10 = await checkV10Evidence(store)
    // This is the real published V10 Domain + storage writer, not a mocked failure.
    await persistTeachingMutationV10(store, v10.document!, createSession(v10.document!, 0, v10.metadata!.revision), {
      raw: v10.raw!, metadataRaw: v10.metadataRaw!, revision: v10.metadata!.revision })
    expect((await checkV11Evidence(store)).status).toBe('source-changed')
    expect((await inspectV11Recovery(store)).kind).toBe('source-changed')
    await expect(resolveV11Transaction(store, { identity: `sha256:${'0'.repeat(64)}`,
      action: 'complete', acknowledged: true }))
      .rejects.toMatchObject({ code: 'stale-or-unsafe-recovery' })
    await expect(persistAppDataV11(store, v11.document!, (d) => d, {
      raw: updated.raw, metadataRaw: store.getItem(V11_ACTIVATION_KEY)!, revision: updated.revision }))
      .rejects.toMatchObject({ code: 'stale-or-diverged' })
    expect(store.getItem(APP_DATA_V11_KEY)).toBe(updated.raw)
    expect(JSON.parse(updated.raw).courseOutlines).toHaveLength(1)
    expect((await checkV10Evidence(store)).status).toBe('active')
  })

  it('retains a preparing candidate for snapshot-bound recovery after active metadata write fails', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    const originalSet = store.setItem.getMockImplementation()!
    let metadataWrites = 0
    store.setItem.mockImplementation((key, value) => {
      if (key === V11_ACTIVATION_KEY && ++metadataWrites === 2) throw new Error('fixture failure')
      originalSet(key, value)
    })
    await expect(activateV11FromV10(store, await preflightV11Migration(store))).rejects.toBeInstanceOf(V11PersistenceError)
    store.setItem.mockImplementation(originalSet)
    const inspection = await inspectV11Recovery(store)
    expect(inspection.kind).toBe('preparing-new-document')
    expect(inspection.canComplete).toBe(true)
    await resolveV11Transaction(store, { identity: inspection.identity!, action: 'complete', acknowledged: true })
    expect((await checkV11Evidence(store)).status).toBe('active')
  })

  it('never reports activation success when final receipt evidence is damaged', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    const originalSet = store.setItem.getMockImplementation()!
    store.setItem.mockImplementation((key, value) => {
      originalSet(key, value)
      if (key === V11_ACTIVATION_KEY && JSON.parse(value).status === 'active') {
        const evidenceKey = JSON.parse(value).evidenceKey as string
        store.values.set(evidenceKey, '{}')
      }
    })
    await expect(activateV11FromV10(store, await preflightV11Migration(store)))
      .rejects.toMatchObject({ code: 'receipt-failure' })
    expect((await checkV11Evidence(store)).status).toBe('corrupt')
    expect((await inspectFormalRuntime(store)).runtime).toBe('blocked-v11')
    expect(store.getItem(APP_DATA_V11_KEY)).not.toBeNull()
    expect((await checkV10Evidence(store)).status).toBe('active')
  })

  it('can complete a preparing activation when candidate write was interrupted', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    const originalSet = store.setItem.getMockImplementation()!
    store.setItem.mockImplementation((key, value) => {
      if (key === APP_DATA_V11_KEY) throw new Error('candidate fixture failure')
      originalSet(key, value)
    })
    await expect(activateV11FromV10(store, await preflightV11Migration(store)))
      .rejects.toMatchObject({ code: 'candidate-failure' })
    store.setItem.mockImplementation(originalSet)
    const inspection = await inspectV11Recovery(store)
    expect(inspection.kind).toBe('preparing-old-document')
    expect(inspection.canComplete).toBe(true)
    await resolveV11Transaction(store, { identity: inspection.identity!, action: 'complete', acknowledged: true })
    expect((await checkV11Evidence(store)).status).toBe('active')
  })

  it('fails closed on candidate readback mismatch and unavailable Web Locks', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    const preview = await preflightV11Migration(store)
    vi.stubGlobal('navigator', { locks: undefined })
    await expect(activateV11FromV10(store, preview)).rejects.toThrow('lock-unavailable')
    expect(store.getItem(APP_DATA_V11_KEY)).toBeNull()
    stubTeachingLock()
    const originalGet = store.getItem.getMockImplementation()!
    let candidateWritten = false
    const originalSet = store.setItem.getMockImplementation()!
    store.setItem.mockImplementation((key, value) => {
      originalSet(key, value)
      if (key === APP_DATA_V11_KEY) candidateWritten = true
    })
    store.getItem.mockImplementation((key) => key === APP_DATA_V11_KEY && candidateWritten
      ? null : originalGet(key))
    await expect(activateV11FromV10(store, preview))
      .rejects.toMatchObject({ code: 'candidate-failure-readback' })
    store.getItem.mockImplementation(originalGet)
    expect((await inspectV11Recovery(store)).kind).toBe('preparing-new-document')
  })

  it('does not write V11 document when the protected backup readback fails', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    const originalGet = store.getItem.getMockImplementation()!
    store.getItem.mockImplementation((key) => key.startsWith(V11_BACKUP_PREFIX) ? null : originalGet(key))
    await expect(activateV11FromV10(store, await preflightV11Migration(store))).rejects.toMatchObject({ code: 'backup-failure-readback' })
    expect(store.values.has(APP_DATA_V11_KEY)).toBe(false)
    expect(store.values.has(V11_ACTIVATION_KEY)).toBe(false)
  })

  it('resolves an uncommitted update backup without deleting its evidence', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    await activateV11FromV10(store, await preflightV11Migration(store))
    const current = await checkV11Evidence(store)
    const originalSet = store.setItem.getMockImplementation()!
    store.setItem.mockImplementation((key, value) => {
      if (key === V11_ACTIVATION_KEY) throw new Error('metadata fixture failure')
      originalSet(key, value)
    })
    await expect(persistAppDataV11(store, current.document!, (x) => ({ ...x }), {
      raw: current.raw!, metadataRaw: current.metadataRaw!, revision: current.metadata!.revision }))
      .rejects.toMatchObject({ code: 'activation-failure' })
    store.setItem.mockImplementation(originalSet)
    expect((await checkV11Evidence(store)).status).toBe('incomplete')
    const inspection = await inspectV11Recovery(store)
    expect(inspection.kind).toBe('backup-only')
    const originalEvidence = store.getItem(inspection.evidenceKey!)
    await resolveV11Transaction(store, { identity: inspection.identity!, action: 'abort', acknowledged: true })
    expect((await checkV11Evidence(store)).status).toBe('active')
    expect(store.getItem(inspection.evidenceKey!)).toBe(originalEvidence)
  })

  it('restores only the exact old V11 metadata after an interrupted ordinary candidate write', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    await activateV11FromV10(store, await preflightV11Migration(store))
    const before = await checkV11Evidence(store)
    const originalSet = store.setItem.getMockImplementation()!
    store.setItem.mockImplementation((key, value) => {
      if (key === APP_DATA_V11_KEY) throw new Error('candidate fixture failure')
      originalSet(key, value)
    })
    await expect(persistAppDataV11(store, before.document!, (x) => createOutlineV11(x, { name: 'Test plan',
      id: uid(703), revisionId: uid(704), projectId: x.activeProjectId!,
      timetableId: 'teacher-a', subjectId: 'subject-a', chapters: [], at }), {
      raw: before.raw!, metadataRaw: before.metadataRaw!, revision: before.metadata!.revision }))
      .rejects.toMatchObject({ code: 'candidate-failure' })
    store.setItem.mockImplementation(originalSet)
    const inspection = await inspectV11Recovery(store)
    expect(inspection.kind).toBe('preparing-old-document')
    expect(inspection.canRestore).toBe(true)
    await resolveV11Transaction(store, { identity: inspection.identity!, action: 'restore', acknowledged: true })
    expect((await checkV11Evidence(store)).status).toBe('active')
    expect(store.getItem(APP_DATA_V11_KEY)).toBe(before.raw)
    expect(store.getItem(V11_ACTIVATION_KEY)).toBe(before.metadataRaw)
  })

  it('fails closed when valid bytes from the real V10 writer land between V11 checks', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    await activateV11FromV10(store, await preflightV11Migration(store))
    const before = await checkV11Evidence(store)
    const concurrent = memoryStorage()
    for (const [key, value] of store.values) concurrent.values.set(key, value)
    const old = await checkV10Evidence(concurrent)
    await persistTeachingMutationV10(concurrent, old.document!, createSession(old.document!, 0, old.metadata!.revision), {
      raw: old.raw!, metadataRaw: old.metadataRaw!, revision: old.metadata!.revision })
    const originalSet = store.setItem.getMockImplementation()!
    let injected = false
    store.setItem.mockImplementation((key, value) => {
      originalSet(key, value)
      if (key === APP_DATA_V11_KEY && !injected) {
        injected = true
        for (const [sourceKey, sourceValue] of concurrent.values) {
          if (sourceKey === 'aster-timetable-data-v10'
            || sourceKey === 'aster-timetable-data-v10-activation-v1'
            || sourceKey.startsWith('toki-v10-evidence:')) store.values.set(sourceKey, sourceValue)
        }
      }
    })
    await expect(persistAppDataV11(store, before.document!, (x) => createOutlineV11(x, { name: 'Test plan',
      id: uid(705), revisionId: uid(706), projectId: x.activeProjectId!,
      timetableId: 'teacher-a', subjectId: 'subject-a', chapters: [], at }), {
      raw: before.raw!, metadataRaw: before.metadataRaw!, revision: before.metadata!.revision }))
      .rejects.toMatchObject({ code: 'source-changed' })
    expect((await inspectV11Recovery(store)).kind).toBe('source-changed')
    expect((await checkV10Evidence(store)).status).toBe('active')
    expect(store.getItem(APP_DATA_V11_KEY)).not.toBeNull()
  })

  it('protects same-version import and restore with exact V11 evidence', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    await activateV11FromV10(store, await preflightV11Migration(store))
    const before = await checkV11Evidence(store)
    const imported = createOutlineV11(before.document!, { name: 'Test plan', id: uid(707), revisionId: uid(708),
      projectId: before.document!.activeProjectId!, timetableId: 'teacher-a', subjectId: 'subject-a',
      chapters: [], at })
    const original = { raw: before.raw!, metadataRaw: before.metadataRaw!, revision: before.metadata!.revision }
    await expect(prepareV11Replacement(store, JSON.stringify({ ...imported, schemaVersion: 10 }), original))
      .rejects.toMatchObject({ code: 'invalid-document' })
    const importRaw = JSON.stringify(imported)
    const importPreview = await prepareV11Replacement(store, importRaw, original)
    expect(importPreview.changedDataKeys).toContain('courseOutlines')
    const importedReceipt = await importAppDataV11(store, before.document!, importRaw, original,
      { identity: importPreview.identity, acknowledged: true })
    expect(JSON.parse(importedReceipt.raw).courseOutlines).toHaveLength(1)
    const active = await checkV11Evidence(store)
    const current = { raw: active.raw!, metadataRaw: active.metadataRaw!, revision: active.metadata!.revision }
    const restorePreview = await prepareV11Replacement(store, before.raw!, current)
    expect(restorePreview.removedIds).toContain(uid(707))
    const restored = await restoreAppDataV11(store, active.document!, before.raw!, current,
      { identity: restorePreview.identity, acknowledged: true })
    expect(JSON.parse(restored.raw).courseOutlines).toHaveLength(0)
    expect((await checkV11Evidence(store)).status).toBe('active')
    expect(store.getItem(active.metadata!.evidenceKey)).not.toBeNull()
  })

  it('rejects stale replacement approval and leaves V11 intact when import or restore backup fails', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    await activateV11FromV10(store, await preflightV11Migration(store))
    const active = await checkV11Evidence(store)
    const expected = { raw: active.raw!, metadataRaw: active.metadataRaw!, revision: active.metadata!.revision }
    const candidateRaw = JSON.stringify(createOutlineV11(active.document!, { name: 'Test plan', id: uid(709),
      revisionId: uid(710), projectId: active.document!.activeProjectId!,
      timetableId: 'teacher-a', subjectId: 'subject-a', chapters: [], at }))
    const preview = await prepareV11Replacement(store, candidateRaw, expected)
    await expect(importAppDataV11(store, active.document!, candidateRaw, expected,
      { identity: active.metadata!.documentDigest, acknowledged: true }))
      .rejects.toMatchObject({ code: 'stale-preview' })
    const originalSet = store.setItem.getMockImplementation()!
    store.setItem.mockImplementation((key, value) => {
      if (key.startsWith(V11_BACKUP_PREFIX)) throw new Error('fixture quota')
      originalSet(key, value)
    })
    await expect(importAppDataV11(store, active.document!, candidateRaw, expected,
      { identity: preview.identity, acknowledged: true }))
      .rejects.toMatchObject({ code: 'backup-failure' })
    const restorePreview = await prepareV11Replacement(store, active.raw!, expected)
    await expect(restoreAppDataV11(store, active.document!, active.raw!, expected,
      { identity: restorePreview.identity, acknowledged: true }))
      .rejects.toMatchObject({ code: 'backup-failure' })
    expect(store.getItem(APP_DATA_V11_KEY)).toBe(active.raw)
    expect((await checkV11Evidence(store)).status).toBe('active')
  })

  it('rotates only committed ordinary snapshots after ten revisions', async () => {
    const store = memoryStorage()
    await readyTeachingV10(store)
    await activateV11FromV10(store, await preflightV11Migration(store))
    const initial = await checkV11Evidence(store)
    const activationKey = initial.metadata!.evidenceKey
    for (let i = 0; i < 12; i++) {
      const current = await checkV11Evidence(store)
      await persistAppDataV11(store, current.document!, (x) => ({ ...x }), {
        raw: current.raw!, metadataRaw: current.metadataRaw!, revision: current.metadata!.revision })
    }
    expect((await checkV11Evidence(store)).status).toBe('active')
    expect(store.getItem(activationKey)).not.toBeNull()
    const ordinary = [...store.values].filter(([key, raw]) => key.startsWith(V11_BACKUP_PREFIX)
      && JSON.parse(raw).operation === 'ordinary-update')
    expect(ordinary).toHaveLength(10)
  })
})
