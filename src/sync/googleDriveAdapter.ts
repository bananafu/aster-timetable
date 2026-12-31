import { fingerprintV7Raw } from '../data/activationV8'
import type { SpaceOwner } from '../data/accountSpacesV11'
import { withV11StorageLock } from '../data/v11StorageScope'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import type { CloudSnapshotAdapter } from './cloudAdapter'
import { verifySyncEnvelope, type SyncEnvelope } from './syncEnvelope'

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files'
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const MIME = 'application/json'
const MARKER = 'toki-sync-snapshot-v1'
const MAX_ATTEMPTS = 3
const MAX_PAGES = 1000
const MAX_FILES = 10000
const MULTIPART_LIMIT = 5 * 1024 * 1024
const SEARCH_LAG_GRACE_MS = 60_000
export const DRIVE_FILE_IDS_KEY = 'toki-r6-sync:v1:drive-file-ids'

export type DriveFailure = 'retry' | 'reauthorize' | 'configuration' | 'permission' | 'quota'
  | 'conflict' | 'integrity' | 'missing' | 'cancelled'
export class DriveAdapterError extends Error {
  constructor(readonly code: DriveFailure, readonly status?: number, readonly reason?: string) {
    super(`drive-${code}`); this.name = 'DriveAdapterError'
  }
}
export interface DriveAccessTokenProvider {
  getAccessToken(owner: SpaceOwner, signal: AbortSignal): Promise<string>
  invalidate(): void
}
interface DriveFile {
  id: string; name: string; mimeType: string; parents: string[]; spaces: string[]
  appProperties: Record<string, string>; size?: string
}
interface DriveFileIds {
  version: 1
  owner: { projectId: string; uid: string }
  bindings: Array<{ snapshotId: string; envelopeChecksum: string; fileId: string }>
}
type Fetcher = typeof fetch
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const fileId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value)
const same = (a: SyncEnvelope, b: SyncEnvelope) => JSON.stringify(a) === JSON.stringify(b)
const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) { reject(new DriveAdapterError('cancelled')); return }
  const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve() }, ms)
  const cancel = () => { clearTimeout(timer); reject(new DriveAdapterError('cancelled')) }
  signal.addEventListener('abort', cancel, { once: true })
})
const SAFE_REASONS = new Set(['accessNotConfigured', 'apiDisabled', 'SERVICE_DISABLED',
  'ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'insufficientPermissions', 'authError',
  'storageQuotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded',
  'userRateLimitExceeded', 'forbidden', 'PERMISSION_DENIED'])
async function reason(response: Response): Promise<string | undefined> {
  try {
    const value = await response.json() as { error?: { errors?: Array<{ reason?: unknown }>;
      details?: Array<{ reason?: unknown }>; status?: unknown } }
    const candidates = [...(value.error?.details ?? []), ...(value.error?.errors ?? []),
      { reason: value.error?.status }]
    return candidates.map((item) => item.reason).find((item): item is string =>
      typeof item === 'string' && SAFE_REASONS.has(item))
  } catch { return undefined }
}
async function failure(response: Response): Promise<DriveAdapterError> {
  if (response.status === 401) return new DriveAdapterError('reauthorize', 401)
  if (response.status === 404) return new DriveAdapterError('missing', 404)
  if (response.status === 409) return new DriveAdapterError('conflict', 409)
  if (response.status === 429 || response.status >= 500) return new DriveAdapterError('retry', response.status)
  if (response.status === 403) {
    const code = await reason(response)
    if (code === 'rateLimitExceeded' || code === 'userRateLimitExceeded') return new DriveAdapterError('retry', 403, code)
    if (code === 'storageQuotaExceeded' || code === 'dailyLimitExceeded') return new DriveAdapterError('quota', 403, code)
    if (code === 'accessNotConfigured' || code === 'apiDisabled' || code === 'SERVICE_DISABLED')
      return new DriveAdapterError('configuration', 403, code)
    if (code === 'insufficientPermissions' || code === 'authError' || code === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT')
      return new DriveAdapterError('reauthorize', 403, code)
    return new DriveAdapterError('permission', 403, code)
  }
  return new DriveAdapterError('configuration', response.status)
}

/** Drive v3 transport. The only reads are within appDataFolder; no update or delete calls exist. */
export class GoogleDriveSnapshotAdapter implements CloudSnapshotAdapter {
  private readonly fileIds = new Map<string, string>()
  private readonly confirmed = new Map<string, { snapshot: SyncEnvelope; until: number }>()
  constructor(private readonly token: DriveAccessTokenProvider,
    private readonly transport: Fetcher = (input, init) => globalThis.fetch(input, init),
    private readonly sleep: (ms: number, signal: AbortSignal) => Promise<void> = pause,
    private readonly idStore?: TeachingStoreV11) {}

  private readIds(owner: SpaceOwner): DriveFileIds {
    if (!owner.uid || !this.idStore) throw new DriveAdapterError('integrity', undefined, 'id-journal-unavailable')
    const raw = this.idStore.getItem(DRIVE_FILE_IDS_KEY)
    if (raw === null) return { version: 1, owner: { projectId: owner.projectId, uid: owner.uid }, bindings: [] }
    let value: unknown
    try { value = JSON.parse(raw) } catch { throw new DriveAdapterError('integrity', undefined, 'id-journal-corrupt') }
    const item = value as DriveFileIds
    if (!object(item) || Object.keys(item).sort().join('|') !== 'bindings|owner|version'
      || item.version !== 1 || !object(item.owner) || item.owner.projectId !== owner.projectId
      || item.owner.uid !== owner.uid || !Array.isArray(item.bindings) || item.bindings.length > MAX_FILES
      || item.bindings.some((binding) => !object(binding)
        || Object.keys(binding).sort().join('|') !== 'envelopeChecksum|fileId|snapshotId'
        || !fileId(binding.snapshotId) || !fileId(binding.fileId)
        || typeof binding.envelopeChecksum !== 'string'
        || !/^sha256:[0-9a-f]{64}$/.test(binding.envelopeChecksum))
      || new Set(item.bindings.map((binding) => binding.snapshotId)).size !== item.bindings.length)
      throw new DriveAdapterError('integrity', undefined, 'id-journal-corrupt')
    return item
  }

  private async stableFileId(snapshot: SyncEnvelope, signal: AbortSignal) {
    const owner = snapshot.owner, key = this.key(owner, snapshot.snapshotId)
    const saved = this.idStore ? this.readIds(owner).bindings.find((item) => item.snapshotId === snapshot.snapshotId) : null
    if (saved) {
      if (saved.envelopeChecksum !== snapshot.envelopeChecksum)
        throw new DriveAdapterError('integrity', undefined, 'id-journal-collision')
      this.fileIds.set(key, saved.fileId)
      return { id: saved.fileId, reused: true }
    }
    const cached = this.fileIds.get(key)
    if (cached) return { id: cached, reused: true }
    const candidate = await this.generatedId(owner, signal)
    if (!this.idStore) { this.fileIds.set(key, candidate); return { id: candidate, reused: false } }
    const chosen = await withV11StorageLock(this.idStore, async () => {
      const current = this.readIds(owner)
      const other = current.bindings.find((item) => item.snapshotId === snapshot.snapshotId)
      if (other) {
        if (other.envelopeChecksum !== snapshot.envelopeChecksum)
          throw new DriveAdapterError('integrity', undefined, 'id-journal-collision')
        return { id: other.fileId, reused: true }
      }
      if (current.bindings.length >= MAX_FILES) throw new DriveAdapterError('integrity', undefined, 'id-journal-full')
      const next: DriveFileIds = { ...current, bindings: [...current.bindings,
        { snapshotId: snapshot.snapshotId, envelopeChecksum: snapshot.envelopeChecksum, fileId: candidate }] }
      const raw = JSON.stringify(next)
      this.idStore!.setItem(DRIVE_FILE_IDS_KEY, raw)
      if (this.idStore!.getItem(DRIVE_FILE_IDS_KEY) !== raw)
        throw new DriveAdapterError('integrity', undefined, 'id-journal-readback')
      return { id: candidate, reused: false }
    })
    this.fileIds.set(key, chosen.id)
    return chosen
  }

  private async request(owner: SpaceOwner, url: string, init: RequestInit, signal: AbortSignal,
    allowIncomplete = false): Promise<Response> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      if (signal.aborted) throw new DriveAdapterError('cancelled')
      const controller = new AbortController()
      const cancel = () => controller.abort()
      signal.addEventListener('abort', cancel, { once: true })
      const timeout = setTimeout(() => controller.abort(), 15000)
      try {
        const accessToken = await this.token.getAccessToken(owner, signal)
        if (signal.aborted) throw new DriveAdapterError('cancelled')
        let response: Response
        try {
          response = await this.transport(url, { ...init, signal: controller.signal,
            headers: { ...init.headers, Authorization: `Bearer ${accessToken}` } })
        } catch {
          if (signal.aborted) throw new DriveAdapterError('cancelled')
          throw new DriveAdapterError('retry', undefined, controller.signal.aborted ? 'timeout' : 'network')
        }
        if (signal.aborted) throw new DriveAdapterError('cancelled')
        if (controller.signal.aborted) throw new DriveAdapterError('retry')
        if (response.ok || allowIncomplete && response.status === 308) return response
        const error = await failure(response)
        if (error.code === 'reauthorize') this.token.invalidate()
        if (error.code !== 'retry' || attempt === MAX_ATTEMPTS - 1) throw error
      } catch (error) {
        if (signal.aborted) throw new DriveAdapterError('cancelled')
        if (error instanceof DriveAdapterError && error.code !== 'retry') throw error
        if (attempt === MAX_ATTEMPTS - 1) throw error instanceof DriveAdapterError ? error : new DriveAdapterError('retry')
      } finally {
        clearTimeout(timeout)
        signal.removeEventListener('abort', cancel)
      }
      await this.sleep(Math.min(200 * 2 ** attempt, 1000), signal)
    }
    throw new DriveAdapterError('retry')
  }
  private async json(owner: SpaceOwner, url: string, init: RequestInit, signal: AbortSignal): Promise<Record<string, unknown>> {
    const response = await this.request(owner, url, init, signal)
    try {
      const value: unknown = await response.json()
      if (signal.aborted) throw new DriveAdapterError('cancelled')
      if (object(value)) return value
    } catch (error) { if (signal.aborted) throw new DriveAdapterError('cancelled'); if (error instanceof DriveAdapterError) throw error }
    throw new DriveAdapterError('integrity', undefined, 'response-json')
  }
  private async ownerDigest(owner: SpaceOwner) { return fingerprintV7Raw(JSON.stringify([owner.projectId, owner.uid])) }
  private key(owner: SpaceOwner, snapshotId: string) {
    const uid = owner.uid ?? ''
    return `${owner.projectId.length}:${owner.projectId}${uid.length}:${uid}${snapshotId}`
  }
  private properties(snapshot: SyncEnvelope, ownerDigest: string) {
    return { tokiKind: MARKER, tokiOwner: ownerDigest, tokiSnapshotId: snapshot.snapshotId,
      tokiEnvelopeChecksum: snapshot.envelopeChecksum }
  }
  private validateFile(value: unknown, ownerDigest: string, phase: 'list' | 'get' | 'create'): DriveFile {
    if (!object(value) || !fileId(value.id) || value.mimeType !== MIME)
      throw new DriveAdapterError('integrity', undefined, `${phase}-file-shape`)
    if (!Array.isArray(value.spaces) || value.spaces.length !== 1 || value.spaces[0] !== 'appDataFolder')
      throw new DriveAdapterError('integrity', undefined, `${phase}-file-space`)
    // appDataFolder is a request alias; Drive may return its opaque ID in parents.
    if (!Array.isArray(value.parents) || value.parents.length !== 1 || !fileId(value.parents[0]))
      throw new DriveAdapterError('integrity', undefined, `${phase}-file-parent`)
    if (!object(value.appProperties)
      || value.appProperties.tokiKind !== MARKER || value.appProperties.tokiOwner !== ownerDigest
      || typeof value.appProperties.tokiSnapshotId !== 'string'
      || typeof value.appProperties.tokiEnvelopeChecksum !== 'string')
      throw new DriveAdapterError('integrity', undefined, `${phase}-file-identity`)
    return value as unknown as DriveFile
  }
  private async getFile(owner: SpaceOwner, id: string, signal: AbortSignal): Promise<DriveFile> {
    const url = `${DRIVE_API}/${encodeURIComponent(id)}?fields=id,name,mimeType,parents,spaces,appProperties,size`
    return this.validateFile(await this.json(owner, url, { method: 'GET' }, signal), await this.ownerDigest(owner), 'get')
  }
  private async download(owner: SpaceOwner, file: DriveFile, signal: AbortSignal): Promise<SyncEnvelope> {
    const response = await this.request(owner, `${DRIVE_API}/${encodeURIComponent(file.id)}?alt=media`, { method: 'GET' }, signal)
    let value: unknown
    try { value = JSON.parse(await response.text()) }
    catch { throw new DriveAdapterError(signal.aborted ? 'cancelled' : 'integrity', response.status, 'media-json') }
    if (signal.aborted) throw new DriveAdapterError('cancelled')
    let snapshot: SyncEnvelope
    try { snapshot = await verifySyncEnvelope(value, owner) }
    catch { throw new DriveAdapterError('integrity', response.status, 'media-envelope') }
    if (file.appProperties.tokiSnapshotId !== snapshot.snapshotId
      || file.appProperties.tokiEnvelopeChecksum !== snapshot.envelopeChecksum)
      throw new DriveAdapterError('integrity', response.status, 'media-identity')
    if (file.size !== undefined && Number(file.size) !== new TextEncoder().encode(JSON.stringify(value)).length)
      throw new DriveAdapterError('integrity', response.status, 'media-size')
    return snapshot
  }
  private async getVerified(owner: SpaceOwner, id: string, signal: AbortSignal) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      try {
        const file = await this.getFile(owner, id, signal)
        return await this.download(owner, file, signal)
      } catch (error) {
        if (!(error instanceof DriveAdapterError) || error.code !== 'missing' || attempt === MAX_ATTEMPTS - 1) throw error
        await this.sleep(200 * 2 ** attempt, signal)
      }
    }
    throw new DriveAdapterError('missing')
  }
  async list(owner: SpaceOwner, signal: AbortSignal): Promise<SyncEnvelope[]> {
    if (!owner.uid) throw new DriveAdapterError('reauthorize')
    const ownerDigest = await this.ownerDigest(owner), seenTokens = new Set<string>(), records = new Map<string, SyncEnvelope>()
    let pageToken: string | null = null
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000',
        q: `trashed = false and appProperties has { key='tokiKind' and value='${MARKER}' } and appProperties has { key='tokiOwner' and value='${ownerDigest}' }`,
        fields: 'nextPageToken,incompleteSearch,files(id,name,mimeType,parents,spaces,appProperties,size)' })
      if (pageToken) query.set('pageToken', pageToken)
      const result = await this.json(owner, `${DRIVE_API}?${query}`, { method: 'GET' }, signal)
      const files = result.files == null ? [] : result.files
      if (result.incompleteSearch === true || !Array.isArray(files))
        throw new DriveAdapterError('integrity', undefined, 'list-response-shape')
      for (const value of files) {
        if (records.size >= MAX_FILES) throw new DriveAdapterError('integrity', undefined, 'list-limit')
        const file = this.validateFile(value, ownerDigest, 'list'), snapshot = await this.download(owner, file, signal)
        const old = records.get(snapshot.snapshotId)
        if (old && !same(old, snapshot)) throw new DriveAdapterError('integrity', undefined, 'snapshot-collision')
        records.set(snapshot.snapshotId, snapshot)
        this.fileIds.set(this.key(owner, snapshot.snapshotId), file.id)
      }
      if (!result.nextPageToken) break
      if (typeof result.nextPageToken !== 'string' || seenTokens.has(result.nextPageToken))
        throw new DriveAdapterError('integrity', undefined, 'list-page-token')
      pageToken = result.nextPageToken; seenTokens.add(pageToken)
      if (page === MAX_PAGES - 1) throw new DriveAdapterError('integrity', undefined, 'list-page-limit')
    }
    // A just-verified create can precede search indexing; keep it visible to this session.
    for (const [key, item] of this.confirmed) {
      if (Date.now() > item.until) { this.confirmed.delete(key); continue }
      const snapshot = item.snapshot
      if (snapshot.owner.projectId !== owner.projectId || snapshot.owner.uid !== owner.uid) continue
      const old = records.get(snapshot.snapshotId)
      if (old && !same(old, snapshot)) throw new DriveAdapterError('integrity', undefined, 'snapshot-collision')
      records.set(snapshot.snapshotId, snapshot)
    }
    return [...records.values()]
  }
  private async generatedId(owner: SpaceOwner, signal: AbortSignal) {
    const value = await this.json(owner, `${DRIVE_API}/generateIds?count=1&space=appDataFolder`, { method: 'GET' }, signal)
    if (value.space !== 'appDataFolder' || !Array.isArray(value.ids) || value.ids.length !== 1 || !fileId(value.ids[0]))
      throw new DriveAdapterError('integrity', undefined, 'generated-id-response')
    return value.ids[0]
  }
  private async create(owner: SpaceOwner, id: string, snapshot: SyncEnvelope, signal: AbortSignal) {
    const metadata = { id, name: `toki-sync-v1-${snapshot.snapshotId}.json`, mimeType: MIME,
      parents: ['appDataFolder'], appProperties: this.properties(snapshot, await this.ownerDigest(owner)) }
    const media = JSON.stringify(snapshot), bytes = new TextEncoder().encode(media)
    let response: Response
    if (bytes.length <= MULTIPART_LIMIT) {
      const boundary = `toki_${crypto.randomUUID().replaceAll('-', '')}`
      const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${MIME}\r\n\r\n${media}\r\n--${boundary}--\r\n`
      response = await this.request(owner, `${DRIVE_UPLOAD}?uploadType=multipart&fields=id,name,mimeType,parents,spaces,appProperties,size`,
        { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }, signal)
    } else {
      const start = await this.request(owner, `${DRIVE_UPLOAD}?uploadType=resumable&fields=id,name,mimeType,parents,spaces,appProperties,size`,
        { method: 'POST', headers: { 'Content-Type': MIME, 'X-Upload-Content-Type': MIME,
          'X-Upload-Content-Length': String(bytes.length) }, body: JSON.stringify(metadata) }, signal)
      const location = start.headers.get('Location')
      if (!location || !location.startsWith('https://www.googleapis.com/'))
        throw new DriveAdapterError('integrity', start.status, 'resumable-location')
      let offset = 0, completed: Response | null = null
      for (let part = 0; part < 10; part++) {
        const result = await this.request(owner, location, { method: 'PUT',
          headers: { 'Content-Type': MIME, 'Content-Range': `bytes ${offset}-${bytes.length - 1}/${bytes.length}` },
          body: new Blob([bytes.slice(offset)]) }, signal, true)
        if (result.status !== 308) { completed = result; break }
        const range = result.headers.get('Range')
        const match = range?.match(/^bytes=0-(\d+)$/)
        if (range && !match) throw new DriveAdapterError('integrity', result.status, 'resumable-range')
        const next = match ? Number(match[1]) + 1 : 0
        if (!Number.isSafeInteger(next) || next < offset || next >= bytes.length)
          throw new DriveAdapterError('integrity', result.status, 'resumable-range')
        offset = next
      }
      if (!completed) throw new DriveAdapterError('retry')
      response = completed
    }
    let value: unknown
    try { value = await response.json() }
    catch { throw new DriveAdapterError('integrity', response.status, 'create-response-json') }
    const created = this.validateFile(value, await this.ownerDigest(owner), 'create')
    if (created.id !== id || created.appProperties.tokiSnapshotId !== snapshot.snapshotId
      || created.appProperties.tokiEnvelopeChecksum !== snapshot.envelopeChecksum)
      throw new DriveAdapterError('integrity', response.status, 'create-identity')
  }
  async putIfAbsent(snapshot: SyncEnvelope, signal: AbortSignal): Promise<void> {
    const owner = snapshot.owner
    try { await verifySyncEnvelope(snapshot, owner) }
    catch { throw new DriveAdapterError('integrity', undefined, 'local-envelope') }
    const existing = (await this.list(owner, signal)).find((item) => item.snapshotId === snapshot.snapshotId)
    if (existing) {
      if (!same(existing, snapshot)) throw new DriveAdapterError('integrity', undefined, 'snapshot-collision')
      return
    }
    const key = this.key(owner, snapshot.snapshotId)
    const { id, reused } = await this.stableFileId(snapshot, signal)
    if (reused) {
      try {
        const prior = await this.getVerified(owner, id, signal)
        if (!same(prior, snapshot)) throw new DriveAdapterError('integrity', undefined, 'readback-mismatch')
        this.confirmed.set(key, { snapshot, until: Date.now() + SEARCH_LAG_GRACE_MS })
        return
      } catch (error) {
        if (!(error instanceof DriveAdapterError) || error.code !== 'missing') throw error
      }
    }
    try { await this.create(owner, id, snapshot, signal) }
    catch (error) {
      if (!(error instanceof DriveAdapterError) || error.code !== 'conflict') throw error
      // 409 proves only that an ID exists. Read and verify actual bytes before accepting it.
    }
    let verified: SyncEnvelope
    try { verified = await this.getVerified(owner, id, signal) }
    catch (error) { if (error instanceof DriveAdapterError && error.code === 'missing') throw new DriveAdapterError('retry'); throw error }
    if (!same(verified, snapshot)) throw new DriveAdapterError('integrity', undefined, 'readback-mismatch')
    this.confirmed.set(key, { snapshot, until: Date.now() + SEARCH_LAG_GRACE_MS })
  }
}
