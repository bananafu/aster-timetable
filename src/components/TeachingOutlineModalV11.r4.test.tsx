// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TeachingOutlineModalV11 } from './TeachingOutlineModalV11'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from '../data/v11PreviewFixture'
import { createTeachingHostV11, type V11HostSnapshot } from '../data/teachingHostV11'
import { teachingDraftKeyV11, saveTeachingDraftV11 } from '../data/teachingLocalV11'
import { fingerprintV7Raw } from '../data/activationV8'
import { teachingScopeV11, type TeachingOperationV11 } from '../teachingUIV11'
import { memoryStorage, stubTeachingLock } from '../test/teachingV10Fixture'
import { deferred, entries } from '../test/accountSpaceFixture'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); stubTeachingLock() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function setup(legacyDraft = false, gate?: Promise<void>) {
  const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store), snapshot = await host.read()
  const data = snapshot.data, outline = data.courseOutlines[0], revision = data.outlineRevisions[0]
  const scope = teachingScopeV11(data, data.activeProjectId!, 'preview-timetable-a', 'preview-class-a', 'preview-subject-a')!
  const draftId = JSON.stringify(['outline-planning', scope.classId, scope.subjectId])
  const draftKey = teachingDraftKeyV11(scope.projectId, scope.timetableId, draftId)
  if (legacyDraft) saveTeachingDraftV11(store, { version: 1, ...scope, draftId, mode: 'create',
    baseRevision: snapshot.expected.revision, baseDigest: await fingerprintV7Raw(snapshot.expected.raw),
    lessonSourceDigest: null, updatedAt: new Date().toISOString(), payload: { kind: 'outline-planning',
      selected: outline.id, name: outline.name, chapters: revision.chapters, pending: [], batch: '' } }, null)
  const draftRaw = store.getItem(draftKey), onClose = vi.fn(), onSaved = vi.fn()
  const write = vi.fn(async (base: V11HostSnapshot, operation: TeachingOperationV11) => { const receipt = await operation(host, base); await gate; return receipt })
  render(<TeachingOutlineModalV11 snapshot={snapshot} scope={scope} store={store} write={write} onClose={onClose} onSaved={onSaved} />)
  if (legacyDraft) fireEvent.click(await screen.findByRole('button', { name: '恢復規劃草稿' }))
  else fireEvent.click(screen.getByRole('button', { name: '未命名課程計畫' }))
  await waitFor(() => expect(screen.getByLabelText('計畫名稱').matches(':disabled')).toBe(false))
  return { host, store, backend, snapshot, outline, revision, draftKey, draftRaw, onClose, onSaved, write }
}
describe('R6-1C-R4 plan controls and hierarchy', () => {
  it('has a single footer save, protects unsaved close, and never rewrites or silently deletes an existing draft', async () => {
    const f = await setup(true), before = entries(f.store)
    expect(screen.queryByRole('button', { name: '保留規劃草稿' })).toBeNull()
    expect(screen.queryByRole('button', { name: '預覽儲存計畫' })).toBeNull()
    expect(screen.queryByRole('button', { name: '關閉' })).toBeNull()
    expect(document.querySelectorAll('.teaching-outline-actions .primary-button')).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('計畫名稱'), { target: { value: 'Unsaved plan' } })
    fireEvent.click(screen.getByRole('button', { name: '關閉對話框' }))
    expect(screen.queryByRole('button', { name: '保留草稿並離開' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '繼續編輯' }))
    expect((screen.getByLabelText('計畫名稱') as HTMLInputElement).value).toBe('Unsaved plan')
    expect(f.onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '關閉對話框' }))
    fireEvent.click(screen.getByRole('button', { name: '放棄變更' }))
    expect(f.onClose).toHaveBeenCalledTimes(1)
    expect(entries(f.store)).toEqual(before)
    expect(f.store.getItem(f.draftKey)).toBe(f.draftRaw)
    expect(f.write).not.toHaveBeenCalled()
  })
  it('waits for receipt, blocks duplicate writes and closing, then preserves the legacy draft after a successful save', async () => {
    const gate = deferred(), f = await setup(true, gate.promise)
    fireEvent.change(screen.getByLabelText('計畫名稱'), { target: { value: 'Saved plan' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存中…' }))
    fireEvent.click(screen.getByRole('button', { name: '關閉對話框' }))
    await waitFor(async () => expect((await f.host.read()).data.courseOutlines[0].name).toBe('Saved plan'))
    expect(f.onClose).not.toHaveBeenCalled(); expect(f.onSaved).not.toHaveBeenCalled(); expect(f.write).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: '確認計畫操作' })).toBeNull()
    gate.resolve()
    await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1))
    expect(f.onSaved).toHaveBeenCalledTimes(1)
    expect(f.store.getItem(f.draftKey)).toBe(f.draftRaw)
  })
  it('independently collapses units without navigating, losing inputs, changing selection or writing data', async () => {
    const f = await setup(), before = entries(f.store)
    fireEvent.click(screen.getByRole('button', { name: '新增單元' }))
    fireEvent.change(screen.getByLabelText('單元名稱'), { target: { value: 'Second unit' } })
    const firstName = f.revision.chapters[0].name
    const first = screen.getByRole('button', { name: '展開／收合單元 ' + firstName })
    const second = screen.getByRole('button', { name: '展開／收合單元 Second unit' })
    fireEvent.change(screen.getByLabelText('單元備註'), { target: { value: 'Keep editing' } })
    fireEvent.click(first); fireEvent.click(second)
    expect(first.getAttribute('aria-expanded')).toBe('false')
    expect(second.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: '編輯章節 ' + f.revision.chapters[0].units[0].name })).toBeNull()
    expect((screen.getByLabelText('單元備註') as HTMLTextAreaElement).value).toBe('Keep editing')
    expect(screen.getByRole('button', { name: '編輯單元 Second unit' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(first); fireEvent.click(second)
    expect(first.getAttribute('aria-expanded')).toBe('true'); expect(second.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: '編輯章節 ' + f.revision.chapters[0].units[0].name }))
    expect((screen.getByLabelText('章節名稱') as HTMLInputElement).value).toBe(f.revision.chapters[0].units[0].name)
    expect(entries(f.store)).toEqual(before); expect(f.write).not.toHaveBeenCalled()
  })
  it('blocks a partial save while unassigned chapters remain, retaining all editor input', async () => {
    const f = await setup()
    fireEvent.click(screen.getByRole('button', { name: '整理尚未分配章節' }))
    fireEvent.change(screen.getByLabelText('待整理章節（每行一個）'), { target: { value: 'Unassigned' } })
    fireEvent.click(screen.getByRole('button', { name: '加入待整理章節' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(screen.getByRole('alert').textContent).toContain('歸入單元')
    expect(screen.getByRole('checkbox', { name: 'Unassigned' })).toBeTruthy()
    expect(f.write).not.toHaveBeenCalled(); expect(f.onClose).not.toHaveBeenCalled()
    expect((await f.host.read()).expected).toEqual(f.snapshot.expected)
  })
})
