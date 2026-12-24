// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initializeFreshV9 } from '../data/initializeFreshV9'
import { createEmptyProjectV9 } from '../data/managementV9'
import { fingerprintV7Raw } from '../data/activationV8'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY, V9_AUTO_BACKUP_PREFIX, checkV9WriteEvidence } from '../data/storageV9'
import { inspectFormalRuntime } from '../formalRuntime'
import { useAppDataV9 } from './useAppDataV9'

const at = '2026-12-16T00:00:00.000Z'
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}
let holdNextLock = false
let entered = deferred(), release = deferred()
beforeEach(() => {
  localStorage.clear()
  holdNextLock = false; entered = deferred(); release = deferred()
  vi.stubGlobal('navigator', { locks: { request: async (_name: string, _options: unknown,
    operation: (lock: unknown) => Promise<unknown>) => {
    if (holdNextLock) { holdNextLock = false; entered.resolve(); await release.promise }
    return operation({})
  } } })
})
afterEach(() => { release.resolve(); cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })
async function ready() {
  const initialized = await initializeFreshV9(localStorage, { attemptId: 'write-lifetime', createdAt: at })
  if (!initialized.ok) throw new Error(initialized.code)
  const host = renderHook(() => useAppDataV9())
  await waitFor(() => expect(host.result.current.writable).toBe(true))
  return host
}
const bytes = () => ({ raw: localStorage.getItem(APP_DATA_V9_KEY)!, meta: localStorage.getItem(V9_ACTIVATION_KEY)! })
const nextProject = (data: NonNullable<ReturnType<typeof useAppDataV9>['data']>) =>
  createEmptyProjectV9(data, { name: 'Queued lifetime project' }, 'queued-lifetime-project', at)
const backups = () => Object.keys(localStorage).filter((key) => key.startsWith(V9_AUTO_BACKUP_PREFIX))

describe('V9 Host write lifetime at the storage boundary', () => {
  it('does not write a queued update after its Host unmounts before lock admission', async () => {
    const host = await ready(), before = bytes()
    holdNextLock = true
    let operation!: Promise<unknown>
    act(() => { operation = host.result.current.update(nextProject) })
    try {
      await entered.promise
      host.unmount(); release.resolve()
      const outcome = await operation.then(() => 'committed', () => 'rejected')
      console.info('R2 queued update outcome', outcome, JSON.parse(bytes().meta).documentRevision)
      expect(bytes()).toEqual(before)
      expect(outcome).toBe('rejected')
      expect(backups()).toEqual([])
    } finally { release.resolve(); await operation.catch(() => undefined) }
  })

  it('does not write a queued full replacement after its Host unmounts', async () => {
    const host = await ready(), before = bytes()
    const raw = JSON.stringify(nextProject(host.result.current.data!)), digest = await fingerprintV7Raw(raw)
    holdNextLock = true
    let operation!: Promise<unknown>
    act(() => { operation = host.result.current.replaceDocumentFromValidatedImport({ raw, digest }) })
    try {
      await entered.promise
      host.unmount(); release.resolve()
      const outcome = await operation.then(() => 'committed', () => 'rejected')
      console.info('R2 queued import outcome', outcome, JSON.parse(bytes().meta).documentRevision)
      expect(bytes()).toEqual(before)
      expect(outcome).toBe('rejected')
      expect(backups()).toEqual([])
    } finally { release.resolve(); await operation.catch(() => undefined) }
  })

  it('retains the verified backup but never commits if unmounted during pre-write backup', async () => {
    const host = await ready(), before = bytes(), original = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      original.call(this, key, value)
      if (key.startsWith(V9_AUTO_BACKUP_PREFIX)) host.unmount()
    })
    await act(async () => { await host.result.current.update(nextProject).catch(() => undefined) })
    expect(bytes()).toEqual(before)
    expect(backups()).toHaveLength(1)
    expect(JSON.parse(localStorage.getItem(backups()[0])!).rawDocument).toBe(before.raw)
    expect(await checkV9WriteEvidence(localStorage, before.raw, before.meta)).toBe(true)
  })

  it('keeps evidence and runtime checks mandatory even for a still-mounted queued Host', async () => {
    const host = await ready(), before = bytes()
    holdNextLock = true
    let operation!: Promise<unknown>
    act(() => { operation = host.result.current.update(nextProject) })
    try {
      await entered.promise
      const foreign = JSON.stringify(nextProject(host.result.current.data!))
      localStorage.setItem(APP_DATA_V9_KEY, foreign)
      await act(async () => { release.resolve(); await expect(operation).rejects.toThrow('activation-conflict') })
      expect(bytes()).toEqual({ raw: foreign, meta: before.meta })
      expect(host.result.current.writable).toBe(false)
      expect((await inspectFormalRuntime(localStorage)).runtime).toBe('blocked-v9')
    } finally { release.resolve(); await operation.catch(() => undefined) }
  })

  it('rechecks exact source bytes after the final asynchronous backup readback', async () => {
    const host = await ready(), before = bytes(), original = Storage.prototype.getItem
    const foreign = JSON.stringify(createEmptyProjectV9(host.result.current.data!,
      { name: 'Non-cooperating writer' }, 'foreign-project', at))
    let backupReads = 0
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      const value = original.call(this, key)
      // First readback validates creation; the second revalidates the backup before commit.
      if (key.startsWith(V9_AUTO_BACKUP_PREFIX) && value !== null && ++backupReads === 2) {
        localStorage.setItem(APP_DATA_V9_KEY, foreign)
      }
      return value
    })
    let outcome = ''
    await act(async () => {
      outcome = await host.result.current.update(nextProject).then(() => 'committed', (error: Error) => error.message)
    })
    expect(backupReads).toBeGreaterThanOrEqual(2)
    expect(outcome).toBe('stale-snapshot')
    expect(bytes()).toEqual({ raw: foreign, meta: before.meta })
    expect((await inspectFormalRuntime(localStorage)).runtime).toBe('blocked-v9')
  })

  it('finishes an already-committed transaction without reauthorizing the unmounted Host', async () => {
    const host = await ready(), exposed = host.result.current, before = bytes(), original = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      original.call(this, key, value)
      if (key === V9_ACTIVATION_KEY) host.unmount()
    })
    await act(async () => { await exposed.update(nextProject).catch(() => undefined) })
    const after = bytes()
    expect(JSON.parse(after.meta).documentRevision).toBe(JSON.parse(before.meta).documentRevision + 1)
    expect(JSON.parse(after.raw).projects).toMatchObject([{ id: 'queued-lifetime-project' }])
    expect(await checkV9WriteEvidence(localStorage, after.raw, after.meta)).toBe(true)
    await expect(exposed.update(nextProject)).rejects.toThrow('v9-not-writable')
    expect(bytes()).toEqual(after)
  })
})
