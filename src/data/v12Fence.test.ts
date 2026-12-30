import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage, readyTeachingV10 } from '../test/teachingV10Fixture'
import { queuedSpaceLocks, entries } from '../test/accountSpaceFixture'
import { createEmptyAppDataV8, persistAppDataV8 } from './storageV8'
import { createEmptyAppDataV9, persistAppDataV9 } from './storageV9'
import { activateV10FromV9, checkV10Evidence, persistAppDataV10 } from './storageV10'
import { resolveV10Transaction } from './recoveryV10'
import { hasV12Artifacts, V12_UPGRADE_KEY } from './v12Keys'
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
describe('same-namespace higher-version fences', () => {
  it('stops V8 and V9 writes even for corrupt V12 activation evidence, before touching legacy bytes', async () => {
    const store = memoryStorage(), v8 = createEmptyAppDataV8(), v9 = createEmptyAppDataV9()
    store.setItem(V12_UPGRADE_KEY, '{corrupt')
    const before = entries(store)
    expect(() => persistAppDataV8(store, v8, v8, { raw: null, legacyGuardRaw: null, revision: 0 }, 0)).toThrow('newer-v12')
    await expect(persistAppDataV9(store, v9, v9, { raw: JSON.stringify(v9), metadataRaw: '{}', revision: 0 })).rejects.toMatchObject({ code: 'activation-conflict' })
    expect(entries(store)).toEqual(before)
  })
  it('stops V10 activation, ordinary writes and Recovery while retaining all original source evidence', async () => {
    const store = memoryStorage(); await readyTeachingV10(store)
    const old = await checkV10Evidence(store)
    store.setItem(V12_UPGRADE_KEY, '{preparing-or-corrupt')
    const before = entries(store)
    await expect(activateV10FromV9(store)).rejects.toThrow('newer-v12')
    await expect(persistAppDataV10(store, old.document!, old.document!, { raw: old.raw!, metadataRaw: old.metadataRaw!, revision: old.metadata!.revision })).rejects.toThrow('newer-v12')
    await expect(resolveV10Transaction(store, { identity: 'sha256:stale', action: 'complete', acknowledged: true })).rejects.toThrow('newer-v12')
    expect(entries(store)).toEqual(before)
  })
  it('distinguishes isolated fixture/account prefixes from actual root V12 artifacts', () => {
    const store = memoryStorage()
    store.setItem('toki-v12-fixture-source:aster-timetable-data-v11', 'fixture')
    store.setItem('toki-disposable-r6-account:v1:dev:a:aster-timetable-data-v12', 'account')
    expect(hasV12Artifacts(store)).toBe(false)
    store.setItem('aster-timetable-data-v12-unknown', 'unknown')
    expect(hasV12Artifacts(store)).toBe(true)
  })
})
