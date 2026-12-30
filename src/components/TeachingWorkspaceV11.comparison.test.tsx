// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import { comparisonFixtureV11 } from '../test/comparisonFixtureV11'
import { projectTeachingStatisticsV11 } from '../data/teachingDomainV11'
import { entries } from '../test/accountSpaceFixture'
import type { TeachingOperationV11 } from '../teachingUIV11'
import type { V11Receipt } from '../data/storageV11'
import type { OutlineChapterV11 } from '../types/v11'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TeachingWorkspaceV11 } from './TeachingWorkspaceV11'
import { useAppDataV11 } from '../hooks/useAppDataV11'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { initializeV11PreviewFixture, scopedV11PreviewStore, type TeachingStoreV11 } from '../data/v11PreviewFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
type Driver = { current?: (operation: TeachingOperationV11) => Promise<V11Receipt> }
function Shell({ store, driver }: { store: TeachingStoreV11; driver?: Driver }) {
  const controller = useAppDataV11(store)
  useEffect(() => { if (driver) driver.current = controller.run }, [controller.run, driver])
  if (controller.state.status !== 'active') return null
  const snapshot = controller.state.snapshot
  return <TeachingWorkspaceV11 snapshot={snapshot} store={store} projectId={snapshot.data.activeProjectId!}
    timetableId="preview-timetable-a" refresh={controller.refresh} run={controller.run}>
    {({ workspace, overlays }) => <>{workspace}{overlays}</>}
  </TeachingWorkspaceV11>
}
it('does not revive removed chapters from immutable historical revisions in current comparison choices', async () => {
  const store = scopedV11PreviewStore(memoryStorage())
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store)
  let base = await host.read()
  let outline = base.data.courseOutlines[0], original = base.data.outlineRevisions[0].chapters[0]
  await host.saveLinkedOutline(base, { outlineId: outline.id, expectedRaw: JSON.stringify(outline), confirmed: true,
    revision: { outlineId: outline.id, revisionId: crypto.randomUUID(), expectedRevisionId: outline.currentRevisionId,
      chapters: [{ ...original, name: '第五章' }], at: new Date().toISOString(), confirmed: true } })
  base = await host.read(); outline = base.data.courseOutlines[0]; original = base.data.outlineRevisions.at(-1)!.chapters[0]
  await host.saveLinkedOutline(base, { outlineId: outline.id, expectedRaw: JSON.stringify(outline), confirmed: true,
    revision: { outlineId: outline.id, revisionId: crypto.randomUUID(), expectedRevisionId: outline.currentRevisionId,
      chapters: [{ ...original, id: crypto.randomUUID(), name: '第五單元', units: original.units.map((u) => ({ ...u, id: crypto.randomUUID() })) }],
      at: new Date().toISOString(), confirmed: true } })
  render(<Shell store={store} />)
  fireEvent.click(await screen.findByRole('button', { name: '依單元查閱' }))
  fireEvent.click(screen.getByLabelText('單元或章節'))
  expect(screen.queryByRole('treeitem', { name: '第五章' })).toBeNull()
  expect(screen.getByRole('treeitem', { name: '第五單元' })).toBeTruthy()
})

async function setup() {
  const store = scopedV11PreviewStore(memoryStorage())
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store), base = await host.read(), raw = JSON.stringify(comparisonFixtureV11())
  const prepared = await host.prepareImport(base, raw)
  await host.importJson(base, raw, prepared.identity)
  const source = await host.read(), scope = source.data.classOutlineAssignments[0]
  await host.createSession(source, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope, date: '2026-03-03',
    lesson: null, unitRefs: [{ assignmentId: scope.id, unitId: source.data.outlineRevisions[0].chapters[0].units[0].id }],
    content: 'Historical teaching', note: '', nextPlan: null, actualMinutes: 40, at: new Date().toISOString() })
  const driver: Driver = {}
  render(<Shell store={store} driver={driver} />)
  fireEvent.click(await screen.findByRole('button', { name: '依單元查閱' }))
  return { store, host, driver, scope }
}
async function publish(driver: Driver, transform: (chapters: OutlineChapterV11[]) => OutlineChapterV11[]) {
  await act(async () => { await driver.current!((host, base) => {
    const outline = base.data.courseOutlines[0], revision = base.data.outlineRevisions.find((r) => r.id === outline.currentRevisionId)!
    return host.saveLinkedOutline(base, { outlineId: outline.id, expectedRaw: JSON.stringify(outline), confirmed: true,
      revision: { outlineId: outline.id, expectedRevisionId: outline.currentRevisionId, revisionId: crypto.randomUUID(),
        chapters: transform(structuredClone(revision.chapters)), at: new Date().toISOString(), confirmed: true } })
  }) })
}
it('drops a selected deleted parent immediately after Host receipt, keeps historical actual time, and stays correct after reload', async () => {
  const f = await setup(), before = await f.host.read(), stats = projectTeachingStatisticsV11(before.data, f.scope)
  fireEvent.click(screen.getByRole('button', { name: '單元或章節' }))
  fireEvent.click(screen.getByRole('button', { name: '第五單元' }))
  await publish(f.driver, (chapters) => chapters.slice(1).map((c, order) => ({ ...c, order })))
  expect(screen.getByRole('button', { name: '單元或章節' }).textContent).toContain('全部授課章節')
  fireEvent.click(screen.getByRole('button', { name: '單元或章節' }))
  expect(screen.queryByRole('treeitem', { name: '第五單元' })).toBeNull()
  expect(screen.getByRole('treeitem', { name: '第六單元' })).toBeTruthy()
  const saved = await f.host.read()
  expect(saved.data.teachingSessions).toEqual(before.data.teachingSessions)
  expect(saved.data.teachingTimeGroups).toEqual(before.data.teachingTimeGroups)
  expect(saved.data.outlineRevisions[0]).toEqual(before.data.outlineRevisions[0])
  expect(projectTeachingStatisticsV11(saved.data, f.scope)).toEqual(stats)
  cleanup(); render(<Shell store={f.store} />)
  fireEvent.click(await screen.findByRole('button', { name: '依單元查閱' }))
  fireEvent.click(screen.getByRole('button', { name: '單元或章節' }))
  expect(screen.queryByRole('treeitem', { name: '第五單元' })).toBeNull()
  expect(screen.getByRole('treeitem', { name: '第六單元' })).toBeTruthy()
})
it('clears deleted child selection, reflects names and additions immediately and keeps same-name different IDs', async () => {
  const f = await setup()
  fireEvent.click(screen.getByRole('button', { name: '單元或章節' }))
  fireEvent.click(screen.getByRole('button', { name: '展開／收合 第五單元' }))
  fireEvent.click(screen.getByRole('treeitem', { name: '5-2' }))
  await publish(f.driver, (chapters) => chapters.map((c, i) => i ? c : { ...c, name: '重新命名的第五單元',
    units: [{ ...c.units[0], name: '重複名稱', order: 0 }, { ...c.units[2], order: 1 },
      { id: crypto.randomUUID(), name: '重複名稱', note: '', order: 2 }] }))
  expect(screen.getByRole('button', { name: '單元或章節' }).textContent).toContain('全部授課章節')
  fireEvent.click(screen.getByRole('button', { name: '單元或章節' }))
  fireEvent.click(screen.getByRole('button', { name: '展開／收合 重新命名的第五單元' }))
  expect(screen.queryByRole('treeitem', { name: '5-2' })).toBeNull()
  expect(screen.getAllByRole('treeitem', { name: '重複名稱' })).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '重新命名的第五單元' }))
  await publish(f.driver, (chapters) => chapters.map((c, i) => i ? c : { ...c, name: '再次改名' }))
  expect(screen.getByRole('button', { name: '單元或章節' }).textContent).toContain('再次改名')
})
it('has no duplicate heading, retains all four tabs and four labeled fields without a subject switch or canonical writes', async () => {
  const f = await setup(), before = entries(f.store)
  const area = screen.getByRole('region', { name: '跨班比較內容' })
  expect(within(area).queryByRole('heading', { name: '跨班比較' })).toBeNull()
  for (const name of ['依班級查閱', '依單元查閱', '跨班比較', '時間軸']) expect(screen.getByRole('button', { name })).toBeTruthy()
  expect(within(area).getByLabelText('查閱方向')).toBeTruthy()
  expect(within(area).getByLabelText('可比較的大綱')).toBeTruthy()
  expect(within(area).getByRole('button', { name: '單元或章節' })).toBeTruthy()
  expect(within(area).getByRole('group', { name: '科目' }).querySelector('.subject-color-badge')?.textContent).toBe('地球科學')
  expect(within(area).queryByRole('combobox', { name: '科目' })).toBeNull()
  fireEvent.change(within(area).getByLabelText('查閱方向'), { target: { value: 'class' } })
  expect(within(area).getByRole('button', { name: '單元或章節' }).matches(':disabled')).toBe(true)
  expect(screen.getAllByRole('checkbox')).toHaveLength(2)
  await waitFor(async () => expect((await f.host.read()).expected.raw).toBe(before.find(([key]) => key === 'aster-timetable-data-v11')![1]))
})
