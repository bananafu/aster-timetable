// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TeachingOutlineModalV11 } from './TeachingOutlineModalV11'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from '../data/v11PreviewFixture'
import { createTeachingHostV11, type V11HostSnapshot } from '../data/teachingHostV11'
import type { TeachingOperationV11 } from '../teachingUIV11'
import { teachingScopeV11 } from '../teachingUIV11'
import { memoryStorage } from '../test/teachingV10Fixture'
import { deferred, entries, queuedSpaceLocks } from '../test/accountSpaceFixture'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function setup(linked = false, gate?: Promise<void>) {
  const backend = memoryStorage(), store = scopedV11PreviewStore(backend)
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store)
  if (!linked) {
    const base = await host.read(), source = base.data.courseOutlines[0]
    await host.createOutline(base, { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), projectId: source.projectId,
      timetableId: source.timetableId, subjectId: source.subjectId, name: 'Unused plan', chapters: [], at: new Date().toISOString() })
  }
  const snapshot = await host.read(), data = snapshot.data
  const scope = teachingScopeV11(data, data.activeProjectId!, 'preview-timetable-a', 'preview-class-a', 'preview-subject-a')!
  const write = vi.fn(async (base: V11HostSnapshot, operation: TeachingOperationV11) => { const receipt = await operation(host, base); await gate; return receipt })
  const onDeleted = vi.fn(), onClose = vi.fn()
  render(<TeachingOutlineModalV11 snapshot={snapshot} scope={scope} store={store} write={write} onDeleted={onDeleted} onClose={onClose} />)
  const name = linked ? '未命名課程計畫' : 'Unused plan'
  fireEvent.click(screen.getByRole('button', { name }))
  await waitFor(() => expect(screen.getByLabelText('計畫名稱').matches(':disabled')).toBe(false))
  return { backend, store, host, snapshot, write, onDeleted, onClose }
}
const prompt = () => within(screen.getByRole('dialog', { name: '刪除課程計畫？' }))
describe('course plan deletion UI', () => {
  it('shows delete only for an existing plan while retaining the single Save action and top close', async () => {
    await setup()
    expect(screen.getByRole('button', { name: '刪除此計畫' }).classList.contains('danger-outline')).toBe(true)
    expect(screen.getByRole('button', { name: '儲存' })).toBeTruthy()
    expect([...document.querySelectorAll('.teaching-outline-actions > button')].map((button) => button.textContent)).toEqual(['刪除此計畫', '儲存'])
    expect(screen.getByRole('button', { name: '關閉對話框' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '建立課程計畫' }))
    expect(screen.queryByRole('button', { name: '刪除此計畫' })).toBeNull()
    expect(screen.getByRole('button', { name: '儲存' })).toBeTruthy()
  })
  it('focuses Cancel by default; cancel and Escape preserve all bytes and unsaved edits', async () => {
    const f = await setup(), before = entries(f.store)
    fireEvent.change(screen.getByLabelText('計畫名稱'), { target: { value: 'Unsaved changes' } })
    fireEvent.click(screen.getByRole('button', { name: '刪除此計畫' }))
    await waitFor(() => expect(document.activeElement).toBe(prompt().getByRole('button', { name: '取消' })))
    expect(prompt().getByText('確定要刪除「Unused plan」嗎？')).toBeTruthy()
    expect(prompt().getByText('單元數量')).toBeTruthy()
    expect(prompt().getByText('章節數量')).toBeTruthy()
    expect(prompt().getByText(/刪除前將自動建立備份/)).toBeTruthy()
    expect(prompt().queryByText(/班級配置 0 筆|修復證據|binding|revision identity/)).toBeNull()
    fireEvent.click(prompt().getByRole('button', { name: '取消' }))
    expect((screen.getByLabelText('計畫名稱') as HTMLInputElement).value).toBe('Unsaved changes')
    fireEvent.click(screen.getByRole('button', { name: '刪除此計畫' }))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: '刪除課程計畫？' })).toBeNull()
    expect(entries(f.store)).toEqual(before); expect(f.write).not.toHaveBeenCalled()
  })
  it('waits for the actual receipt before updating the Sidebar, clears selection and blocks repeat clicks or closing', async () => {
    const gate = deferred(), f = await setup(false, gate.promise)
    fireEvent.click(screen.getByRole('button', { name: '刪除此計畫' }))
    fireEvent.click(prompt().getByRole('button', { name: '刪除計畫' }))
    fireEvent.click(prompt().getByRole('button', { name: '刪除中…' }))
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(async () => expect((await f.host.read()).data.courseOutlines.some((o) => o.name === 'Unused plan')).toBe(false))
    expect(screen.getByRole('button', { name: 'Unused plan' })).toBeTruthy()
    expect(f.onDeleted).not.toHaveBeenCalled(); expect(f.write).toHaveBeenCalledTimes(1)
    await act(async () => { gate.resolve() })
    await screen.findByText('已刪除此課程計畫。')
    expect(screen.queryByRole('button', { name: 'Unused plan' })).toBeNull()
    expect(screen.queryByLabelText('計畫名稱')).toBeNull()
    expect(f.onDeleted).toHaveBeenCalledTimes(1); expect(f.onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '未命名課程計畫' }))
    expect(screen.getByRole('button', { name: '儲存' })).toBeTruthy()
  })
  it('reflects actual class/history protection and never offers an executable cascade deletion', async () => {
    const f = await setup(true), before = entries(f.store)
    fireEvent.click(screen.getByRole('button', { name: '刪除此計畫' }))
    expect(prompt().getByRole('status').textContent).toContain('引用保護')
    expect(prompt().getByRole('status').textContent).toContain('班級配置（含歷史）')
    expect(prompt().queryByText(/修復證據|binding|revision identity|授課時間引用/)).toBeNull()
    expect(prompt().getByRole('button', { name: '刪除計畫' }).matches(':disabled')).toBe(true)
    fireEvent.click(prompt().getByRole('button', { name: '刪除計畫' }))
    expect(f.write).not.toHaveBeenCalled(); expect(entries(f.store)).toEqual(before)
  })
  it('keeps the original plan and editing values when the Host backup fails', async () => {
    const f = await setup(), original = f.backend.setItem.getMockImplementation()!
    fireEvent.change(screen.getByLabelText('計畫名稱'), { target: { value: 'Keep my input' } })
    f.backend.setItem.mockImplementation((key, value) => { if (key.includes('toki-v11-evidence:')) throw new Error('denied'); original(key, value) })
    fireEvent.click(screen.getByRole('button', { name: '刪除此計畫' }))
    fireEvent.click(prompt().getByRole('button', { name: '刪除計畫' }))
    await waitFor(() => expect(prompt().getByRole('alert')).toBeTruthy())
    expect((await f.host.read()).expected).toEqual(f.snapshot.expected)
    expect(f.onDeleted).not.toHaveBeenCalled()
    fireEvent.click(prompt().getByRole('button', { name: '取消' }))
    expect((screen.getByLabelText('計畫名稱') as HTMLInputElement).value).toBe('Keep my input')
    expect(screen.getByRole('button', { name: 'Unused plan' })).toBeTruthy()
  })
})
