import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bootstrapEmptyV8 } from './bootstrapV8'
import { fingerprintV7Raw } from './activationV8'
import { activateTimetableSubjectsV9 } from './activateSubjectV9'
import { APP_DATA_V8_KEY, createEmptyAppDataV8 } from './storageV8'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY, checkV9WriteEvidence, persistAppDataV9 } from './storageV9'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY, V10_BACKUP_PREFIX,
  activateV10FromV9, checkV10Evidence, exportV10RecoveryEvidence, importAppDataV10,
  persistAppDataV10 } from './storageV10'
import { inspectFormalRuntime } from '../formalRuntime'
import { createEmptyProjectV9, deleteEmptyProjectV9 } from './managementV9'
import { inspectV10Recovery, prepareV10Recovery, resolveV10Transaction } from './recoveryV10'
import { mergeV9ResultIntoV10, projectV10ToV9 } from './v10Projection'
import { preflightFreshV9 } from './initializeFreshV9'
import type { AppDataV9 } from '../types/v9'

function memory() {
  const values = new Map<string, string>()
  return {
    values,
    get length() { return values.size }, key: (index: number) => [...values.keys()][index] ?? null,
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
    removeItem: vi.fn((key: string) => { values.delete(key) }),
  }
}
beforeEach(() => vi.stubGlobal('navigator', { locks: { request: async (_name: string, _options: unknown,
  operation: (lock: unknown) => Promise<unknown>) => operation({}) } }))
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function ready() {
  const storage = memory()
  const boot = await bootstrapEmptyV8(storage, { attemptId: 'v8-source', createdAt: '2026-10-23T01:00:00.000Z' })
  if (!boot.ok) throw new Error(boot.code)
  const rawV8 = storage.getItem(APP_DATA_V8_KEY)!
  const candidate = { ...createEmptyAppDataV8(), schemaVersion: 9 } as AppDataV9
  const activated = await activateTimetableSubjectsV9(storage, {
    attemptId: 'upgrade-a', createdAt: '2026-10-23T01:00:00.000Z', expectedV8Raw: rawV8,
    candidate, decisions: [], confirmedExternalV8Digest: await fingerprintV7Raw(rawV8),
    userConfirmedExternalBackup: true,
  })
  if (!activated.ok) throw new Error(activated.code)
  return { storage, candidate }
}

describe('Formal V10 transaction boundary', () => {
  it('preserves exact V9 bytes, validates activation, and is idempotent', async () => {
    const { storage } = await ready()
    const sourceRaw = storage.getItem(APP_DATA_V9_KEY)!
    const sourceMeta = storage.getItem(V9_ACTIVATION_KEY)!
    const first = await activateV10FromV9(storage)
    expect(first.raw).toContain('"schemaVersion":10')
    expect(storage.getItem(APP_DATA_V9_KEY)).toBe(sourceRaw)
    expect(storage.getItem(V9_ACTIVATION_KEY)).toBe(sourceMeta)
    expect(await inspectFormalRuntime(storage)).toEqual({ runtime: 'v10', v9Status: 'active' })
    expect((await checkV10Evidence(storage)).status).toBe('active')
    expect(await checkV9WriteEvidence(storage, sourceRaw, sourceMeta)).toBe(false)
    expect(await activateV10FromV9(storage)).toEqual(first)
    expect(storage.setItem.mock.calls.filter(([key]) => key === APP_DATA_V10_KEY)).toHaveLength(1)
  })

  it('blocks partial activation and retains original and transaction evidence', async () => {
    const { storage } = await ready()
    const sourceRaw = storage.getItem(APP_DATA_V9_KEY)
    storage.setItem.mockImplementation((key: string, value: string) => {
      if (key === APP_DATA_V10_KEY) throw new Error('quota')
      storage.values.set(key, value)
    })
    await expect(activateV10FromV9(storage)).rejects.toThrow('write-failure')
    expect(storage.getItem(APP_DATA_V9_KEY)).toBe(sourceRaw)
    expect((await inspectFormalRuntime(storage)).runtime).toBe('blocked-v10')
    expect([...storage.values.keys()].some((key) => key.startsWith(V10_BACKUP_PREFIX))).toBe(true)
    expect(() => JSON.parse(exportV10RecoveryEvidence(storage))).not.toThrow()
    storage.setItem.mockImplementation((key: string, value: string) => { storage.values.set(key, value) })
    const resumed = await activateV10FromV9(storage)
    expect(resumed.revision).toBe(0)
    expect((await checkV10Evidence(storage)).status).toBe('active')
  })

  it('detects old V9 writer divergence without merging its data into V10', async () => {
    const { storage } = await ready()
    const receipt = await activateV10FromV9(storage)
    storage.values.set(APP_DATA_V9_KEY, storage.getItem(APP_DATA_V9_KEY)! + ' ')
    expect((await checkV10Evidence(storage)).status).toBe('source-changed')
    expect((await inspectFormalRuntime(storage)).runtime).toBe('blocked-v10')
    const loaded = await checkV10Evidence(storage)
    await expect(persistAppDataV10(storage, loaded.document!, loaded.document!, {
      raw: receipt.raw, metadataRaw: storage.getItem(V10_ACTIVATION_KEY)!, revision: 0,
    })).rejects.toThrow('stale-snapshot')
    expect(storage.getItem(APP_DATA_V10_KEY)).toBe(receipt.raw)
  })

  it('blocks a corrupted V10 readback and refuses to fall back to writable V9', async () => {
    const { storage } = await ready()
    await activateV10FromV9(storage)
    storage.values.set(APP_DATA_V10_KEY, '{}')
    expect((await checkV10Evidence(storage)).status).toBe('corrupt')
    expect(await inspectFormalRuntime(storage)).toEqual({ runtime: 'blocked-v10', v9Status: 'corrupt' })
    expect(storage.getItem(APP_DATA_V9_KEY)).not.toBeNull()
  })

  it('writes with exact receipts, rejects stale tabs and protects import backup', async () => {
    const { storage } = await ready()
    const initial = await activateV10FromV9(storage)
    const before = await checkV10Evidence(storage)
    const next = { ...before.document!, ...createEmptyProjectV9({ ...before.document!, schemaVersion: 9 },
      { name: '新專案' }, 'new-project'), schemaVersion: 10 as const }
    const expected = { raw: initial.raw, metadataRaw: storage.getItem(V10_ACTIVATION_KEY)!, revision: 0 }
    const result = await persistAppDataV10(storage, before.document!, next, expected)
    expect(result.revision).toBe(1)
    expect(result.digest).toBe(await fingerprintV7Raw(result.raw))
    expect((await checkV10Evidence(storage)).document).toEqual(next)
    await expect(persistAppDataV10(storage, before.document!, next, expected)).rejects.toThrow('stale-snapshot')
    const imported = await importAppDataV10(storage, next, JSON.stringify(before.document!), {
      raw: result.raw, metadataRaw: storage.getItem(V10_ACTIVATION_KEY)!, revision: 1,
    })
    expect(imported.operation).toBe('import-json')
    expect(JSON.parse(storage.getItem(imported.evidenceKey)!)).toMatchObject({
      previousRaw: result.raw, operation: 'import-json',
    })
    expect((await checkV10Evidence(storage)).status).toBe('active')
  })

  it('does not accept a V10 document in the V9 writer', async () => {
    const { storage, candidate } = await ready()
    const v9Raw = storage.getItem(APP_DATA_V9_KEY)!
    const v9Meta = storage.getItem(V9_ACTIVATION_KEY)!
    await activateV10FromV9(storage)
    await expect(persistAppDataV9(storage, candidate, candidate,
      { raw: v9Raw, metadataRaw: v9Meta, revision: 0 })).rejects.toThrow('activation-conflict')
  })

  it('blocks a fresh V9 runtime when only orphaned V10 evidence remains', async () => {
    const storage = memory()
    expect((await inspectV10Recovery(storage)).kind).toBe('absent')
    storage.setItem(`${V10_BACKUP_PREFIX}orphan`, '{}')
    expect((await inspectV10Recovery(storage)).kind).toBe('backup-only')
    expect(preflightFreshV9(storage).eligible).toBe(false)
    expect(await inspectFormalRuntime(storage)).toEqual({ runtime: 'blocked-v10', v9Status: 'orphan-evidence' })
    await expect(activateV10FromV9(storage)).rejects.toThrow('unresolved-v10-evidence')
  })

  it('restores an exact old document after a pre-write interruption', async () => {
    const { storage } = await ready()
    const first = await activateV10FromV9(storage)
    const current = (await checkV10Evidence(storage)).document!
    const next = mergeV9ResultIntoV10(current,
      createEmptyProjectV9(projectV10ToV9(current), { name: '候選' }, 'candidate'))
    const metadataRaw = storage.getItem(V10_ACTIVATION_KEY)!
    storage.setItem.mockImplementation((key: string, value: string) => {
      if (key === APP_DATA_V10_KEY) throw new Error('quota')
      storage.values.set(key, value)
    })
    await expect(persistAppDataV10(storage, current, next,
      { raw: first.raw, metadataRaw, revision: 0 })).rejects.toThrow('write-failure')
    const inspection = await inspectV10Recovery(storage)
    expect(inspection.kind).toBe('preparing-old-document')
    expect(inspection.canRestore).toBe(true)
    expect(await prepareV10Recovery(storage)).toMatchObject({
      inspection: { identity: inspection.identity }, actions: ['complete', 'restore'],
      impact: { operation: 'ordinary-update', previousRevision: 0, candidateRevision: 1,
        changedDataKeys: expect.arrayContaining(['projects']) },
    })
    storage.setItem.mockImplementation((key: string, value: string) => { storage.values.set(key, value) })
    await expect(resolveV10Transaction(storage, { identity: 'sha256:0000' as never,
      action: 'restore', acknowledged: true })).rejects.toThrow('stale-or-unsafe-recovery')
    expect((await resolveV10Transaction(storage, { identity: inspection.identity!,
      action: 'restore', acknowledged: true })).kind).toBe('backup-only')
    expect(storage.getItem(APP_DATA_V10_KEY)).toBe(first.raw)
    expect((await checkV10Evidence(storage)).status).toBe('active')
  })

  it('completes a main-written transaction only after exact evidence confirmation', async () => {
    const { storage } = await ready()
    const first = await activateV10FromV9(storage)
    const current = (await checkV10Evidence(storage)).document!
    const next = mergeV9ResultIntoV10(current,
      createEmptyProjectV9(projectV10ToV9(current), { name: '候選' }, 'candidate'))
    const metadataRaw = storage.getItem(V10_ACTIVATION_KEY)!
    storage.setItem.mockImplementation((key: string, value: string) => {
      if (key === V10_ACTIVATION_KEY && JSON.parse(value).status === 'active'
        && JSON.parse(value).revision === 1) throw new Error('quota')
      storage.values.set(key, value)
    })
    await expect(persistAppDataV10(storage, current, next,
      { raw: first.raw, metadataRaw, revision: 0 })).rejects.toThrow('activation-failure')
    const inspection = await inspectV10Recovery(storage)
    expect(inspection.kind).toBe('preparing-new-document')
    expect(inspection.canRestore).toBe(false)
    expect((await prepareV10Recovery(storage)).actions).toEqual(['complete'])
    storage.setItem.mockImplementation((key: string, value: string) => { storage.values.set(key, value) })
    await resolveV10Transaction(storage, { identity: inspection.identity!, action: 'complete', acknowledged: true })
    expect((await checkV10Evidence(storage)).document).toEqual(next)
    expect((await checkV10Evidence(storage)).metadata?.revision).toBe(1)
  })

  it('completes a pre-write transaction only from the same verified snapshot', async () => {
    const { storage } = await ready()
    const first = await activateV10FromV9(storage)
    const current = (await checkV10Evidence(storage)).document!
    const next = mergeV9ResultIntoV10(current, createEmptyProjectV9(
      projectV10ToV9(current), { name: '完成候選' }, 'candidate'))
    storage.setItem.mockImplementation((key: string, value: string) => {
      if (key === APP_DATA_V10_KEY) throw new Error('quota')
      storage.values.set(key, value)
    })
    await expect(persistAppDataV10(storage, current, next, {
      raw: first.raw, metadataRaw: storage.getItem(V10_ACTIVATION_KEY)!, revision: 0,
    })).rejects.toThrow('write-failure')
    const inspection = await inspectV10Recovery(storage)
    expect(inspection.kind).toBe('preparing-old-document')
    storage.setItem.mockImplementation((key: string, value: string) => { storage.values.set(key, value) })
    expect((await resolveV10Transaction(storage, { identity: inspection.identity!,
      action: 'complete', acknowledged: true })).kind).toBe('committed')
    expect((await checkV10Evidence(storage)).document).toEqual(next)
    expect((await inspectFormalRuntime(storage)).runtime).toBe('v10')
  })

  it('rotates only committed ordinary V10 backups and preserves migration evidence', async () => {
    const { storage } = await ready()
    const migration = await activateV10FromV9(storage)
    const unresolvedKey = `${V10_BACKUP_PREFIX}unresolved-attempt`
    storage.setItem(unresolvedKey, '{"kind":"unresolved"}')
    for (let index = 0; index < 12; index += 1) {
      const loaded = await checkV10Evidence(storage)
      const next = mergeV9ResultIntoV10(loaded.document!, createEmptyProjectV9(
        projectV10ToV9(loaded.document!), { name: `專案 ${index}` }, `project-${index}`))
      await persistAppDataV10(storage, loaded.document!, next, {
        raw: loaded.raw!, metadataRaw: loaded.metadataRaw!, revision: loaded.metadata!.revision,
      })
    }
    const ordinary = [...storage.values.entries()].filter(([key, raw]) =>
      key.startsWith(V10_BACKUP_PREFIX) && JSON.parse(raw).operation === 'ordinary-update')
    expect(ordinary).toHaveLength(10)
    expect(storage.getItem(migration.evidenceKey)).not.toBeNull()
    expect(storage.getItem(unresolvedKey)).toBe('{"kind":"unresolved"}')
    expect((await checkV10Evidence(storage)).status).toBe('active')
  })

  it('retains an exact protected backup for guarded Project deletion', async () => {
    const { storage } = await ready()
    await activateV10FromV9(storage)
    let loaded = await checkV10Evidence(storage)
    const created = mergeV9ResultIntoV10(loaded.document!, createEmptyProjectV9(
      projectV10ToV9(loaded.document!), { name: '暫存專案' }, 'temporary'))
    await persistAppDataV10(storage, loaded.document!, created, {
      raw: loaded.raw!, metadataRaw: loaded.metadataRaw!, revision: loaded.metadata!.revision,
    })
    loaded = await checkV10Evidence(storage)
    const removed = mergeV9ResultIntoV10(loaded.document!,
      deleteEmptyProjectV9(projectV10ToV9(loaded.document!), 'temporary', true))
    const receipt = await persistAppDataV10(storage, loaded.document!, removed, {
      raw: loaded.raw!, metadataRaw: loaded.metadataRaw!, revision: loaded.metadata!.revision,
    }, 'delete-project')
    expect(receipt.operation).toBe('delete-project')
    expect(JSON.parse(storage.getItem(receipt.evidenceKey)!)).toMatchObject({
      operation: 'delete-project', previousRaw: loaded.raw, nextRaw: receipt.raw,
    })
    expect((await checkV10Evidence(storage)).status).toBe('active')
  })

  it('refuses V10 writes when Web Locks cannot be acquired', async () => {
    const { storage } = await ready()
    await activateV10FromV9(storage)
    const loaded = await checkV10Evidence(storage)
    vi.stubGlobal('navigator', { locks: { request: async () => null } })
    await expect(persistAppDataV10(storage, loaded.document!, loaded.document!, {
      raw: loaded.raw!, metadataRaw: loaded.metadataRaw!, revision: loaded.metadata!.revision,
    })).rejects.toThrow('lock-unavailable')
    expect((await checkV10Evidence(storage)).status).toBe('active')
  })

  it('classifies a verified pre-write backup without guessing that a write committed', async () => {
    const { storage } = await ready()
    const receipt = await activateV10FromV9(storage)
    const loaded = await checkV10Evidence(storage)
    const next = mergeV9ResultIntoV10(loaded.document!, createEmptyProjectV9(
      projectV10ToV9(loaded.document!), { name: '未送出候選' }, 'candidate'))
    storage.setItem.mockImplementation((key: string, value: string) => {
      if (key === V10_ACTIVATION_KEY && JSON.parse(value).status === 'preparing') throw new Error('quota')
      storage.values.set(key, value)
    })
    await expect(persistAppDataV10(storage, loaded.document!, next, {
      raw: receipt.raw, metadataRaw: loaded.metadataRaw!, revision: 0,
    })).rejects.toThrow('activation-failure')
    expect((await inspectV10Recovery(storage)).kind).toBe('backup-only')
    expect(storage.getItem(APP_DATA_V10_KEY)).toBe(receipt.raw)
    expect((await checkV10Evidence(storage)).status).toBe('active')
  })

  it('keeps corrupt partial-write evidence blocked and refuses source-changed recovery', async () => {
    const { storage } = await ready()
    const initial = await activateV10FromV9(storage)
    const loaded = await checkV10Evidence(storage)
    const next = mergeV9ResultIntoV10(loaded.document!, createEmptyProjectV9(
      projectV10ToV9(loaded.document!), { name: '候選' }, 'candidate'))
    storage.setItem.mockImplementation((key: string, value: string) => {
      storage.values.set(key, key === APP_DATA_V10_KEY ? '{}' : value)
    })
    await expect(persistAppDataV10(storage, loaded.document!, next, {
      raw: initial.raw, metadataRaw: loaded.metadataRaw!, revision: 0,
    })).rejects.toThrow('write-failure-readback')
    expect((await inspectV10Recovery(storage)).kind).toBe('main-corrupt')
    expect(await prepareV10Recovery(storage)).toMatchObject({ actions: [], impact: null })
    expect((await inspectFormalRuntime(storage)).runtime).toBe('blocked-v10')
    expect([...storage.values.keys()].some((key) => key.startsWith(V10_BACKUP_PREFIX)
      && key !== initial.evidenceKey)).toBe(true)
    storage.values.set(APP_DATA_V9_KEY, `${storage.getItem(APP_DATA_V9_KEY)} `)
    expect((await inspectV10Recovery(storage)).kind).toBe('source-changed')
    expect(await prepareV10Recovery(storage)).toMatchObject({ actions: [], impact: null })
    await expect(resolveV10Transaction(storage, { identity: 'sha256:0000' as never,
      action: 'complete', acknowledged: true })).rejects.toThrow('stale-or-unsafe-recovery')
  })
})
