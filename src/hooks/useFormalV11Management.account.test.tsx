import { activateV12Upgrade, prepareV12Upgrade } from '../data/activationV12'
import { createV12Store } from '../data/v12Store'
// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { anonymousFixture, entries, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { establishAccountSpace, SPACE_SELECTION_KEY } from '../data/accountSpacesV11'
import { useAppDataV11 } from './useAppDataV11'
import { useFormalV11Management } from './useFormalV11Management'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
const a = { projectId: 'firebase-dev', uid: 'a' }, b = { ...a, uid: 'b' }
const mount = (store: TeachingStoreV11) => renderHook(() => useFormalV11Management(useAppDataV11(store), store))
beforeEach(() => { queuedSpaceLocks(); window.history.replaceState(null, '', '/') })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('R6 account-aware management adapter', () => {
  it.each([11, 12] as const)('V%s persists Project/Timetable selection independently and restores it after remount', async (version) => {
    const { backend } = await anonymousFixture()
    const one = await establishAccountSpace(backend, a, 'copy', () => true)
    const two = await establishAccountSpace(backend, b, 'copy', () => true)
    if (version === 12) for (const lease of [one, two]) {
      await activateV12Upgrade(lease.store, await prepareV12Upgrade(lease.store, { 'preview-class-empty': ['preview-timetable-a'] }), true)
      lease.store = createV12Store(lease.store)
    }
    const first = mount(one.store)
    await waitFor(() => expect(first.result.current.actions).toBeTruthy())
    act(() => { first.result.current.actions!.selectTimetable('preview-timetable-b') })
    await waitFor(() => expect(JSON.parse(one.store.getItem(SPACE_SELECTION_KEY)!).timetableId).toBe('preview-timetable-b'))
    const saved = one.store.getItem(SPACE_SELECTION_KEY)
    first.unmount()
    const second = mount(two.store)
    await waitFor(() => expect(second.result.current.actions).toBeTruthy())
    expect(second.result.current.selection.timetableId).toBe('preview-timetable-a')
    expect(one.store.getItem(SPACE_SELECTION_KEY)).toBe(saved)
    second.unmount()
    const reopened = mount(one.store)
    await waitFor(() => expect(reopened.result.current.actions).toBeTruthy())
    expect(reopened.result.current.selection.timetableId).toBe('preview-timetable-b')
  })

  it.each([11, 12] as const)('V%s exports ownership, rejects foreign or unowned imports and stale confirmations, and imports own JSON through the Host', async (version) => {
    const { backend } = await anonymousFixture()
    const one = await establishAccountSpace(backend, a, 'copy', () => true)
    const two = await establishAccountSpace(backend, b, 'copy', () => true)
    if (version === 12) for (const lease of [one, two]) {
      await activateV12Upgrade(lease.store, await prepareV12Upgrade(lease.store, { 'preview-class-empty': ['preview-timetable-a'] }), true)
      lease.store = createV12Store(lease.store)
    }
    const first = mount(one.store), second = mount(two.store)
    await waitFor(() => expect(first.result.current.actions).toBeTruthy())
    await waitFor(() => expect(second.result.current.actions).toBeTruthy())
    const exported = await first.result.current.jsonTransfer!.exportVerified()
    expect(JSON.parse(exported.raw).owner).toEqual(a)
    await expect(second.result.current.jsonTransfer!.prepareImport('A.json', exported.raw)).rejects.toThrow('foreign-or-unowned-space-import')
    await expect(first.result.current.jsonTransfer!.prepareImport('raw.json', JSON.parse(exported.raw).raw)).rejects.toThrow('foreign-or-unowned-space-import')
    const prepared = await first.result.current.jsonTransfer!.prepareImport('A.json', exported.raw)
    await expect(second.result.current.jsonTransfer!.confirmImport(prepared, prepared.candidate.identity, true)).rejects.toThrow('invalid-import-confirmation')
    const bBefore = entries(two.store)
    await act(async () => {
      const receipt = await first.result.current.jsonTransfer!.confirmImport(prepared, prepared.candidate.identity, true)
      expect(receipt).toBeTruthy()
    })
    expect(entries(two.store)).toEqual(bBefore)
  })
})
