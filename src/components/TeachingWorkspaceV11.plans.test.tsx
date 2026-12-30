// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TeachingWorkspaceV11 } from './TeachingWorkspaceV11'
import { useAppDataV11 } from '../hooks/useAppDataV11'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { activeOutlineAssignmentV11 } from '../data/outlineAssignmentsV11'
import { initializeV11PreviewFixture, scopedV11PreviewStore, type TeachingStoreV11 } from '../data/v11PreviewFixture'
import { establishAccountSpace, openAccountSpace } from '../data/accountSpacesV11'
import { saveTeachingDraftV11 } from '../data/teachingLocalV11'
import { fingerprintV7Raw } from '../data/activationV8'
import { APP_DATA_V11_KEY } from '../data/storageV11'
import { projectTeachingStatisticsV11 } from '../data/teachingDomainV11'
import { memoryStorage } from '../test/teachingV10Fixture'
import { deferred, entries, queuedSpaceLocks } from '../test/accountSpaceFixture'

const id = () => crypto.randomUUID(), at = '2026-12-28T03:00:00.000Z'
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
function Shell({ store, afterWrite }: { store: TeachingStoreV11; afterWrite?: Promise<void> }) {
  const controller = useAppDataV11(store)
  if (controller.state.status !== 'active') return <p>Loading fixture</p>
  const snapshot = controller.state.snapshot
  return <TeachingWorkspaceV11 snapshot={snapshot} store={store} projectId={snapshot.data.activeProjectId!}
    timetableId="preview-timetable-a" refresh={controller.refresh}
    run={(operation) => controller.run(async (host, base) => { const receipt = await operation(host, base); await afterWrite; return receipt })}>
    {({ workspace, overlays }) => <>{workspace}{overlays}</>}
  </TeachingWorkspaceV11>
}
async function setup(empty = false) {
  const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
  backend.setItem(APP_DATA_V11_KEY, 'formal-sentinel')
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store)
  if (empty) {
    const before = await host.read(), data = { ...before.data, courseOutlines: [], outlineRevisions: [], classOutlineAssignments: [],
      teachingSessions: [], teachingTimeGroups: [], unitProgressStates: [] }
    const raw = JSON.stringify(data), prepared = await host.prepareImport(before, raw)
    await host.importJson(before, raw, prepared.identity)
  }
  return { backend, store, host }
}
async function mount(store: TeachingStoreV11, afterWrite?: Promise<void>) {
  const result = render(<Shell store={store} afterWrite={afterWrite} />)
  await screen.findByLabelText('教學進度工作區')
  return result
}
const workspace = () => within(screen.getByLabelText('教學進度工作區'))
function card(classId: string, data: Awaited<ReturnType<ReturnType<typeof createTeachingHostV11>['read']>>['data']) {
  const name = data.classes.find((c) => c.id === classId)!.name
  const list = within(screen.getByLabelText('依科目選擇班級'))
  const button = list.getAllByRole('button').find((b) => b.querySelector('strong')?.textContent === name)!
  fireEvent.click(button)
}
async function openPlan() { fireEvent.click(workspace().getByRole('button', { name: '學期課程計畫' })); await screen.findByRole('dialog', { name: '學期課程計畫' }) }
function total(value: string) {
  const input = screen.getByRole('spinbutton', { name: '單元預計授課節數' })
  fireEvent.change(input, { target: { value } }); fireEvent.blur(input)
}
async function createInEditor() {
  await openPlan()
  fireEvent.click(screen.getByRole('button', { name: '建立課程計畫' }))
  await waitFor(() => expect(screen.getByLabelText('計畫名稱').matches(':disabled')).toBe(false))
  fireEvent.change(screen.getByLabelText('計畫名稱'), { target: { value: 'Shared UI plan' } })
  fireEvent.click(screen.getByRole('button', { name: '新增單元' }))
  fireEvent.change(screen.getByLabelText('單元名稱'), { target: { value: 'UI unit' } })
  total('6')
  fireEvent.click(screen.getByRole('button', { name: '批次新增章節' }))
  fireEvent.change(screen.getByLabelText('批次章節名稱（每行一個）'), { target: { value: 'One\nTwo\nThree' } })
  fireEvent.click(screen.getByRole('button', { name: '加入章節' }))
  fireEvent.click(screen.getByRole('button', { name: '儲存' }))
}
async function twoUnits(f: Awaited<ReturnType<typeof setup>>) {
  let base = await f.host.read()
  const outline = base.data.courseOutlines[0]
  const original = base.data.outlineRevisions[0].chapters[0]
  const added = { id: id(), name: 'Second unit', note: '', plannedLessons: 2, order: 1,
    units: [{ id: id(), name: 'Second chapter', note: '', plannedLessons: 2, order: 0 }] }
  await f.host.saveLinkedOutline(base, { outlineId: outline.id, name: 'Shared plan', expectedRaw: JSON.stringify(outline), confirmed: true,
    revision: { outlineId: outline.id, revisionId: id(), expectedRevisionId: outline.currentRevisionId, at, confirmed: true,
      chapters: [{ ...original, name: 'First unit' }, added] } })
  base = await f.host.read()
  const scope = base.data.classOutlineAssignments[0], assignment = activeOutlineAssignmentV11(base.data, scope, '2026-12-28')!
  await f.host.setUnitProgress(base, { id: id(), scope, assignmentId: assignment.id, unitId: added.units[0].id,
    status: 'in-progress', expectedStatus: null, at, confirmed: true })
  base = await f.host.read()
  await f.host.createSession(base, { id: id(), groupId: id(), scope, date: '2026-03-03', at,
    lesson: null, unitRefs: [{ assignmentId: assignment.id, unitId: added.units[0].id }], content: 'Only class A history', note: '', nextPlan: null,
    actualMinutes: 40 })
  return { scope, added }
}

describe('R6-1C-R3 real Host plan/workspace integration', () => {
  it('saves directly, keeps the modal open until receipt delivery, then links and updates the current class', async () => {
    const f = await setup(true), gate = deferred()
    await mount(f.store, gate.promise)
    await createInEditor()
    expect(screen.queryByRole('dialog', { name: '確認計畫操作' })).toBeNull()
    expect(screen.getByRole('button', { name: '儲存中…' }).matches(':disabled')).toBe(true)
    await waitFor(async () => expect((await f.host.read()).data.courseOutlines).toHaveLength(1))
    expect(workspace().queryByRole('button', { name: /UI unit.*預計/ })).toBeNull()
    await act(async () => { gate.resolve() })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '學期課程計畫' })).toBeNull())
    expect(workspace().getByRole('status').textContent).toBe('已儲存至此裝置。')
    expect(workspace().getByRole('button', { name: /UI unit.*預計 6 節/ })).toBeTruthy()
    expect(workspace().queryByRole('heading', { name: '尚未建立課程大綱' })).toBeNull()
    expect(workspace().getByText('One')).toBeTruthy()
    const saved = await f.host.read(), data = saved.data
    expect(data.classOutlineAssignments).toHaveLength(1)
    expect(data.classOutlineAssignments[0].classId).toBe('preview-class-a')
    card('preview-class-b', data)
    expect(workspace().getByRole('heading', { name: '尚未建立課程大綱' })).toBeTruthy()
    expect(f.backend.getItem(APP_DATA_V11_KEY)).toBe('formal-sentinel')
  })
  it('creates and associates a replacement plan for the current class without changing another class sharing the old plan', async () => {
    const f = await setup(), before = await f.host.read()
    await mount(f.store); await createInEditor()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '學期課程計畫' })).toBeNull())
    expect(workspace().getByRole('button', { name: /UI unit.*預計 6 節/ })).toBeTruthy()
    const saved = await f.host.read(), other = activeOutlineAssignmentV11(saved.data, before.data.classOutlineAssignments[1], '2026-12-28')!
    expect(other).toEqual(before.data.classOutlineAssignments[1])
    expect(saved.data.courseOutlines[0]).toEqual(before.data.courseOutlines[0])
    expect(saved.data.classOutlineAssignments[0].outlineId).toBe(before.data.courseOutlines[0].id)
    expect(saved.data.classOutlineAssignments[0].revisionId).toBe(before.data.classOutlineAssignments[0].revisionId)
  })
  it('shows a newly linked semester plan even before that semester begins, without creating actual teaching history', async () => {
    vi.setSystemTime(new Date('2026-02-01T04:00:00.000Z'))
    const f = await setup(true)
    await mount(f.store); await createInEditor()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '學期課程計畫' })).toBeNull())
    expect(workspace().getByRole('button', { name: /UI unit.*預計 6 節/ })).toBeTruthy()
    expect((await f.host.read()).data.teachingSessions).toEqual([])
  })
  it('selects an existing plan by ID, applies it without cloning, and immediately exposes its chapters to new records', async () => {
    const f = await setup(true), before = await f.host.read(), scope = { projectId: before.data.activeProjectId!, timetableId: 'preview-timetable-a', subjectId: 'preview-subject-a' }
    for (let index = 0; index < 2; index++) {
      await f.host.createOutline(await f.host.read(), { ...scope, id: id(), revisionId: id(), name: 'Same name', at,
        chapters: [{ id: id(), name: `Existing unit ${index}`, note: '', order: 0, plannedLessons: 2,
          units: [{ id: id(), name: `Existing chapter ${index}`, note: '', order: 0, plannedLessons: 2 }] }] })
    }
    const source = await f.host.read(), chosen = source.data.courseOutlines[1]
    await mount(f.store); await openPlan()
    fireEvent.click(screen.getAllByRole('button', { name: 'Same name' })[1])
    await waitFor(() => expect(screen.getByRole('button', { name: '預覽班級配置' }).matches(':disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: '預覽班級配置' }))
    fireEvent.click(screen.getByRole('button', { name: '確認執行' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '學期課程計畫' })).toBeNull())
    expect(workspace().getByRole('button', { name: /Existing unit 1.*預計 2 節/ })).toBeTruthy()
    const saved = await f.host.read()
    expect(saved.data.courseOutlines).toEqual(source.data.courseOutlines)
    expect(saved.data.classOutlineAssignments[0].outlineId).toBe(chosen.id)
    fireEvent.click(workspace().getByRole('button', { name: '新增教學紀錄' }))
    const record = await screen.findByRole('dialog', { name: '新增教學紀錄' })
    fireEvent.click(within(record).getByRole('checkbox', { name: 'Existing unit 1' }))
    expect(within(record).getByRole('checkbox', { name: 'Existing unit 1／Existing chapter 1' })).toBeTruthy()
    expect(within(record).queryByRole('checkbox', { name: 'Existing unit 0' })).toBeNull()
    fireEvent.click(within(record).getByRole('checkbox', { name: 'Existing unit 1／Existing chapter 1' }))
    await waitFor(() => expect(within(record).getByRole('button', { name: '預覽儲存' }).matches(':disabled')).toBe(false))
    fireEvent.click(within(record).getByRole('button', { name: '預覽儲存' }))
    fireEvent.click(await screen.findByRole('button', { name: '確認儲存' }))
    await waitFor(async () => expect((await f.host.read()).data.teachingSessions).toHaveLength(1))
    const recorded = (await f.host.read()).data
    expect(recorded.teachingSessions[0].unitRefs).toEqual([{ assignmentId: recorded.classOutlineAssignments[0].id,
      unitId: recorded.outlineRevisions.find((r) => r.id === chosen.currentRevisionId)!.chapters[0].units[0].id }])

  })
  it('opens ongoing units first, supports independent multiple expansion, and never persists a collapse', async () => {
    const f = await setup(), { scope } = await twoUnits(f)
    await mount(f.store)
    const first = workspace().getByRole('button', { name: /First unit.*預計/ }), second = workspace().getByRole('button', { name: /Second unit.*預計/ })
    expect(first.getAttribute('aria-expanded')).toBe('false')
    expect(second.getAttribute('aria-expanded')).toBe('true')
    const before = entries(f.store), raw = (await f.host.read()).expected.raw
    f.backend.setItem.mockClear()
    fireEvent.click(first)
    expect(first.getAttribute('aria-expanded')).toBe('true'); expect(second.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(second)
    expect(first.getAttribute('aria-expanded')).toBe('true'); expect(second.getAttribute('aria-expanded')).toBe('false')
    expect(within(document.getElementById(second.getAttribute('aria-controls')!)!).queryByText('Second chapter')).toBeNull()
    expect(second.textContent).toContain(`實際 ${projectTeachingStatisticsV11((await f.host.read()).data, scope).lessons.display} 節`)
    expect(entries(f.store)).toEqual(before); expect(f.backend.setItem).not.toHaveBeenCalled()
    expect((await f.host.read()).expected.raw).toBe(raw)
    expect((await f.host.read()).data.unitProgressStates.find((s) => s.classId === scope.classId)?.status).toBe('in-progress')
  })
  it('updates every linked class after editing a shared plan while retaining separate status and actual history', async () => {
    const f = await setup(), { scope } = await twoUnits(f), before = await f.host.read()
    const stats = projectTeachingStatisticsV11(before.data, scope)
    await mount(f.store); await openPlan()
    fireEvent.click(screen.getByRole('button', { name: 'Shared plan' }))
    fireEvent.click(screen.getByRole('button', { name: '編輯單元 First unit' }))
    await waitFor(() => expect(screen.getByRole('spinbutton').matches(':disabled')).toBe(false))
    total('8'); fireEvent.click(screen.getByRole('button', { name: '確認分配' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '學期課程計畫' })).toBeNull())
    expect(workspace().getByRole('button', { name: /First unit.*預計 8 節/ })).toBeTruthy()
    expect((workspace().getByRole('combobox', { name: '章節狀態' }) as HTMLSelectElement).value).toBe('in-progress')
    const saved = await f.host.read()
    expect(saved.data.teachingSessions).toEqual(before.data.teachingSessions)
    expect(saved.data.teachingTimeGroups).toEqual(before.data.teachingTimeGroups)
    expect(saved.data.unitProgressStates).toEqual(before.data.unitProgressStates)
    expect(projectTeachingStatisticsV11(saved.data, scope)).toEqual(stats)
    card('preview-class-b', saved.data)
    expect(workspace().getByRole('button', { name: /First unit.*預計 8 節/ })).toBeTruthy()
    expect(workspace().getByRole('button', { name: /Second unit.*實際 0.00 節/ })).toBeTruthy()
    expect(workspace().queryByText('Only class A history')).toBeNull()
    expect(workspace().getByRole('button', { name: /First unit.*預計/ }).getAttribute('aria-expanded')).toBe('true')
    cleanup(); await mount(f.store)
    expect(workspace().getByRole('button', { name: /First unit.*預計 8 節/ })).toBeTruthy()
  })
  it('keeps a stale planning draft from overwriting the saved linked revision after remount', async () => {
    const f = await setup(); await twoUnits(f)
    const legacy = await f.host.read(), scope = legacy.data.classOutlineAssignments[0]
    const chapters = structuredClone(legacy.data.outlineRevisions.find((r) => r.id === legacy.data.courseOutlines[0].currentRevisionId)!.chapters)
    chapters[0].name = 'Stale draft unit'
    saveTeachingDraftV11(f.store, { version: 1, ...scope, draftId: JSON.stringify(['outline-planning', scope.classId, scope.subjectId]),
      mode: 'create', baseRevision: legacy.expected.revision, baseDigest: await fingerprintV7Raw(legacy.expected.raw), lessonSourceDigest: null,
      updatedAt: at, payload: { kind: 'outline-planning', selected: legacy.data.courseOutlines[0].id, name: 'Shared plan', chapters, pending: [], batch: '' } }, null)
    const base = await f.host.read(), outline = base.data.courseOutlines[0], revision = base.data.outlineRevisions.find((r) => r.id === outline.currentRevisionId)!
    await f.host.saveLinkedOutline(base, { outlineId: outline.id, expectedRaw: JSON.stringify(outline), confirmed: true,
      revision: { outlineId: outline.id, expectedRevisionId: outline.currentRevisionId, revisionId: id(), at, confirmed: true,
        chapters: revision.chapters.map((c, index) => index ? c : { ...c, name: 'Saved latest unit' }) } })
    const saved = await f.host.read()
    await mount(f.store)
    expect(workspace().getByRole('button', { name: /Saved latest unit.*預計/ })).toBeTruthy()
    await openPlan()
    const restore = await screen.findByRole('button', { name: '恢復規劃草稿' })
    expect(restore.matches(':disabled')).toBe(true)
    expect((await f.host.read()).expected).toEqual(saved.expected)
    expect([...f.backend.values.values()].some((raw) => raw.includes('Stale draft unit'))).toBe(true)
  })
  it('retains plan associations through an account lease close/reopen and leaves another account unchanged', async () => {
    const f = await setup(); await twoUnits(f)
    const owner = { projectId: 'firebase-dev', uid: 'account-a' }, otherOwner = { ...owner, uid: 'account-b' }
    const one = await establishAccountSpace(f.backend, owner, 'copy', () => true)
    const two = await establishAccountSpace(f.backend, otherOwner, 'copy', () => true)
    const otherBefore = entries(two.store), sourceBefore = entries(f.store)
    await mount(one.store)
    const accountData = (await createTeachingHostV11(one.store).read()).data
    const actual = projectTeachingStatisticsV11(accountData, accountData.classOutlineAssignments[0]).lessons.display
    expect(workspace().getByRole('button', { name: new RegExp(`Second unit.*實際 ${actual} 節`) })).toBeTruthy()
    cleanup(); one.close()
    const reopened = await openAccountSpace(f.backend, owner, () => true)
    await mount(reopened.store)
    expect(workspace().getByRole('button', { name: /First unit.*預計/ })).toBeTruthy()
    const restored = await createTeachingHostV11(reopened.store).read()
    expect(restored.data.classOutlineAssignments).toHaveLength(4)
    expect(entries(two.store)).toEqual(otherBefore); expect(entries(f.store)).toEqual(sourceBefore)
    expect(f.backend.getItem(APP_DATA_V11_KEY)).toBe('formal-sentinel')
    cleanup(); reopened.close(); two.close()
  })
})
