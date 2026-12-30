import { assertNoV12Writer } from './v12Keys'
import { fingerprintV7Raw } from './activationV8'
import { migrateV9ToV10Candidate } from './migrateV9ToV10'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY, checkV9WriteEvidence, loadAppDataV9 } from './storageV9'
import type { V9HighRiskOperation } from './storageV9'
import { prepareEventDeletionV9, type EventV9DeleteAuthorization } from './eventMutationsV9'
import { isExactAppDataV9EventDeletion } from './validators/v9'
import { mergeV9ResultIntoV10, projectV10ToV9 } from './v10Projection'
import { isCompatibleAppDataV10, isSafeAppDataV10Update } from './validators/v10'
import { withV8StorageLock } from './v8Coordination'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY, V10_BACKUP_PREFIX } from './v10Keys'
import type { AppDataV10 } from '../types/v10'
import { applyTeachingMutationV10, prepareTeachingSessionDeletionV10,
  type TeachingMutationV10, type TeachingSessionDeleteAuthorizationV10 } from './teachingMutationsV10'

export { APP_DATA_V10_KEY, V10_ACTIVATION_KEY, V10_BACKUP_PREFIX } from './v10Keys'

type Digest = `sha256:${string}`
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type EnumerableStore = Store & Pick<Storage, 'key' | 'length'>
export type V10Operation = 'migration' | 'ordinary-update' | 'import-json' | 'delete-event' | 'delete-teaching-session'
  | V9HighRiskOperation
export interface V10Evidence {
  kind: 'v10-transaction-evidence'
  attemptId: string
  operation: V10Operation
  sourceV9Raw: string
  sourceV9ActivationRaw: string
  previousRaw: string | null
  previousMetadataRaw: string | null
  nextRaw: string
  nextDigest: Digest
  createdAt: string
}
export interface V10Activation {
  kind: 'formal-v10-activation'
  status: 'preparing' | 'active'
  attemptId: string
  evidenceKey: string
  sourceV9Digest: Digest
  sourceV9ActivationDigest: Digest
  documentDigest: Digest
  revision: number
  updatedAt: string
}
export type V10LoadStatus = 'absent' | 'active' | 'incomplete' | 'corrupt' | 'source-changed' | 'read-error'
export interface V10LoadResult {
  status: V10LoadStatus
  document: AppDataV10 | null
  metadata: V10Activation | null
  raw: string | null
  metadataRaw: string | null
}
export interface V10Receipt {
  raw: string
  digest: Digest
  revision: number
  attemptId: string
  evidenceKey: string
  operation: V10Operation
}
export class V10PersistenceError extends Error {
  constructor(readonly code: string) { super(code); this.name = 'V10PersistenceError' }
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const digest = (value: unknown): value is Digest =>
  typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value)
const iso = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value

export function parseAppDataV10Raw(raw: string): AppDataV10 {
  const data: unknown = JSON.parse(raw)
  if (!isCompatibleAppDataV10(data)) throw new V10PersistenceError('invalid-document')
  return data
}

export function parseV10ActivationRaw(raw: string): V10Activation {
  const value: unknown = JSON.parse(raw)
  if (!object(value) || Object.keys(value).length !== 9 || value.kind !== 'formal-v10-activation'
    || !['preparing', 'active'].includes(String(value.status))
    || typeof value.attemptId !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.attemptId)
    || value.evidenceKey !== `${V10_BACKUP_PREFIX}${value.attemptId}`
    || !digest(value.sourceV9Digest) || !digest(value.sourceV9ActivationDigest)
    || !digest(value.documentDigest) || !Number.isSafeInteger(value.revision)
    || Number(value.revision) < 0 || !iso(value.updatedAt)) throw new V10PersistenceError('invalid-metadata')
  return value as unknown as V10Activation
}

export function parseV10EvidenceRaw(raw: string, meta: V10Activation): V10Evidence {
  const value: unknown = JSON.parse(raw)
  if (!object(value) || Object.keys(value).length !== 10 || value.kind !== 'v10-transaction-evidence'
    || value.attemptId !== meta.attemptId || !['migration', 'ordinary-update', 'import-json', 'delete-event', 'delete-teaching-session',
      'delete-recurring-lesson', 'permanently-update-lesson', 'permanently-end-lesson',
      'permanently-swap-lessons', 'delete-one-off-lesson', 'delete-project', 'delete-timetable'].includes(String(value.operation))
    || typeof value.sourceV9Raw !== 'string' || typeof value.sourceV9ActivationRaw !== 'string'
    || (value.previousRaw !== null && typeof value.previousRaw !== 'string')
    || (value.previousMetadataRaw !== null && typeof value.previousMetadataRaw !== 'string')
    || typeof value.nextRaw !== 'string' || !digest(value.nextDigest) || !iso(value.createdAt)) {
    throw new V10PersistenceError('invalid-evidence')
  }
  return value as unknown as V10Evidence
}

export function loadAppDataV10(storage: Pick<Storage, 'getItem'>): V10LoadResult {
  let raw: string | null = null
  let metadataRaw: string | null = null
  const result = (status: V10LoadStatus, document: AppDataV10 | null = null,
    metadata: V10Activation | null = null): V10LoadResult => ({ status, document, metadata, raw, metadataRaw })
  try { raw = storage.getItem(APP_DATA_V10_KEY); metadataRaw = storage.getItem(V10_ACTIVATION_KEY) }
  catch { return result('read-error') }
  if (raw === null && metadataRaw === null) return result('absent')
  if (metadataRaw === null) return result('incomplete')
  let metadata: V10Activation
  try { metadata = parseV10ActivationRaw(metadataRaw) }
  catch { return result('corrupt') }
  if (metadata.status !== 'active' || raw === null) return result('incomplete', null, metadata)
  try { return result('active', parseAppDataV10Raw(raw), metadata) }
  catch { return result('corrupt', null, metadata) }
}

/** An active V10 document is writable only while every byte of its V9 source still matches. */
export async function checkV10Evidence(storage: Pick<Storage, 'getItem'>): Promise<V10LoadResult> {
  const loaded = loadAppDataV10(storage)
  if (loaded.status !== 'active' || !loaded.raw || !loaded.metadata || !loaded.metadataRaw) return loaded
  try {
    const meta = loaded.metadata
    const evidenceRaw = storage.getItem(meta.evidenceKey)
    if (!evidenceRaw) return { ...loaded, status: 'incomplete' }
    const evidence = parseV10EvidenceRaw(evidenceRaw, meta)
    if (evidence.nextRaw !== loaded.raw || evidence.nextDigest !== meta.documentDigest
      || await fingerprintV7Raw(loaded.raw) !== meta.documentDigest
      || await fingerprintV7Raw(evidence.sourceV9Raw) !== meta.sourceV9Digest
      || await fingerprintV7Raw(evidence.sourceV9ActivationRaw) !== meta.sourceV9ActivationDigest) {
      return { ...loaded, status: 'corrupt' }
    }
    if (storage.getItem(APP_DATA_V9_KEY) !== evidence.sourceV9Raw
      || storage.getItem(V9_ACTIVATION_KEY) !== evidence.sourceV9ActivationRaw) {
      return { ...loaded, status: 'source-changed' }
    }
    if (storage.getItem(APP_DATA_V10_KEY) !== loaded.raw
      || storage.getItem(V10_ACTIVATION_KEY) !== loaded.metadataRaw
      || storage.getItem(meta.evidenceKey) !== evidenceRaw) return { ...loaded, status: 'incomplete' }
    return loaded
  } catch { return { ...loaded, status: 'corrupt' } }
}

async function verifiedWrite(storage: Store, key: string, raw: string, code: string) {
  try { storage.setItem(key, raw) }
  catch { throw new V10PersistenceError(code) }
  try { if (storage.getItem(key) === raw) return }
  catch { /* Preserve evidence and fail closed. */ }
  throw new V10PersistenceError(`${code}-readback`)
}

/** Explicit opt-in. Never mutates V9, including its activation and backups. */
export async function activateV10FromV9(storage: EnumerableStore): Promise<V10Receipt> {
  return withV8StorageLock(async () => {
    assertNoV12Writer(storage)
    const existing = loadAppDataV10(storage)
    if (existing.status === 'active') {
      const checked = await checkV10Evidence(storage)
      if (checked.status !== 'active' || !checked.raw || !checked.metadata) throw new V10PersistenceError(checked.status)
      return { raw: checked.raw, digest: checked.metadata.documentDigest, revision: checked.metadata.revision,
        attemptId: checked.metadata.attemptId, evidenceKey: checked.metadata.evidenceKey, operation: 'migration' }
    }
    if (existing.status === 'incomplete' && existing.metadata?.status === 'preparing'
      && existing.metadataRaw && existing.metadata.revision === 0) {
      const meta = existing.metadata
      const evidenceRaw = storage.getItem(meta.evidenceKey)
      if (!evidenceRaw) throw new V10PersistenceError('unresolved-v10-evidence')
      let evidence: V10Evidence
      try { evidence = parseV10EvidenceRaw(evidenceRaw, meta) }
      catch { throw new V10PersistenceError('unresolved-v10-evidence') }
      if (evidence.operation !== 'migration' || evidence.previousRaw !== null
        || evidence.previousMetadataRaw !== null
        || storage.getItem(APP_DATA_V9_KEY) !== evidence.sourceV9Raw
        || storage.getItem(V9_ACTIVATION_KEY) !== evidence.sourceV9ActivationRaw
        || await fingerprintV7Raw(evidence.sourceV9Raw) !== meta.sourceV9Digest
        || await fingerprintV7Raw(evidence.sourceV9ActivationRaw) !== meta.sourceV9ActivationDigest
        || await fingerprintV7Raw(evidence.nextRaw) !== meta.documentDigest
        || existing.raw !== null && existing.raw !== evidence.nextRaw) {
        throw new V10PersistenceError('unresolved-v10-evidence')
      }
      parseAppDataV10Raw(evidence.nextRaw)
      if (existing.raw === null) await verifiedWrite(storage, APP_DATA_V10_KEY, evidence.nextRaw, 'write-failure')
      if (storage.getItem(V10_ACTIVATION_KEY) !== existing.metadataRaw
        || storage.getItem(APP_DATA_V9_KEY) !== evidence.sourceV9Raw
        || storage.getItem(V9_ACTIVATION_KEY) !== evidence.sourceV9ActivationRaw) {
        throw new V10PersistenceError('source-changed')
      }
      await verifiedWrite(storage, V10_ACTIVATION_KEY, JSON.stringify({ ...meta, status: 'active' }), 'activation-failure')
      if ((await checkV10Evidence(storage)).status !== 'active') throw new V10PersistenceError('readback-failure')
      return { raw: evidence.nextRaw, digest: evidence.nextDigest, revision: 0,
        attemptId: meta.attemptId, evidenceKey: meta.evidenceKey, operation: 'migration' }
    }
    if (existing.status !== 'absent') throw new V10PersistenceError('unresolved-v10-evidence')
    for (let index = 0; index < storage.length; index += 1) {
      if (storage.key(index)?.startsWith(V10_BACKUP_PREFIX)) throw new V10PersistenceError('unresolved-v10-evidence')
    }
    const source = loadAppDataV9(storage)
    if (source.status !== 'active' || !source.document || !source.rawDocument || !source.rawMetadata
      || !(await checkV9WriteEvidence(storage, source.rawDocument, source.rawMetadata))) {
      throw new V10PersistenceError('invalid-v9-source')
    }
    const candidate = migrateV9ToV10Candidate(source.document)
    const raw = JSON.stringify(candidate)
    parseAppDataV10Raw(raw)
    const sourceDigest = await fingerprintV7Raw(source.rawDocument)
    const sourceActivationDigest = await fingerprintV7Raw(source.rawMetadata)
    const nextDigest = await fingerprintV7Raw(raw)
    const attemptId = crypto.randomUUID()
    const evidenceKey = `${V10_BACKUP_PREFIX}${attemptId}`
    const now = new Date().toISOString()
    const evidence: V10Evidence = { kind: 'v10-transaction-evidence', attemptId, operation: 'migration',
      sourceV9Raw: source.rawDocument, sourceV9ActivationRaw: source.rawMetadata,
      previousRaw: null, previousMetadataRaw: null, nextRaw: raw, nextDigest, createdAt: now }
    await verifiedWrite(storage, evidenceKey, JSON.stringify(evidence), 'backup-failure')
    if (storage.getItem(APP_DATA_V9_KEY) !== source.rawDocument
      || storage.getItem(V9_ACTIVATION_KEY) !== source.rawMetadata) {
      throw new V10PersistenceError('source-changed')
    }
    const metadata: V10Activation = { kind: 'formal-v10-activation', status: 'preparing', attemptId,
      evidenceKey, sourceV9Digest: sourceDigest, sourceV9ActivationDigest: sourceActivationDigest,
      documentDigest: nextDigest, revision: 0, updatedAt: now }
    const preparingRaw = JSON.stringify(metadata)
    await verifiedWrite(storage, V10_ACTIVATION_KEY, preparingRaw, 'activation-failure')
    if (storage.getItem(APP_DATA_V9_KEY) !== source.rawDocument
      || storage.getItem(V9_ACTIVATION_KEY) !== source.rawMetadata) throw new V10PersistenceError('source-changed')
    await verifiedWrite(storage, APP_DATA_V10_KEY, raw, 'write-failure')
    if (storage.getItem(V10_ACTIVATION_KEY) !== preparingRaw) throw new V10PersistenceError('activation-conflict')
    const activeRaw = JSON.stringify({ ...metadata, status: 'active' })
    await verifiedWrite(storage, V10_ACTIVATION_KEY, activeRaw, 'activation-failure')
    if ((await checkV10Evidence(storage)).status !== 'active') throw new V10PersistenceError('readback-failure')
    return { raw, digest: nextDigest, revision: 0, attemptId, evidenceKey, operation: 'migration' }
  })
}

export interface V10Expected { raw: string; metadataRaw: string; revision: number }

/** Only verified, committed ordinary transactions belong to the normal ten-snapshot pool. */
async function rotateCommittedV10Backups(storage: EnumerableStore): Promise<void> {
  const loaded = await checkV10Evidence(storage)
  if (loaded.status !== 'active' || !loaded.metadata || !loaded.raw) return
  let meta: V10Activation = loaded.metadata
  let currentRaw = loaded.raw
  const committedOrdinary: string[] = []
  const seen = new Set<string>()
  while (!seen.has(meta.evidenceKey) && seen.size < 1000) {
    seen.add(meta.evidenceKey)
    const evidenceRaw = storage.getItem(meta.evidenceKey)
    if (!evidenceRaw) break
    let evidence: V10Evidence
    try { evidence = parseV10EvidenceRaw(evidenceRaw, meta) }
    catch { break }
    if (evidence.nextRaw !== currentRaw || await fingerprintV7Raw(currentRaw) !== meta.documentDigest) break
    if (evidence.operation === 'ordinary-update') committedOrdinary.push(meta.evidenceKey)
    if (!evidence.previousRaw || !evidence.previousMetadataRaw) break
    let previous: V10Activation
    try { previous = parseV10ActivationRaw(evidence.previousMetadataRaw) }
    catch { break }
    if (previous.status !== 'active' || previous.revision !== meta.revision - 1
      || previous.sourceV9Digest !== meta.sourceV9Digest
      || previous.sourceV9ActivationDigest !== meta.sourceV9ActivationDigest) break
    currentRaw = evidence.previousRaw
    meta = previous
  }
  for (const key of committedOrdinary.slice(10)) {
    try { storage.removeItem(key) } catch { /* Retain extra backups if rotation fails. */ }
  }
}

async function persistV10Raw(storage: EnumerableStore, current: AppDataV10,
  candidate: string | ((current: AppDataV10) => AppDataV10),
  expected: V10Expected, operation: V10Operation): Promise<V10Receipt> {
  return withV8StorageLock(async () => {
    assertNoV12Writer(storage)
    const loaded = await checkV10Evidence(storage)
    if (loaded.status !== 'active' || !loaded.raw || !loaded.metadataRaw || !loaded.metadata
      || loaded.raw !== expected.raw || loaded.metadataRaw !== expected.metadataRaw
      || loaded.metadata.revision !== expected.revision
      || JSON.stringify(current) !== JSON.stringify(loaded.document)) throw new V10PersistenceError('stale-snapshot')
    // Domain commands are rebuilt against the verified source inside the same Web Lock.
    const nextRaw = typeof candidate === 'string' ? candidate : JSON.stringify(candidate(loaded.document!))
    const next = parseAppDataV10Raw(nextRaw)
    if (operation === 'ordinary-update' && !isSafeAppDataV10Update(current, next)) {
      throw new V10PersistenceError('unsafe-update')
    }
    const nextDigest = await fingerprintV7Raw(nextRaw)
    const attemptId = crypto.randomUUID()
    const evidenceKey = `${V10_BACKUP_PREFIX}${attemptId}`
    const evidence: V10Evidence = { kind: 'v10-transaction-evidence', attemptId, operation,
      sourceV9Raw: storage.getItem(APP_DATA_V9_KEY)!,
      sourceV9ActivationRaw: storage.getItem(V9_ACTIVATION_KEY)!,
      previousRaw: expected.raw, previousMetadataRaw: expected.metadataRaw,
      nextRaw, nextDigest, createdAt: new Date().toISOString() }
    await verifiedWrite(storage, evidenceKey, JSON.stringify(evidence), 'backup-failure')
    const beforeWrite = await checkV10Evidence(storage)
    if (beforeWrite.status !== 'active' || beforeWrite.raw !== expected.raw
      || beforeWrite.metadataRaw !== expected.metadataRaw) throw new V10PersistenceError('source-changed')
    const updated: V10Activation = { ...loaded.metadata, status: 'preparing', attemptId, evidenceKey,
      documentDigest: nextDigest, revision: expected.revision + 1, updatedAt: evidence.createdAt }
    await verifiedWrite(storage, V10_ACTIVATION_KEY, JSON.stringify(updated), 'activation-failure')
    if (storage.getItem(APP_DATA_V9_KEY) !== evidence.sourceV9Raw
      || storage.getItem(V9_ACTIVATION_KEY) !== evidence.sourceV9ActivationRaw) {
      throw new V10PersistenceError('source-changed')
    }
    await verifiedWrite(storage, APP_DATA_V10_KEY, nextRaw, 'write-failure')
    const activeRaw = JSON.stringify({ ...updated, status: 'active' })
    await verifiedWrite(storage, V10_ACTIVATION_KEY, activeRaw, 'activation-failure')
    const readback = await checkV10Evidence(storage)
    if (readback.status !== 'active' || readback.raw !== nextRaw || readback.metadataRaw !== activeRaw
      || readback.metadata?.attemptId !== attemptId) throw new V10PersistenceError('readback-failure')
    try { await rotateCommittedV10Backups(storage) }
    catch { /* A committed receipt is never downgraded by best-effort rotation. */ }
    return { raw: nextRaw, digest: nextDigest, revision: updated.revision, attemptId,
      evidenceKey, operation }
  })
}

export async function persistAppDataV10(storage: EnumerableStore, current: AppDataV10, next: AppDataV10,
  expected: V10Expected, operation: Exclude<V10Operation, 'migration' | 'import-json' | 'delete-event' | 'delete-teaching-session'> = 'ordinary-update') {
  if (!isCompatibleAppDataV10(current) || !isCompatibleAppDataV10(next)) throw new V10PersistenceError('invalid-document')
  if (JSON.stringify([current.unitProgressStates, current.teachingSessions])
    !== JSON.stringify([next.unitProgressStates, next.teachingSessions])) {
    throw new V10PersistenceError('use-teaching-command-route')
  }
  if (!isSafeAppDataV10Update(current, next)) throw new V10PersistenceError('unsafe-update')
  return persistV10Raw(storage, current, JSON.stringify(next), expected, operation)
}

/** Native V10 Domain route; no V9 projection or caller-supplied candidate is accepted. */
export async function persistTeachingMutationV10(storage: EnumerableStore, current: AppDataV10,
  command: TeachingMutationV10, expected: V10Expected) {
  const captured = structuredClone(command)
  return persistV10Raw(storage, current,
    (verified) => applyTeachingMutationV10(verified, captured, expected.revision), expected, 'ordinary-update')
}

/** Independent deletion authority. Exact one-row difference is built and checked before backup. */
export async function persistTeachingSessionDeletionV10(storage: EnumerableStore, current: AppDataV10,
  authorization: TeachingSessionDeleteAuthorizationV10, expected: V10Expected) {
  const captured = structuredClone(authorization)
  return persistV10Raw(storage, current,
    (verified) => prepareTeachingSessionDeletionV10(verified, captured, expected.revision),
    expected, 'delete-teaching-session')
}

export async function persistAuthorizedEventDeletionV10(storage: EnumerableStore, current: AppDataV10,
  authorization: EventV9DeleteAuthorization, expected: V10Expected) {
  if (authorization.originalRevision !== expected.revision) throw new V10PersistenceError('stale-snapshot')
  const legacy = projectV10ToV9(current)
  const deleted = prepareEventDeletionV9(legacy, authorization)
  if (!isExactAppDataV9EventDeletion(legacy, deleted, authorization.eventId)) {
    throw new V10PersistenceError('unsafe-event-deletion')
  }
  const next = mergeV9ResultIntoV10(current, deleted)
  return persistV10Raw(storage, current, JSON.stringify(next), expected, 'delete-event')
}

export async function importAppDataV10(storage: EnumerableStore, current: AppDataV10, raw: string,
  expected: V10Expected) {
  parseAppDataV10Raw(raw)
  return persistV10Raw(storage, current, raw, expected, 'import-json')
}

/** Read-only evidence export; it is not automatic recovery. */
export function exportV10RecoveryEvidence(storage: Pick<Storage, 'getItem' | 'key' | 'length'>): string {
  const entries: Array<[string, string]> = []
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (key && (key.startsWith('aster-timetable-') || key.startsWith('toki-v'))) {
      const raw = storage.getItem(key)
      if (raw === null) throw new V10PersistenceError('evidence-changed')
      entries.push([key, raw])
    }
  }
  return JSON.stringify({ kind: 'toki-v10-recovery-export', entries })
}
