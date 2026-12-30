// @vitest-environment jsdom
import * as persistence from '../data/storageV11'
import { webcrypto } from 'node:crypto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { V11TeachingPreview } from '../V11TeachingPreview'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from '../data/v11PreviewFixture'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { timetableDeletionFixtureV11 } from '../test/timetableDeletionFixtureV11'
import { deferred, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { APP_DATA_V11_KEY } from '../data/storageV11'
import { updateTeacherTimetableV9 } from '../data/teacherSubjectsV9'

beforeEach(() => { localStorage.clear(); vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks(); window.history.replaceState(null, '', '/') })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })
async function setup(protectedLegacy = false) {
  const store = scopedV11PreviewStore(localStorage)
  await initializeV11PreviewFixture(store)
  const host = createTeachingHostV11(store), base = await host.read(), fixture = timetableDeletionFixtureV11()
  if (protectedLegacy) fixture.overrides.push({ id: 'r6-1d-unassigned-change', projectId: null, timetableId: null,
    teachingUnitId: null, date: '2026-03-03', periodId: 1, action: 'cancel', originalLessonId: 'preview-lesson-moved' })
  const raw = JSON.stringify(fixture)
  const prepared = await host.prepareImport(base, raw); await host.importJson(base, raw, prepared.identity)
  render(<V11TeachingPreview />)
  await screen.findByRole('button', { name: '編輯課表資訊' })
  fireEvent.click(screen.getByRole('button', { name: '編輯課表資訊' }))
  const info = screen.getByRole('dialog', { name: '編輯課表資訊' })
  const open = () => fireEvent.click(within(info).getByRole('button', { name: '刪除課表' }))
  return { store, host, info, open }
}
const confirmation = () => within(screen.getByRole('dialog', { name: '刪除課表' }))

describe('R6-1D real V11 management and delete Dialog', () => {
  it('previews actual dependencies in an independent Dialog, defaults to Cancel, and preserves unsaved fields on cancel/Escape', async () => {
    const f = await setup(), native = vi.spyOn(window, 'confirm'), before = f.store.getItem(APP_DATA_V11_KEY)
    fireEvent.change(within(f.info).getByLabelText('課表名稱'), { target: { value: '尚未儲存' } })
    f.open()
    await waitFor(() => expect(document.activeElement).toBe(confirmation().getByRole('button', { name: '取消' })))
    expect(confirmation().getByText('教學紀錄：').nextElementSibling?.textContent).toBe('1 筆')
    expect(confirmation().getByText(/共用班級保留/)).toBeTruthy()
    expect(native).not.toHaveBeenCalled()
    fireEvent.click(confirmation().getByRole('button', { name: '取消' }))
    expect((within(f.info).getByLabelText('課表名稱') as HTMLInputElement).value).toBe('尚未儲存')
    f.open(); fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: '刪除課表' })).toBeNull()
    expect(f.store.getItem(APP_DATA_V11_KEY)).toBe(before)
  })
  it('removes the owned bundle through one receipt, closes both dialogs, reconciles selection and updates the menu', async () => {
    const f = await setup(), before = await f.host.read()
    f.open(); fireEvent.click(confirmation().getByRole('button', { name: '確認刪除課表' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '編輯課表資訊' })).toBeNull())
    const after = await f.host.read()
    expect(after.expected.revision).toBe(before.expected.revision + 1)
    expect(after.data.teachingSessions).toEqual(before.data.teachingSessions.filter((s) => s.timetableId === 'preview-timetable-b'))
    expect(screen.getByText('已刪除並儲存課表。')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '切換課表' }))
    const menu = screen.getByRole('menu', { name: '教師課表' })
    expect(within(menu).queryByRole('menuitemradio', { name: /林老師/ })).toBeNull()
    expect(within(menu).getByRole('menuitemradio', { name: /陳老師/ }).getAttribute('aria-checked')).toBe('true')
  })
  it('keeps the Dialog and old menu until verified receipt delivery, and blocks repeat/close while pending', async () => {
    const f = await setup(), before = await f.host.read(), gate = deferred(), original = persistence.persistAppDataV11
    const persist = vi.spyOn(persistence, 'persistAppDataV11').mockImplementation(async (...args) => {
      const receipt = await original(...args); await gate.promise; return receipt
    })
    f.open(); fireEvent.click(confirmation().getByRole('button', { name: '確認刪除課表' }))
    await waitFor(() => expect(JSON.parse(f.store.getItem(APP_DATA_V11_KEY)!).timetables.some((t: { id: string }) => t.id === 'preview-timetable-a')).toBe(false))
    expect(screen.getByRole('dialog', { name: '刪除課表' })).toBeTruthy()
    expect(screen.queryByText('已刪除並儲存課表。')).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(confirmation().getByRole('button', { name: '正在刪除…' }))
    expect(persist).toHaveBeenCalledTimes(1)
    await act(async () => { gate.resolve() })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '編輯課表資訊' })).toBeNull())
    expect((await f.host.read()).expected.revision).toBe(before.expected.revision + 1)
  })
  it('retains the original timetable and edit values on backup rejection and shows only a Chinese failure', async () => {
    const f = await setup(), before = f.store.getItem(APP_DATA_V11_KEY), original = Storage.prototype.setItem
    fireEvent.change(within(f.info).getByLabelText('課表名稱'), { target: { value: '保留我的編輯' } })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.includes('toki-v11-evidence:')) throw new Error('quota-denied')
      original.call(this, key, value)
    })
    f.open(); fireEvent.click(confirmation().getByRole('button', { name: '確認刪除課表' }))
    await waitFor(() => expect(confirmation().getByRole('alert').textContent).toContain('課表刪除尚未確認'))
    expect(f.store.getItem(APP_DATA_V11_KEY)).toBe(before)
    expect(screen.queryByText('已刪除並儲存課表。')).toBeNull()
    fireEvent.click(confirmation().getByRole('button', { name: '取消' }))
    expect((within(f.info).getByLabelText('課表名稱') as HTMLInputElement).value).toBe('保留我的編輯')
  })
  it('shows the actual unassigned historical reference and disables deletion without offering cascade promises', async () => {
    const f = await setup(true), before = f.store.getItem(APP_DATA_V11_KEY)
    f.open()
    expect(confirmation().getByRole('alert').textContent).toContain('1 筆非本課表專屬')
    expect(confirmation().getByRole('button', { name: '確認刪除課表' }).matches(':disabled')).toBe(true)
    fireEvent.click(confirmation().getByRole('button', { name: '確認刪除課表' }))
    expect(f.store.getItem(APP_DATA_V11_KEY)).toBe(before)
  })
  it('refuses a stale confirmation after an actual external receipt and preserves the newer document', async () => {
    const f = await setup(); f.open()
    await act(async () => {
      const base = await f.host.read()
      await f.host.manage(base, (d) => updateTeacherTimetableV9(d, base.data.activeProjectId!, 'preview-timetable-a', { name: '另一分頁的新名稱', teacherName: '林老師' }))
      window.dispatchEvent(new StorageEvent('storage', { key: 'toki-disposable-v11-preview:' + APP_DATA_V11_KEY }))
    })
    const newer = f.store.getItem(APP_DATA_V11_KEY)
    fireEvent.click(confirmation().getByRole('button', { name: '確認刪除課表' }))
    await waitFor(() => expect(confirmation().getByRole('alert').textContent).toContain('重新開啟視窗'))
    expect(f.store.getItem(APP_DATA_V11_KEY)).toBe(newer)
    expect(screen.queryByText('已刪除並儲存課表。')).toBeNull()
  })
})
