// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppDataV10 } from './useAppDataV10'
import { APP_DATA_V10_KEY, V10_BACKUP_PREFIX, checkV10Evidence } from '../data/storageV10'
import { previewTeachingSessionDeletionV10, previewTeachingSessionRelinkV10 } from '../data/teachingMutationsV10'
import { readyTeachingV10, stubTeachingLock, createSession, teachingFixture, snap, uid, later, last } from '../test/teachingV10Fixture'

beforeEach(() => { localStorage.clear(); stubTeachingLock() })
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
async function mounted() {
  await readyTeachingV10(localStorage)
  const hook = renderHook(useAppDataV10)
  await waitFor(() => expect(hook.result.current.writable).toBe(true))
  return hook
}

describe('sole V10 Host native teaching commands', () => {
  it('rejects a forged presentation receipt and revokes authority without changing persisted data', async () => {
    const { result } = await mounted()
    const previousRaw = JSON.stringify(result.current.data)
    const revision = result.current.revision
    await act(async () => { await result.current.mutateTeaching(createSession(result.current.data!, 0, revision)) })
    const receipt = result.current.receipt!
    await act(async () => {
      expect(await result.current.verifyTeachingReceipt({ ...receipt, attemptId: uid(999) }, {
        previousRaw, nextRaw: receipt.raw, revision, operation: 'ordinary-update',
      })).toBe(false)
    })
    expect(result.current.writable).toBe(false)
    expect(result.current.receipt).toBeNull()
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(receipt.raw)
  })
  it('creates, edits, relinks, cancels and deletes through the same Host with verified receipts', async () => {
    const { result } = await mounted()
    const scope = teachingFixture().scope
    await act(async () => { await result.current.mutateTeaching(createSession(result.current.data!, 0, result.current.revision)) })
    expect(result.current.data?.teachingSessions).toHaveLength(1)
    expect(result.current.receipt?.raw).toBe(localStorage.getItem(APP_DATA_V10_KEY))
    const original = result.current.data!.teachingSessions[0]
    await act(async () => { await result.current.mutateTeaching({ action: 'edit-session', scope,
      snapshot: snap(result.current.data!, result.current.revision), id: uid(1), at: later,
      content: { date: original.date, chapter: original.chapter, unit: original.unit, content: 'Edited via Host', note: 'N' } }) })
    const preview = previewTeachingSessionRelinkV10(result.current.data!, scope, uid(1), '2026-10-20', result.current.revision)
    await act(async () => { await result.current.mutateTeaching({ action: 'relink-session', scope, snapshot: preview.snapshot,
      id: uid(1), at: last, lesson: preview.candidates[0].lesson, candidateDate: '2026-10-20', confirmed: true }) })
    await act(async () => { await result.current.mutateTeaching({ action: 'cancel-session', scope,
      snapshot: snap(result.current.data!, result.current.revision), id: uid(1), at: '2026-10-20T04:00:00.000Z', confirmed: true }) })
    expect(result.current.data!.teachingSessions[0].history.map((item) => item.action)).toEqual(['edit', 'relink', 'cancel'])
    const deletion = previewTeachingSessionDeletionV10(result.current.data!, scope, uid(1), result.current.revision)
    await act(async () => { await result.current.deleteTeachingSession({ ...deletion, confirmed: true, confirmationSessionId: uid(1) }) })
    expect(result.current.receipt?.operation).toBe('delete-teaching-session')
    expect(result.current.data?.teachingSessions).toEqual([])
    expect((await checkV10Evidence(localStorage)).document).toEqual(result.current.data)
    const exported = await result.current.exportVerified()
    expect(exported.raw).toBe(result.current.receipt!.raw)
    expect(JSON.parse(localStorage.getItem(result.current.receipt!.evidenceKey)!)).toMatchObject({ previousRaw: deletion.snapshot.documentRaw })
  })

  it('rejects stale editor snapshots after another mutation and returns no success receipt', async () => {
    const { result } = await mounted()
    const stale = createSession(result.current.data!, 1, result.current.revision)
    await act(async () => { await result.current.mutateTeaching(createSession(result.current.data!, 0, result.current.revision)) })
    const savedRaw = localStorage.getItem(APP_DATA_V10_KEY)
    await act(async () => { await expect(result.current.mutateTeaching(stale)).rejects.toThrow('stale-snapshot') })
    expect(result.current.writable).toBe(false)
    expect(result.current.receipt).toBeNull()
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(savedRaw)
  })

  it('refuses duplicate pending commands while keeping the successful receipt exact', async () => {
    const { result } = await mounted()
    let release!: () => void
    const blocked = new Promise<void>((resolve) => { release = resolve })
    vi.stubGlobal('navigator', { locks: { request: async (_name: string, _options: unknown,
      operation: (lock: unknown) => Promise<unknown>) => { await blocked; return operation({}) } } })
    const command = createSession(result.current.data!, 0, result.current.revision)
    await act(async () => {
      const first = result.current.mutateTeaching(command)
      await expect(result.current.mutateTeaching(command)).rejects.toThrow('v10-not-writable')
      release()
      await first
    })
    expect(result.current.data?.teachingSessions).toHaveLength(1)
    expect(result.current.pending).toBe(false)
    expect(result.current.receipt?.raw).toBe(localStorage.getItem(APP_DATA_V10_KEY))
  })

  it('revokes authority on a storage event and never starts a mutation after conflict', async () => {
    const { result } = await mounted()
    const raw = localStorage.getItem(APP_DATA_V10_KEY)
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: APP_DATA_V10_KEY, newValue: raw })) })
    expect(result.current.writable).toBe(false)
    await expect(result.current.mutateTeaching(createSession(result.current.data!, 0, result.current.revision)))
      .rejects.toThrow('v10-not-writable')
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(raw)
  })

  it('keeps the Host failed closed with no receipt when deletion backup fails', async () => {
    const { result } = await mounted()
    await act(async () => { await result.current.mutateTeaching(createSession(result.current.data!, 0, result.current.revision)) })
    const raw = localStorage.getItem(APP_DATA_V10_KEY)
    const deletion = previewTeachingSessionDeletionV10(result.current.data!, teachingFixture().scope, uid(1), result.current.revision)
    const original = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith(V10_BACKUP_PREFIX)) throw new Error('quota')
      return original.call(this, key, value)
    })
    await act(async () => { await expect(result.current.deleteTeachingSession({ ...deletion, confirmed: true,
      confirmationSessionId: uid(1) })).rejects.toThrow('backup-failure') })
    expect(result.current.writable).toBe(false)
    expect(result.current.receipt).toBeNull()
    expect(result.current.data?.teachingSessions).toHaveLength(1)
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(raw)
  })
})
