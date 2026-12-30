// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { TeachingOutlineModalV11 } from './TeachingOutlineModalV11'
import { subjectPlansFixtureV13 } from '../test/subjectPlansFixtureV13'
import { GEO, UNUSED } from '../test/subjectPlansFixtureV12'
import { memoryStorage } from '../test/teachingV10Fixture'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'
import { initializeV13Space } from '../data/activationV13'
import { createV13Store } from '../data/v13Store'
import { createTeachingHostV11, type V11HostSnapshot } from '../data/teachingHostV11'
import { teachingScopeV11, type TeachingOperationV11 } from '../teachingUIV11'
import { outlineSubjectIdV13 } from '../data/subjectBindingsV13'
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function setup(archived = false, fail = false) {
 const source = memoryStorage(), data = await subjectPlansFixtureV13()
 await initializeV13Space(source, true, { data, localEntries: [] })
 const store = createV13Store(source), host = createTeachingHostV11(store)
 let snapshot = await host.read()
 if (archived) {
  const s = data.subjects.find((s) => s.id === UNUSED)!
  await host.archiveSubject(snapshot, { projectId: s.projectId, timetableId: s.timetableId, subjectId: s.id, date: '2026-03-17', at: '2026-03-17T04:00:00.000Z',
   expectedRaw: snapshot.expected.raw, confirmed: true, bindingIds: Object.fromEntries(data.courseOutlines.filter((o) => o.subjectId === s.id).map((o) => [o.id, crypto.randomUUID()])) })
  snapshot = await host.read()
 }
 const c = data.classes.find((c) => c.name === '803')!, scope = teachingScopeV11(data, c.projectId, c.timetableId!, c.id, GEO)!
 const onClose = vi.fn(), write = vi.fn(async (base: V11HostSnapshot, operation: TeachingOperationV11) => { if (fail) throw new Error('backup-required'); return operation(host, base) })
 render(<TeachingOutlineModalV11 snapshot={snapshot} scope={scope} store={store} write={write} onClose={onClose} />)
 fireEvent.click(screen.getByRole('button', { name: archived ? '保留計畫甲' : '待修正計畫' }))
 await waitFor(() => expect(screen.getByLabelText('計畫名稱').matches(':disabled')).toBe(false))
 return { host, snapshot, onClose, write }
}
describe('V13 existing plan Modal integration', () => {
 it('shows exact history/class impact and cancels without a Host write', async () => {
  const f = await setup()
  fireEvent.change(screen.getByLabelText('課程計畫科目'), { target: { value: GEO } })
  fireEvent.click(screen.getByRole('button', { name: '儲存' }))
  const dialog = screen.getByRole('dialog', { name: '確認變更科目' })
  expect(dialog.textContent).toContain('地球科學 → 地理'); expect(dialog.textContent).toContain('803')
  expect(dialog.textContent).toContain('歷史科目、配置、分鐘與版本均不改寫')
  fireEvent.click(within(dialog).getByRole('button', { name: '取消' }))
  expect(f.write).not.toHaveBeenCalled(); expect((await f.host.read()).expected).toEqual(f.snapshot.expected)
  expect((screen.getByLabelText('課程計畫科目') as HTMLSelectElement).value).toBe(GEO)
 })
 it('relinks only after confirmation and closes only after the actual receipt', async () => {
  const f = await setup()
  fireEvent.change(screen.getByLabelText('課程計畫科目'), { target: { value: GEO } }); fireEvent.click(screen.getByRole('button', { name: '儲存' }))
  fireEvent.click(within(screen.getByRole('dialog', { name: '確認變更科目' })).getByRole('button', { name: '確認變更科目' }))
  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1))
  const next = await f.host.read(), plan = next.data.courseOutlines.find((o) => o.name === '待修正計畫')!
  expect(outlineSubjectIdV13(next.data, plan)).toBe(GEO); expect(next.data.teachingSessions).toEqual(f.snapshot.data.teachingSessions)
 })
 it('retains the Subject selection and editor content when backup fails', async () => {
  const f = await setup(false, true)
  fireEvent.change(screen.getByLabelText('課程計畫科目'), { target: { value: GEO } }); fireEvent.click(screen.getByRole('button', { name: '儲存' }))
  fireEvent.click(within(screen.getByRole('dialog', { name: '確認變更科目' })).getByRole('button', { name: '確認變更科目' }))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('備份失敗'))
  expect(f.onClose).not.toHaveBeenCalled(); expect((await f.host.read()).expected).toEqual(f.snapshot.expected)
 })
 it('keeps an archived plan editable in the existing Subject grouping without selecting a new Subject', async () => {
  const f = await setup(true)
  expect((screen.getByLabelText('課程計畫科目') as HTMLSelectElement).value).toBe('')
  expect(screen.getByRole('region', { name: '科目 刪除測試科目' }).textContent).toContain('保留計畫甲')
  fireEvent.change(screen.getByLabelText('計畫名稱'), { target: { value: '仍可編輯的保留計畫' } }); fireEvent.click(screen.getByRole('button', { name: '儲存' }))
  await waitFor(() => expect(f.onClose).toHaveBeenCalledTimes(1))
  const next = await f.host.read(), plan = next.data.courseOutlines.find((o) => o.name === '仍可編輯的保留計畫')!
  expect(outlineSubjectIdV13(next.data, plan)).toBeNull(); expect(next.data.teachingSessions).toEqual(f.snapshot.data.teachingSessions)
 })
})
