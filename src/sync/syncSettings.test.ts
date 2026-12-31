import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { createSpaceLease } from '../data/accountSpacesV11'
import { installationDeviceId, readSyncSettings, saveSyncSettings, SYNC_DEVICE_KEY, SYNC_SETTINGS_KEY } from './syncSettings'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
describe('R6-2C installation identity and account-scoped settings', () => {
  it('keeps one random installation ID across reloads and separate account settings', async () => {
    const backend = memoryStorage(), id = installationDeviceId(backend)
    expect(installationDeviceId(backend)).toBe(id)
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    const a = { projectId: 'project', uid: 'a' }, b = { projectId: 'project', uid: 'b' }
    const first = createSpaceLease(backend, a), second = createSpaceLease(backend, b)
    const base = readSyncSettings(first.store, a, '此裝置')
    await saveSyncSettings(first.store, a, base, { enabled: true, deviceName: '家中 MacBook' })
    expect(readSyncSettings(first.store, a, '此裝置').deviceName).toBe('家中 MacBook')
    expect(readSyncSettings(second.store, b, '此裝置').enabled).toBe(false)
    expect(backend.getItem(SYNC_DEVICE_KEY)).toBe(id)
    expect(JSON.stringify(readSyncSettings(first.store, a, '此裝置'))).not.toContain(id)
  })

  it('does not overwrite corrupt settings or a corrupt installation identity', () => {
    const backend = memoryStorage(), owner = { projectId: 'project', uid: 'a' }
    const lease = createSpaceLease(backend, owner)
    lease.store.setItem(SYNC_SETTINGS_KEY, '{broken')
    expect(() => readSyncSettings(lease.store, owner, '此裝置')).toThrow('sync-settings-corrupt')
    expect(lease.store.getItem(SYNC_SETTINGS_KEY)).toBe('{broken')
    backend.setItem(SYNC_DEVICE_KEY, 'not-a-uuid')
    expect(() => installationDeviceId(backend)).toThrow('sync-device-identity-corrupt')
  })
})
