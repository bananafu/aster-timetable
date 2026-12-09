// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FormalV10Recovery } from './FormalV10Composition'
import { fingerprintV7Raw } from './data/activationV8'
import { activateTimetableSubjectsV9 } from './data/activateSubjectV9'
import { bootstrapEmptyV8 } from './data/bootstrapV8'
import { createEmptyProjectV9 } from './data/managementV9'
import { APP_DATA_V8_KEY, createEmptyAppDataV8 } from './data/storageV8'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY } from './data/storageV9'
import { APP_DATA_V10_KEY, activateV10FromV9, checkV10Evidence, persistAppDataV10 } from './data/storageV10'
import { mergeV9ResultIntoV10, projectV10ToV9 } from './data/v10Projection'
import { inspectFormalRuntime } from './formalRuntime'
import type { AppDataV9 } from './types/v9'

const at = '2026-12-08T01:00:00.000Z'
const lock = () => vi.stubGlobal('navigator', { locks: { request: async (_name: string, _options: unknown,
  operation: (lock: unknown) => Promise<unknown>) => operation({}) } })

async function activeV10() {
  const boot = await bootstrapEmptyV8(localStorage, { attemptId: 'v8-source', createdAt: at })
  if (!boot.ok) throw new Error(boot.code)
  const rawV8 = localStorage.getItem(APP_DATA_V8_KEY)!
  const candidate = { ...createEmptyAppDataV8(), schemaVersion: 9 } as AppDataV9
  const v9 = await activateTimetableSubjectsV9(localStorage, {
    attemptId: 'upgrade-a', createdAt: at, expectedV8Raw: rawV8, candidate, decisions: [],
    confirmedExternalV8Digest: await fingerprintV7Raw(rawV8), userConfirmedExternalBackup: true,
  })
  if (!v9.ok) throw new Error(v9.code)
  await activateV10FromV9(localStorage)
  return { sourceRaw: localStorage.getItem(APP_DATA_V9_KEY)!,
    sourceMetadataRaw: localStorage.getItem(V9_ACTIVATION_KEY)! }
}

async function interrupted() {
  const source = await activeV10()
  const current = await checkV10Evidence(localStorage)
  if (!current.document || !current.raw || !current.metadataRaw || !current.metadata) throw new Error('no-v10')
  const next = mergeV9ResultIntoV10(current.document, createEmptyProjectV9(
    projectV10ToV9(current.document), { name: '復原候選' }, 'recovery-project'))
  const original = Storage.prototype.setItem
  const failure = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key === APP_DATA_V10_KEY) throw new Error('interrupted')
    return original.call(this, key, value)
  })
  try {
    await expect(persistAppDataV10(localStorage, current.document, next, {
      raw: current.raw, metadataRaw: current.metadataRaw, revision: current.metadata.revision,
    })).rejects.toThrow('write-failure')
  } finally { failure.mockRestore() }
  return { ...source, originalRaw: current.raw }
}

beforeEach(() => {
  localStorage.clear()
  lock()
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:v10-recovery'), revokeObjectURL: vi.fn() })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('Formal V10 Recovery confirmation', () => {
  it('shows only evidence export when the V9 source changed and keeps versioned bytes separate', async () => {
    const source = await activeV10()
    const v10Raw = localStorage.getItem(APP_DATA_V10_KEY)
    localStorage.setItem(APP_DATA_V9_KEY, `${source.sourceRaw} `)
    localStorage.setItem('toki-v9-auto-backup:older', '{"kind":"older-v9"}')
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    const onRecovered = vi.fn(async () => true)
    render(<FormalV10Recovery onRecovered={onRecovered} />)
    expect(await screen.findByText(/V9 遷移來源已變更/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: '完成 V10 交易' })).toBeNull()
    expect(screen.queryByRole('button', { name: '恢復原 V10 版本' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '匯出原始證據' }))
    expect(URL.createObjectURL).toHaveBeenCalled()
    const exported = JSON.parse(await (vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob).text())
    expect(exported.entries).toEqual(expect.arrayContaining([
      [APP_DATA_V9_KEY, `${source.sourceRaw} `], [APP_DATA_V10_KEY, v10Raw],
      ['toki-v9-auto-backup:older', '{"kind":"older-v9"}'],
    ]))
    expect(writes).not.toHaveBeenCalled()
    expect(onRecovered).not.toHaveBeenCalled()
  })

  it('shows impact and cannot execute before explicit confirmation', async () => {
    const source = await interrupted()
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    const onRecovered = vi.fn(async () => true)
    render(<FormalV10Recovery onRecovered={onRecovered} />)
    expect(await screen.findByText(/交易停在寫入候選資料之前/)).toBeTruthy()
    expect(screen.getByText(/受影響資料鍵：.*projects/)).toBeTruthy()
    expect(screen.getByText(/候選版本 revision：1/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '完成 V10 交易' }))
    const dialog = screen.getByRole('dialog', { name: '確認 V10 資料恢復' })
    expect(dialog.textContent).toContain('原始交易證據會保留')
    expect((screen.getByRole('button', { name: '確認完成 V10 交易' }) as HTMLButtonElement).disabled).toBe(true)
    expect(writes).not.toHaveBeenCalled()
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(source.originalRaw)
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onRecovered).not.toHaveBeenCalled()
  })

  it('rechecks identity and rejects a changed source before recovery writes', async () => {
    const source = await interrupted()
    const onRecovered = vi.fn(async () => true)
    render(<FormalV10Recovery onRecovered={onRecovered} />)
    fireEvent.click(await screen.findByRole('button', { name: '完成 V10 交易' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '我已檢視影響範圍並確認執行' }))
    localStorage.setItem(APP_DATA_V9_KEY, `${source.sourceRaw} `)
    fireEvent.click(screen.getByRole('button', { name: '確認完成 V10 交易' }))
    expect(await screen.findByText(/舊的恢復確認未執行/)).toBeTruthy()
    expect(screen.getByText(/V9 遷移來源已變更/)).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(source.originalRaw)
    expect(onRecovered).not.toHaveBeenCalled()
  })

  it('restores the old version only after confirmation and verifies the V10 Runtime Gate', async () => {
    const source = await interrupted()
    const onRecovered = vi.fn(async () => (await inspectFormalRuntime(localStorage)).runtime === 'v10')
    render(<FormalV10Recovery onRecovered={onRecovered} />)
    fireEvent.click(await screen.findByRole('button', { name: '恢復原 V10 版本' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '我已檢視影響範圍並確認執行' }))
    fireEvent.click(screen.getByRole('button', { name: '確認恢復原 V10 版本' }))
    await waitFor(() => expect(onRecovered).toHaveBeenCalledOnce())
    expect((await checkV10Evidence(localStorage)).status).toBe('active')
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(source.originalRaw)
    expect(localStorage.getItem(APP_DATA_V9_KEY)).toBe(source.sourceRaw)
    expect(localStorage.getItem(V9_ACTIVATION_KEY)).toBe(source.sourceMetadataRaw)
  })

  it('keeps the page blocked and evidence available when the confirmed write fails', async () => {
    const source = await interrupted()
    const onRecovered = vi.fn(async () => true)
    render(<FormalV10Recovery onRecovered={onRecovered} />)
    fireEvent.click(await screen.findByRole('button', { name: '完成 V10 交易' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '我已檢視影響範圍並確認執行' }))
    const original = Storage.prototype.setItem
    const failure = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === APP_DATA_V10_KEY) throw new Error('interrupted-again')
      return original.call(this, key, value)
    })
    fireEvent.click(screen.getByRole('button', { name: '確認完成 V10 交易' }))
    expect(await screen.findByText(/恢復未獲完整驗證/)).toBeTruthy()
    failure.mockRestore()
    expect(screen.getByRole('button', { name: '匯出原始證據' })).toBeTruthy()
    expect(localStorage.getItem(APP_DATA_V10_KEY)).toBe(source.originalRaw)
    expect((await inspectFormalRuntime(localStorage)).runtime).toBe('blocked-v10')
    expect(onRecovered).not.toHaveBeenCalled()
  })
})
