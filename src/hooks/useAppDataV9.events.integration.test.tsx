// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initializeFreshV9 } from '../data/initializeFreshV9'
import { createBlankProjectV9, createTeacherTimetableV9 } from '../data/teacherSubjectsV9'
import { createEventV9, type EventV9DeleteAuthorization } from '../data/eventMutationsV9'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY, V9_AUTO_BACKUP_PREFIX,
  checkV9WriteEvidence, loadAppDataV9, persistAppDataV9 } from '../data/storageV9'
import { createFormalEventManagementV9Controller } from '../formalEventManagementV9'
import { inspectFormalRuntime, toFormalV9HostPort } from '../formalRuntime'
import { selectV9ResolvedEvents } from '../lib/scheduleV9'
import { useAppDataV9 } from './useAppDataV9'

const locks = { request: vi.fn(async (_name: string, _options: unknown,
  operation: (lock: unknown) => Promise<unknown>) => operation({})) }
beforeEach(() => {
  localStorage.clear()
  locks.request.mockClear()
  vi.stubGlobal('navigator', { locks })
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function ready() {
  const fresh = await initializeFreshV9(localStorage, {
    attemptId: 'event-fresh', createdAt: '2026-11-01T00:00:00.000Z',
  })
  if (!fresh.ok) throw new Error(fresh.code)
  const loaded = loadAppDataV9(localStorage)
  if (loaded.status !== 'active' || !loaded.document || !loaded.rawDocument
    || !loaded.rawMetadata || !loaded.metadata) throw new Error('fresh-data-unavailable')
  let serial = 0
  let data = createBlankProjectV9(loaded.document, { name: 'Event Project', academicYear: 115,
    semester: 'first', startDate: '2026-08-01', endDate: '2027-01-31' }, () => `host-event-${++serial}`)
  const projectId = data.activeProjectId!
  const unitId = data.teachingUnits[0].id
  data = createTeacherTimetableV9(data, projectId,
    { name: 'Event 課表', teacherName: '教師' }, 'event-timetable')
  await persistAppDataV9(localStorage, loaded.document, data, {
    raw: loaded.rawDocument, metadataRaw: loaded.rawMetadata,
    revision: loaded.metadata.documentRevision,
  })
  return { projectId, unitId, data }
}
const draft = (unitId: string) => ({ teachingUnitId: unitId, title: '教學會議',
  date: '2026-09-07', startTime: '09:00', endTime: '10:00', color: '#647C88' })

async function readyWithEvents() {
  const f = await ready()
  const loaded = loadAppDataV9(localStorage)
  if (!loaded.document || !loaded.rawDocument || !loaded.rawMetadata || !loaded.metadata) {
    throw new Error('missing-event-fixture')
  }
  const scope = { projectId: f.projectId, timetableId: 'event-timetable' }
  const meeting = createEventV9(loaded.document, scope,
    { ...draft(f.unitId), type: 'meeting' }, 'delete-meeting')
  const withActivity = createEventV9(meeting, scope,
    { ...draft(f.unitId), type: 'activity', title: '活動' }, 'keep-activity')
  await persistAppDataV9(localStorage, loaded.document, withActivity, {
    raw: loaded.rawDocument, metadataRaw: loaded.rawMetadata,
    revision: loaded.metadata.documentRevision,
  })
  return f
}

function deletionGrant(event: NonNullable<ReturnType<typeof useAppDataV9>['data']>['events'][number],
  revision: number): EventV9DeleteAuthorization {
  if (event.ownershipStatus !== 'resolved' || !event.projectId || !event.timetableId
    || !event.teachingUnitId || !['meeting', 'activity'].includes(event.type)) throw new Error('invalid-event')
  return { eventId: event.id, eventType: event.type as 'meeting' | 'activity',
    projectId: event.projectId, timetableId: event.timetableId,
    teachingUnitId: event.teachingUnitId, originalRevision: revision,
    originalEventRaw: JSON.stringify(event), ownershipStatus: 'resolved' }
}

describe('Formal V9 Event Host persistence', () => {
  it('deletes Meeting and Activity through the formal Controller and survives remount', async () => {
    const f = await readyWithEvents()
    const scope = { projectId: f.projectId, timetableId: 'event-timetable' }
    const host = renderHook(() => useAppDataV9())
    await waitFor(() => expect(host.result.current.writable).toBe(true))
    const initial = host.result.current.data!
    let meeting!: Awaited<ReturnType<ReturnType<typeof createFormalEventManagementV9Controller>['deleteMeeting']>>
    await act(async () => {
      meeting = await createFormalEventManagementV9Controller(
        toFormalV9HostPort(host.result.current), () => 'unused', scope).deleteMeeting('delete-meeting')
    })
    expect(meeting).toMatchObject({ affectedId: 'delete-meeting', selectionCurrent: true,
      receipt: { revision: 3, preMutationBackup: { operation: 'delete-event', revision: 2,
        rawDocument: JSON.stringify(initial) } } })
    expect(selectV9ResolvedEvents(host.result.current.data!, { ...scope, teachingUnitId: null })
      .map((item) => item.id)).toEqual(['keep-activity'])
    let activity!: typeof meeting
    await act(async () => {
      activity = await createFormalEventManagementV9Controller(
        toFormalV9HostPort(host.result.current), () => 'unused', scope).deleteActivity('keep-activity')
    })
    expect(activity.receipt).toMatchObject({ revision: 4,
      preMutationBackup: { operation: 'delete-event', revision: 3 } })
    expect(host.result.current.data?.events).toEqual([])
    host.unmount()
    const reloaded = renderHook(() => useAppDataV9())
    await waitFor(() => expect(reloaded.result.current.writable).toBe(true))
    expect(reloaded.result.current.data?.events).toEqual([])
    expect(await checkV9WriteEvidence(localStorage, localStorage.getItem(APP_DATA_V9_KEY)!,
      localStorage.getItem(V9_ACTIVATION_KEY)!)).toBe(true)
  })

  it.each(['backup-write', 'backup-readback', 'document-write'] as const)(
    'retains the Event when %s fails in the protected Controller write', async (failure) => {
      const f = await readyWithEvents()
      const scope = { projectId: f.projectId, timetableId: 'event-timetable' }
      const host = renderHook(() => useAppDataV9())
      await waitFor(() => expect(host.result.current.writable).toBe(true))
      const before = localStorage.getItem(APP_DATA_V9_KEY)
      const write = Storage.prototype.setItem
      const read = Storage.prototype.getItem
      if (failure === 'backup-readback') {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key) {
          if (key.startsWith(V9_AUTO_BACKUP_PREFIX) && read.call(this, key) !== null) return '{}'
          return read.call(this, key)
        })
      } else {
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
          if ((failure === 'backup-write' && key.startsWith(V9_AUTO_BACKUP_PREFIX))
            || (failure === 'document-write' && key === APP_DATA_V9_KEY)) throw new Error('injected-failure')
          return write.call(this, key, value)
        })
      }
      await act(async () => {
        await expect(createFormalEventManagementV9Controller(
          toFormalV9HostPort(host.result.current), () => 'unused', scope)
          .deleteMeeting('delete-meeting')).rejects.toMatchObject({
          code: failure === 'backup-write' ? 'backup-failure'
            : failure === 'backup-readback' ? 'backup-readback-failure' : 'write-failure',
        })
      })
      vi.restoreAllMocks()
      expect(localStorage.getItem(APP_DATA_V9_KEY)).toBe(before)
      expect(host.result.current.data?.events.some((item) => item.id === 'delete-meeting')).toBe(true)
      expect(host.result.current.writable).toBe(false)
    })

  it.each(['rollback-failure', 'post-write-state-unknown'] as const)(
    'does not report deletion success after %s and leaves Recovery evidence', async (failure) => {
      const f = await readyWithEvents()
      const scope = { projectId: f.projectId, timetableId: 'event-timetable' }
      const host = renderHook(() => useAppDataV9())
      await waitFor(() => expect(host.result.current.writable).toBe(true))
      const originalRaw = localStorage.getItem(APP_DATA_V9_KEY)!
      const realSet = Storage.prototype.setItem
      const realGet = Storage.prototype.getItem
      let documentWrites = 0
      let candidateWritten = false
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
        if (failure === 'rollback-failure' && key === V9_ACTIVATION_KEY && candidateWritten) {
          throw new Error('metadata-failure')
        }
        if (key === APP_DATA_V9_KEY && ++documentWrites === 2 && failure === 'rollback-failure') {
          throw new Error('rollback-failure')
        }
        realSet.call(this, key, value)
        if (key === APP_DATA_V9_KEY) candidateWritten = true
      })
      if (failure === 'post-write-state-unknown') {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key) {
          if (candidateWritten && key === APP_DATA_V9_KEY) throw new Error('readback-unavailable')
          return realGet.call(this, key)
        })
      }
      await act(async () => {
        await expect(createFormalEventManagementV9Controller(
          toFormalV9HostPort(host.result.current), () => 'unused', scope)
          .deleteMeeting('delete-meeting')).rejects.toMatchObject({ code: failure })
      })
      vi.restoreAllMocks()
      expect(host.result.current.writable).toBe(false)
      expect(await inspectFormalRuntime(localStorage)).toMatchObject({ runtime: 'blocked-v9' })
      const backupKeys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
        .filter((key): key is string => !!key?.startsWith(V9_AUTO_BACKUP_PREFIX))
      expect(backupKeys).toHaveLength(1)
      expect(JSON.parse(localStorage.getItem(backupKeys[0])!)).toMatchObject({
        operation: 'delete-event', rawDocument: originalRaw,
      })
      expect(localStorage.getItem(APP_DATA_V9_KEY)).not.toBe(originalRaw)
    })
  it('uses its internal one-Event capability once and survives remount with a verified backup', async () => {
    await readyWithEvents()
    const host = renderHook(() => useAppDataV9())
    await waitFor(() => expect(host.result.current.writable).toBe(true))
    const original = host.result.current.data!
    const grant = deletionGrant(original.events[0], host.result.current.revision)
    let receipt!: Awaited<ReturnType<NonNullable<ReturnType<typeof useAppDataV9>['deleteResolvedEventInternal']>>>
    await act(async () => { receipt = await host.result.current.deleteResolvedEventInternal!(grant) })
    expect(receipt.preMutationBackup).toMatchObject({ operation: 'delete-event',
      rawDocument: JSON.stringify(original), revision: grant.originalRevision })
    expect(host.result.current.data?.events.map((item) => item.id)).toEqual(['keep-activity'])
    await expect(host.result.current.deleteResolvedEventInternal!(grant)).rejects.toThrow('event-deletion-reused')
    host.unmount()
    const reloaded = renderHook(() => useAppDataV9())
    await waitFor(() => expect(reloaded.result.current.writable).toBe(true))
    expect(reloaded.result.current.data?.events.map((item) => item.id)).toEqual(['keep-activity'])
    expect(Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter((key) => key?.startsWith(V9_AUTO_BACKUP_PREFIX))).toEqual([receipt.preMutationBackup!.key])
  })

  it('keeps ordinary update unable to borrow the Event deletion exception', async () => {
    await readyWithEvents()
    const host = renderHook(() => useAppDataV9())
    await waitFor(() => expect(host.result.current.writable).toBe(true))
    const before = localStorage.getItem(APP_DATA_V9_KEY)
    await act(async () => {
      await expect(host.result.current.update((current) => ({ ...current,
        events: current.events.filter((item) => item.id !== 'delete-meeting') })))
        .rejects.toMatchObject({ code: 'unsafe-update' })
    })
    expect(localStorage.getItem(APP_DATA_V9_KEY)).toBe(before)
    expect(host.result.current.writable).toBe(false)
  })

  it('rejects pending and readonly internal deletion requests', async () => {
    await readyWithEvents()
    const host = renderHook(() => useAppDataV9())
    await waitFor(() => expect(host.result.current.writable).toBe(true))
    const grant = deletionGrant(host.result.current.data!.events[0], host.result.current.revision)
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    locks.request.mockImplementationOnce(async (_name, _options, operation) => {
      await held
      return operation({})
    })
    let first!: Promise<unknown>
    act(() => { first = host.result.current.deleteResolvedEventInternal!(grant) })
    expect(host.result.current.pending).toBe(true)
    await expect(host.result.current.deleteResolvedEventInternal!(grant)).rejects.toThrow('v9-not-writable')
    release()
    await act(async () => { await first })
    host.unmount()
    vi.stubGlobal('navigator', {})
    const readonly = renderHook(() => useAppDataV9())
    await waitFor(() => expect(readonly.result.current.status).toBe('lock-unavailable'))
    await expect(readonly.result.current.deleteResolvedEventInternal!(grant)).rejects.toThrow('v9-not-writable')
  })
  it('commits Meeting and Activity through the existing Web Lock and survives Host remount', async () => {
    const f = await ready()
    const host = renderHook(() => useAppDataV9())
    await waitFor(() => expect(host.result.current.writable).toBe(true))
    const scope = { projectId: f.projectId, timetableId: 'event-timetable' }
    const beforeLocks = locks.request.mock.calls.length
    let meeting!: Awaited<ReturnType<ReturnType<typeof createFormalEventManagementV9Controller>['createMeeting']>>
    await act(async () => {
      meeting = await createFormalEventManagementV9Controller(
        toFormalV9HostPort(host.result.current), () => 'host-meeting', scope)
        .createMeeting(draft(f.unitId))
    })
    expect(meeting.receipt).toMatchObject({ revision: 2, attemptId: 'event-fresh' })
    expect(meeting.receipt.raw).toBe(JSON.stringify(meeting.document))
    expect(locks.request.mock.calls.length).toBeGreaterThan(beforeLocks)
    let activity!: typeof meeting
    await act(async () => {
      activity = await createFormalEventManagementV9Controller(
        toFormalV9HostPort(host.result.current), () => 'host-activity', scope)
        .createActivity({ ...draft(f.unitId), title: '校內活動' })
    })
    expect(activity.receipt.revision).toBe(3)
    await act(async () => {
      await createFormalEventManagementV9Controller(
        toFormalV9HostPort(host.result.current), () => 'unused', scope)
        .updateMeeting('host-meeting', { ...draft(f.unitId), title: '更新會議' })
    })
    await act(async () => {
      await createFormalEventManagementV9Controller(
        toFormalV9HostPort(host.result.current), () => 'unused', scope)
        .updateActivity('host-activity', { ...draft(f.unitId), title: '更新活動' })
    })
    const raw = localStorage.getItem(APP_DATA_V9_KEY)!
    const meta = localStorage.getItem(V9_ACTIVATION_KEY)!
    expect(await checkV9WriteEvidence(localStorage, raw, meta)).toBe(true)
    expect(selectV9ResolvedEvents(host.result.current.data!, { ...scope, teachingUnitId: null },
      '2026-09-07').map((event) => [event.id, event.title]))
      .toEqual([['host-meeting', '更新會議'], ['host-activity', '更新活動']])
    expect(Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter((key) => key?.startsWith(V9_AUTO_BACKUP_PREFIX))).toEqual([])
    host.unmount()
    const reloaded = renderHook(() => useAppDataV9())
    await waitFor(() => expect(reloaded.result.current.writable).toBe(true))
    expect(reloaded.result.current.revision).toBe(5)
    expect(selectV9ResolvedEvents(reloaded.result.current.data!, { ...scope, teachingUnitId: null })
      .map((event) => event.id)).toEqual(['host-meeting', 'host-activity'])
  })

  it('does not report success or change stored Event data when persistence rejects', async () => {
    const f = await ready()
    const host = renderHook(() => useAppDataV9())
    await waitFor(() => expect(host.result.current.writable).toBe(true))
    const before = localStorage.getItem(APP_DATA_V9_KEY)
    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === APP_DATA_V9_KEY) throw new Error('event-write-rejected')
      return originalSetItem.call(this, key, value)
    })
    await act(async () => {
      await expect(createFormalEventManagementV9Controller(
        toFormalV9HostPort(host.result.current), () => 'rejected-event',
        { projectId: f.projectId, timetableId: 'event-timetable' })
        .createMeeting(draft(f.unitId))).rejects.toThrow()
    })
    expect(localStorage.getItem(APP_DATA_V9_KEY)).toBe(before)
    expect(host.result.current.data?.events).toEqual([])
    expect(host.result.current.revision).toBe(1)
    expect(host.result.current.writable).toBe(false)
  })

  it('refuses a stale Host write after another confirmed V9 revision', async () => {
    const f = await ready()
    const host = renderHook(() => useAppDataV9())
    await waitFor(() => expect(host.result.current.writable).toBe(true))
    const scope = { projectId: f.projectId, timetableId: 'event-timetable' }
    const old = createFormalEventManagementV9Controller(toFormalV9HostPort(host.result.current),
      () => 'stale-event', scope)
    const loaded = loadAppDataV9(localStorage)
    if (!loaded.document || !loaded.rawDocument || !loaded.rawMetadata || !loaded.metadata) {
      throw new Error('expected-active-document')
    }
    const external = createEventV9(loaded.document, scope,
      { ...draft(f.unitId), type: 'activity', title: '外部版本' }, 'external-event')
    const externalReceipt = await persistAppDataV9(localStorage, loaded.document, external, {
      raw: loaded.rawDocument, metadataRaw: loaded.rawMetadata,
      revision: loaded.metadata.documentRevision,
    })
    await act(async () => {
      await expect(old.createMeeting(draft(f.unitId))).rejects.toThrow()
    })
    expect(localStorage.getItem(APP_DATA_V9_KEY)).toBe(externalReceipt.raw)
    expect(loadAppDataV9(localStorage).document?.events.map((event) => event.id))
      .toEqual(['external-event'])
    expect(host.result.current.data?.events).toEqual([])
  })
})
