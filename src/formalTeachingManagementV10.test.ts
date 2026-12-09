import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFormalTeachingManagementV10Controller, verifyTeachingReceiptV10,
  type FormalTeachingHostV10, type TeachingSelectionV10 } from './formalTeachingManagementV10'
import { APP_DATA_V10_KEY, checkV10Evidence, persistTeachingMutationV10, persistTeachingSessionDeletionV10,
  importAppDataV10, V10_BACKUP_PREFIX } from './data/storageV10'
import { APP_DATA_V9_KEY } from './data/storageV9'
import { archiveProjectV9 } from './data/managementV9'
import { mergeV9ResultIntoV10, projectV10ToV9 } from './data/v10Projection'
import { readyTeachingV10, memoryStorage, stubTeachingLock, teachingFixture, uid, at } from './test/teachingV10Fixture'

beforeEach(stubTeachingLock)
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
const lesson = { kind: 'recurring' as const, lessonId: 'lesson-0', occurrenceDate: '2026-10-19' }
const content = { date: '2026-10-19', chapter: 'Chapter', unit: 'Unit', content: 'Actual teaching', note: '' }
async function setup() {
  const storage = memoryStorage()
  const source = await readyTeachingV10(storage)
  const initial = await checkV10Evidence(storage)
  let revision = initial.metadata!.revision
  let serial = 1000
  let time = Date.parse(at)
  let selected: TeachingSelectionV10 = teachingFixture().scope
  const expected = async () => {
    const loaded = await checkV10Evidence(storage)
    return { raw: loaded.raw!, metadataRaw: loaded.metadataRaw!, revision: loaded.metadata!.revision }
  }
  const host: { -readonly [K in keyof FormalTeachingHostV10]: FormalTeachingHostV10[K] } = {
    data: initial.document, status: 'active', writable: true, pending: false,
    get revision() { return revision },
    mutateTeaching: vi.fn(async (command) => {
      const receipt = await persistTeachingMutationV10(storage, host.data!, command, await expected())
      host.data = JSON.parse(receipt.raw); revision = receipt.revision
      return receipt
    }),
    deleteTeachingSession: vi.fn(async (authorization) => {
      const receipt = await persistTeachingSessionDeletionV10(storage, host.data!, authorization, await expected())
      host.data = JSON.parse(receipt.raw); revision = receipt.revision
      return receipt
    }),
    verifyTeachingReceipt: vi.fn((receipt, expectation) => verifyTeachingReceiptV10(storage, receipt, expectation)),
  }
  const controller = createFormalTeachingManagementV10Controller(host, () => selected,
    () => uid(++serial), () => new Date(time += 3600000).toISOString())
  return { storage, source, host, controller, scope: teachingFixture().scope,
    select: (next: TeachingSelectionV10) => { selected = next }, expected }
}

describe('native V10 teaching presentation controller', () => {
  it('previews and confirms all three unit states, keeping legacy status unknown until explicitly set', async () => {
    const f = await setup()
    expect(f.controller.readProgress(f.scope).legacy[0].status).toBeNull()
    for (const status of ['not-started', 'in-progress', 'completed'] as const) {
      const writes = f.storage.setItem.mock.calls.length
      const prepared = f.controller.prepareUnitStatus(f.scope, 'Chapter', 'Unit', status)
      expect(f.storage.setItem.mock.calls).toHaveLength(writes)
      expect(() => f.controller.confirmChange(prepared, false)).toThrow('confirmation-required')
      expect(f.storage.setItem.mock.calls).toHaveLength(writes)
      await f.controller.confirmChange(prepared, true)
      expect(f.controller.readProgress(f.scope).states[0].status).toBe(status)
    }
    expect(f.host.data!.teachingProgress).toEqual(teachingFixture().data.teachingProgress)
  })

  it('creates two same-day records, edits, cancels, restores and uses independent protected deletion', async () => {
    const f = await setup()
    const first = f.controller.openCreate(f.scope, content.date, lesson)
    await f.controller.saveEditor(first, content)
    const secondLesson = { ...lesson, lessonId: 'lesson-1' }
    await f.controller.saveEditor(f.controller.openCreate(f.scope, content.date, secondLesson), { ...content, content: 'Second' })
    expect(f.controller.readHistory(f.scope)).toHaveLength(2)
    expect(f.controller.readLesson(f.scope, lesson)).toHaveLength(1)
    const editor = f.controller.openEdit(f.scope, first.id)
    await f.controller.saveEditor(editor, { ...content, note: 'Reflection' })
    await f.controller.confirmChange(f.controller.prepareSessionStatus(f.scope, first.id, 'cancel-session'), true)
    expect(f.controller.readHistory(f.scope, true)).toHaveLength(1)
    expect(f.controller.readHistory(f.scope)).toHaveLength(2)
    await f.controller.confirmChange(f.controller.prepareSessionStatus(f.scope, first.id, 'restore-session'), true)
    expect(f.controller.readHistory(f.scope, true)).toHaveLength(2)
    const deletion = f.controller.prepareDelete(f.scope, first.id)
    expect(() => f.controller.confirmDelete(deletion, false, first.id)).toThrow('confirmation-required')
    await expect(f.controller.confirmDelete(deletion, true, 'other')).rejects.toThrow('delete-authorization-required')
    const result = await f.controller.confirmDelete(deletion, true, first.id)
    expect(result.receipt.operation).toBe('delete-teaching-session')
    expect(f.host.deleteTeachingSession).toHaveBeenCalledTimes(1)
    expect(f.controller.readHistory(f.scope)).toHaveLength(1)
    expect(f.host.data!.unitProgressStates).toEqual([])
    expect(f.storage.getItem(APP_DATA_V9_KEY)).toBe(f.source.sourceRaw)
  })

  it('provides original course version, affected record and explicit relink candidates; keeps actual date', async () => {
    const f = await setup()
    const editor = f.controller.openCreate(f.scope, content.date, lesson)
    await f.controller.saveEditor(editor, content)
    const preview = f.controller.prepareRelink(f.scope, editor.id, '2026-10-20')
    expect(preview.originalCourse.source).toMatchObject({ id: 'lesson-0', effectiveStart: '2026-08-01' })
    expect(preview.record.id).toBe(editor.id)
    expect(preview.candidates[0].occurrence).toMatchObject({ kind: 'one-off', purpose: 'make-up' })
    expect(() => f.controller.confirmRelink(preview, preview.candidates[0].lesson, false)).toThrow('confirmation-required')
    expect(f.host.data!.teachingSessions[0].lesson).toEqual(lesson)
    await f.controller.confirmRelink(preview, preview.candidates[0].lesson, true)
    expect(f.host.data!.teachingSessions[0]).toMatchObject({ date: content.date, originalLesson: lesson,
      history: [{ action: 'relink', previousLesson: lesson, nextLesson: preview.candidates[0].lesson }] })
  })

  it('rejects changed visible selection, stale editor revision and stale confirmation previews', async () => {
    const f = await setup()
    const editor = f.controller.openCreate(f.scope, content.date, lesson)
    f.select({ ...f.scope, timetableId: 'teacher-b' })
    await expect(f.controller.saveEditor(editor, content)).rejects.toThrow('selection-changed')
    expect(f.host.mutateTeaching).not.toHaveBeenCalled()
    f.select(f.scope)
    const confirmation = f.controller.prepareUnitStatus(f.scope, 'C', 'U', 'completed')
    await f.controller.saveEditor(editor, content)
    await expect(f.controller.confirmChange(confirmation, true)).rejects.toThrow('stale-document')
    await expect(f.controller.saveEditor(editor, content)).rejects.toThrow('stale-document')
  })

  it('rejects cross-semester candidates, archived writes and unavailable Host without invoking a mutation', async () => {
    const f = await setup()
    expect(f.controller.candidates(f.scope, '2027-08-01')).toEqual([])
    expect(() => f.controller.openCreate(f.scope, '2027-08-01', lesson)).toThrow('invalid-lesson-candidate')
    const editor = f.controller.openCreate(f.scope, content.date, lesson)
    const archived = mergeV9ResultIntoV10(f.host.data!, archiveProjectV9(projectV10ToV9(f.host.data!), f.scope.projectId))
    f.host.data = archived
    await expect(f.controller.saveEditor({ ...editor, snapshot: { revision: f.host.revision,
      documentRaw: JSON.stringify(archived) } }, content)).rejects.toThrow('archived-project')
    f.host.writable = false
    await expect(f.controller.saveEditor(editor, content)).rejects.toThrow('not-writable')
    expect(f.host.mutateTeaching).not.toHaveBeenCalled()
  })

  it('refuses missing backup authority or mismatched receipts without claiming a successful write', async () => {
    const f = await setup()
    const editor = f.controller.openCreate(f.scope, content.date, lesson)
    vi.mocked(f.host.verifyTeachingReceipt).mockResolvedValueOnce(false)
    await expect(f.controller.saveEditor(editor, content)).rejects.toThrow('receipt-mismatch')
    // The Host may already have persisted; receipt rejection must not falsely promise rollback.
    expect(f.host.data!.teachingSessions).toHaveLength(1)
    const deletion = f.controller.prepareDelete(f.scope, editor.id)
    const before = f.storage.getItem(APP_DATA_V10_KEY)
    f.storage.setItem.mockImplementation((key, value) => {
      if (key.startsWith(V10_BACKUP_PREFIX)) throw new Error('quota')
      f.storage.values.set(key, value)
    })
    await expect(f.controller.confirmDelete(deletion, true, editor.id)).rejects.toThrow('backup-failure')
    expect(f.storage.getItem(APP_DATA_V10_KEY)).toBe(before)
  })

  it('verifies exact receipt identity and predecessor evidence, including pretty JSON import', async () => {
    const f = await setup()
    const imported = await importAppDataV10(f.storage, f.host.data!, JSON.stringify(f.host.data, null, 2), await f.expected())
    f.host.data = JSON.parse(imported.raw)
    const loaded = await checkV10Evidence(f.storage)
    const revisionHost = { ...f.host, revision: loaded.metadata!.revision }
    const controller = createFormalTeachingManagementV10Controller(revisionHost, () => f.scope, () => uid(9999), () => at)
    // Use the actual writer's receipt directly to exercise the shared read-only verifier.
    const editor = controller.openCreate(f.scope, content.date, lesson)
    const current = f.host.data!
    const command = { action: 'create-session' as const, scope: f.scope, snapshot: editor.snapshot,
      id: editor.id, at, content, lesson }
    const receipt = await persistTeachingMutationV10(f.storage, current, command, await f.expected())
    const expected = { previousRaw: JSON.stringify(current), nextRaw: receipt.raw,
      revision: loaded.metadata!.revision, operation: 'ordinary-update' as const }
    expect(await verifyTeachingReceiptV10(f.storage, receipt, expected)).toBe(true)
    for (const bad of [{ ...receipt, attemptId: uid(9) }, { ...receipt, evidenceKey: 'other' },
      { ...receipt, revision: receipt.revision + 1 }, { ...receipt, operation: 'delete-teaching-session' as const }]) {
      expect(await verifyTeachingReceiptV10(f.storage, bad, expected)).toBe(false)
    }
    const evidence = f.storage.getItem(receipt.evidenceKey)!
    f.storage.values.set(receipt.evidenceKey, JSON.stringify({ ...JSON.parse(evidence), previousRaw: '{}' }))
    expect(await verifyTeachingReceiptV10(f.storage, receipt, expected)).toBe(false)
  })
})
