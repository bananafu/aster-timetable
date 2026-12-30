// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TimetableInfoDialog } from './TimetableControls'
import { TeachingWorkspaceV11 } from './TeachingWorkspaceV11'
import { useAppDataV11 } from '../hooks/useAppDataV11'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { prepareTimetableDeletionV11 } from '../data/timetableDeletionV11'
import { prepareClassMigrationV12 } from '../data/classMigrationV12'
import { initializeV12UpgradePreview, v12UpgradePreviewStore } from '../data/v12UpgradePreview'
import { createV12Store } from '../data/v12Store'
import { timetableDeletionFixtureV11 } from '../test/timetableDeletionFixtureV11'
import { memoryStorage } from '../test/teachingV10Fixture'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
const content = '上一堂教學紀錄內容，應完整呈現而不截斷。'.repeat(8), nextPlan = '下一堂預計進度與補充說明。'.repeat(7)
async function fixture(empty = false) {
  const backend = memoryStorage(); await initializeV12UpgradePreview(backend, true)
  const store = createV12Store(v12UpgradePreviewStore(backend, true)), host = createTeachingHostV11(store)
  let data = timetableDeletionFixtureV11()
  data = empty ? { ...data, courseOutlines: [], outlineRevisions: [], classOutlineAssignments: [], unitProgressStates: [], teachingSessions: [], teachingTimeGroups: [] }
    : { ...data, teachingSessions: data.teachingSessions.map((s) => s.timetableId === 'preview-timetable-a' ? { ...s, content, nextPlan } : s) }
  const raw = JSON.stringify(data), converted = await prepareClassMigrationV12({ data, expected: { raw, metadataRaw: '', revision: 0 } }, { 'preview-class-empty': ['preview-timetable-a'] })
  const base = await host.read(), prepared = await host.prepareImport(base, converted.candidateRaw)
  await host.importJson(base, converted.candidateRaw, prepared.identity)
  return { store, host, snapshot: await host.read() }
}
function Shell({ store, date = '2026-03-16', progress = () => undefined }: { store: TeachingStoreV11; date?: string; progress?: () => void }) {
  const adapter = useAppDataV11(store)
  if (adapter.state.status !== 'active') return <p>Loading fixture</p>
  const snapshot = adapter.state.snapshot
  return <TeachingWorkspaceV11 snapshot={snapshot} store={store} projectId={snapshot.data.activeProjectId!} timetableId="preview-timetable-a" run={adapter.run} refresh={adapter.refresh}>
    {({ workspace, overlays, lessonInfo }) => <>{workspace}<div aria-label="課程教學資訊">{lessonInfo('preview-lesson-moved', date, progress)}</div>{overlays}</>}
  </TeachingWorkspaceV11>
}
describe('R6-1F-R1 V12 information layout without data mutations', () => {
  it('shows every actual deletion count and warning while retaining cancel, Escape and danger confirmation callbacks', async () => {
    const f = await fixture(), data = f.snapshot.data, onDelete = vi.fn(), target = data.timetables.find((t) => t.id === 'preview-timetable-a')!
    const impact = prepareTimetableDeletionV11(data, data.activeProjectId!, target.id).preview
    render(<TimetableInfoDialog timetable={target} defaultDate="2026-03-09" error="" submitting={false} deleteImpact={{ lessons: 0, overrides: 0, oneOffLessons: 0, owned: impact }} onEdit={() => undefined} onCopy={() => undefined} onDelete={onDelete} onClose={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: '刪除課表' }))
    const dialog = within(screen.getByRole('dialog', { name: '刪除課表' }))
    await waitFor(() => expect(dialog.getByRole('button', { name: '取消' })).toBe(document.activeElement))
    for (const row of impact.counts.filter((row) => row.count > 0)) expect(dialog.getByText(row.label + '：').nextElementSibling?.textContent).toBe(`${row.count} 筆`)
    expect(dialog.getByText('班級：').nextElementSibling?.textContent).toBe(`${impact.deletedClasses} 筆刪除`)
    expect(dialog.getByText('將先建立完整保護備份；此操作無法直接復原。')).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: '取消' })); expect(onDelete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '刪除課表' })); fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: '刪除課表' })).toBeNull(); expect(onDelete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '刪除課表' })); fireEvent.click(within(screen.getByRole('dialog', { name: '刪除課表' })).getByRole('button', { name: '確認刪除課表' }))
    expect(onDelete).toHaveBeenCalledTimes(1); expect((await f.host.read()).expected).toEqual(f.snapshot.expected)
  })
  it('separates the full lesson information into three rows and preserves both existing actions', async () => {
    const f = await fixture(), progress = vi.fn()
    render(<Shell store={f.store} progress={progress} />)
    const info = await screen.findByLabelText('課程教學資訊'), details = info.querySelector('details')!
    expect(details.open).toBe(true)
    expect([...details.querySelectorAll('dt')].map((n) => n.textContent)).toEqual(['進行中章節', '上次教學紀錄', '下次預計進度'])
    expect(within(info).getByText('上次教學紀錄').nextElementSibling?.textContent).toBe(content)
    expect(within(info).getByText('下次預計進度').nextElementSibling?.textContent).toBe(nextPlan)
    expect(within(info).getByRole('button', { name: '本堂教學紀錄' }).classList.contains('secondary-button')).toBe(true)
    fireEvent.click(within(info).getByRole('button', { name: '本堂教學紀錄' }))
    const dialog = await screen.findByRole('dialog', { name: '本堂教學紀錄' })
    fireEvent.click(within(dialog).getByRole('button', { name: '關閉對話框' }))
    fireEvent.click(within(info).getByRole('button', { name: '查看班級教學進度' })); expect(progress).toHaveBeenCalledTimes(1)
    expect((await f.host.read()).expected).toEqual(f.snapshot.expected)
  })
  it('keeps the existing unavailable-occurrence condition on the lesson record entry', async () => {
    const f = await fixture(); render(<Shell store={f.store} date="2028-01-01" />)
    const info = await screen.findByLabelText('課程教學資訊')
    expect((within(info).getByRole('button', { name: '本堂教學紀錄' }) as HTMLButtonElement).disabled).toBe(true)
    expect((within(info).getByRole('button', { name: '查看班級教學進度' }) as HTMLButtonElement).disabled).toBe(false)
  })
  it('shows the existing three summary values and separate empty sections without changing the stored document', async () => {
    const f = await fixture(true); render(<Shell store={f.store} />)
    const workspace = within(await screen.findByRole('region', { name: '教學進度工作區' }))
    const summary = workspace.getByLabelText('教學摘要')
    expect([...summary.querySelectorAll('dt')].map((n) => n.textContent)).toEqual(['進行中章節', '實際授課', '未分配時間'])
    expect([...summary.querySelectorAll('dd')].map((n) => n.textContent)).toEqual(['尚無', '0.00 節', '0 分鐘'])
    expect(workspace.getByRole('heading', { name: '尚未建立課程大綱' })).toBeTruthy()
    expect(workspace.getByText('仍可新增自由文字教學紀錄。')).toBeTruthy()
    expect(workspace.getByRole('region', { name: '最近教學紀錄' }).textContent).toContain('尚無教學紀錄')
    expect(workspace.getByLabelText('下次預計進度').textContent).toContain('尚未填寫')
    expect((await f.host.read()).expected).toEqual(f.snapshot.expected)
  })
  it('retains existing outlines, chapters, session content, next plans and original statistics for populated classes', async () => {
    const f = await fixture(); render(<Shell store={f.store} />)
    const workspace = within(await screen.findByRole('region', { name: '教學進度工作區' }))
    expect(workspace.queryByRole('heading', { name: '尚未建立課程大綱' })).toBeNull()
    expect(workspace.getByLabelText('教學摘要').textContent).toContain('閱讀理解')
    expect(within(workspace.getByRole('region', { name: '最近教學紀錄' })).getByText(content)).toBeTruthy()
    expect(workspace.getByLabelText('下次預計進度').textContent).toContain(nextPlan)
    expect((await f.host.read()).expected).toEqual(f.snapshot.expected)
  })
})
