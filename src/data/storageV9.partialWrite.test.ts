import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initializeFreshV9 } from './initializeFreshV9'
import { createBlankProjectV9, createTeacherTimetableV9 } from './teacherSubjectsV9'
import { createEventV9, prepareEventDeletionV9, updateEventV9,
  type EventV9DeleteAuthorization } from './eventMutationsV9'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY, V9_AUTO_BACKUP_LIMIT, V9_AUTO_BACKUP_PREFIX,
  checkV9WriteEvidence, loadAppDataV9, persistAppDataV9,
  persistAuthorizedEventDeletionV9 } from './storageV9'
import { inspectFormalRuntime } from '../formalRuntime'
import { inspectFormalV9Recovery } from '../formalV9Recovery'

function memory() {
  const values = new Map<string, string>()
  return {
    values,
    get length() { return values.size },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
    removeItem: vi.fn((key: string) => { values.delete(key) }),
  }
}

const locks = { request: vi.fn(async (_name: string, _options: unknown,
  operation: (lock: object) => Promise<unknown>) => operation({})) }
beforeEach(() => { vi.stubGlobal('navigator', { locks }); locks.request.mockClear() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function fixture() {
  const storage = memory()
  const fresh = await initializeFreshV9(storage, {
    attemptId: 'partial-write', createdAt: '2026-11-01T00:00:00.000Z',
  })
  if (!fresh.ok) throw new Error(fresh.code)
  const loaded = loadAppDataV9(storage)
  if (!loaded.document || !loaded.rawDocument || !loaded.rawMetadata || !loaded.metadata) {
    throw new Error('missing-initial-data')
  }
  let serial = 0
  let data = createBlankProjectV9(loaded.document, { name: '測試專案', academicYear: 115,
    semester: 'first', startDate: '2026-08-01', endDate: '2027-01-31' }, () => `partial-${++serial}`)
  const scope = { projectId: data.activeProjectId, timetableId: 'teacher' }
  data = createTeacherTimetableV9(data, scope.projectId!, { name: '課表', teacherName: '教師' }, 'teacher')
  data = createEventV9(data, scope, { teachingUnitId: data.teachingUnits[0].id,
    title: '原始會議', type: 'meeting', date: '2026-09-07', startTime: '09:00',
    endTime: '10:00', color: '#647C88' }, 'event')
  data = createEventV9(data, scope, { teachingUnitId: data.teachingUnits[0].id,
    title: '原始活動', type: 'activity', date: '2026-09-08', startTime: '09:00',
    endTime: '10:00', color: '#647C88' }, 'activity')
  await persistAppDataV9(storage, loaded.document, data, {
    raw: loaded.rawDocument, metadataRaw: loaded.rawMetadata, revision: loaded.metadata.documentRevision,
  })
  const current = loadAppDataV9(storage)
  if (!current.document || !current.rawDocument || !current.rawMetadata || !current.metadata) {
    throw new Error('missing-current-data')
  }
  const next = updateEventV9(current.document, scope, 'event', {
    teachingUnitId: data.teachingUnits[0].id, title: '更新會議', type: 'meeting',
    date: '2026-09-07', startTime: '09:00', endTime: '10:00', color: '#647C88',
  })
  const expected = { raw: current.rawDocument, metadataRaw: current.rawMetadata,
    revision: current.metadata.documentRevision }
  const autoKeys = () => [...storage.values.keys()].filter((key) => key.startsWith(V9_AUTO_BACKUP_PREFIX))
  return { storage, current: current.document, next, expected, autoKeys }
}

function authorization(f: Awaited<ReturnType<typeof fixture>>, eventId: string): EventV9DeleteAuthorization {
  const event = f.current.events.find((item) => item.id === eventId)!
  if (event.ownershipStatus !== 'resolved' || !event.projectId || !event.timetableId
    || !event.teachingUnitId || !['meeting', 'activity'].includes(event.type)) {
    throw new Error('invalid-fixture-event')
  }
  return { eventId, eventType: event.type as 'meeting' | 'activity', projectId: event.projectId,
    timetableId: event.timetableId, teachingUnitId: event.teachingUnitId,
    originalRevision: f.expected.revision, originalEventRaw: JSON.stringify(event),
    ownershipStatus: 'resolved' }
}

describe('V9 two-key persistence recovery', () => {
  it('confirms an ordinary edit and removes its temporary recovery copy', async () => {
    const f = await fixture()
    const receipt = await persistAppDataV9(f.storage, f.current, f.next, f.expected)
    expect(receipt).toMatchObject({ raw: JSON.stringify(f.next), revision: f.expected.revision + 1 })
    expect(receipt.preMutationBackup).toBeUndefined()
    expect(f.autoKeys()).toEqual([])
    expect(await checkV9WriteEvidence(f.storage, receipt.raw, f.storage.getItem(V9_ACTIVATION_KEY)!))
      .toBe(true)
  })

  it('keeps the old revision when document write fails before changing storage', async () => {
    const f = await fixture()
    const write = f.storage.setItem.getMockImplementation()!
    f.storage.setItem.mockImplementation((key, value) => {
      if (key === APP_DATA_V9_KEY) throw new Error('quota')
      write(key, value)
    })
    await expect(persistAppDataV9(f.storage, f.current, f.next, f.expected))
      .rejects.toMatchObject({ code: 'write-failure' })
    expect(f.storage.getItem(APP_DATA_V9_KEY)).toBe(f.expected.raw)
    expect(f.autoKeys()).toEqual([])
  })

  it('rolls back only the exact candidate when activation write fails', async () => {
    const f = await fixture()
    const write = f.storage.setItem.getMockImplementation()!
    f.storage.setItem.mockImplementation((key, value) => {
      if (key === V9_ACTIVATION_KEY) throw new Error('quota')
      write(key, value)
    })
    await expect(persistAppDataV9(f.storage, f.current, f.next, f.expected))
      .rejects.toMatchObject({ code: 'write-failure' })
    expect(f.storage.getItem(APP_DATA_V9_KEY)).toBe(f.expected.raw)
    expect(f.storage.getItem(V9_ACTIVATION_KEY)).toBe(f.expected.metadataRaw)
    expect(f.autoKeys()).toEqual([])
    expect(await inspectFormalRuntime(f.storage)).toMatchObject({ runtime: 'v9' })
  })

  it('accepts a verified committed revision after a transient post-write read error', async () => {
    const f = await fixture()
    const read = f.storage.getItem.getMockImplementation()!
    let interrupted = false
    f.storage.getItem.mockImplementation((key) => {
      if (!interrupted && key === APP_DATA_V9_KEY
        && f.storage.values.get(APP_DATA_V9_KEY) === JSON.stringify(f.next)
        && JSON.parse(f.storage.values.get(V9_ACTIVATION_KEY)!).documentRevision
          === f.expected.revision + 1) {
        interrupted = true
        throw new Error('transient-read')
      }
      return read(key)
    })
    const receipt = await persistAppDataV9(f.storage, f.current, f.next, f.expected)
    expect(interrupted).toBe(true)
    expect(receipt.revision).toBe(f.expected.revision + 1)
    expect(await checkV9WriteEvidence(f.storage, receipt.raw, f.storage.getItem(V9_ACTIVATION_KEY)!))
      .toBe(true)
  })

  it('retains the verified old revision and blocks restart when rollback itself fails', async () => {
    const f = await fixture()
    const write = f.storage.setItem.getMockImplementation()!
    let documentWrites = 0
    f.storage.setItem.mockImplementation((key, value) => {
      if (key === V9_ACTIVATION_KEY) throw new Error('activation-failed')
      if (key === APP_DATA_V9_KEY && ++documentWrites === 2) throw new Error('rollback-failed')
      write(key, value)
    })
    await expect(persistAppDataV9(f.storage, f.current, f.next, f.expected))
      .rejects.toMatchObject({ code: 'rollback-failure' })
    expect(f.storage.getItem(APP_DATA_V9_KEY)).toBe(JSON.stringify(f.next))
    expect(f.storage.getItem(V9_ACTIVATION_KEY)).toBe(f.expected.metadataRaw)
    const backupKey = f.autoKeys()[0]
    const backup = JSON.parse(f.storage.getItem(backupKey)!)
    expect(backup).toMatchObject({ operation: 'ordinary-update', revision: f.expected.revision,
      rawDocument: f.expected.raw })
    expect(await inspectFormalRuntime(f.storage)).toMatchObject({ runtime: 'blocked-v9' })
    const recovery = await inspectFormalV9Recovery(f.storage)
    expect(recovery).toMatchObject({ kind: 'export-only', capabilities: { export: true } })
    expect(recovery.evidence.find((item) => item.key === backupKey)?.raw).toBe(f.storage.getItem(backupKey))
  })

  it('preserves an interrupted document-first state across reload and rejects a stale writer', async () => {
    const f = await fixture()
    const write = f.storage.setItem.getMockImplementation()!
    let documentWrites = 0
    f.storage.setItem.mockImplementation((key, value) => {
      if (key === V9_ACTIVATION_KEY) throw new Error('activation-failed')
      if (key === APP_DATA_V9_KEY && ++documentWrites === 2) throw new Error('rollback-failed')
      write(key, value)
    })
    await expect(persistAppDataV9(f.storage, f.current, f.next, f.expected))
      .rejects.toMatchObject({ code: 'rollback-failure' })
    f.storage.setItem.mockImplementation(write)
    expect(loadAppDataV9(f.storage).document?.events[0].title).toBe('更新會議')
    expect(await inspectFormalRuntime(f.storage)).toMatchObject({ runtime: 'blocked-v9' })
    await expect(persistAppDataV9(f.storage, f.current, f.next, f.expected))
      .rejects.toMatchObject({ code: 'activation-conflict' })
    expect(f.storage.getItem(APP_DATA_V9_KEY)).toBe(JSON.stringify(f.next))
    expect(f.autoKeys()).toHaveLength(1)
  })

  it('blocks when rollback readback differs, preserving the previous revision in its backup', async () => {
    const f = await fixture()
    const write = f.storage.setItem.getMockImplementation()!
    let documentWrites = 0
    f.storage.setItem.mockImplementation((key, value) => {
      if (key === V9_ACTIVATION_KEY) throw new Error('activation-failed')
      if (key === APP_DATA_V9_KEY && ++documentWrites === 2) return
      write(key, value)
    })
    await expect(persistAppDataV9(f.storage, f.current, f.next, f.expected))
      .rejects.toMatchObject({ code: 'rollback-failure' })
    expect(f.storage.getItem(APP_DATA_V9_KEY)).toBe(JSON.stringify(f.next))
    expect(JSON.parse(f.storage.getItem(f.autoKeys()[0])!).rawDocument).toBe(f.expected.raw)
    expect(await inspectFormalRuntime(f.storage)).toMatchObject({ runtime: 'blocked-v9' })
  })

  it('refuses a failed or unreadable pre-write copy before changing the document', async () => {
    for (const mode of ['write', 'digest'] as const) {
      const f = await fixture()
      const write = f.storage.setItem.getMockImplementation()!
      const read = f.storage.getItem.getMockImplementation()!
      if (mode === 'write') {
        f.storage.setItem.mockImplementation((key, value) => {
          if (key.startsWith(V9_AUTO_BACKUP_PREFIX)) throw new Error('quota')
          write(key, value)
        })
      } else {
        f.storage.getItem.mockImplementation((key) => key.startsWith(V9_AUTO_BACKUP_PREFIX)
          && f.storage.values.has(key) ? '{}' : read(key))
      }
      await expect(persistAppDataV9(f.storage, f.current, f.next, f.expected))
        .rejects.toMatchObject({ code: mode === 'write' ? 'backup-failure' : 'backup-readback-failure' })
      expect(f.storage.values.get(APP_DATA_V9_KEY)).toBe(f.expected.raw)
      expect(f.storage.values.get(V9_ACTIVATION_KEY)).toBe(f.expected.metadataRaw)
    }
  })

  it('serializes competing writers and refuses the stale revision', async () => {
    const f = await fixture()
    let tail: Promise<unknown> = Promise.resolve()
    const queuedLocks = { request: vi.fn((_name: string, _options: unknown,
      operation: (lock: object) => Promise<unknown>) => {
      const result = tail.then(() => operation({}))
      tail = result.then(() => undefined, () => undefined)
      return result
    }) }
    vi.stubGlobal('navigator', { locks: queuedLocks })
    const first = persistAppDataV9(f.storage, f.current, f.next, f.expected)
    const second = persistAppDataV9(f.storage, f.current, f.next, f.expected)
    await expect(first).resolves.toMatchObject({ revision: f.expected.revision + 1 })
    await expect(second).rejects.toMatchObject({ code: 'activation-conflict' })
    expect(loadAppDataV9(f.storage).document?.events[0].title).toBe('更新會議')
    expect(f.autoKeys()).toEqual([])
  })

  it('keeps normal Recovery evidence and high-risk backup receipts intact', async () => {
    const f = await fixture()
    const before = await inspectFormalV9Recovery(f.storage)
    expect(before.runtimeDecision).toMatchObject({ runtime: 'v9' })
    const receipt = await persistAppDataV9(f.storage, f.current, f.next, f.expected,
      'permanently-update-lesson')
    expect(receipt.preMutationBackup).toMatchObject({ operation: 'permanently-update-lesson',
      revision: f.expected.revision, rawDocument: f.expected.raw })
    expect(f.autoKeys()).toEqual([receipt.preMutationBackup!.key])
    const after = await inspectFormalV9Recovery(f.storage)
    expect(after.runtimeDecision).toMatchObject({ runtime: 'v9' })
    expect(after.evidence.some((item) => item.key === receipt.preMutationBackup!.key)).toBe(true)
  })

  it.each([9, V9_AUTO_BACKUP_LIMIT])('preserves all %i high-risk backups after an ordinary commit', async (count) => {
    const f = await fixture()
    for (let index = 0; index < count; index += 1) {
      const loaded = loadAppDataV9(f.storage)
      await persistAppDataV9(f.storage, f.current, f.current, {
        raw: loaded.rawDocument!, metadataRaw: loaded.rawMetadata!,
        revision: loaded.metadata!.documentRevision,
      }, 'permanently-update-lesson')
    }
    const before = f.autoKeys()
    expect(before).toHaveLength(count)
    const loaded = loadAppDataV9(f.storage)
    await persistAppDataV9(f.storage, f.current, f.next, {
      raw: loaded.rawDocument!, metadataRaw: loaded.rawMetadata!,
      revision: loaded.metadata!.documentRevision,
    })
    const after = f.autoKeys()
    expect(after).toEqual(before)
    expect(await checkV9WriteEvidence(f.storage, JSON.stringify(f.next),
      f.storage.getItem(V9_ACTIVATION_KEY)!)).toBe(true)
  })

  it('retains the eleventh transaction backup and all ten older copies on unknown write state', async () => {
    const f = await fixture()
    for (let index = 0; index < V9_AUTO_BACKUP_LIMIT; index += 1) {
      const loaded = loadAppDataV9(f.storage)
      await persistAppDataV9(f.storage, f.current, f.current, {
        raw: loaded.rawDocument!, metadataRaw: loaded.rawMetadata!,
        revision: loaded.metadata!.documentRevision,
      }, 'permanently-update-lesson')
    }
    const before = f.autoKeys()
    const loaded = loadAppDataV9(f.storage)
    const expected = { raw: loaded.rawDocument!, metadataRaw: loaded.rawMetadata!,
      revision: loaded.metadata!.documentRevision }
    const write = f.storage.setItem.getMockImplementation()!
    f.storage.setItem.mockImplementation((key, value) => {
      if (key === V9_ACTIVATION_KEY) {
        f.storage.values.set(APP_DATA_V9_KEY, `${value}unknown`)
        throw new Error('unknown-state')
      }
      write(key, value)
    })
    await expect(persistAppDataV9(f.storage, f.current, f.next, expected))
      .rejects.toMatchObject({ code: 'post-write-state-unknown' })
    expect(f.autoKeys()).toHaveLength(V9_AUTO_BACKUP_LIMIT + 1)
    expect(before.every((key) => f.autoKeys().includes(key))).toBe(true)
    expect(await inspectFormalRuntime(f.storage)).toMatchObject({ runtime: 'blocked-v9' })
    const recovery = await inspectFormalV9Recovery(f.storage)
    expect(recovery.evidence.filter(({ key }) => key.startsWith(V9_AUTO_BACKUP_PREFIX)))
      .toHaveLength(V9_AUTO_BACKUP_LIMIT + 1)
  })

  it('does not rotate any of ten backups when rollback fails at capacity', async () => {
    const f = await fixture()
    for (let index = 0; index < V9_AUTO_BACKUP_LIMIT; index += 1) {
      const loaded = loadAppDataV9(f.storage)
      await persistAppDataV9(f.storage, f.current, f.current, {
        raw: loaded.rawDocument!, metadataRaw: loaded.rawMetadata!,
        revision: loaded.metadata!.documentRevision,
      }, 'permanently-update-lesson')
    }
    const before = f.autoKeys()
    const loaded = loadAppDataV9(f.storage)
    const expected = { raw: loaded.rawDocument!, metadataRaw: loaded.rawMetadata!,
      revision: loaded.metadata!.documentRevision }
    const write = f.storage.setItem.getMockImplementation()!
    let documentWrites = 0
    f.storage.setItem.mockImplementation((key, value) => {
      if (key === V9_ACTIVATION_KEY) throw new Error('activation-denied')
      if (key === APP_DATA_V9_KEY && ++documentWrites === 2) throw new Error('rollback-denied')
      write(key, value)
    })
    await expect(persistAppDataV9(f.storage, f.current, f.next, expected))
      .rejects.toMatchObject({ code: 'rollback-failure' })
    expect(f.autoKeys()).toHaveLength(V9_AUTO_BACKUP_LIMIT + 1)
    expect(before.every((key) => f.autoKeys().includes(key))).toBe(true)
    expect(JSON.parse(f.storage.getItem(f.autoKeys().at(-1)!)!)).toMatchObject({
      operation: 'ordinary-update', revision: expected.revision, rawDocument: expected.raw,
    })
    expect(await inspectFormalRuntime(f.storage)).toMatchObject({ runtime: 'blocked-v9' })
  })

  it('keeps the committed receipt when ordinary backup cleanup fails', async () => {
    const f = await fixture()
    const remove = f.storage.removeItem.getMockImplementation()!
    f.storage.removeItem.mockImplementation((key) => {
      if (key.startsWith(V9_AUTO_BACKUP_PREFIX)) throw new Error('cleanup-denied')
      remove(key)
    })
    const receipt = await persistAppDataV9(f.storage, f.current, f.next, f.expected)
    expect(receipt.revision).toBe(f.expected.revision + 1)
    expect(f.autoKeys()).toHaveLength(1)
    expect(await checkV9WriteEvidence(f.storage, receipt.raw,
      f.storage.getItem(V9_ACTIVATION_KEY)!)).toBe(true)
    expect((await inspectFormalV9Recovery(f.storage)).evidence
      .some(({ key }) => key === f.autoKeys()[0])).toBe(true)
  })

  it('serializes competing tabs at capacity before rotating the high-risk pool', async () => {
    const f = await fixture()
    for (let index = 0; index < V9_AUTO_BACKUP_LIMIT; index += 1) {
      const loaded = loadAppDataV9(f.storage)
      await persistAppDataV9(f.storage, f.current, f.current, {
        raw: loaded.rawDocument!, metadataRaw: loaded.rawMetadata!,
        revision: loaded.metadata!.documentRevision,
      }, 'permanently-update-lesson')
    }
    const before = f.autoKeys()
    const loaded = loadAppDataV9(f.storage)
    const expected = { raw: loaded.rawDocument!, metadataRaw: loaded.rawMetadata!,
      revision: loaded.metadata!.documentRevision }
    let tail: Promise<unknown> = Promise.resolve()
    vi.stubGlobal('navigator', { locks: { request: (_name: string, _options: unknown,
      operation: (lock: object) => Promise<unknown>) => {
      const result = tail.then(() => operation({}))
      tail = result.then(() => undefined, () => undefined)
      return result
    } } })
    const first = persistAppDataV9(f.storage, f.current, f.next, expected,
      'permanently-update-lesson')
    const stale = persistAppDataV9(f.storage, f.current, f.next, expected)
    const receipt = await first
    await expect(stale).rejects.toMatchObject({ code: 'activation-conflict' })
    expect(f.autoKeys()).toHaveLength(V9_AUTO_BACKUP_LIMIT)
    expect(f.autoKeys()).toContain(receipt.preMutationBackup!.key)
    expect(before.filter((key) => !f.autoKeys().includes(key))).toHaveLength(1)
    expect(await checkV9WriteEvidence(f.storage, receipt.raw,
      f.storage.getItem(V9_ACTIVATION_KEY)!)).toBe(true)
  })
})

describe('protected V9 Event deletion transaction', () => {
  it.each(['event', 'activity'])('deletes only %s with a verified high-risk backup and receipt', async (eventId) => {
    const f = await fixture()
    const grant = authorization(f, eventId)
    const candidate = prepareEventDeletionV9(f.current, grant)
    await expect(persistAppDataV9(f.storage, f.current, candidate, f.expected,
      'delete-recurring-lesson')).rejects.toMatchObject({ code: 'unsafe-update' })
    const receipt = await persistAuthorizedEventDeletionV9(f.storage, f.current, grant, f.expected)
    expect(receipt).toMatchObject({ raw: JSON.stringify(candidate),
      revision: f.expected.revision + 1,
      preMutationBackup: { operation: 'delete-event', revision: f.expected.revision,
        rawDocument: f.expected.raw } })
    expect(receipt.preMutationBackup?.mutationAttemptId).toBe(receipt.mutationAttemptId)
    expect(f.autoKeys()).toEqual([receipt.preMutationBackup!.key])
    expect(loadAppDataV9(f.storage).document?.events.map((item) => item.id))
      .toEqual(f.current.events.filter((item) => item.id !== eventId).map((item) => item.id))
    expect(await checkV9WriteEvidence(f.storage, receipt.raw, f.storage.getItem(V9_ACTIVATION_KEY)!))
      .toBe(true)
    await expect(persistAuthorizedEventDeletionV9(f.storage, f.current, grant, f.expected))
      .rejects.toMatchObject({ code: 'activation-conflict' })
  })

  it('rejects stale revision and an Event with migration evidence before backup', async () => {
    const f = await fixture()
    const grant = authorization(f, 'event')
    await expect(persistAuthorizedEventDeletionV9(f.storage, f.current,
      { ...grant, originalRevision: grant.originalRevision - 1 }, f.expected))
      .rejects.toMatchObject({ code: 'stale-snapshot' })
    expect(f.autoKeys()).toEqual([])
    const warned = { ...f.current, migrationWarnings: [{ id: 'warn-event',
      entityType: 'event' as const, entityId: 'event', message: 'historical evidence' }] }
    expect(() => prepareEventDeletionV9(warned, grant)).toThrow()
  })

  it('retains the Event when required backup fails', async () => {
    const f = await fixture()
    const grant = authorization(f, 'event')
    const write = f.storage.setItem.getMockImplementation()!
    f.storage.setItem.mockImplementation((key, value) => {
      if (key.startsWith(V9_AUTO_BACKUP_PREFIX)) throw new Error('quota')
      write(key, value)
    })
    await expect(persistAuthorizedEventDeletionV9(f.storage, f.current, grant, f.expected))
      .rejects.toMatchObject({ code: 'backup-failure' })
    expect(f.storage.getItem(APP_DATA_V9_KEY)).toBe(f.expected.raw)
    expect(f.storage.getItem(V9_ACTIVATION_KEY)).toBe(f.expected.metadataRaw)
  })

  it('keeps exact pre-deletion evidence and blocks Runtime if rollback fails', async () => {
    const f = await fixture()
    const grant = authorization(f, 'event')
    const write = f.storage.setItem.getMockImplementation()!
    let documentWrites = 0
    f.storage.setItem.mockImplementation((key, value) => {
      if (key === V9_ACTIVATION_KEY) throw new Error('metadata-failure')
      if (key === APP_DATA_V9_KEY && ++documentWrites === 2) throw new Error('rollback-failure')
      write(key, value)
    })
    await expect(persistAuthorizedEventDeletionV9(f.storage, f.current, grant, f.expected))
      .rejects.toMatchObject({ code: 'rollback-failure' })
    const backup = JSON.parse(f.storage.getItem(f.autoKeys()[0])!)
    expect(backup).toMatchObject({ operation: 'delete-event', revision: f.expected.revision,
      rawDocument: f.expected.raw })
    expect(await inspectFormalRuntime(f.storage)).toMatchObject({ runtime: 'blocked-v9' })
    expect((await inspectFormalV9Recovery(f.storage)).kind).toBe('export-only')
  })
})
