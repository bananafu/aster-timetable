import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { subjectPlansFixtureV13 } from '../test/subjectPlansFixtureV13'
import { createSpaceLease } from '../data/accountSpacesV11'
import { initializeV13Space } from '../data/activationV13'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { createV13Store } from '../data/v13Store'
import { SimulatedCloudAdapter } from './cloudAdapter'
import { createSyncCore } from './syncCore'
import { createSyncRuntimeController, syncErrorText, syncFailureDiagnostic } from './syncRuntimeController'
import { DriveAdapterError, GoogleDriveSnapshotAdapter } from './googleDriveAdapter'
import { readSyncSettings, SYNC_SETTINGS_KEY } from './syncSettings'

const owner = { projectId: 'synthetic-controller', uid: 'teacher' }
beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function setup() {
  const backend = memoryStorage(), lease = createSpaceLease(backend, owner)
  await initializeV13Space(lease.store, true, { data: await subjectPlansFixtureV13(), localEntries: [] })
  const host = createTeachingHostV11(createV13Store(lease.store)), cloud = new SimulatedCloudAdapter()
  let authorized = false, online = true
  const grant = vi.fn(async () => { authorized = true })
  const create = () => {
    const core = createSyncCore({ accountStore: lease.store, owner, deviceId: 'device', cloud, host,
      isCurrent: () => true, isOnline: () => online, isAuthorized: () => authorized })
    return createSyncRuntimeController({ core, authorize: grant, isAuthorized: () => authorized,
      owner, store: lease.store, deviceName: '此裝置', initialKind: async () => 'existing',
      isOnline: () => online, isVisible: () => true, canApply: () => true,
      afterCloudApply: async () => undefined })
  }
  return { backend, lease, host, cloud, create, grant, revoke: () => { authorized = false },
    online: () => { online = true }, offline: () => { online = false } }
}
describe('R6-2C account runtime controller', () => {
  it('opens first confirmation after an authorized empty appDataFolder response without uploading', async () => {
    const f = await setup(), requests: string[] = []
    let authorized = false
    const transport: typeof fetch = async (input, init) => {
      requests.push(`${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`)
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    const adapter = new GoogleDriveSnapshotAdapter({ getAccessToken: async () => 'test-only-token',
      invalidate: () => { authorized = false } }, transport)
    const core = createSyncCore({ accountStore: f.lease.store, owner, deviceId: 'device', cloud: adapter,
      host: f.host, isCurrent: () => true, isOnline: () => true, isAuthorized: () => authorized })
    const controller = createSyncRuntimeController({ core, authorize: async () => { authorized = true },
      isAuthorized: () => authorized, owner, store: f.lease.store, deviceName: '此裝置',
      initialKind: async () => 'existing', isOnline: () => true, isVisible: () => true,
      canApply: () => true, afterCloudApply: async () => undefined })
    await controller.enable()
    expect(controller.getSnapshot().first?.relation).toBe('first-upload')
    expect(controller.getSnapshot().status).toBe('awaiting-first-confirmation')
    expect(requests).toEqual(['GET /drive/v3/files'])
    expect(readSyncSettings(f.lease.store, owner, '此裝置').enabled).toBe(false)
    controller.stop()
  })

  it('classifies safe OAuth and Drive failures without exposing unknown error content', () => {
    expect(syncErrorText({ code: 'auth/popup-closed-by-user' })).toBe('Google Drive 授權尚未完成。')
    expect(syncErrorText(new Error('drive-account-mismatch'))).toBe('Google 帳戶身分不一致，已停止同步。')
    expect(syncErrorText(new DriveAdapterError('configuration', 403, 'SERVICE_DISABLED')))
      .toBe('Google Drive API 尚未啟用或設定未完成。')
    expect(syncErrorText(new DriveAdapterError('permission', 403))).toBe('Google Drive 權限不足，已停止同步。')
    expect(syncErrorText(new DriveAdapterError('retry', 503))).toBe('無法連線至 Google Drive，請稍後重試。')
    expect(syncFailureDiagnostic(new DriveAdapterError('reauthorize', 403, 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'),
      'drive-discovery')).toEqual({ stage: 'drive-discovery', code: 'drive-reauthorize', status: 403,
      reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' })
    expect(syncFailureDiagnostic(new Error('Bearer private-token'), 'authorization'))
      .toEqual({ stage: 'authorization', code: 'unclassified', status: null, reason: null })
  })

  it('does not request authorization or write cloud before explicit enable and confirmation', async () => {
    const f = await setup(), controller = f.create()
    expect(controller.getSnapshot().status).toBe('disabled')
    expect(f.grant).not.toHaveBeenCalled()
    expect(await f.cloud.list(owner, new AbortController().signal)).toHaveLength(0)
    await controller.enable()
    expect(controller.getSnapshot().status).toBe('awaiting-first-confirmation')
    expect(await f.cloud.list(owner, new AbortController().signal)).toHaveLength(0)
    controller.cancelFirst()
    expect(readSyncSettings(f.lease.store, owner, '此裝置').enabled).toBe(false)
    await controller.enable(); await controller.confirmFirst()
    expect(controller.getSnapshot().status).toBe('synced')
    expect(readSyncSettings(f.lease.store, owner, '此裝置').enabled).toBe(true)
    controller.stop()
  })

  it('retains a committed receipt through revoked authorization, reload and later manual sync', async () => {
    const f = await setup(), first = f.create()
    await first.enable(); await first.confirmFirst()
    f.revoke()
    const base = await f.host.read(), outline = base.data.courseOutlines[0]
    const receipt = await f.host.renameOutline(base, { outlineId: outline.id, name: 'Saved offline from Drive',
      expectedRaw: JSON.stringify(outline), confirmed: true })
    await first.onReceipt(receipt)
    expect(first.getSnapshot().status).toBe('unauthorized')
    first.stop()
    const reopened = f.create()
    expect(reopened.getSnapshot().status).toBe('unauthorized')
    await reopened.reauthorize()
    await reopened.manual()
    expect(reopened.getSnapshot().status).toBe('synced')
    expect((await f.cloud.list(owner, new AbortController().signal))).toHaveLength(2)
    reopened.stop()
  })

  it('does not turn a local save into a synced cloud status while offline', async () => {
    const f = await setup(), controller = f.create()
    await controller.enable(); await controller.confirmFirst()
    f.offline()
    const base = await f.host.read(), outline = base.data.courseOutlines[0]
    const receipt = await f.host.renameOutline(base, { outlineId: outline.id, name: 'Offline local data',
      expectedRaw: JSON.stringify(outline), confirmed: true })
    await controller.onReceipt(receipt)
    expect(controller.getSnapshot().status).toBe('offline')
    expect((await f.cloud.list(owner, new AbortController().signal))).toHaveLength(1)
    f.online(); await controller.manual()
    expect(controller.getSnapshot().status).toBe('synced')
    controller.stop()
  })

  it('keeps manual sync available after automatic sync is turned off', async () => {
    const f = await setup(), controller = f.create()
    await controller.enable(); await controller.confirmFirst()
    await controller.setAutomatic(false)
    expect(readSyncSettings(f.lease.store, owner, '此裝置').automatic).toBe(false)
    const base = await f.host.read(), outline = base.data.courseOutlines[0]
    const receipt = await f.host.renameOutline(base, { outlineId: outline.id, name: 'Manual-only change',
      expectedRaw: JSON.stringify(outline), confirmed: true })
    await controller.onReceipt(receipt)
    expect(controller.getSnapshot().status).toBe('pending')
    expect((await f.cloud.list(owner, new AbortController().signal))).toHaveLength(1)
    await controller.manual()
    expect(controller.getSnapshot().status).toBe('synced')
    expect((await f.cloud.list(owner, new AbortController().signal))).toHaveLength(2)
    controller.stop()
  })

  it('fails closed when account-scoped settings become corrupt in another tab', async () => {
    const f = await setup(), controller = f.create()
    await controller.enable(); await controller.confirmFirst()
    f.lease.store.setItem(SYNC_SETTINGS_KEY, '{broken')
    controller.reloadSettings()
    expect(controller.getSnapshot().status).toBe('failed')
    await controller.manual()
    expect((await f.cloud.list(owner, new AbortController().signal))).toHaveLength(1)
    controller.stop()
  })
})
