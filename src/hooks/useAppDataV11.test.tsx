// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readyTeachingV10, stubTeachingLock, createSession } from '../test/teachingV10Fixture'
import { activateV11FromV10, preflightV11Migration } from '../data/storageV11'
import { APP_DATA_V10_KEY } from '../data/v10Keys'
import { checkV10Evidence, persistTeachingMutationV10 } from '../data/storageV10'
import { useAppDataV11 } from './useAppDataV11'

beforeEach(() => { localStorage.clear(); stubTeachingLock() })
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('isolated V11 Host hook', () => {
  it('rechecks a cross-tab V10 change and revokes V11 commands', async () => {
    await readyTeachingV10(localStorage)
    await activateV11FromV10(localStorage, await preflightV11Migration(localStorage))
    const hook = renderHook(() => useAppDataV11(localStorage))
    await waitFor(() => expect(hook.result.current.state.status).toBe('active'))
    const old = await checkV10Evidence(localStorage)
    await persistTeachingMutationV10(localStorage, old.document!, createSession(old.document!, 0, old.metadata!.revision), {
      raw: old.raw!, metadataRaw: old.metadataRaw!, revision: old.metadata!.revision })
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: APP_DATA_V10_KEY }))
    })
    await waitFor(() => expect(hook.result.current.state.status).toBe('blocked'))
    await expect(hook.result.current.run(async () => { throw new Error('must-not-run') }))
      .rejects.toThrow('v11-host-blocked')
  })
})
