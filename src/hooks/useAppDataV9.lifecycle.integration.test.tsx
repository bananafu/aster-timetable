// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initializeFreshV9 } from '../data/initializeFreshV9'
import * as storage from '../data/storageV9'
import { useAppDataV9 } from './useAppDataV9'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}
beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('navigator', { locks: { request: async (_name: string, _options: unknown,
    operation: (lock: unknown) => Promise<unknown>) => operation({}) } })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })

async function ready() {
  const result = await initializeFreshV9(localStorage, { attemptId: 'lifecycle', createdAt: '2026-12-16T00:00:00.000Z' })
  if (!result.ok) throw new Error(result.code)
  const host = renderHook(() => useAppDataV9())
  await waitFor(() => expect(host.result.current.writable).toBe(true))
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: storage.V9_ACTIVATION_KEY })))
  expect(host.result.current.writable).toBe(false)
  return host
}

function pauseFinalVerification(targetCall = 2) {
  const entered = deferred<void>(), release = deferred<void>()
  const check = storage.checkV9WriteEvidence
  let calls = 0
  vi.spyOn(storage, 'checkV9WriteEvidence').mockImplementation(async (...args) => {
    const call = ++calls
    const valid = await check(...args)
    if (call === targetCall) { entered.resolve(); await release.promise }
    return valid
  })
  return { entered, release }
}

describe('V9 recovery verification lifetime', () => {
  it('does not resolve adoption before final evidence verification completes', async () => {
    const host = await ready(), gate = pauseFinalVerification()
    let settled = false, operation!: Promise<boolean>
    act(() => { operation = host.result.current.adoptExternal(); void operation.then(() => { settled = true }) })
    try {
      await act(async () => { await gate.entered.promise })
      expect(settled).toBe(false)
      expect(host.result.current.writable).toBe(false)
    } finally { await act(async () => { gate.release.resolve(); await operation }) }
    expect(await operation).toBe(true)
    expect(host.result.current.writable).toBe(true)
  })

  it('returns false and stays revoked if storage changes during final verification', async () => {
    const host = await ready(), gate = pauseFinalVerification()
    let operation!: Promise<boolean>
    act(() => { operation = host.result.current.adoptExternal() })
    await act(async () => { await gate.entered.promise })
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: storage.APP_DATA_V9_KEY })))
    await act(async () => { gate.release.resolve(); await operation })
    expect(await operation).toBe(false)
    expect(host.result.current.writable).toBe(false)
  })

  it('does not reauthorize a captured Host after unmount while verification is pending', async () => {
    const host = await ready(), gate = pauseFinalVerification(), exposed = host.result.current
    let operation!: Promise<boolean>
    act(() => { operation = exposed.adoptExternal() })
    await act(async () => { await gate.entered.promise })
    host.unmount()
    gate.release.resolve()
    expect(await operation).toBe(false)
    const before = localStorage.getItem(storage.APP_DATA_V9_KEY)
    expect(await exposed.adoptExternal()).toBe(false)
    await expect(exposed.update((data) => data)).rejects.toThrow('v9-not-writable')
    expect(localStorage.getItem(storage.APP_DATA_V9_KEY)).toBe(before)
  })

  it('rejects an adoption invalidated during its first evidence check', async () => {
    const host = await ready(), gate = pauseFinalVerification(1)
    let operation!: Promise<boolean>
    act(() => { operation = host.result.current.adoptExternal() })
    await act(async () => { await gate.entered.promise })
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: storage.APP_DATA_V9_KEY })))
    await act(async () => { gate.release.resolve(); await operation })
    expect(await operation).toBe(false)
    expect(host.result.current.writable).toBe(false)
  })
})
