import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { anonymousFixture, deferred, entries, namePlan, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { accountSpacePrefix, canResumeLastSpace, createSpaceLease, establishAccountSpace,
  inspectAccountSpace, openAccountSpace, publishSpaceIdentity, readLastSpace, rememberSpace } from './accountSpacesV11'
import { createTeachingHostV11 } from './teachingHostV11'
import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY } from './v11Keys'
import { inspectV11Recovery } from './recoveryV11'
import { decodeV11SpaceImport, encodeV11SpaceExport, v11StorageScope, withV11StorageLock } from './v11StorageScope'
import { exportV11RecoveryEvidence, prepareV11Replacement, restoreAppDataV11 } from './storageV11'
import { V11_PREVIEW_PREFIX } from './v11PreviewFixture'

const a = { projectId: 'firebase-dev', uid: 'uid-a' }
const b = { projectId: 'firebase-dev', uid: 'uid-b' }
beforeEach(() => { queuedSpaceLocks() })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('R6 account-scoped V11 storage', () => {
  it('does not create or copy a space on inspection, and isolates project ID and UID identity', async () => {
    const { backend, source } = await anonymousFixture()
    const before = entries(backend)
    expect(inspectAccountSpace(backend, a)).toBeNull()
    expect(entries(backend)).toEqual(before)
    expect(accountSpacePrefix(a)).not.toBe(accountSpacePrefix({ ...a, projectId: 'another-project' }))
    expect(accountSpacePrefix({ projectId: 'a:b', uid: 'c' })).not.toBe(accountSpacePrefix({ projectId: 'a', uid: 'b:c' }))
    expect(source.getItem(APP_DATA_V11_KEY)).toBeTruthy()
    expect(() => accountSpacePrefix({ ...a, uid: '' })).toThrow('invalid-space-owner')
  })

  it('creates an independent empty account only after the explicit choice and preserves anonymous bytes', async () => {
    const { backend, source } = await anonymousFixture(), before = entries(source)
    const space = await establishAccountSpace(backend, a, 'empty', () => true)
    expect((await createTeachingHostV11(space.store).read()).data.projects).toEqual([])
    expect(entries(source)).toEqual(before)
    expect(backend.getItem(APP_DATA_V11_KEY)).toBe('formal sentinel never read or written')
    expect(inspectAccountSpace(backend, a)?.status).toBe('ready')
  })

  it('copies the complete verified port, including exact canonical/evidence/draft/preference bytes', async () => {
    const { backend, source } = await anonymousFixture()
    source.setItem('toki-v11-teaching-local:project:table:draft:record', '{"draft":"preserved"}')
    source.setItem('toki-v11-teaching-local:project:table:preferences', '{"preference":"local"}')
    const before = entries(source)
    const space = await establishAccountSpace(backend, a, 'copy', () => true)
    expect(entries(space.store)).toEqual(before)
    expect(entries(source)).toEqual(before)
    expect((await inspectV11Recovery(space.store)).kind).toBe('committed')
    expect(inspectAccountSpace(backend, a)?.method).toBe('copy')
  })

  it('never overwrites an existing account after re-login or a repeated copy request', async () => {
    const { backend, source } = await anonymousFixture()
    const original = await establishAccountSpace(backend, a, 'copy', () => true)
    await namePlan(original.store, 'Account plan')
    await namePlan(source, 'New anonymous plan')
    const before = entries(original.store)
    const reopened = await openAccountSpace(backend, a, () => true)
    expect(entries(reopened.store)).toEqual(before)
    const repeated = await establishAccountSpace(backend, a, 'copy', () => true)
    expect(entries(repeated.store)).toEqual(before)
  })

  it('keeps both directions of A/B mutations, drafts, preferences, backup rotation and Recovery isolated', async () => {
    const { backend, source } = await anonymousFixture()
    const one = await establishAccountSpace(backend, a, 'copy', () => true)
    const two = await establishAccountSpace(backend, b, 'copy', () => true)
    const local = entries(source), bInitial = entries(two.store)
    for (let i = 0; i < 11; i++) await namePlan(one.store, `A-${i}`)
    one.store.setItem('toki-v11-teaching-local:x:y:draft:z', 'A draft')
    one.store.setItem('toki-v11-teaching-local:x:y:preferences', 'A prefs')
    expect(entries(two.store)).toEqual(bInitial)
    const aCurrent = entries(one.store)
    await namePlan(two.store, 'B plan')
    two.store.setItem('toki-v11-teaching-local:x:y:draft:z', 'B draft')
    expect(entries(one.store)).toEqual(aCurrent)
    expect(entries(source)).toEqual(local)
    expect(one.store.getItem(accountSpacePrefix(b) + APP_DATA_V11_KEY)).toBeNull()
    expect(JSON.parse(exportV11RecoveryEvidence(one.store)).entries).toEqual(
      expect.arrayContaining([[APP_DATA_V11_KEY, one.store.getItem(APP_DATA_V11_KEY)]]))
    expect(exportV11RecoveryEvidence(two.store)).not.toContain('A-10')
    expect((await inspectV11Recovery(one.store)).kind).toBe('committed')
    expect((await inspectV11Recovery(two.store)).kind).toBe('committed')
    expect(v11StorageScope(one.store)?.lockName).not.toBe(v11StorageScope(two.store)?.lockName)
    expect(v11StorageScope(one.store)?.acceptsEvent(accountSpacePrefix(b) + APP_DATA_V11_KEY)).toBe(false)
    expect(v11StorageScope(one.store)?.acceptsEvent(accountSpacePrefix(a) + APP_DATA_V11_KEY)).toBe(true)
  })

  it('preserves source and journal after interrupted copy, then explicitly resumes without replacement', async () => {
    const { backend, source } = await anonymousFixture(), before = entries(source)
    const set = backend.setItem.getMockImplementation()!
    let failed = false
    backend.setItem.mockImplementation((key, raw) => {
      if (key === accountSpacePrefix(a) + APP_DATA_V11_KEY && !failed) { failed = true; throw new Error('quota') }
      set(key, raw)
    })
    await expect(establishAccountSpace(backend, a, 'copy', () => true)).rejects.toThrow('quota')
    expect(inspectAccountSpace(backend, a)?.status).toBe('preparing')
    expect(backend.getItem(accountSpacePrefix(a) + '@copy-evidence')).toBeTruthy()
    expect(entries(source)).toEqual(before)
    const resumed = await establishAccountSpace(backend, a, 'copy', () => true)
    expect(entries(resumed.store)).toEqual(before)
    expect(inspectAccountSpace(backend, a)?.status).toBe('ready')
  })

  it('retries a failed copy-journal write only after confirmation while the target is empty', async () => {
    const { backend, source } = await anonymousFixture(), before = entries(source)
    const set = backend.setItem.getMockImplementation()!
    let failed = false
    backend.setItem.mockImplementation((key, raw) => {
      if (key === accountSpacePrefix(a) + '@copy-evidence' && !failed) { failed = true; throw new Error('quota') }
      set(key, raw)
    })
    await expect(establishAccountSpace(backend, a, 'copy', () => true)).rejects.toThrow('quota')
    expect(inspectAccountSpace(backend, a)?.status).toBe('preparing')
    expect(backend.getItem(accountSpacePrefix(a) + APP_DATA_V11_KEY)).toBeNull()
    const retried = await establishAccountSpace(backend, a, 'copy', () => true)
    expect(entries(retried.store)).toEqual(before)
    expect(entries(source)).toEqual(before)
  })

  it('rejects divergent target bytes and damaged copy journals, retaining both sides', async () => {
    const { backend, source } = await anonymousFixture(), before = entries(source)
    const set = backend.setItem.getMockImplementation()!
    backend.setItem.mockImplementation((key, raw) => {
      if (key === accountSpacePrefix(a) + APP_DATA_V11_KEY) throw new Error('quota')
      set(key, raw)
    })
    await expect(establishAccountSpace(backend, a, 'copy', () => true)).rejects.toThrow()
    backend.setItem.mockImplementation(set)
    backend.setItem(accountSpacePrefix(a) + APP_DATA_V11_KEY, 'foreign or damaged data')
    await expect(establishAccountSpace(backend, a, 'copy', () => true)).rejects.toThrow('space-copy-target-conflict')
    const key = accountSpacePrefix(a) + '@copy-evidence'
    backend.setItem(key, backend.getItem(key)!.replace('sha256:', 'invalid:'))
    await expect(establishAccountSpace(backend, a, 'copy', () => true)).rejects.toThrow('invalid-copy-evidence')
    expect(backend.getItem(accountSpacePrefix(a) + APP_DATA_V11_KEY)).toBe('foreign or damaged data')
    expect(entries(source)).toEqual(before)
  })

  it('refuses corrupt sources and orphan target data without creating ownership', async () => {
    const { backend, source } = await anonymousFixture()
    source.setItem(APP_DATA_V11_KEY, 'corrupt source')
    await expect(establishAccountSpace(backend, a, 'copy', () => true)).rejects.toThrow()
    expect(inspectAccountSpace(backend, a)).toBeNull()
    backend.setItem(accountSpacePrefix(b) + APP_DATA_V11_KEY, 'orphan bytes')
    expect(() => inspectAccountSpace(backend, b)).toThrow('orphan-account-space')
    expect(source.getItem(APP_DATA_V11_KEY)).toBe('corrupt source')
  })

  it('rejects an identity changed before setup and never marks it ready', async () => {
    const { backend } = await anonymousFixture()
    await expect(establishAccountSpace(backend, a, 'copy', () => false)).rejects.toThrow('space-identity-changed')
    expect(inspectAccountSpace(backend, a)).toBeNull()
  })

  it('drains an acquired transaction through receipt, rejects queued old writes, and closes late callbacks', async () => {
    const backend = memoryStorage(), space = createSpaceLease(backend, a), reached = deferred(), release = deferred()
    const running = withV11StorageLock(space.store, async () => {
      reached.resolve(); await release.promise
      space.store.setItem(APP_DATA_V11_KEY, 'original space commit')
      return 'verified receipt'
    })
    await reached.promise
    const queued = withV11StorageLock(space.store, async () => { throw new Error('must-not-start') })
    const queuedResult = expect(queued).rejects.toThrow('space-session-revoked')
    space.freeze()
    let drained = false
    const drain = space.drain().then(() => { drained = true })
    await Promise.resolve(); expect(drained).toBe(false)
    release.resolve()
    expect(await running).toBe('verified receipt')
    await drain; await queuedResult
    expect(backend.getItem(accountSpacePrefix(a) + APP_DATA_V11_KEY)).toBe('original space commit')
    space.store.setItem('toki-v11-teaching-local:p:t:draft:d', 'last protected draft')
    space.close()
    expect(() => space.store.setItem('toki-v11-teaching-local:p:t:draft:d', 'late draft')).toThrow('space-session-closed')
    expect(backend.getItem(accountSpacePrefix(a) + 'toki-v11-teaching-local:p:t:draft:d')).toBe('last protected draft')
  })

  it('binds import confirmations and exported files to their exact namespace', async () => {
    const { backend } = await anonymousFixture()
    const one = await establishAccountSpace(backend, a, 'copy', () => true)
    const two = await establishAccountSpace(backend, b, 'copy', () => true)
    const host = createTeachingHostV11(one.store), base = await host.read(), other = await createTeachingHostV11(two.store).read()
    const ownFile = encodeV11SpaceExport(one.store, base.expected.raw)
    expect(decodeV11SpaceImport(one.store, ownFile)).toBe(base.expected.raw)
    expect(() => decodeV11SpaceImport(two.store, ownFile)).toThrow('foreign-or-unowned-space-import')
    expect(() => decodeV11SpaceImport(one.store, base.expected.raw)).toThrow('foreign-or-unowned-space-import')
    const p1 = await prepareV11Replacement(one.store, base.expected.raw, base.expected)
    const p2 = await prepareV11Replacement(two.store, other.expected.raw, other.expected)
    expect(p1.identity).not.toBe(p2.identity)
    await expect(restoreAppDataV11(two.store, other.data, base.expected.raw, other.expected,
      { identity: p1.identity, acknowledged: true })).rejects.toMatchObject({ code: 'stale-preview' })
    const bBefore = entries(two.store)
    await host.importJson(base, decodeV11SpaceImport(one.store, ownFile), p1.identity)
    expect(entries(two.store)).toEqual(bBefore)
  })

  it('keeps the last selected account offline without confusing it with anonymous storage', async () => {
    const { backend, source } = await anonymousFixture(), before = entries(source)
    await establishAccountSpace(backend, a, 'copy', () => true)
    rememberSpace(backend, a, 'Teacher A')
    publishSpaceIdentity(backend, { ...a, uid: null })
    const last = readLastSpace(backend, a.projectId)!
    expect(canResumeLastSpace(backend, last)).toBe(true)
    expect(last.uid).toBe(a.uid)
    const reopened = await openAccountSpace(backend, last, () => canResumeLastSpace(backend, last))
    expect((await createTeachingHostV11(reopened.store).read()).data.schemaVersion).toBe(11)
    publishSpaceIdentity(backend, b)
    expect(canResumeLastSpace(backend, last)).toBe(false)
    rememberSpace(backend, { ...a, uid: null }, '本機模式')
    expect(canResumeLastSpace(backend, last)).toBe(false)
    expect(entries(source)).toEqual(before)
    expect(backend.getItem(V11_PREVIEW_PREFIX + V11_ACTIVATION_KEY)).toBe(source.getItem(V11_ACTIVATION_KEY))
  })
})
