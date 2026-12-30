import { safeV13Ordinary, noArchivedWritesV13, isSafeRelinkV13, isSafeArchiveV13 } from './subjectPlansV13'
import { isSafeOutlineSubjectChangeV12, isSafeSubjectPlansDeletionV12 } from './subjectPlansV12'
import { assertNoV12Writer, isV12StorageKey } from './v12Keys'
import { isSafeOutlineDeletionV11 } from './outlineDeletionV11'
import { fingerprintV7Raw } from './activationV8'
import { migrateV10ToV11Candidate } from './migrateV10ToV11'
import { migrateV9ToV10Candidate } from './migrateV9ToV10'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY, createEmptyAppDataV9 } from './storageV9'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY } from './v10Keys'
import { checkV10Evidence } from './storageV10'
import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY, V11_BACKUP_PREFIX, V11_RESOLUTION_PREFIX } from './v11Keys'
import { isCompatibleTeachingData, isSafeAppDataV11Update } from './validators/v11'
import { withV11StorageLock, v11StorageScope } from './v11StorageScope'
import type { AppDataV11 } from '../types/v11'
import { isSafeManagementV11, managementOperationsV11, type V11ManagementOperation } from './managementV11'

export { APP_DATA_V11_KEY, V11_ACTIVATION_KEY, V11_BACKUP_PREFIX, V11_RESOLUTION_PREFIX } from './v11Keys'
type Digest = `sha256:${string}`
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
export type V11Operation = 'migration' | 'fresh' | 'ordinary-update' | 'delete-teaching-session' | 'delete-course-outline' | 'change-outline-subject' | 'delete-subject-outlines' | 'relink-outline-subject' | 'archive-subject'
  | 'import-json' | 'restore' | V11ManagementOperation
export interface V11Evidence {
  kind: 'v11-transaction-evidence'
  attemptId: string
  operation: V11Operation
  sourceV10Raw: string | null
  sourceV10MetadataRaw: string | null
  previousRaw: string | null
  previousMetadataRaw: string | null
  nextRaw: string
  nextDigest: Digest
  createdAt: string
}
export interface V11Activation {
  kind: 'formal-v11-activation'
  status: 'preparing' | 'active' | 'aborted'
  attemptId: string
  evidenceKey: string
  sourceV10Digest: Digest | null
  sourceV10MetadataDigest: Digest | null
  documentDigest: Digest
  revision: number
  updatedAt: string
}
export type V11LoadStatus = 'absent' | 'active' | 'incomplete' | 'aborted' | 'corrupt' | 'source-changed' | 'read-error'
export interface V11LoadResult {
  status: V11LoadStatus
  document: AppDataV11 | null
  raw: string | null
  metadata: V11Activation | null
  metadataRaw: string | null
}
export interface V11Expected { raw: string; metadataRaw: string; revision: number }
export interface V11Receipt { raw: string; digest: Digest; revision: number; attemptId: string;
  evidenceKey: string; operation: V11Operation }
export interface V11MigrationPreflight {
  sourceRaw: string
  sourceMetadataRaw: string
  sourceRevision: number
  candidateRaw: string
  candidateDigest: Digest
}
export interface V11ReplacementPreview {
  identity: Digest
  revision: number
  changedDataKeys: string[]
  removedIds: string[]
}
export class V11PersistenceError extends Error {
  constructor(readonly code: string) { super(code); this.name = 'V11PersistenceError' }
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const digest = (v: unknown): v is Digest => typeof v === 'string' && /^sha256:[0-9a-f]{64}$/.test(v)
const iso = (v: unknown): v is string => typeof v === 'string'
  && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v
const exactKeys = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && Object.keys(v).every((key) => keys.includes(key))
const operations: V11Operation[] = ['migration', 'fresh', 'ordinary-update', 'delete-teaching-session', 'delete-course-outline', 'change-outline-subject', 'delete-subject-outlines', 'relink-outline-subject', 'archive-subject', 'import-json', 'restore', ...managementOperationsV11]

export function parseTeachingDataRaw(raw: string): AppDataV11 {
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new V11PersistenceError('invalid-document') }
  if (!isCompatibleTeachingData(value)) throw new V11PersistenceError('invalid-document')
  return value
}
/** A storage scope pins the canonical document version, including Recovery candidates. */
export function parseScopedTeachingDataRaw(storage: object, raw: string): AppDataV11 {
  const data = parseTeachingDataRaw(raw)
  if (data.schemaVersion !== (v11StorageScope(storage)?.documentVersion ?? 11)) throw new V11PersistenceError('wrong-document-version')
  return data
}
/** Strict legacy reader; shared Host internals use the version-dispatched parser. */
export function parseAppDataV11Raw(raw: string): AppDataV11 {
  const data = parseTeachingDataRaw(raw)
  if (data.schemaVersion !== 11) throw new V11PersistenceError('invalid-document')
  return data
}
export function parseV11ActivationRaw(raw: string): V11Activation {
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new V11PersistenceError('invalid-metadata') }
  if (!object(value) || !exactKeys(value, ['kind', 'status', 'attemptId', 'evidenceKey',
    'sourceV10Digest', 'sourceV10MetadataDigest', 'documentDigest', 'revision', 'updatedAt'])
    || value.kind !== 'formal-v11-activation' || !['preparing', 'active', 'aborted'].includes(String(value.status))
    || typeof value.attemptId !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.attemptId)
    || value.evidenceKey !== `${V11_BACKUP_PREFIX}${value.attemptId}`
    || value.sourceV10Digest !== null && !digest(value.sourceV10Digest)
    || value.sourceV10MetadataDigest !== null && !digest(value.sourceV10MetadataDigest)
    || (value.sourceV10Digest === null) !== (value.sourceV10MetadataDigest === null)
    || !digest(value.documentDigest) || !Number.isSafeInteger(value.revision)
    || Number(value.revision) < 0 || !iso(value.updatedAt)) throw new V11PersistenceError('invalid-metadata')
  return value as unknown as V11Activation
}
export function parseV11EvidenceRaw(raw: string, meta: V11Activation): V11Evidence {
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new V11PersistenceError('invalid-evidence') }
  if (!object(value) || !exactKeys(value, ['kind', 'attemptId', 'operation', 'sourceV10Raw',
    'sourceV10MetadataRaw', 'previousRaw', 'previousMetadataRaw', 'nextRaw', 'nextDigest', 'createdAt'])
    || value.kind !== 'v11-transaction-evidence' || value.attemptId !== meta.attemptId
    || !operations.includes(value.operation as V11Operation)
    || value.sourceV10Raw !== null && typeof value.sourceV10Raw !== 'string'
    || value.sourceV10MetadataRaw !== null && typeof value.sourceV10MetadataRaw !== 'string'
    || (value.sourceV10Raw === null) !== (value.sourceV10MetadataRaw === null)
    || value.previousRaw !== null && typeof value.previousRaw !== 'string'
    || value.previousMetadataRaw !== null && typeof value.previousMetadataRaw !== 'string'
    || (value.previousRaw === null) !== (value.previousMetadataRaw === null)
    || typeof value.nextRaw !== 'string' || !digest(value.nextDigest) || !iso(value.createdAt)) {
    throw new V11PersistenceError('invalid-evidence')
  }
  return value as unknown as V11Evidence
}

export function loadAppDataV11(storage: Pick<Storage, 'getItem'>): V11LoadResult {
  let raw: string | null = null
  let metadataRaw: string | null = null
  const result = (status: V11LoadStatus, document: AppDataV11 | null = null,
    metadata: V11Activation | null = null): V11LoadResult => ({ status, document, raw, metadata, metadataRaw })
  try { raw = storage.getItem(APP_DATA_V11_KEY); metadataRaw = storage.getItem(V11_ACTIVATION_KEY) }
  catch { return result('read-error') }
  if (raw === null && metadataRaw === null) return result('absent')
  if (metadataRaw === null) return result('incomplete')
  let meta: V11Activation
  try { meta = parseV11ActivationRaw(metadataRaw) } catch { return result('corrupt') }
  if (meta.status === 'aborted') return result('aborted', null, meta)
  if (meta.status !== 'active' || raw === null) return result('incomplete', null, meta)
  try {
    const document = parseScopedTeachingDataRaw(storage, raw)
    return result('active', document, meta)
  }
  catch { return result('corrupt', null, meta) }
}

/** Every read and write checks exact V10 source bytes; old V10 writers are not blocked by V11 keys. */
export async function checkV11Evidence(storage: Pick<Storage, 'getItem' | 'key' | 'length'>): Promise<V11LoadResult> {
  const loaded = loadAppDataV11(storage)
  if (loaded.status !== 'active' || !loaded.raw || !loaded.metadata || !loaded.metadataRaw) return loaded
  try {
    const meta = loaded.metadata
    const evidenceRaw = storage.getItem(meta.evidenceKey)
    if (!evidenceRaw) return { ...loaded, status: 'incomplete' }
    const evidence = parseV11EvidenceRaw(evidenceRaw, meta)
    if (evidence.nextRaw !== loaded.raw || evidence.nextDigest !== meta.documentDigest
      || await fingerprintV7Raw(loaded.raw) !== meta.documentDigest
      || (evidence.sourceV10Raw === null) !== (meta.sourceV10Digest === null)
      || evidence.sourceV10Raw !== null && await fingerprintV7Raw(evidence.sourceV10Raw) !== meta.sourceV10Digest
      || evidence.sourceV10MetadataRaw !== null
        && await fingerprintV7Raw(evidence.sourceV10MetadataRaw) !== meta.sourceV10MetadataDigest) {
      return { ...loaded, status: 'corrupt' }
    }
    if (evidence.sourceV10Raw === null) {
      if (storage.getItem(APP_DATA_V10_KEY) !== null || storage.getItem(V10_ACTIVATION_KEY) !== null
        || storage.getItem(APP_DATA_V9_KEY) !== null || storage.getItem(V9_ACTIVATION_KEY) !== null) {
        return { ...loaded, status: 'source-changed' }
      }
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index)
        if (key && !isV12StorageKey(key) && (key.startsWith('aster-timetable-') && key !== APP_DATA_V11_KEY
          && key !== V11_ACTIVATION_KEY || key.startsWith('toki-v') && !key.startsWith('toki-v11-'))) {
          return { ...loaded, status: 'source-changed' }
        }
      }
    } else {
      const source = await checkV10Evidence(storage)
      if (source.status !== 'active' || source.raw !== evidence.sourceV10Raw
        || source.metadataRaw !== evidence.sourceV10MetadataRaw) return { ...loaded, status: 'source-changed' }
    }
    if (storage.getItem(APP_DATA_V11_KEY) !== loaded.raw
      || storage.getItem(V11_ACTIVATION_KEY) !== loaded.metadataRaw
      || storage.getItem(meta.evidenceKey) !== evidenceRaw) return { ...loaded, status: 'incomplete' }
    const committed = new Set<string>()
    let chainMeta = meta
    let chainRaw = loaded.raw
    while (!committed.has(chainMeta.evidenceKey) && committed.size < 1000) {
      const raw = storage.getItem(chainMeta.evidenceKey)
      if (!raw) break // An old ordinary backup may have been rotated.
      const entry = parseV11EvidenceRaw(raw, chainMeta)
      if (entry.nextRaw !== chainRaw) return { ...loaded, status: 'corrupt' }
      committed.add(chainMeta.evidenceKey)
      if (!entry.previousRaw || !entry.previousMetadataRaw) break
      chainMeta = parseV11ActivationRaw(entry.previousMetadataRaw)
      chainRaw = entry.previousRaw
    }
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index)
      if (key?.startsWith(APP_DATA_V11_KEY) && key !== APP_DATA_V11_KEY && key !== V11_ACTIVATION_KEY) {
        return { ...loaded, status: 'corrupt' }
      }
      if (key?.startsWith(V11_RESOLUTION_PREFIX)
        && storage.getItem(`${V11_BACKUP_PREFIX}${key.slice(V11_RESOLUTION_PREFIX.length)}`) === null) {
        return { ...loaded, status: 'corrupt' }
      }
      if (!key?.startsWith(V11_BACKUP_PREFIX) || committed.has(key)) continue
      const extraRaw = storage.getItem(key)
      if (!extraRaw) return { ...loaded, status: 'incomplete' }
      let extra: V11Evidence
      try { extra = JSON.parse(extraRaw) as V11Evidence } catch { return { ...loaded, status: 'corrupt' } }
      const resolutionRaw = storage.getItem(`${V11_RESOLUTION_PREFIX}${extra.attemptId}`)
      if (resolutionRaw) {
        let resolution: unknown
        try { resolution = JSON.parse(resolutionRaw) } catch { return { ...loaded, status: 'corrupt' } }
        if (!object(resolution) || resolution.kind !== 'v11-aborted-attempt'
          || resolution.attemptId !== extra.attemptId
          || resolution.evidenceDigest !== await fingerprintV7Raw(extraRaw)
          || resolution.previousRaw !== extra.previousRaw
          || resolution.previousMetadataRaw !== extra.previousMetadataRaw
          || !iso(resolution.confirmedAt)) return { ...loaded, status: 'corrupt' }
        continue
      }
      if (extra.operation === 'ordinary-update' || extra.previousRaw === loaded.raw
        && extra.previousMetadataRaw === loaded.metadataRaw) return { ...loaded, status: 'incomplete' }
    }
    return loaded
  } catch { return { ...loaded, status: 'corrupt' } }
}

async function verifiedWrite(storage: Store, key: string, raw: string, code: string): Promise<void> {
  try { storage.setItem(key, raw) } catch { throw new V11PersistenceError(code) }
  try { if (storage.getItem(key) === raw) return } catch { /* preserve bytes and fail closed */ }
  throw new V11PersistenceError(`${code}-readback`)
}
function otherEvidence(storage: Store): boolean {
  for (let i = 0; i < storage.length; i++) {
    if (storage.key(i)?.startsWith(V11_BACKUP_PREFIX)
      || storage.key(i)?.startsWith(V11_RESOLUTION_PREFIX)) return true
  }
  return false
}
function anyAppEvidence(storage: Store): boolean {
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key?.startsWith('aster-timetable-') || key?.startsWith('toki-v')) return true
  }
  return false
}
function receipt(raw: string, meta: V11Activation, operation: V11Operation): V11Receipt {
  return { raw, digest: meta.documentDigest, revision: meta.revision, attemptId: meta.attemptId,
    evidenceKey: meta.evidenceKey, operation }
}

/** Rotation affects only verified ordinary snapshots; activation and high-risk evidence are retained. */
async function rotateCommittedV11Backups(storage: Store): Promise<void> {
  const loaded = await checkV11Evidence(storage)
  if (loaded.status !== 'active' || !loaded.metadata || !loaded.raw) return
  let meta = loaded.metadata
  let currentRaw = loaded.raw
  const ordinary: string[] = []
  const seen = new Set<string>()
  while (!seen.has(meta.evidenceKey) && seen.size < 1000) {
    seen.add(meta.evidenceKey)
    const evidenceRaw = storage.getItem(meta.evidenceKey)
    if (!evidenceRaw) break
    let evidence: V11Evidence
    try { evidence = parseV11EvidenceRaw(evidenceRaw, meta) } catch { break }
    if (evidence.nextRaw !== currentRaw || await fingerprintV7Raw(currentRaw) !== meta.documentDigest) break
    if (evidence.operation === 'ordinary-update' || evidence.operation === 'management-update') ordinary.push(meta.evidenceKey)
    if (!evidence.previousRaw || !evidence.previousMetadataRaw) break
    let previous: V11Activation
    try { previous = parseV11ActivationRaw(evidence.previousMetadataRaw) } catch { break }
    if (previous.status !== 'active' || previous.revision !== meta.revision - 1
      || previous.sourceV10Digest !== meta.sourceV10Digest
      || previous.sourceV10MetadataDigest !== meta.sourceV10MetadataDigest) break
    currentRaw = evidence.previousRaw
    meta = previous
  }
  for (const key of ordinary.slice(10)) {
    try { storage.removeItem(key) } catch { /* Retain extra backups on rotation failure. */ }
  }
}

/** Read-only and deterministic. The returned exact source must be supplied at activation. */
export async function preflightV11Migration(storage: Pick<Storage, 'getItem' | 'key' | 'length'>): Promise<V11MigrationPreflight> {
  const source = await checkV10Evidence(storage)
  if (source.status !== 'active' || !source.document || !source.raw
    || !source.metadataRaw || !source.metadata) throw new V11PersistenceError('invalid-v10-source')
  const candidateRaw = JSON.stringify(migrateV10ToV11Candidate(source.document))
  const candidateDigest = await fingerprintV7Raw(candidateRaw)
  const repeat = await checkV10Evidence(storage)
  if (repeat.status !== 'active' || repeat.raw !== source.raw
    || repeat.metadataRaw !== source.metadataRaw) throw new V11PersistenceError('source-changed')
  return { sourceRaw: source.raw, sourceMetadataRaw: source.metadataRaw,
    sourceRevision: source.metadata.revision, candidateRaw, candidateDigest }
}

/** Explicit fixture-only activation API; never called from the production Runtime Gate. */
export async function activateV11FromV10(storage: Store, preflight: V11MigrationPreflight): Promise<V11Receipt> {
  return withV11StorageLock(storage, async () => {
    if ((v11StorageScope(storage)?.documentVersion ?? 11) === 11) assertNoV12Writer(storage)
    const existing = await checkV11Evidence(storage)
    if (existing.status === 'active' && existing.raw && existing.metadata) {
      const sourceDigest = await fingerprintV7Raw(preflight.sourceRaw)
      if (existing.metadata.sourceV10Digest !== sourceDigest) throw new V11PersistenceError('stale-source-preview')
      return receipt(existing.raw, existing.metadata, 'migration')
    }
    if (existing.status !== 'absent' || otherEvidence(storage)) throw new V11PersistenceError('unresolved-v11-evidence')
    const source = await checkV10Evidence(storage)
    if (source.status !== 'active' || !source.document || !source.raw || !source.metadataRaw
      || !source.metadata || source.raw !== preflight.sourceRaw
      || source.metadataRaw !== preflight.sourceMetadataRaw
      || source.metadata.revision !== preflight.sourceRevision) {
      throw new V11PersistenceError('invalid-v10-source')
    }
    const nextRaw = JSON.stringify(migrateV10ToV11Candidate(source.document))
    if (nextRaw !== preflight.candidateRaw
      || await fingerprintV7Raw(nextRaw) !== preflight.candidateDigest) {
      throw new V11PersistenceError('stale-candidate-preview')
    }
    return beginActivation(storage, 'migration', source.raw, source.metadataRaw, nextRaw)
  })
}

/** Fresh initialization is allowed only when all older keys and evidence are absent. */
export async function initializeFreshV11(storage: Store): Promise<V11Receipt> {
  return withV11StorageLock(storage, async () => {
    if ((v11StorageScope(storage)?.documentVersion ?? 11) === 11) assertNoV12Writer(storage)
    if (loadAppDataV11(storage).status !== 'absent' || anyAppEvidence(storage)
      || storage.getItem(APP_DATA_V9_KEY) !== null || storage.getItem(V9_ACTIVATION_KEY) !== null
      || storage.getItem(APP_DATA_V10_KEY) !== null || storage.getItem(V10_ACTIVATION_KEY) !== null) {
      throw new V11PersistenceError('existing-source-evidence')
    }
    const empty = migrateV10ToV11Candidate(migrateV9ToV10Candidate(createEmptyAppDataV9()))
    const nextRaw = JSON.stringify({ ...empty, schemaVersion: v11StorageScope(storage)?.documentVersion ?? 11, ...(v11StorageScope(storage)?.documentVersion === 13 ? { outlineSubjectBindings: [] } : {}) })
    return beginActivation(storage, 'fresh', null, null, nextRaw)
  })
}

async function beginActivation(storage: Store, operation: 'migration' | 'fresh', sourceRaw: string | null,
  sourceMetadataRaw: string | null, nextRaw: string): Promise<V11Receipt> {
  parseScopedTeachingDataRaw(storage, nextRaw)
  const nextDigest = await fingerprintV7Raw(nextRaw)
  const attemptId = crypto.randomUUID()
  const evidenceKey = `${V11_BACKUP_PREFIX}${attemptId}`
  const now = new Date().toISOString()
  const evidence: V11Evidence = { kind: 'v11-transaction-evidence', attemptId, operation,
    sourceV10Raw: sourceRaw, sourceV10MetadataRaw: sourceMetadataRaw, previousRaw: null,
    previousMetadataRaw: null, nextRaw, nextDigest, createdAt: now }
  await verifiedWrite(storage, evidenceKey, JSON.stringify(evidence), 'backup-failure')
  if (sourceRaw !== null) {
    const checked = await checkV10Evidence(storage)
    if (checked.status !== 'active' || checked.raw !== sourceRaw
      || checked.metadataRaw !== sourceMetadataRaw) throw new V11PersistenceError('source-changed')
  } else if (storage.getItem(APP_DATA_V9_KEY) !== null || storage.getItem(APP_DATA_V10_KEY) !== null) {
    throw new V11PersistenceError('source-changed')
  }
  const meta: V11Activation = { kind: 'formal-v11-activation', status: 'preparing', attemptId, evidenceKey,
    sourceV10Digest: sourceRaw === null ? null : await fingerprintV7Raw(sourceRaw),
    sourceV10MetadataDigest: sourceMetadataRaw === null ? null : await fingerprintV7Raw(sourceMetadataRaw),
    documentDigest: nextDigest, revision: 0, updatedAt: now }
  const preparingRaw = JSON.stringify(meta)
  await verifiedWrite(storage, V11_ACTIVATION_KEY, preparingRaw, 'activation-failure')
  await verifiedWrite(storage, APP_DATA_V11_KEY, nextRaw, 'candidate-failure')
  if (storage.getItem(V11_ACTIVATION_KEY) !== preparingRaw) throw new V11PersistenceError('activation-conflict')
  if (sourceRaw !== null) {
    const checked = await checkV10Evidence(storage)
    if (checked.status !== 'active' || checked.raw !== sourceRaw
      || checked.metadataRaw !== sourceMetadataRaw) throw new V11PersistenceError('source-changed')
  }
  const activeRaw = JSON.stringify({ ...meta, status: 'active' })
  await verifiedWrite(storage, V11_ACTIVATION_KEY, activeRaw, 'activation-failure')
  const checked = await checkV11Evidence(storage)
  if (checked.status !== 'active' || checked.raw !== nextRaw || checked.metadataRaw !== activeRaw) {
    throw new V11PersistenceError('receipt-failure')
  }
  return receipt(nextRaw, { ...meta, status: 'active' }, operation)
}

export async function persistAppDataV11(storage: Store, current: AppDataV11,
  mutation: (verified: AppDataV11) => AppDataV11, expected: V11Expected,
  operation: Exclude<V11Operation, 'migration' | 'fresh'> = 'ordinary-update'): Promise<V11Receipt> {
  if (!operations.includes(operation)) throw new V11PersistenceError('invalid-operation')
  return withV11StorageLock(storage, async () => {
    if ((v11StorageScope(storage)?.documentVersion ?? 11) === 11) assertNoV12Writer(storage)
    const loaded = await checkV11Evidence(storage)
    if (loaded.status !== 'active' || !loaded.document || !loaded.raw || !loaded.metadata
      || !loaded.metadataRaw || loaded.raw !== expected.raw || loaded.metadataRaw !== expected.metadataRaw
      || loaded.metadata.revision !== expected.revision
      || JSON.stringify(current) !== JSON.stringify(loaded.document)) throw new V11PersistenceError('stale-or-diverged')
    const next = mutation(structuredClone(loaded.document))
    if (next.schemaVersion !== loaded.document.schemaVersion || !isCompatibleTeachingData(next)
      || loaded.document.schemaVersion === 13 && !['relink-outline-subject', 'archive-subject', 'delete-course-outline', 'delete-timetable', 'delete-subject-outlines', 'import-json', 'restore'].includes(operation) && !safeV13Ordinary(loaded.document, next)
      || operation === 'ordinary-update'
      && (!isSafeAppDataV11Update(loaded.document, next) || !safeV13Ordinary(loaded.document, next))
      || operation === 'relink-outline-subject' && !isSafeRelinkV13(loaded.document, next)
      || operation === 'archive-subject' && !isSafeArchiveV13(loaded.document, next)
      || managementOperationsV11.includes(operation as V11ManagementOperation) && operation !== 'delete-timetable' && !noArchivedWritesV13(loaded.document, next)
      || operation === 'change-outline-subject' && !isSafeOutlineSubjectChangeV12(loaded.document, next)
      || operation === 'delete-subject-outlines' && !isSafeSubjectPlansDeletionV12(loaded.document, next)
      || operation === 'delete-course-outline' && !isSafeOutlineDeletionV11(loaded.document, next)
      || managementOperationsV11.includes(operation as V11ManagementOperation)
        && !isSafeManagementV11(loaded.document, next, operation as V11ManagementOperation)) throw new V11PersistenceError('unsafe-update')
    const nextRaw = JSON.stringify(next)
    const nextDigest = await fingerprintV7Raw(nextRaw)
    const attemptId = crypto.randomUUID()
    const evidenceKey = `${V11_BACKUP_PREFIX}${attemptId}`
    const now = new Date().toISOString()
    const previousEvidenceRaw = storage.getItem(loaded.metadata.evidenceKey)
    if (!previousEvidenceRaw) throw new V11PersistenceError('missing-evidence')
    const previous = parseV11EvidenceRaw(previousEvidenceRaw, loaded.metadata)
    const evidence: V11Evidence = { kind: 'v11-transaction-evidence', attemptId, operation,
      sourceV10Raw: previous.sourceV10Raw, sourceV10MetadataRaw: previous.sourceV10MetadataRaw,
      previousRaw: loaded.raw, previousMetadataRaw: loaded.metadataRaw, nextRaw, nextDigest, createdAt: now }
    await verifiedWrite(storage, evidenceKey, JSON.stringify(evidence), 'backup-failure')
    if (storage.getItem(APP_DATA_V11_KEY) !== expected.raw
      || storage.getItem(V11_ACTIVATION_KEY) !== expected.metadataRaw
      || storage.getItem(evidenceKey) !== JSON.stringify(evidence)) throw new V11PersistenceError('source-changed')
    if (previous.sourceV10Raw !== null) {
      const source = await checkV10Evidence(storage)
      if (source.status !== 'active' || source.raw !== previous.sourceV10Raw
        || source.metadataRaw !== previous.sourceV10MetadataRaw) throw new V11PersistenceError('source-changed')
    }
    const preparing: V11Activation = { ...loaded.metadata, status: 'preparing', attemptId,
      evidenceKey, documentDigest: nextDigest, revision: expected.revision + 1, updatedAt: now }
    const preparingRaw = JSON.stringify(preparing)
    await verifiedWrite(storage, V11_ACTIVATION_KEY, preparingRaw, 'activation-failure')
    await verifiedWrite(storage, APP_DATA_V11_KEY, nextRaw, 'candidate-failure')
    if (storage.getItem(V11_ACTIVATION_KEY) !== preparingRaw) throw new V11PersistenceError('activation-conflict')
    if (previous.sourceV10Raw !== null) {
      const source = await checkV10Evidence(storage)
      if (source.status !== 'active' || source.raw !== previous.sourceV10Raw
        || source.metadataRaw !== previous.sourceV10MetadataRaw) throw new V11PersistenceError('source-changed')
    }
    const activeRaw = JSON.stringify({ ...preparing, status: 'active' })
    await verifiedWrite(storage, V11_ACTIVATION_KEY, activeRaw, 'activation-failure')
    const checked = await checkV11Evidence(storage)
    if (checked.status !== 'active' || checked.raw !== nextRaw || checked.metadataRaw !== activeRaw) {
      throw new V11PersistenceError('receipt-failure')
    }
    try { await rotateCommittedV11Backups(storage) } catch { /* Receipt remains committed. */ }
    return receipt(nextRaw, { ...preparing, status: 'active' }, operation)
  })
}

/** Read-only full-replacement preview. The identity binds exact current and candidate bytes. */
export async function prepareV11Replacement(storage: Store, raw: string,
  expected: V11Expected): Promise<V11ReplacementPreview> {
  const candidate = parseTeachingDataRaw(raw)
  const current = await checkV11Evidence(storage)
  if (current.status !== 'active' || !current.document || current.raw !== expected.raw
    || current.metadataRaw !== expected.metadataRaw
    || current.metadata?.revision !== expected.revision) throw new V11PersistenceError('stale-snapshot')
  if (candidate.schemaVersion !== current.document.schemaVersion) throw new V11PersistenceError('wrong-document-version')
  const changedDataKeys = Object.keys(candidate).filter((key) =>
    JSON.stringify(candidate[key as keyof AppDataV11])
      !== JSON.stringify(current.document![key as keyof AppDataV11]))
  const allIds = (data: AppDataV11) => new Set([...data.projects, ...data.timetables,
    ...data.schools, ...data.teachingUnits, ...data.subjects, ...data.teachingUnitSubjects,
    ...data.classes, ...data.recurringLessons, ...data.oneOffLessons, ...data.overrides,
    ...data.events, ...data.teachingProgress, ...data.migrationWarnings,
    ...data.courseOutlines, ...data.outlineRevisions, ...data.classOutlineAssignments,
    ...data.unitProgressStates, ...data.teachingSessions, ...data.teachingTimeGroups, ...(data.outlineSubjectBindings ?? [])].map((x) => x.id))
  const previousIds = allIds(current.document)
  const nextIds = allIds(candidate)
  return { identity: await fingerprintV7Raw(JSON.stringify(v11StorageScope(storage)
      ? [expected.raw, expected.metadataRaw, raw, v11StorageScope(storage)!.id]
      : [expected.raw, expected.metadataRaw, raw])),
    revision: expected.revision, changedDataKeys,
    removedIds: [...previousIds].filter((id) => !nextIds.has(id)) }
}

export async function importAppDataV11(storage: Store, current: AppDataV11, raw: string,
  expected: V11Expected, authorization: { identity: Digest; acknowledged: true }): Promise<V11Receipt> {
  if (!authorization.acknowledged) throw new V11PersistenceError('confirmation-required')
  const preview = await prepareV11Replacement(storage, raw, expected)
  if (preview.identity !== authorization.identity) throw new V11PersistenceError('stale-preview')
  const imported = parseTeachingDataRaw(raw)
  return persistAppDataV11(storage, current, () => imported, expected, 'import-json')
}

/** Explicit same-version restore. The existing V11 bytes are protected by transaction evidence first. */
export async function restoreAppDataV11(storage: Store, current: AppDataV11, raw: string,
  expected: V11Expected, authorization: { identity: Digest; acknowledged: true }): Promise<V11Receipt> {
  if (!authorization.acknowledged) throw new V11PersistenceError('confirmation-required')
  const preview = await prepareV11Replacement(storage, raw, expected)
  if (preview.identity !== authorization.identity) throw new V11PersistenceError('stale-preview')
  const snapshot = parseTeachingDataRaw(raw)
  return persistAppDataV11(storage, current, () => snapshot, expected, 'restore')
}

export function exportV11ExactJson(storage: Pick<Storage, 'getItem' | 'key' | 'length'>): Promise<string> {
  return checkV11Evidence(storage).then((x) => {
    if (x.status !== 'active' || !x.raw) throw new V11PersistenceError(x.status)
    return x.raw
  })
}

export function exportV11RecoveryEvidence(storage: Pick<Storage, 'getItem' | 'key' | 'length'>): string {
  const entries: Array<[string, string]> = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key && !isV12StorageKey(key) && (key.startsWith('aster-timetable-') || key.startsWith('toki-v'))) {
      const raw = storage.getItem(key)
      if (raw === null) throw new V11PersistenceError('evidence-changed')
      entries.push([key, raw])
    }
  }
  return JSON.stringify({ kind: 'toki-v11-recovery-export', entries })
}
