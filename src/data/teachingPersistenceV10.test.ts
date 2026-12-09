import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY, V10_BACKUP_PREFIX, checkV10Evidence,
  persistTeachingMutationV10, persistTeachingSessionDeletionV10, persistAppDataV10,
  importAppDataV10 } from './storageV10'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY } from './storageV9'
import { applyTeachingMutationV10, previewTeachingSessionDeletionV10 } from './teachingMutationsV10'
import { inspectV10Recovery, prepareV10Recovery, resolveV10Transaction } from './recoveryV10'
import { inspectFormalRuntime } from '../formalRuntime'
import { parseV10JsonCandidate } from '../formalV10JsonTransfer'
import { fingerprintV7Raw } from './activationV8'
import { readyTeachingV10, memoryStorage, stubTeachingLock, createSession, teachingFixture, snap,
  uid, later, at } from '../test/teachingV10Fixture'

beforeEach(stubTeachingLock)
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function ready() {
  const storage = memoryStorage()
  const source = await readyTeachingV10(storage)
  return { storage, ...source }
}
async function state(storage: ReturnType<typeof memoryStorage>) {
  const loaded = await checkV10Evidence(storage)
  if (loaded.status !== 'active') throw new Error(loaded.status)
  return { data: loaded.document!, expected: { raw: loaded.raw!, metadataRaw: loaded.metadataRaw!,
    revision: loaded.metadata!.revision } }
}
async function created() {
  const f = await ready()
  const { data, expected } = await state(f.storage)
  await persistTeachingMutationV10(f.storage, data, createSession(data, 0, expected.revision), expected)
  const current = await state(f.storage)
  const preview = previewTeachingSessionDeletionV10(current.data, teachingFixture().scope, uid(1), current.expected.revision)
  return { ...f, ...current, authorization: { ...preview, confirmed: true, confirmationSessionId: uid(1) } }
}

describe('Formal V10 teaching persistence boundary', () => {
  it('writes native V10 with exact receipt, backup and source isolation', async () => {
    const f = await ready()
    const { data, expected } = await state(f.storage)
    const command = createSession(data, 0, expected.revision)
    const next = applyTeachingMutationV10(data, command, expected.revision)
    const receipt = await persistTeachingMutationV10(f.storage, data, command, expected)
    expect(receipt).toMatchObject({ raw: JSON.stringify(next), revision: expected.revision + 1, operation: 'ordinary-update',
      digest: await fingerprintV7Raw(JSON.stringify(next)), evidenceKey: `${V10_BACKUP_PREFIX}${receipt.attemptId}` })
    expect(JSON.parse(f.storage.getItem(receipt.evidenceKey)!)).toMatchObject({ previousRaw: expected.raw,
      previousMetadataRaw: expected.metadataRaw, nextRaw: receipt.raw, nextDigest: receipt.digest })
    expect(f.storage.getItem(APP_DATA_V9_KEY)).toBe(f.sourceRaw)
    expect(f.storage.getItem(V9_ACTIVATION_KEY)).toBe(f.sourceMeta)
    expect((await state(f.storage)).data.events).toEqual(data.events)
    expect((await state(f.storage)).data.teachingProgress).toEqual(data.teachingProgress)
    expect(await inspectFormalRuntime(f.storage)).toEqual({ runtime: 'v10', v9Status: 'active' })
  })

  it('blocks generic and high-risk update bypasses of teaching confirmation and deletion', async () => {
    const f = await created()
    const added = applyTeachingMutationV10(f.data, createSession(f.data, 1, f.expected.revision), f.expected.revision)
    for (const next of [added, { ...f.data, teachingSessions: [] }]) {
      await expect(persistAppDataV10(f.storage, f.data, next, f.expected)).rejects.toThrow('use-teaching-command-route')
      await expect(persistAppDataV10(f.storage, f.data, next, f.expected, 'delete-project')).rejects.toThrow('use-teaching-command-route')
    }
    expect(f.storage.getItem(APP_DATA_V10_KEY)).toBe(f.expected.raw)
  })

  it('rejects unconfirmed commands and deletion before creating backup or writing any bytes', async () => {
    const f = await created()
    f.storage.setItem.mockClear()
    await expect(persistTeachingMutationV10(f.storage, f.data, { action: 'set-unit-status', scope: teachingFixture().scope,
      snapshot: snap(f.data, f.expected.revision), id: uid(10), chapter: 'C', unit: 'U', status: 'completed',
      confirmed: false, at }, f.expected)).rejects.toThrow('confirmation-required')
    await expect(persistTeachingSessionDeletionV10(f.storage, f.data, { ...f.authorization, confirmed: false },
      f.expected)).rejects.toThrow('confirmation-required')
    await expect(persistTeachingSessionDeletionV10(f.storage, f.data, { ...f.authorization, confirmationSessionId: 'other' },
      f.expected)).rejects.toThrow('delete-authorization-required')
    expect(f.storage.setItem).not.toHaveBeenCalled()
  })

  it('permanently deletes exactly the authorized row with a protected backup and precise receipt', async () => {
    const f = await created()
    const receipt = await persistTeachingSessionDeletionV10(f.storage, f.data, f.authorization, f.expected)
    expect(receipt.operation).toBe('delete-teaching-session')
    expect(receipt.revision).toBe(f.expected.revision + 1)
    expect(JSON.parse(receipt.raw)).toEqual({ ...f.data, teachingSessions: [] })
    const evidence = f.storage.getItem(receipt.evidenceKey)!
    expect(JSON.parse(evidence)).toMatchObject({ operation: 'delete-teaching-session', previousRaw: f.expected.raw,
      nextRaw: receipt.raw, attemptId: receipt.attemptId, nextDigest: receipt.digest })
    for (let index = 0; index < 12; index++) {
      const { data, expected } = await state(f.storage)
      await persistAppDataV10(f.storage, data, data, expected)
    }
    expect(f.storage.getItem(receipt.evidenceKey)).toBe(evidence)
    expect((await checkV10Evidence(f.storage)).status).toBe('active')
  })

  it.each(['backup-write', 'backup-readback'] as const)('fails closed on %s before deletion', async (failure) => {
    const f = await created()
    f.storage.setItem.mockImplementation((key, value) => {
      if (key.startsWith(V10_BACKUP_PREFIX)) {
        if (failure === 'backup-write') throw new Error('quota')
        f.storage.values.set(key, '{}'); return
      }
      f.storage.values.set(key, value)
    })
    await expect(persistTeachingSessionDeletionV10(f.storage, f.data, f.authorization, f.expected))
      .rejects.toThrow(failure === 'backup-write' ? 'backup-failure' : 'backup-failure-readback')
    expect(f.storage.getItem(APP_DATA_V10_KEY)).toBe(f.expected.raw)
    expect(f.storage.getItem(V10_ACTIVATION_KEY)).toBe(f.expected.metadataRaw)
  })

  it('rejects stale tab writes and a stale delete preview without making new backups', async () => {
    const f = await created()
    await persistTeachingMutationV10(f.storage, f.data, createSession(f.data, 1, f.expected.revision), f.expected)
    const raw = f.storage.getItem(APP_DATA_V10_KEY)
    f.storage.setItem.mockClear()
    await expect(persistTeachingSessionDeletionV10(f.storage, f.data, f.authorization, f.expected)).rejects.toThrow('stale-snapshot')
    await expect(persistTeachingMutationV10(f.storage, f.data, createSession(f.data, 1, f.expected.revision), f.expected))
      .rejects.toThrow('stale-snapshot')
    expect(f.storage.setItem).not.toHaveBeenCalled()
    expect(f.storage.getItem(APP_DATA_V10_KEY)).toBe(raw)
  })

  it('serializes concurrent tabs under the existing Web Lock; one snapshot can commit only once', async () => {
    const f = await ready()
    const { data, expected } = await state(f.storage)
    let tail = Promise.resolve<unknown>(null)
    vi.stubGlobal('navigator', { locks: { request: (_name: string, _options: unknown,
      operation: (lock: unknown) => Promise<unknown>) => {
      const next = tail.then(() => operation({}))
      tail = next.catch(() => null)
      return next
    } } })
    const results = await Promise.allSettled([0, 1].map((index) =>
      persistTeachingMutationV10(f.storage, data, createSession(data, index, expected.revision), expected)))
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((item) => item.status === 'rejected')).toMatchObject({ reason: { code: 'stale-snapshot' } })
    expect((await state(f.storage)).data.teachingSessions).toHaveLength(1)
  })

  it('revokes writes after source divergence or unavailable lock', async () => {
    const f = await created()
    f.storage.values.set(APP_DATA_V9_KEY, f.sourceRaw + ' ')
    await expect(persistTeachingSessionDeletionV10(f.storage, f.data, f.authorization, f.expected)).rejects.toThrow('stale-snapshot')
    expect((await inspectFormalRuntime(f.storage)).runtime).toBe('blocked-v10')
    f.storage.values.set(APP_DATA_V9_KEY, f.sourceRaw)
    vi.stubGlobal('navigator', { locks: { request: async () => null } })
    await expect(persistTeachingSessionDeletionV10(f.storage, f.data, f.authorization, f.expected)).rejects.toThrow('lock-unavailable')
    expect(f.storage.getItem(APP_DATA_V10_KEY)).toBe(f.expected.raw)
  })

  it.each(['restore', 'complete'] as const)('recovers an interrupted deletion with explicit %s and exact evidence', async (action) => {
    const f = await created()
    f.storage.setItem.mockImplementation((key, value) => {
      if (key === APP_DATA_V10_KEY) throw new Error('quota')
      f.storage.values.set(key, value)
    })
    await expect(persistTeachingSessionDeletionV10(f.storage, f.data, f.authorization, f.expected)).rejects.toThrow('write-failure')
    expect((await inspectFormalRuntime(f.storage)).runtime).toBe('blocked-v10')
    const preview = await prepareV10Recovery(f.storage)
    expect(preview.impact).toMatchObject({ operation: 'delete-teaching-session', changedDataKeys: ['teachingSessions'] })
    expect(preview.actions).toEqual(['complete', 'restore'])
    const inspection = await inspectV10Recovery(f.storage)
    f.storage.setItem.mockImplementation((key, value) => { f.storage.values.set(key, value) })
    await expect(resolveV10Transaction(f.storage, { identity: inspection.identity!, action, acknowledged: false as never }))
      .rejects.toThrow('confirmation-required')
    await resolveV10Transaction(f.storage, { identity: inspection.identity!, action, acknowledged: true })
    expect((await checkV10Evidence(f.storage)).document?.teachingSessions).toHaveLength(action === 'restore' ? 1 : 0)
    expect((await inspectFormalRuntime(f.storage)).runtime).toBe('v10')
  })

  it('round-trips sessions, cancellation history, states, legacy progress and Activity in V10 JSON', async () => {
    const f = await created()
    await persistTeachingMutationV10(f.storage, f.data, { action: 'cancel-session', scope: teachingFixture().scope,
      snapshot: snap(f.data, f.expected.revision), id: uid(1), confirmed: true, at: later }, f.expected)
    let current = await state(f.storage)
    await persistTeachingMutationV10(f.storage, current.data, { action: 'set-unit-status', scope: teachingFixture().scope,
      snapshot: snap(current.data, current.expected.revision), id: uid(10), chapter: 'C', unit: 'U',
      status: 'in-progress', confirmed: true, at }, current.expected)
    current = await state(f.storage)
    const raw = JSON.stringify(current.data, null, 2)
    const parsed = await parseV10JsonCandidate('disposable.json', raw)
    expect(parsed.document).toEqual(current.data)
    const receipt = await importAppDataV10(f.storage, current.data, raw, current.expected)
    expect(receipt.raw).toBe(raw)
    expect((await checkV10Evidence(f.storage)).document).toEqual(current.data)
    expect(f.storage.getItem(APP_DATA_V9_KEY)).toBe(f.sourceRaw)
    expect(JSON.parse(f.storage.getItem(receipt.evidenceKey)!)).toMatchObject({ operation: 'import-json', previousRaw: current.expected.raw })
    // Whitespace in imported raw bytes must not make the next native mutation stale.
    current = await state(f.storage)
    await persistTeachingMutationV10(f.storage, current.data, createSession(current.data, 1, current.expected.revision), current.expected)
    expect((await state(f.storage)).data.teachingSessions).toHaveLength(2)
  })
})
