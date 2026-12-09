// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppDataV10 } from './useAppDataV10'
import { useFormalTeachingManagementV10Adapter } from './useFormalTeachingManagementV10Adapter'
import { readyTeachingV10, stubTeachingLock, teachingFixture, uid, at } from '../test/teachingV10Fixture'
import { APP_DATA_V10_KEY, V10_BACKUP_PREFIX, checkV10Evidence } from '../data/storageV10'
import { archiveProjectV9 } from '../data/managementV9'
import { mergeV9ResultIntoV10, projectV10ToV9 } from '../data/v10Projection'
import type { FormalTeachingHostV10, TeachingSelectionV10 } from '../formalTeachingManagementV10'

const scope = teachingFixture().scope
const lesson = { kind: 'recurring' as const, lessonId: 'lesson-0', occurrenceDate: '2026-10-19' }
const content = { date: '2026-10-19', chapter: 'Chapter', unit: 'Unit', content: 'Actual teaching', note: '' }
beforeEach(() => { localStorage.clear(); stubTeachingLock() })
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function mounted() {
  await readyTeachingV10(localStorage)
  let serial = 3000
  let clock = Date.parse(at)
  const id = () => uid(++serial)
  const now = () => new Date(clock += 3600000).toISOString()
  const hook = renderHook(({ selection, rejectReceipt }: { selection: TeachingSelectionV10; rejectReceipt: boolean }) => {
    const host = useAppDataV10()
    const adapter = useFormalTeachingManagementV10Adapter({ ...host,
      verifyTeachingReceipt: rejectReceipt ? async () => false : host.verifyTeachingReceipt }, selection, id, now)
    return { host, adapter }
  }, { initialProps: { selection: scope as TeachingSelectionV10, rejectReceipt: false } })
  await waitFor(() => expect(hook.result.current.adapter.writable).toBe(true))
  return hook
}
type Hook = Awaited<ReturnType<typeof mounted>>
async function create(hook: Hook, index = 0) {
  act(() => { hook.result.current.adapter.openCreate(scope, content.date, { ...lesson, lessonId: `lesson-${index}` }) })
  act(() => { hook.result.current.adapter.changeContent({ ...content, content: `Session ${index}` }) })
  let result!: Awaited<ReturnType<Hook['result']['current']['adapter']['save']>>
  await act(async () => { result = await hook.result.current.adapter.save() })
  return result
}

describe('V10 presentation adapter and existing Host integration (without a new product layout)', () => {
  it('keeps class/timeline view and filters per Project/Timetable and groups two same-day independent sessions', async () => {
    const hook = await mounted()
    await create(hook)
    await create(hook, 1)
    expect(hook.result.current.adapter.editor?.mode).toBe('create')
    expect(hook.result.current.adapter.editor?.lesson).toBeNull()
    expect(hook.result.current.adapter.records).toHaveLength(2)
    expect(hook.result.current.adapter.timeline).toMatchObject([{ date: content.date, records: [{}, {}] }])
    act(() => {
      hook.result.current.adapter.setView('timeline')
      hook.result.current.adapter.setFilters({ classId: scope.classId, subjectId: scope.subjectId })
    })
    hook.rerender({ selection: { ...scope, timetableId: 'teacher-b' }, rejectReceipt: false })
    expect(hook.result.current.adapter.records).toEqual([])
    expect(hook.result.current.adapter.view).toBe('class')
    expect(hook.result.current.adapter.filters).toEqual({ classId: null, subjectId: null })
    hook.rerender({ selection: scope, rejectReceipt: false })
    expect(hook.result.current.adapter.view).toBe('timeline')
    expect(hook.result.current.adapter.filters).toEqual({ classId: scope.classId, subjectId: scope.subjectId })
    expect((await checkV10Evidence(localStorage)).document?.teachingSessions).toHaveLength(2)
  })

  it('clears invalid filters, notifies the caller, and does not silently restore deleted IDs', () => {
    const data = teachingFixture().data
    const host: FormalTeachingHostV10 = { data, status: 'active', writable: true, pending: false, revision: 0,
      mutateTeaching: vi.fn(), deleteTeachingSession: vi.fn(), verifyTeachingReceipt: vi.fn() }
    const hook = renderHook(({ source }) => useFormalTeachingManagementV10Adapter(source, scope), { initialProps: { source: host } })
    act(() => hook.result.current.setFilters({ classId: scope.classId, subjectId: scope.subjectId }))
    const removed = { ...data, classes: [], recurringLessons: [], oneOffLessons: [], teachingProgress: [] }
    hook.rerender({ source: { ...host, data: removed } })
    expect(hook.result.current.filters.classId).toBeNull()
    expect(hook.result.current.filterNotice).toContain('失效')
    hook.rerender({ source: host })
    expect(hook.result.current.filters.classId).toBeNull()
    act(() => hook.result.current.dismissFilterNotice())
    expect(hook.result.current.filterNotice).toBeNull()
  })

  it('requires discard confirmation and preserves a draft when closing is cancelled', async () => {
    const hook = await mounted()
    act(() => hook.result.current.adapter.openCreate(scope, content.date, lesson))
    act(() => hook.result.current.adapter.changeContent(content))
    act(() => { expect(hook.result.current.adapter.requestClose()).toBe(false) })
    expect(hook.result.current.adapter.discardRequested).toBe(true)
    act(() => { expect(hook.result.current.adapter.confirmDiscard(false)).toBe(false) })
    expect(hook.result.current.adapter.editor?.content).toEqual(content)
    expect(hook.result.current.host.data?.teachingSessions).toEqual([])
    act(() => { expect(hook.result.current.adapter.confirmDiscard(true)).toBe(true) })
    expect(hook.result.current.adapter.editor).toBeNull()
  })

  it('keeps create open, closes an edited draft only after a verified save, and retains history', async () => {
    const hook = await mounted()
    const created = await create(hook)
    expect(hook.result.current.adapter.editor).not.toBeNull()
    act(() => hook.result.current.adapter.requestClose())
    act(() => hook.result.current.adapter.openEdit(scope, created.affectedId))
    act(() => hook.result.current.adapter.changeContent({ ...content, content: 'Edited', note: 'Reflection' }))
    await act(async () => { await hook.result.current.adapter.save() })
    expect(hook.result.current.adapter.editor).toBeNull()
    expect(hook.result.current.adapter.records[0]).toMatchObject({ content: 'Edited', note: 'Reflection',
      originalLesson: lesson, history: [{ action: 'edit' }] })
  })

  it('retains cancelled records, restores them, and requires both permanent deletion confirmations', async () => {
    const hook = await mounted()
    const created = await create(hook)
    let prepared = hook.result.current.adapter.actions.prepareSessionStatus(scope, created.affectedId, 'cancel-session')
    const raw = localStorage.getItem(APP_DATA_V10_KEY)
    await act(async () => { await expect(hook.result.current.adapter.actions.confirmChange(prepared, false))
      .rejects.toThrow('confirmation-required') })
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(raw)
    await act(async () => { await hook.result.current.adapter.actions.confirmChange(prepared, true) })
    expect(hook.result.current.adapter.records[0].status).toBe('cancelled')
    prepared = hook.result.current.adapter.actions.prepareSessionStatus(scope, created.affectedId, 'restore-session')
    await act(async () => { await hook.result.current.adapter.actions.confirmChange(prepared, true) })
    expect(hook.result.current.adapter.records[0].status).toBe('active')
    const deletion = hook.result.current.adapter.actions.prepareDelete(scope, created.affectedId)
    await act(async () => { await expect(hook.result.current.adapter.actions.confirmDelete(deletion, true, 'other'))
      .rejects.toThrow('delete-authorization-required') })
    expect(hook.result.current.adapter.records).toHaveLength(1)
    await act(async () => { await hook.result.current.adapter.actions.confirmDelete(deletion, true, created.affectedId) })
    expect(hook.result.current.adapter.records).toEqual([])
    expect(hook.result.current.host.receipt?.operation).toBe('delete-teaching-session')
  })

  it('preserves the editor after stale revision or an unverified receipt and never reports success', async () => {
    const hook = await mounted()
    act(() => hook.result.current.adapter.openCreate(scope, content.date, lesson))
    act(() => hook.result.current.adapter.changeContent(content))
    const status = hook.result.current.adapter.actions.prepareUnitStatus(scope, 'C', 'U', 'in-progress')
    await act(async () => { await hook.result.current.adapter.actions.confirmChange(status, true) })
    expect(hook.result.current.adapter.editorStale).toBe(true)
    await act(async () => { await expect(hook.result.current.adapter.save()).rejects.toThrow('stale-document') })
    expect(hook.result.current.adapter.editor?.content).toEqual(content)
    expect(hook.result.current.adapter.error).toContain('草稿已保留')
    act(() => hook.result.current.adapter.confirmDiscard(true))
    act(() => hook.result.current.adapter.openCreate(scope, content.date, lesson))
    act(() => hook.result.current.adapter.changeContent(content))
    hook.rerender({ selection: scope, rejectReceipt: true })
    await act(async () => { await expect(hook.result.current.adapter.save()).rejects.toThrow('receipt-mismatch') })
    expect(hook.result.current.adapter.editor?.content).toEqual(content)
    expect(hook.result.current.adapter.error).toContain('未回報成功')
  })

  it('keeps data intact on backup failure and revokes Host write authority', async () => {
    const hook = await mounted()
    const created = await create(hook)
    const deletion = hook.result.current.adapter.actions.prepareDelete(scope, created.affectedId)
    const raw = localStorage.getItem(APP_DATA_V10_KEY)
    const original = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith(V10_BACKUP_PREFIX)) throw new Error('quota')
      return original.call(this, key, value)
    })
    await act(async () => { await expect(hook.result.current.adapter.actions.confirmDelete(deletion, true, created.affectedId))
      .rejects.toThrow('backup-failure') })
    expect(hook.result.current.adapter.error).toContain('未回報成功')
    expect(hook.result.current.adapter.writable).toBe(false)
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(raw)
  })

  it('reads archived history but refuses a write without calling the Host mutation', async () => {
    const fixture = teachingFixture()
    const archived = mergeV9ResultIntoV10(fixture.data, archiveProjectV9(projectV10ToV9(fixture.data), scope.projectId))
    const host: FormalTeachingHostV10 = { data: archived, status: 'active', writable: true, pending: false, revision: 0,
      mutateTeaching: vi.fn(), deleteTeachingSession: vi.fn(), verifyTeachingReceipt: vi.fn() }
    const { result } = renderHook(() => useFormalTeachingManagementV10Adapter(host, scope))
    expect(result.current.writable).toBe(false)
    expect(result.current.progress[0].legacy[0].status).toBeNull()
    const editor = result.current.actions.openCreate(scope, content.date, lesson)
    await act(async () => { await expect(result.current.actions.saveEditor(editor, content)).rejects.toThrow('archived-project') })
    expect(host.mutateTeaching).not.toHaveBeenCalled()
  })

  it('keeps a draft on a cross-tab storage conflict and does not attempt a new write', async () => {
    const hook = await mounted()
    act(() => hook.result.current.adapter.openCreate(scope, content.date, lesson))
    act(() => hook.result.current.adapter.changeContent(content))
    const raw = localStorage.getItem(APP_DATA_V10_KEY)
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: APP_DATA_V10_KEY, newValue: raw })) })
    await act(async () => { await expect(hook.result.current.adapter.save()).rejects.toThrow('not-writable') })
    expect(hook.result.current.adapter.editor?.content).toEqual(content)
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(raw)
  })

  it('requires an explicit relink candidate and keeps original history and actual date', async () => {
    const hook = await mounted()
    const created = await create(hook)
    const preview = hook.result.current.adapter.actions.prepareRelink(scope, created.affectedId, '2026-10-20')
    const raw = localStorage.getItem(APP_DATA_V10_KEY)
    expect(preview.currentCourse.reference).toEqual(lesson)
    expect(preview.candidates).toHaveLength(1)
    await act(async () => { await expect(hook.result.current.adapter.actions.confirmRelink(preview, preview.candidates[0].lesson, false))
      .rejects.toThrow('confirmation-required') })
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(raw)
    await act(async () => { await hook.result.current.adapter.actions.confirmRelink(preview, preview.candidates[0].lesson, true) })
    expect(hook.result.current.adapter.records[0]).toMatchObject({ originalLesson: lesson, date: content.date,
      lesson: preview.candidates[0].lesson, history: [{ action: 'relink' }] })
    expect(hook.result.current.host.data!.unitProgressStates).toEqual([])
  })

  it('refuses duplicate/close actions while pending and retains the old editor if visible selection changes', async () => {
    const hook = await mounted()
    act(() => hook.result.current.adapter.openCreate(scope, content.date, lesson))
    act(() => hook.result.current.adapter.changeContent(content))
    let release!: () => void
    const deferred = new Promise<void>((resolve) => { release = resolve })
    vi.stubGlobal('navigator', { locks: { request: async (_name: string, _options: unknown,
      operation: (lock: unknown) => Promise<unknown>) => { await deferred; return operation({}) } } })
    let first!: ReturnType<typeof hook.result.current.adapter.save>
    act(() => { first = hook.result.current.adapter.save() })
    await act(async () => {
      await expect(hook.result.current.adapter.save()).rejects.toThrow('duplicate-submit')
      expect(hook.result.current.adapter.requestClose()).toBe(false)
      expect(() => hook.result.current.adapter.openCreate(scope, content.date, lesson)).toThrow('duplicate-submit')
    })
    hook.rerender({ selection: { ...scope, timetableId: 'teacher-b' }, rejectReceipt: false })
    await act(async () => {
      release()
      expect((await first).selectionCurrent).toBe(false)
    })
    expect(hook.result.current.host.data!.teachingSessions).toHaveLength(1)
    expect(hook.result.current.host.data!.teachingSessions[0].timetableId).toBe(scope.timetableId)
    expect(hook.result.current.adapter.records).toEqual([])
    expect(hook.result.current.adapter.editor?.content).toEqual(content)
  })
})
