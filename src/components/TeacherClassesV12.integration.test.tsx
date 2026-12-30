// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { V11TeachingPreview } from '../V11TeachingPreview'
import { scopedV12PreviewStore } from '../data/v12PreviewStore'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'

beforeEach(() => { localStorage.clear(); vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks(); window.history.replaceState(null, '', '/?runtime=v11-preview&class-preview=1'); vi.spyOn(window, 'confirm').mockReturnValue(true) })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })
async function setup() {
  localStorage.setItem('toki-disposable-v11-preview:aster-timetable-data-v11', 'user-data-sentinel')
  render(<V11TeachingPreview />)
  await screen.findByRole('button', { name: '編輯課表資訊' })
  return createTeachingHostV11(scopedV12PreviewStore(localStorage))
}
const manage = () => fireEvent.click(screen.getByRole('button', { name: /^管理班級，/ }))
const closeManager = () => fireEvent.click(within(screen.getByRole('dialog', { name: '管理班級' })).getByRole('button', { name: '建立' }))
const switchTo = (teacher: RegExp) => { fireEvent.click(screen.getByRole('button', { name: '切換課表' })); fireEvent.click(screen.getByRole('menuitemradio', { name: teacher })) }
async function addClass(number: string) {
  fireEvent.click(screen.getByRole('button', { name: '＋ 新增班級' }))
  fireEvent.change(screen.getByLabelText('新班級班號'), { target: { value: number } })
  fireEvent.click(screen.getByRole('button', { name: '新增班級' }))
  await waitFor(() => expect(screen.getByRole('button', { name: '編輯班級 1' + number.padStart(2, '0') })).toBeTruthy())
}
describe('V12 real Class management UI', () => {
  it('creates a new teacher with an empty Class manager while retaining every existing Class', async () => {
    const host = await setup(), before = await host.read()
    fireEvent.click(screen.getByRole('button', { name: '新增' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '新增空白課表' }))
    fireEvent.change(screen.getByLabelText('課表名稱'), { target: { value: '新教師課表' } })
    fireEvent.change(screen.getByLabelText('授課教師姓名'), { target: { value: '新老師' } })
    fireEvent.click(screen.getByRole('button', { name: '建立並切換' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    manage()
    expect(screen.getByText('班級屬於目前教師課表，各學校與學制分開管理。')).toBeTruthy()
    expect(screen.queryAllByRole('button', { name: /^編輯班級 / })).toHaveLength(0)
    expect((await host.read()).data.classes).toEqual(before.data.classes)
    expect(localStorage.getItem('toki-disposable-v11-preview:aster-timetable-data-v11')).toBe('user-data-sentinel')
  })
  it('creates identical names for A/B, edits only A and deletes only A through the existing forms', async () => {
    const host = await setup()
    manage(); await addClass('11'); closeManager(); switchTo(/陳老師/)
    manage(); expect(screen.queryByRole('button', { name: '編輯班級 111' })).toBeNull()
    await addClass('11'); closeManager()
    expect((await host.read()).data.classes.filter((c) => c.name === '111')).toHaveLength(2)
    switchTo(/林老師/); manage()
    fireEvent.click(screen.getByRole('button', { name: '編輯班級 111' }))
    fireEvent.change(screen.getByLabelText('班級班號'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存班級' }))
    await waitFor(async () => expect((await host.read()).data.classes.find((c) => c.timetableId === 'preview-timetable-a' && c.name === '112')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: '刪除班級' }))
    await waitFor(async () => expect((await host.read()).data.classes.some((c) => c.name === '112')).toBe(false))
    closeManager(); switchTo(/陳老師/); manage()
    expect(screen.getByRole('button', { name: '編輯班級 111' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '編輯班級 112' })).toBeNull()
  })
})
