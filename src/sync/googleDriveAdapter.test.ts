import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { subjectPlansFixtureV13 } from '../test/subjectPlansFixtureV13'
import { queuedSpaceLocks } from '../test/accountSpaceFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { createSpaceLease } from '../data/accountSpacesV11'
import { initializeV13Space } from '../data/activationV13'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { createV13Store } from '../data/v13Store'
import { createSyncCore, SYNC_STATE_KEY } from './syncCore'
import { GoogleDriveSnapshotAdapter, DriveAdapterError, DRIVE_FILE_IDS_KEY } from './googleDriveAdapter'
import { cloudHeads, createSyncEnvelope } from './syncEnvelope'

const owner = { projectId: 'test-project', uid: 'teacher' }
const signal = () => new AbortController().signal
const json = (value: unknown, status = 200, headers?: HeadersInit) => new Response(JSON.stringify(value),
  { status, headers: { 'Content-Type': 'application/json', ...headers } })
type Stored = { metadata: Record<string, unknown>; media: string }

class FakeDrive {
  readonly files = new Map<string, Stored>()
  readonly requests: Array<{ url: string; method: string; authorization: string | null }> = []
  readonly failures: Array<{ path: string; status: number; reason?: string; afterCreate?: boolean }> = []
  hidden = false
  pageSize = 1000
  nextId: string | null = null
  partialUploads = false
  omitCreateSpaces = false
  private readonly sessions = new Map<string, { metadata: Record<string, unknown>; bytes: Uint8Array<ArrayBuffer> }>()
  private counter = 0
  readonly fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input)), method = init?.method ?? 'GET'
    this.requests.push({ url: String(input), method, authorization: new Headers(init?.headers).get('Authorization') })
    if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    const faultIndex = this.failures.findIndex((item) => url.pathname.includes(item.path))
    const fault = faultIndex >= 0 ? this.failures.splice(faultIndex, 1)[0] : undefined
    if (fault && !fault.afterCreate) return json({ error: { errors: [{ reason: fault.reason }] } }, fault.status)
    if (url.pathname.endsWith('/generateIds')) {
      const id = this.nextId ?? `fakeFile${++this.counter}`
      this.nextId = null
      return json({ ids: [id], space: 'appDataFolder' })
    }
    if (url.pathname.endsWith('/files') && method === 'GET') {
      const start = Number(url.searchParams.get('pageToken') ?? '0')
      const values = this.hidden ? [] : [...this.files.values()].map((item) => item.metadata)
      return json({ files: values.slice(start, start + this.pageSize),
        nextPageToken: start + this.pageSize < values.length ? String(start + this.pageSize) : undefined })
    }
    const fileId = url.pathname.split('/').at(-1)!
    if (url.pathname.startsWith('/upload-session/') && method === 'PUT') {
      const session = this.sessions.get(fileId)!
      const chunk = new Uint8Array(await (init?.body as Blob).arrayBuffer())
      if (this.partialUploads && session.bytes.length === 0) {
        const accepted = Math.floor(chunk.length / 2)
        session.bytes = chunk.slice(0, accepted)
        return new Response(null, { status: 308, headers: { Range: `bytes=0-${accepted - 1}` } })
      }
      const combined = new Uint8Array(session.bytes.length + chunk.length)
      combined.set(session.bytes); combined.set(chunk, session.bytes.length)
      const media = new TextDecoder().decode(combined)
      const record = { metadata: { ...session.metadata, parents: ['opaqueAppdataParent'],
        spaces: ['appDataFolder'], size: String(combined.length) }, media }
      this.files.set(fileId, record)
      this.sessions.delete(fileId)
      return json(this.omitCreateSpaces ? { ...record.metadata, spaces: undefined } : record.metadata)
    }
    if (method === 'GET') {
      const item = this.files.get(fileId)
      if (!item) return json({ error: {} }, 404)
      return url.searchParams.get('alt') === 'media' ? new Response(item.media) : json(item.metadata)
    }
    if (method === 'POST' && url.pathname.includes('/upload/')) {
      if (url.searchParams.get('uploadType') === 'resumable') {
        const metadata = JSON.parse(String(init?.body)) as Record<string, unknown>, id = String(metadata.id)
        if (this.files.has(id)) return json({ error: {} }, 409)
        this.sessions.set(id, { metadata, bytes: new Uint8Array() })
        return new Response(null, { status: 200, headers: { Location: `https://www.googleapis.com/upload-session/${id}` } })
      }
      if (url.searchParams.get('uploadType') !== 'multipart') throw new Error('unexpected-upload')
      const body = String(init?.body), parts = body.split(/\r\n\r\n/)
      const metadata = JSON.parse(parts[1].split('\r\n--')[0]) as Record<string, unknown>
      const media = parts[2].split('\r\n--')[0]
      const id = String(metadata.id)
      if (this.files.has(id)) return json({ error: {} }, 409)
      const record = { metadata: { ...metadata, parents: ['opaqueAppdataParent'],
        spaces: ['appDataFolder'], size: String(new TextEncoder().encode(media).length) }, media }
      this.files.set(id, record)
      if (fault?.afterCreate) throw new TypeError('simulated-response-lost')
      return json(this.omitCreateSpaces ? { ...record.metadata, spaces: undefined } : record.metadata)
    }
    throw new Error(`unexpected-request: ${method} ${url.pathname}`)
  }
  fault(path: string, status: number, reason?: string, afterCreate?: boolean) {
    this.failures.push({ path, status, reason, afterCreate })
  }
}

let fixture: Awaited<ReturnType<typeof subjectPlansFixtureV13>>
beforeEach(async () => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks(); fixture = await subjectPlansFixtureV13() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function snapshot(snapshotId: string, parentIds: string[] = [], name?: string) {
  const data = structuredClone(fixture)
  if (name) data.courseOutlines[0].name = name
  return createSyncEnvelope({ owner, datasetId: 'dataset', snapshotId, parentIds, deviceId: 'mac',
    localRevision: parentIds.length, payload: JSON.stringify(data) })
}
function adapter(drive: FakeDrive, onBackoff?: (ms: number) => void, idStore?: ReturnType<typeof createSpaceLease>['store']) {
  const token = { getAccessToken: vi.fn(async () => 'test-only-access-token'), invalidate: vi.fn() }
  return { client: new GoogleDriveSnapshotAdapter(token, drive.fetch,
    async (ms, abortSignal) => { onBackoff?.(ms); if (abortSignal.aborted) throw new DriveAdapterError('cancelled') }, idStore), token }
}

describe('R6-2B isolated Drive appDataFolder adapter', () => {
  it('calls the default native fetch with the Window/global receiver', async () => {
    const nativeStyle = vi.fn(function (this: unknown) {
      if (this !== globalThis) throw new TypeError('Illegal invocation')
      return Promise.resolve(json({ files: [] }))
    })
    vi.stubGlobal('fetch', nativeStyle)
    const token = { getAccessToken: async () => 'test-token', invalidate: () => undefined }
    expect(await new GoogleDriveSnapshotAdapter(token).list(owner, signal())).toEqual([])
    expect(nativeStyle).toHaveBeenCalledOnce()
  })

  it('accepts an empty first-use Drive list when the repeated files field is omitted', async () => {
    const requests: string[] = []
    const transport: typeof fetch = async (input) => { requests.push(String(input)); return json({}) }
    const token = { getAccessToken: async () => 'test-token', invalidate: () => undefined }
    expect(await new GoogleDriveSnapshotAdapter(token, transport).list(owner, signal())).toEqual([])
    expect(requests).toHaveLength(1)
    expect(new URL(requests[0]).searchParams.get('spaces')).toBe('appDataFolder')
  })

  it('creates immutable snapshots, downloads and validates media, and uses only the appDataFolder scope surface', async () => {
    const drive = new FakeDrive(), { client } = adapter(drive), first = await snapshot('first')
    await client.putIfAbsent(first, signal())
    expect(await client.list(owner, signal())).toEqual([first])
    expect(drive.requests.some((item) => item.url.includes('space=appDataFolder'))).toBe(true)
    expect(drive.requests.some((item) => item.url.includes('spaces=appDataFolder'))).toBe(true)
    expect(drive.requests.every((item) => item.authorization === 'Bearer test-only-access-token')).toBe(true)
    expect(drive.requests.every((item) => item.method === 'GET' || item.method === 'POST')).toBe(true)
    expect([...drive.files.values()][0].media).not.toContain('test-only-access-token')
    expect([...drive.files.values()][0].metadata.parents).toEqual(['opaqueAppdataParent'])
  })

  it('rejects a listed file outside appDataFolder even if its appProperties match', async () => {
    const drive = new FakeDrive(), { client } = adapter(drive), first = await snapshot('first')
    await client.putIfAbsent(first, signal())
    const file = [...drive.files.values()][0]
    file.metadata.spaces = ['drive']
    await expect(adapter(drive).client.list(owner, signal())).rejects.toMatchObject({ code: 'integrity',
      reason: 'list-file-space' })
  })

  it('resumes a large V13 snapshot after a partial 308 upload', async () => {
    const drive = new FakeDrive(), { client } = adapter(drive)
    drive.partialUploads = true
    const large = structuredClone(fixture)
    large.teachingSessions[0].note = 'x'.repeat(5 * 1024 * 1024)
    const item = await createSyncEnvelope({ owner, datasetId: 'dataset', snapshotId: 'large', parentIds: [],
      deviceId: 'mac', localRevision: 1, payload: JSON.stringify(large) })
    await client.putIfAbsent(item, signal())
    expect(await client.list(owner, signal())).toEqual([item])
    expect(drive.requests.filter((request) => request.url.includes('/upload-session/'))).toHaveLength(2)
  })

  it('reads every page and preserves divergent graph heads', async () => {
    const drive = new FakeDrive(), { client } = adapter(drive)
    const root = await snapshot('root'), mac = await snapshot('mac', ['root'], 'Mac'), win = await snapshot('win', ['root'], 'Windows')
    for (const item of [root, mac, win]) await client.putIfAbsent(item, signal())
    drive.pageSize = 1
    const listed = await client.list(owner, signal())
    expect(listed).toHaveLength(3)
    expect(cloudHeads(listed).map((item) => item.snapshotId).sort()).toEqual(['mac', 'win'])
    expect(drive.requests.some((item) => item.url.includes('pageToken='))).toBe(true)
  })

  it('folds identical physical copies and refuses two valid meanings for one snapshot ID', async () => {
    const drive = new FakeDrive(), { client } = adapter(drive), first = await snapshot('first')
    await client.putIfAbsent(first, signal())
    const original = [...drive.files.values()][0]
    drive.files.set('duplicate', { metadata: { ...original.metadata, id: 'duplicate' }, media: original.media })
    expect(await adapter(drive).client.list(owner, signal())).toEqual([first])
    const different = await snapshot('first', [], 'Different valid revision')
    drive.files.set('duplicate', { metadata: { ...original.metadata, id: 'duplicate',
      appProperties: { ...(original.metadata.appProperties as Record<string, string>),
        tokiEnvelopeChecksum: different.envelopeChecksum } }, media: JSON.stringify(different) })
    await expect(adapter(drive).client.list(owner, signal())).rejects.toMatchObject({ code: 'integrity' })
  })

  it('recovers a lost create response with the same generated ID and verifies 409 bytes', async () => {
    const drive = new FakeDrive(), { client } = adapter(drive), first = await snapshot('first')
    drive.fault('/upload/', 0, undefined, true)
    await client.putIfAbsent(first, signal())
    expect(drive.files.size).toBe(1)
    expect(drive.requests.filter((item) => item.url.includes('/generateIds'))).toHaveLength(1)
    await client.putIfAbsent(first, signal())
    expect(drive.files.size).toBe(1)
  })

  it('resumes a persisted first-use snapshot after create response validation failed without a duplicate file', async () => {
    const drive = new FakeDrive(), lease = createSpaceLease(memoryStorage(), owner)
    await initializeV13Space(lease.store, true, { data: fixture, localEntries: [] })
    const firstCore = createSyncCore({ accountStore: lease.store, owner, deviceId: 'mac',
      cloud: adapter(drive, undefined, lease.store).client, isCurrent: () => true, isOnline: () => true, isAuthorized: () => true })
    const basis = await firstCore.inspect('existing')
    drive.omitCreateSpaces = true
    await expect(firstCore.confirmFirst(basis, 'existing')).rejects.toMatchObject({ code: 'integrity',
      reason: 'create-file-space' })
    expect(drive.files.size).toBe(1)
    expect(JSON.parse(lease.store.getItem(SYNC_STATE_KEY)!).pendingUpload).not.toBeNull()
    expect(lease.store.getItem(DRIVE_FILE_IDS_KEY)).not.toBeNull()
    expect(lease.store.getItem(DRIVE_FILE_IDS_KEY)).not.toContain('test-only-access-token')
    firstCore.stop()
    drive.omitCreateSpaces = false
    drive.hidden = true // Simulate delayed search indexing after a reload.
    const resumed = createSyncCore({ accountStore: lease.store, owner, deviceId: 'mac',
      cloud: adapter(drive, undefined, lease.store).client, isCurrent: () => true, isOnline: () => true, isAuthorized: () => true })
    await resumed.sync()
    expect(resumed.getStatus()).toBe('synced')
    expect(drive.files.size).toBe(1)
    expect(drive.requests.filter((item) => item.method === 'POST')).toHaveLength(1)
    resumed.stop()
  })

  it('refuses a damaged account-scoped file ID journal before any new upload', async () => {
    const lease = createSpaceLease(memoryStorage(), owner), drive = new FakeDrive(), first = await snapshot('first')
    lease.store.setItem(DRIVE_FILE_IDS_KEY, JSON.stringify({ version: 1,
      owner: { projectId: owner.projectId, uid: 'another-account' }, bindings: [] }))
    await expect(adapter(drive, undefined, lease.store).client.putIfAbsent(first, signal()))
      .rejects.toMatchObject({ code: 'integrity', reason: 'id-journal-corrupt' })
    expect(drive.requests.some((request) => request.method === 'POST')).toBe(false)
  })

  it('accepts 409 only after reading the same immutable file identity and checksum', async () => {
    const drive = new FakeDrive(), { client } = adapter(drive), first = await snapshot('first')
    await client.putIfAbsent(first, signal())
    drive.hidden = true
    drive.nextId = 'fakeFile1'
    await adapter(drive).client.putIfAbsent(first, signal())
    expect(drive.requests.filter((item) => item.method === 'POST')).toHaveLength(2)
    expect(drive.files.size).toBe(1)
    const file = [...drive.files.values()][0]
    file.media = file.media.replace('保留計畫甲', 'tampered')
    drive.hidden = false
    await expect(client.list(owner, signal())).rejects.toMatchObject({ code: 'integrity' })
    drive.hidden = true
    drive.nextId = 'fakeFile1'
    await expect(adapter(drive).client.putIfAbsent(first, signal())).rejects.toMatchObject({ code: 'integrity' })
  })

  it('rejects missing files and damaged checksum without touching local storage', async () => {
    const drive = new FakeDrive(), { client } = adapter(drive), first = await snapshot('first')
    await client.putIfAbsent(first, signal())
    drive.files.clear()
    expect(await client.list(owner, signal())).toEqual([first]) // bounded indexing grace
    const other = adapter(drive).client
    expect(await other.list(owner, signal())).toEqual([])
    await expect(other.putIfAbsent({ ...first, payload: '{}' }, signal())).rejects.toMatchObject({ code: 'integrity' })
  })

  it('classifies 401, 403, quota and API configuration errors', async () => {
    const drive = new FakeDrive(), { client, token } = adapter(drive)
    drive.fault('/drive/v3/files', 401)
    await expect(client.list(owner, signal())).rejects.toMatchObject({ code: 'reauthorize' })
    expect(token.invalidate).toHaveBeenCalledOnce()
    drive.fault('/drive/v3/files', 403, 'insufficientPermissions')
    await expect(client.list(owner, signal())).rejects.toMatchObject({ code: 'reauthorize' })
    drive.fault('/drive/v3/files', 403, 'storageQuotaExceeded')
    await expect(client.list(owner, signal())).rejects.toMatchObject({ code: 'quota' })
    drive.fault('/drive/v3/files', 403, 'accessNotConfigured')
    await expect(client.list(owner, signal())).rejects.toMatchObject({ code: 'configuration' })
    drive.fault('/drive/v3/files', 403, 'forbidden')
    await expect(client.list(owner, signal())).rejects.toMatchObject({ code: 'permission' })
  })

  it('reads modern Google ErrorInfo reasons without logging the response or a token', async () => {
    const token = { getAccessToken: async () => 'test-token', invalidate: vi.fn() }
    const response = (reason: string) => json({ error: { status: 'PERMISSION_DENIED',
      details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason }] } }, 403)
    const disabled = new GoogleDriveSnapshotAdapter(token, async () => response('SERVICE_DISABLED'))
    await expect(disabled.list(owner, signal())).rejects.toMatchObject({ code: 'configuration',
      status: 403, reason: 'SERVICE_DISABLED' })
    const scope = new GoogleDriveSnapshotAdapter(token, async () => response('ACCESS_TOKEN_SCOPE_INSUFFICIENT'))
    await expect(scope.list(owner, signal())).rejects.toMatchObject({ code: 'reauthorize',
      status: 403, reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' })
    expect(token.invalidate).toHaveBeenCalledOnce()
  })

  it('preserves a safe network failure reason when the browser rejects a Drive fetch', async () => {
    const transport: typeof fetch = async () => { throw new TypeError('private browser failure detail') }
    const token = { getAccessToken: async () => 'test-token', invalidate: () => undefined }
    const client = new GoogleDriveSnapshotAdapter(token, transport, async () => undefined)
    await expect(client.list(owner, signal())).rejects.toMatchObject({ code: 'retry', reason: 'network' })
  })

  it('bounds 429 and 5xx retries, and stops cancelled work', async () => {
    const drive = new FakeDrive(), delays: number[] = [], { client } = adapter(drive, (ms) => delays.push(ms))
    drive.fault('/drive/v3/files', 429)
    drive.fault('/drive/v3/files', 503)
    expect(await client.list(owner, signal())).toEqual([])
    expect(delays).toEqual([200, 400])
    const cancelled = new AbortController(); cancelled.abort()
    await expect(client.list(owner, cancelled.signal)).rejects.toMatchObject({ code: 'cancelled' })
  })

  it('discards a delayed HTTP response after the account session is cancelled', async () => {
    const controller = new AbortController()
    const transport: typeof fetch = async () => { controller.abort(); return json({ files: [] }) }
    const token = { getAccessToken: async () => 'test-token', invalidate: () => undefined }
    const client = new GoogleDriveSnapshotAdapter(token, transport)
    await expect(client.list(owner, controller.signal)).rejects.toMatchObject({ code: 'cancelled' })
  })

  it('integrates two isolated V13 Hosts through one simulated HTTP Drive and preserves divergent revisions', async () => {
    const drive = new FakeDrive()
    async function device(deviceId: string, data?: typeof fixture) {
      const lease = createSpaceLease(memoryStorage(), owner, () => true)
      await initializeV13Space(lease.store, true, data ? { data, localEntries: [] } : undefined)
      const host = createTeachingHostV11(createV13Store(lease.store))
      const core = createSyncCore({ accountStore: lease.store, owner, deviceId, cloud: adapter(drive).client,
        isCurrent: () => true, isOnline: () => true, isAuthorized: () => true })
      return { host, core }
    }
    const mac = await device('mac', fixture)
    const first = await mac.core.inspect('existing')
    expect(first.relation).toBe('first-upload')
    await mac.core.confirmFirst(first, 'existing')
    const windows = await device('windows')
    const second = await windows.core.inspect('new-empty')
    expect(second.relation).toBe('first-download')
    await windows.core.confirmFirst(second, 'new-empty')
    const beforeFailure = (await mac.host.read()).expected.raw
    for (let index = 0; index < 3; index++) drive.fault('/drive/v3/files', 503)
    await expect(mac.core.inspect()).rejects.toMatchObject({ code: 'retry' })
    expect((await mac.host.read()).expected.raw).toBe(beforeFailure)
    const edit = async (target: Awaited<ReturnType<typeof device>>, name: string) => {
      const base = await target.host.read(), outline = base.data.courseOutlines[0]
      const receipt = await target.host.renameOutline(base, { outlineId: outline.id, name,
        expectedRaw: JSON.stringify(outline), confirmed: true })
      await target.core.onReceipt(receipt)
    }
    await edit(mac, 'Mac revision')
    await edit(windows, 'Windows revision')
    await mac.core.sync()
    expect((await windows.core.inspect()).relation).toBe('divergent')
    await expect(windows.core.sync()).rejects.toThrow('sync-divergent')
    expect((await windows.host.read()).data.courseOutlines[0].name).toBe('Windows revision')
    expect(cloudHeads(await adapter(drive).client.list(owner, signal()))).toHaveLength(1)
  })
})
