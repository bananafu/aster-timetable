// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FormalAppEntry } from '../DevAppEntry'
import { entries, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from '../data/v11PreviewFixture'
import { activateV12Upgrade, prepareV12Upgrade, verifyV12Runtime } from '../data/activationV12'
import { V12_UPGRADE_KEY } from '../data/v12Keys'
import { useV12LegacyImport } from '../hooks/useV12LegacyImport'
import { createV11PreviewFixture } from '../data/v11PreviewFixture'
import { verifyClassMigrationV12 } from '../data/classMigrationV12'
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function fixture() { const backend = memoryStorage(), store = scopedV11PreviewStore(backend); await initializeV11PreviewFixture(store); return { backend, store } }
async function chooseAndReview() {
  fireEvent.click(await screen.findByRole('checkbox', { name: 'preview-class-empty：林老師課表' }))
  fireEvent.click(screen.getByRole('button', { name: '檢查升級資料' }))
  await screen.findByRole('button', { name: '確認升級並啟用' })
}
const confirm = () => { fireEvent.click(screen.getByRole('checkbox', { name: /我已確認班級歸屬/ })); fireEvent.click(screen.getByRole('button', { name: '確認升級並啟用' })) }
describe('V12 formal Runtime upgrade UI using the same verified composition', () => {
  it('does not activate on open/cancel, then confirms ownership, mounts V12 only after receipt, and reopens the right version', async () => {
    const f = await fixture(), before = entries(f.store), first = render(<FormalAppEntry store={f.store} />)
    await screen.findByRole('dialog', { name: '升級至 V12 資料結構' })
    expect(entries(f.store)).toEqual(before); expect(screen.queryByRole('button', { name: '編輯課表資訊' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '取消' })); expect(entries(f.store)).toEqual(before)
    first.unmount(); render(<FormalAppEntry store={f.store} />)
    await chooseAndReview()
    expect((screen.getByRole('button', { name: '確認升級並啟用' }) as HTMLButtonElement).disabled).toBe(true)
    confirm(); await screen.findByRole('button', { name: '編輯課表資訊' })
    expect((await verifyV12Runtime(f.store)).data.schemaVersion).toBe(12)
    for (const [k, v] of before) expect(f.store.getItem(k!)).toBe(v)
    cleanup(); render(<FormalAppEntry store={f.store} />)
    await screen.findByRole('button', { name: '編輯課表資訊' })
    expect(screen.queryByRole('dialog', { name: '升級至 V12 資料結構' })).toBeNull()
  })
  it('does not mount a data Host or change the source when upgrade backup fails', async () => {
    const f = await fixture(), before = entries(f.store), set = f.store.setItem
    vi.spyOn(f.store, 'setItem').mockImplementation((k, v) => { if (k === V12_UPGRADE_KEY) throw new Error('quota'); set(k, v) })
    render(<FormalAppEntry store={f.store} />); await chooseAndReview(); confirm()
    await screen.findByRole('alert')
    expect(entries(f.store)).toEqual(before); expect(screen.queryByRole('button', { name: '編輯課表資訊' })).toBeNull()
  })
  it('keeps an incomplete activation blocked on reload until explicit renewed confirmation', async () => {
    const f = await fixture(), plan = await prepareV12Upgrade(f.store, { 'preview-class-empty': ['preview-timetable-a'] }), set = f.store.setItem
    const spy = vi.spyOn(f.store, 'setItem').mockImplementation((k, v) => { if (k === V12_UPGRADE_KEY && JSON.parse(v).status === 'ready') throw new Error('interrupted'); set(k, v) })
    await expect(activateV12Upgrade(f.store, plan, true)).rejects.toThrow(); spy.mockRestore()
    render(<FormalAppEntry store={f.store} />)
    await screen.findByRole('dialog', { name: '資料空間需要復原' })
    expect(screen.queryByRole('button', { name: '編輯課表資訊' })).toBeNull()
    expect((screen.getByRole('button', { name: '確認繼續原升級' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /我已確認執行目前資料空間/ }))
    fireEvent.click(screen.getByRole('button', { name: '確認繼續原升級' }))
    await screen.findByRole('button', { name: '編輯課表資訊' })
  })
  it('converts a V11 backup only after explicit owner confirmation, without writing product data, and cancels safely', async () => {
    const old = createV11PreviewFixture(); let result: string | null = null, cancelled = false
    function ImportProbe() { const helper = useV12LegacyImport(true); return <>{helper.dialog}<button onClick={() => { void helper.resolveLegacy(JSON.stringify(old)).then((raw) => { result = raw }, () => { cancelled = true }) }}>Import legacy backup</button></> }
    render(<ImportProbe />); fireEvent.click(screen.getByRole('button', { name: 'Import legacy backup' }))
    fireEvent.click(await screen.findByRole('button', { name: '取消' })); await waitFor(() => expect(cancelled).toBe(true)); expect(result).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Import legacy backup' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'preview-class-empty：林老師課表' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '確認轉換並預覽匯入' })) })
    expect(JSON.parse(result!).schemaVersion).toBe(12)
    const converted = JSON.parse(result!), pairs = new Map<string, { sourceId: string; targetId: string; timetableId: string }>()
    for (const key of ['recurringLessons', 'oneOffLessons', 'classOutlineAssignments'] as const) for (const row of old[key]) {
      const next = converted[key].find((candidate: { id: string }) => candidate.id === row.id)
      pairs.set(JSON.stringify([row.classId, row.timetableId]), { sourceId: row.classId, timetableId: row.timetableId!, targetId: next.classId })
    }
    pairs.set('unassigned', { sourceId: 'preview-class-empty', timetableId: 'preview-timetable-a', targetId: 'preview-class-empty' })
    const mappings = converted.classes.map((c: { id: string }) => [...pairs.values()].find((pair) => pair.targetId === c.id)!)
    expect(verifyClassMigrationV12(old, converted, mappings)).toBe(true)
  })
})
