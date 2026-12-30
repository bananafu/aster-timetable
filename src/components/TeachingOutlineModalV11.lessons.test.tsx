// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TeachingOutlineModalV11 } from './TeachingOutlineModalV11'
import { createV11PreviewFixture, initializeV11PreviewFixture, scopedV11PreviewStore } from '../data/v11PreviewFixture'
import { createTeachingHostV11, type V11HostSnapshot } from '../data/teachingHostV11'
import { projectTeachingStatisticsV11 } from '../data/teachingDomainV11'
import { teachingScopeV11, type TeachingOperationV11 } from '../teachingUIV11'
import { memoryStorage, stubTeachingLock } from '../test/teachingV10Fixture'
import { saveTeachingDraftV11 } from '../data/teachingLocalV11'
import { fingerprintV7Raw } from '../data/activationV8'
import { APP_DATA_V11_KEY, checkV11Evidence } from '../data/storageV11'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); stubTeachingLock() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
function fixture(count = 3, values: (number | undefined)[] = [], total?: number) {
  const data = createV11PreviewFixture(), parent = data.outlineRevisions[0].chapters[0]
  data.courseOutlines[0].name = 'Plan'
  data.outlineRevisions[0].chapters = [{ ...parent, name: 'Unit', plannedLessons: total,
    units: Array.from({ length: count }, (_, i) => ({ id: crypto.randomUUID(), name: `Chapter ${i + 1}`, order: i, note: '', plannedLessons: values[i] })) }]
  return data
}
async function mount(data = fixture(), persisted?: { snapshot: V11HostSnapshot; store: ReturnType<typeof scopedV11PreviewStore> }) {
  const scope = teachingScopeV11(data, data.activeProjectId!, 'preview-timetable-a', 'preview-class-a', 'preview-subject-a')!
  const store = persisted?.store ?? memoryStorage(), host = createTeachingHostV11(store)
  let snapshot = persisted?.snapshot
  if (!snapshot) {
    await initializeV11PreviewFixture(store)
    const base = await host.read(), raw = JSON.stringify(data), prepared = await host.prepareImport(base, raw)
    await host.importJson(base, raw, prepared.identity)
    snapshot = await host.read()
  }
  const write = vi.fn(async (base: V11HostSnapshot, operation: TeachingOperationV11) => operation(host, base))
  const onClose = vi.fn()
  render(<TeachingOutlineModalV11 snapshot={snapshot}
    scope={scope} store={store} write={write} onClose={onClose} />)
  fireEvent.click(screen.getByRole('button', { name: data.courseOutlines[0].name ?? '未命名課程計畫' }))
  fireEvent.click(screen.getByRole('button', { name: '編輯單元 Unit' }))
  await waitFor(() => expect((screen.getByRole('spinbutton', { name: '單元預計授課節數' }) as HTMLInputElement).matches(':disabled')).toBe(false))
  return { store, write, onClose, host, scope, snapshot }
}
function setTotal(value: string) {
  const input = screen.getByRole('spinbutton', { name: '單元預計授課節數' })
  fireEvent.change(input, { target: { value } }); fireEvent.blur(input)
}
function total() { return (screen.getByRole('spinbutton', { name: '單元預計授課節數' }) as HTMLInputElement).value }
function section(name: string) { fireEvent.click(screen.getByRole('button', { name: `編輯章節 ${name}` })) }
function sectionCount() { return (screen.getByRole('spinbutton', { name: '章節預計授課節數' }) as HTMLInputElement).value }
function parent() { fireEvent.click(screen.getByRole('button', { name: '編輯單元 Unit' })) }
async function persistedChapters(store: ReturnType<typeof memoryStorage> | ReturnType<typeof scopedV11PreviewStore>) {
  fireEvent.click(screen.getByRole('button', { name: '儲存' }))
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  const host = createTeachingHostV11(store)
  await waitFor(async () => expect((await host.read()).data.outlineRevisions.length).toBeGreaterThan(1))
  const data = (await host.read()).data
  return data.outlineRevisions.find((r) => r.id === data.courseOutlines[0].currentRevisionId)!.chapters
}
async function seedLegacyDraft(store: ReturnType<typeof memoryStorage> | ReturnType<typeof scopedV11PreviewStore>, snapshot: V11HostSnapshot, total: number) {
  const scope = snapshot.data.classOutlineAssignments[0]
  const chapters = structuredClone(snapshot.data.outlineRevisions.find((r) => r.id === snapshot.data.courseOutlines[0].currentRevisionId)!.chapters)
  chapters[0].plannedLessons = total
  chapters[0].units.forEach((u) => { u.plannedLessons = total / chapters[0].units.length })
  return saveTeachingDraftV11(store, { version: 1, ...scope, draftId: JSON.stringify(['outline-planning', scope.classId, scope.subjectId]),
    mode: 'create', baseRevision: snapshot.expected.revision, baseDigest: await fingerprintV7Raw(snapshot.expected.raw),
    lessonSourceDigest: null, updatedAt: new Date().toISOString(), payload: { kind: 'outline-planning', selected: snapshot.data.courseOutlines[0].id,
      name: snapshot.data.courseOutlines[0].name, chapters, pending: [], batch: '' } }, null)
}

describe('R6-1C-R2 outline editor planned lessons', () => {
  it('distributes divisible totals directly without a Modal or canonical write', async () => {
    const { write } = await mount()
    setTotal('6'); expect(screen.queryByRole('dialog', { name: '分配剩餘節數' })).toBeNull()
    expect(total()).toBe('6'); section('Chapter 2'); expect(sectionCount()).toBe('2')
    expect(write).not.toHaveBeenCalled()
  })
  it('requires complete remainder selection, cancels intact, and assigns by chapter ID', async () => {
    const mounted = await mount()
    setTotal('7')
    let dialog = screen.getByRole('dialog', { name: '分配剩餘節數' })
    expect(within(dialog).getByRole('button', { name: '確認分配' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(mounted.write).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' })); expect(total()).toBe('')
    setTotal('7'); dialog = screen.getByRole('dialog', { name: '分配剩餘節數' })
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Chapter 2' }))
    fireEvent.click(within(dialog).getByRole('button', { name: '確認分配' }))
    expect(total()).toBe('7'); section('Chapter 2'); expect(sectionCount()).toBe('3')
    section('Chapter 1'); expect(sectionCount()).toBe('2')
    expect(mounted.write).not.toHaveBeenCalled()
  })
  it('confirms manual overwrites even when divisible, and cancellation preserves legacy inconsistency', async () => {
    const mounted = await mount(fixture(2, [4, 6], 12))
    expect(total()).toBe('12')
    setTotal('8')
    const dialog = screen.getByRole('dialog', { name: '確認重新分配節數' })
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }))
    expect(total()).toBe('12'); section('Chapter 1'); expect(sectionCount()).toBe('4'); parent()
    setTotal('8'); fireEvent.click(screen.getByRole('button', { name: '確認分配' }))
    section('Chapter 2'); expect(sectionCount()).toBe('4')
    const chapters = await persistedChapters(mounted.store)
    expect(chapters[0].plannedLessons).toBe(8)
    expect(chapters[0].units.map((u) => u.plannedLessons)).toEqual([4, 4])
  })
  it('preserves a total without chapters, then stages a whole batch and rolls it back on cancellation', async () => {
    await mount(fixture(0))
    setTotal('1'); expect(total()).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: '批次新增章節' }))
    fireEvent.change(screen.getByLabelText('批次章節名稱（每行一個）'), { target: { value: 'A\nB\nC' } })
    fireEvent.click(screen.getByRole('button', { name: '加入章節' }))
    const dialog = screen.getByRole('dialog', { name: '分配剩餘節數' })
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('button', { name: '編輯章節 A' })).toBeNull()
    expect(total()).toBe('1')
    expect((screen.getByLabelText('批次章節名稱（每行一個）') as HTMLTextAreaElement).value).toBe('A\nB\nC')
    fireEvent.click(screen.getByRole('button', { name: '加入章節' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'B' }))
    fireEvent.click(screen.getByRole('button', { name: '確認分配' }))
    section('B'); expect(sectionCount()).toBe('1'); section('A'); expect(sectionCount()).toBe('0')
  })
  it('sums manual chapter edits immediately, including exact decimals and clearing versus zero', async () => {
    const { write } = await mount(fixture(2, [0.1, 0.2], 9))
    section('Chapter 1')
    fireEvent.change(screen.getByRole('spinbutton', { name: '章節預計授課節數' }), { target: { value: '0.2' } })
    parent(); expect(total()).toBe('0.4')
    section('Chapter 1'); fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } })
    section('Chapter 2'); fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '0' } })
    parent(); expect(total()).toBe('0')
    section('Chapter 2'); fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '' } })
    parent(); expect(total()).toBe('')
    expect(write).not.toHaveBeenCalled()
  })
  it('recalculates add/remove operations but sorting leaves even legacy mismatches untouched', async () => {
    const mounted = await mount(fixture(2, [4, 6], 12))
    fireEvent.click(screen.getByRole('button', { name: '下移 Chapter 1' }))
    expect(total()).toBe('12')
    fireEvent.click(screen.getByRole('button', { name: '新增章節' }))
    fireEvent.change(screen.getByLabelText('章節名稱'), { target: { value: 'New' } })
    parent(); expect(total()).toBe('10')
    section('Chapter 1'); fireEvent.click(screen.getByRole('button', { name: '移除章節' }))
    expect(total()).toBe('6')
    section('Chapter 2'); fireEvent.click(screen.getByRole('button', { name: '移除章節' }))
    expect(total()).toBe('') // Only the new unset chapter remains.
    const chapters = await persistedChapters(mounted.store)
    expect(chapters[0].units.map((u: { name: string }) => u.name)).toEqual(['New'])
  })
  it('clears counts only after confirmation and preserves explicit zero on cancel', async () => {
    await mount(fixture(2, [0, 0], 0))
    setTotal(''); fireEvent.click(screen.getByRole('button', { name: '取消' })); expect(total()).toBe('0')
    setTotal(''); fireEvent.click(screen.getByRole('button', { name: '確認分配' })); expect(total()).toBe('')
    section('Chapter 1'); expect(sectionCount()).toBe('')
  })
  it('restores manual overwrite protection after discarding an automatic allocation', async () => {
    await mount(fixture(2, [4, 6], 12))
    setTotal('8'); fireEvent.click(screen.getByRole('button', { name: '確認分配' }))
    fireEvent.click(screen.getByRole('button', { name: '返回課程計畫' }))
    fireEvent.click(screen.getByRole('button', { name: '返回課程計畫清單' }))
    fireEvent.click(screen.getByRole('button', { name: '放棄變更' }))
    parent(); expect(total()).toBe('12')
    setTotal('10')
    expect(screen.getByRole('dialog', { name: '確認重新分配節數' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '取消' })); expect(total()).toBe('12')
  })
  it('restores an existing legacy draft across remount without publishing or rewriting it', async () => {
    const data = fixture(), mounted = await mount(data)
    await seedLegacyDraft(mounted.store, mounted.snapshot, 6)
    cleanup()
    const scope = mounted.scope
    render(<TeachingOutlineModalV11 snapshot={mounted.snapshot}
      scope={scope} store={mounted.store} write={mounted.write} onClose={vi.fn()} />)
    await screen.findByRole('button', { name: '恢復規劃草稿' })
    fireEvent.click(screen.getByRole('button', { name: '恢復規劃草稿' })); parent()
    expect(total()).toBe('6'); section('Chapter 3'); expect(sectionCount()).toBe('2')
    expect(mounted.write).not.toHaveBeenCalled()
  })
  it('keeps ID-bound counts on reorder, then sums deletions after a total-driven allocation', async () => {
    const mounted = await mount()
    setTotal('7'); fireEvent.click(screen.getByRole('checkbox', { name: 'Chapter 2' }))
    fireEvent.click(screen.getByRole('button', { name: '確認分配' }))
    fireEvent.click(screen.getByRole('button', { name: '下移 Chapter 2' }))
    expect(total()).toBe('7'); section('Chapter 2'); expect(sectionCount()).toBe('3')
    fireEvent.click(screen.getByRole('button', { name: '移除章節' })); expect(total()).toBe('4')
    section('Chapter 1'); fireEvent.click(screen.getByRole('button', { name: '移除章節' })); expect(total()).toBe('2')
    section('Chapter 3'); fireEvent.click(screen.getByRole('button', { name: '移除章節' })); expect(total()).toBe('0')
    expect((await persistedChapters(mounted.store))[0]).toMatchObject({ plannedLessons: 0, units: [] })
  })
  it('retains edited counts, the original document and its draft when the Host backup fails', async () => {
    const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
    await initializeV11PreviewFixture(store)
    const host = createTeachingHostV11(store), before = await host.read(), data = before.data
    const scope = data.classOutlineAssignments[0], onClose = vi.fn()
    render(<TeachingOutlineModalV11 snapshot={before} scope={scope} store={store} onClose={onClose}
      write={(base, operation) => operation(host, base)} />)
    fireEvent.click(screen.getByRole('button', { name: '未命名課程計畫' }))
    fireEvent.click(screen.getByRole('button', { name: `編輯單元 ${data.outlineRevisions[0].chapters[0].name}` }))
    await waitFor(() => expect(screen.getByRole('spinbutton').matches(':disabled')).toBe(false))
    setTotal('8'); fireEvent.click(screen.getByRole('button', { name: '確認分配' }))
    const legacyDraft = await seedLegacyDraft(store, before, 8)
    const originalSet = backend.setItem.getMockImplementation()!
    backend.setItem.mockImplementation((key, value) => {
      if (key.includes('toki-v11-evidence:')) throw new Error('fixture-backup-denied')
      originalSet(key, value)
    })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByRole('alert')
    expect(total()).toBe('8')
    expect((await host.read()).expected).toEqual(before.expected)
    const draftKey = [...backend.values.keys()].find((key) => key.includes(':draft:'))!
    expect(backend.getItem(draftKey)).toBe(legacyDraft)
    expect(JSON.parse(backend.getItem(draftKey)!).payload.chapters[0].plannedLessons).toBe(8)
    expect(onClose).not.toHaveBeenCalled()
  })
  it('publishes atomically through the real Host, reloads, and retains shared assignments and actual-time history', async () => {
    const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
    backend.setItem(APP_DATA_V11_KEY, 'formal-sentinel')
    await initializeV11PreviewFixture(store)
    const host = createTeachingHostV11(store)
    let before = await host.read()
    const data = before.data, assignment = data.classOutlineAssignments[0]
    const scope = teachingScopeV11(data, data.activeProjectId!, assignment.timetableId, assignment.classId, assignment.subjectId)!
    const childId = data.outlineRevisions[0].chapters[0].units[0].id
    await host.createSession(before, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope, lesson: null,
      date: '2026-03-03', at: '2026-12-28T00:00:00.000Z', content: 'History', note: '', nextPlan: null,
      unitRefs: [{ assignmentId: assignment.id, unitId: childId }], actualMinutes: 45 })
    before = await host.read()
    const original = structuredClone(before.data), stats = projectTeachingStatisticsV11(original, scope)
    const mountData = before.data
    const parentName = mountData.outlineRevisions[0].chapters[0].name
    render(<TeachingOutlineModalV11 snapshot={before} scope={scope} store={store} onClose={vi.fn()}
      write={(base, operation) => operation(host, base)} />)
    fireEvent.click(screen.getByRole('button', { name: '未命名課程計畫' }))
    fireEvent.click(screen.getByRole('button', { name: `編輯單元 ${parentName}` }))
    await waitFor(() => expect((screen.getByRole('spinbutton') as HTMLInputElement).matches(':disabled')).toBe(false))
    setTotal('8'); fireEvent.click(screen.getByRole('button', { name: '確認分配' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(async () => expect((await host.read()).expected.revision).toBe(before.expected.revision + 1))
    const after = await createTeachingHostV11(store).read()
    const current = after.data.outlineRevisions.find((r) => r.id === after.data.courseOutlines[0].currentRevisionId)!
    expect(current.chapters[0]).toMatchObject({ plannedLessons: 8, units: [{ plannedLessons: 4 }, { plannedLessons: 4 }] })
    expect(after.data.outlineRevisions.slice(0, original.outlineRevisions.length)).toEqual(original.outlineRevisions)
    // R3 appends same-period snapshots; every pre-existing assignment stays byte-for-byte intact.
    expect(after.data.classOutlineAssignments.slice(0, original.classOutlineAssignments.length)).toEqual(original.classOutlineAssignments)
    expect(after.data.classOutlineAssignments.slice(original.classOutlineAssignments.length).map((a) => a.classId))
      .toEqual(original.classOutlineAssignments.map((a) => a.classId))
    expect(after.data.teachingSessions).toEqual(original.teachingSessions)
    expect(after.data.teachingTimeGroups).toEqual(original.teachingTimeGroups)
    expect(after.data.unitProgressStates).toEqual(original.unitProgressStates)
    expect(projectTeachingStatisticsV11(after.data, scope)).toEqual(stats)
    expect((await checkV11Evidence(store)).status).toBe('active')
    expect(backend.getItem(APP_DATA_V11_KEY)).toBe('formal-sentinel')
    expect(store.getItem(APP_DATA_V11_KEY)).toBe(after.expected.raw)
    await expect(host.saveOutline(before, { outlineId: original.courseOutlines[0].id, name: 'stale',
      expectedRaw: JSON.stringify(original.courseOutlines[0]), confirmed: true })).rejects.toThrow()
    expect((await host.read()).expected.raw).toBe(after.expected.raw)
  })
})
