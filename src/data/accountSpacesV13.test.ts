import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { queuedSpaceLocks, entries } from '../test/accountSpaceFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { subjectPlansFixtureV13 } from '../test/subjectPlansFixtureV13'
import { createSpaceLease, establishAccountSpace, inspectAccountSpace, openAccountSpace, rememberSpace, readLastSpace } from './accountSpacesV11'
import { initializeV13Space, verifyV13Runtime, prepareV13Upgrade, activateV13Upgrade } from './activationV13'
import { createV13Store } from './v13Store'
import { createTeachingHostV11 } from './teachingHostV11'
import { encodeV11SpaceExport, decodeV11SpaceImport, v11StorageScope } from './v11StorageScope'
const a = { projectId: 'synthetic-dev', uid: 'a' }, b = { ...a, uid: 'b' }
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function setup() {
 const backend = memoryStorage(), source = createSpaceLease(backend, { ...a, uid: null }).store
 await initializeV13Space(source, true, { data: await subjectPlansFixtureV13(), localEntries: [['toki-v11-teaching-local:x:draft:z', 'original draft'], ['toki-v11-teaching-local:selection', 'original prefs']] })
 return { backend, source }
}
describe('V13 account namespace compatibility', () => {
 it('preserves anonymous data, makes no automatic copy, and creates a fresh account directly at V13', async () => {
  const f = await setup(), before = entries(f.source)
  expect(inspectAccountSpace(f.backend, a)).toBeNull(); expect(entries(f.source)).toEqual(before)
  const account = await establishAccountSpace(f.backend, a, 'empty', () => true, 13)
  expect((await verifyV13Runtime(account.store)).data.projects).toEqual([]); expect(entries(f.source)).toEqual(before)
 })
 it('explicitly copies only verified V13 content/local payload while keeping owner evidence separate and A/B isolated', async () => {
  const f = await setup(), before = entries(f.source), source = await verifyV13Runtime(f.source)
  const one = await establishAccountSpace(f.backend, a, 'copy', () => true, 13), two = await establishAccountSpace(f.backend, b, 'copy', () => true, 13)
  expect((await verifyV13Runtime(one.store)).data).toEqual(source.data)
  expect(createV13Store(one.store).getItem('toki-v11-teaching-local:x:draft:z')).toBe('original draft')
  const bBefore = entries(two.store), host = createTeachingHostV11(createV13Store(one.store)), base = await host.read(), o = base.data.courseOutlines[0]
  await host.renameOutline(base, { outlineId: o.id, name: 'Only account A', expectedRaw: JSON.stringify(o), confirmed: true })
  expect(entries(two.store)).toEqual(bBefore); expect(entries(f.source)).toEqual(before)
  const reopened = await openAccountSpace(f.backend, a, () => true)
  expect((await verifyV13Runtime(reopened.store)).data.courseOutlines[0].name).toBe('Only account A')
  const repeated = await establishAccountSpace(f.backend, a, 'copy', () => true, 13)
  expect(entries(repeated.store)).toEqual(entries(one.store))
  expect(v11StorageScope(createV13Store(one.store))?.lockName).not.toBe(v11StorageScope(createV13Store(two.store))?.lockName)
 })
 it('protects export ownership, login restore/offline selection and the last selected space', async () => {
  const f = await setup(), one = await establishAccountSpace(f.backend, a, 'copy', () => true, 13), two = await establishAccountSpace(f.backend, b, 'empty', () => true, 13)
  const raw = (await verifyV13Runtime(one.store)).expected.raw, encoded = encodeV11SpaceExport(createV13Store(one.store), raw)
  expect(decodeV11SpaceImport(createV13Store(one.store), encoded)).toBe(raw)
  expect(() => decodeV11SpaceImport(createV13Store(two.store), encoded)).toThrow('foreign')
  rememberSpace(f.backend, a, '合成帳戶 A'); one.freeze(); await one.drain(); one.close()
  expect(readLastSpace(f.backend, a.projectId)?.uid).toBe('a')
  const resumed = await openAccountSpace(f.backend, a, () => true)
  expect((await verifyV13Runtime(resumed.store)).expected.raw).toBe(raw)
 })
 it('rejects owner changes and namespace activation-plan replay', async () => {
  const f = await setup()
  await expect(establishAccountSpace(f.backend, a, 'copy', () => false, 13)).rejects.toThrow()
  const one = await establishAccountSpace(f.backend, a, 'empty', () => true, 13), two = await establishAccountSpace(f.backend, b, 'empty', () => true, 13)
  await expect(prepareV13Upgrade(one.store)).rejects.toThrow()
  const journal = JSON.parse(one.store.getItem('toki-v13-upgrade-v1')!)
  await expect(activateV13Upgrade(two.store, journal.plan, true)).rejects.toThrow()
 })
})
