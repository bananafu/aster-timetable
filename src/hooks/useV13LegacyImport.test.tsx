// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, renderHook, render, screen } from '@testing-library/react'
import { useV13LegacyImport } from './useV13LegacyImport'
import { subjectPlansSourceV12, subjectPlansFixtureV13 } from '../test/subjectPlansFixtureV13'
import { timetableDeletionFixtureV11 } from '../test/timetableDeletionFixtureV11'
import { isCompatibleTeachingData } from '../data/validators/v11'
import { verifyV13Migration } from '../data/migrateV12ToV13'
beforeEach(() => { vi.stubGlobal('crypto', webcrypto) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('V13 backup compatibility before protected import', () => {
 it('converts V12 in memory and preserves a native V13 backup exactly', async () => {
  const { result } = renderHook(() => useV13LegacyImport(13)), old = await subjectPlansSourceV12()
  const raw = await result.current.resolveLegacy(JSON.stringify(old))
  expect(verifyV13Migration(old, JSON.parse(raw))).toBe(true)
  const native = JSON.stringify(await subjectPlansFixtureV13())
  expect(await result.current.resolveLegacy(native)).toBe(native)
 })
 it('uses the existing explicit V11 owner confirmation before producing any V13 candidate', async () => {
  let resolve!: (raw: string) => Promise<string>
  function Harness() { const flow = useV13LegacyImport(13); resolve = flow.resolveLegacy; return flow.dialog }
  render(<Harness />)
  const old = timetableDeletionFixtureV11()
  let pending!: Promise<string>
  act(() => { pending = resolve(JSON.stringify(old)) })
  await screen.findByRole('dialog', { name: '升級匯入的 V11 備份' })
  const checkbox = screen.getAllByRole('checkbox', { name: /^preview-class-empty：/ })[0]
  fireEvent.click(checkbox)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: '確認轉換並預覽匯入' })); await pending })
  const candidate = JSON.parse(await pending)
  expect(candidate.schemaVersion).toBe(13); expect(isCompatibleTeachingData(candidate)).toBe(true)
  expect(candidate.teachingSessions.map((s: { content: string }) => s.content)).toEqual(old.teachingSessions.map((s) => s.content))
 })
})
