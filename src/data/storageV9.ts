import { hasV12Artifacts } from './v12Keys'
import type { AppDataV9 } from '../types/v9'
import { prepareEventDeletionV9, type EventV9DeleteAuthorization } from './eventMutationsV9'
import type { SubjectMigrationDecisionV9 } from './subjectMigrationCandidateV9'
import { fingerprintV7Raw, V8_BOOTSTRAP_KEY, V8_TRANSACTION_KEY } from './activationV8'
import { APP_DATA_V7_KEY } from './storageV7'
import { APP_DATA_V8_KEY, createEmptyAppDataV8, TOKI_LEGACY_DATA_KEYS } from './storageV8'
import { isCompatibleAppDataV9, isExactAppDataV9EventDeletion,
  isSafeAppDataV9Update } from './validators/v9'
import { withV8StorageLock } from './v8Coordination'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY, V10_BACKUP_PREFIX } from './v10Keys'

export const APP_DATA_V9_KEY = 'aster-timetable-data-v9'
export const V9_ACTIVATION_KEY = 'aster-timetable-data-v9-activation-v1'
export const V9_BACKUP_PREFIX = 'aster-timetable-v9-subject-backup:'
/** Separate from immutable activation backups and the formal runtime gate's activation evidence. */
export const V9_AUTO_BACKUP_PREFIX = 'toki-v9-auto-backup:'
export const V9_AUTO_BACKUP_LIMIT = 10
export type V9HighRiskOperation = 'delete-recurring-lesson' | 'permanently-update-lesson'
  | 'permanently-end-lesson' | 'permanently-swap-lessons'
  | 'delete-one-off-lesson' | 'delete-project' | 'delete-timetable' | 'import-json'
type V9BackupOperation = V9HighRiskOperation | 'delete-event' | 'ordinary-update'
export interface V9PreMutationBackup {
  schemaVersion: 1
  kind: 'v9-pre-mutation-backup'
  mutationAttemptId: string
  operation: V9BackupOperation
  revision: number
  digest: `sha256:${string}`
  rawDocument: string
  createdAt: string
}
export interface V9PreMutationBackupEvidence {
  key: string
  mutationAttemptId: string
  operation: V9BackupOperation
  revision: number
  digest: `sha256:${string}`
  rawDocument: string
}
export type V9ActivationStatus = 'preparing' | 'active' | 'interrupted'

export interface V9SubjectUpgradeActivationRecord {
  schemaVersion: 1
  kind: 'timetable-subject-upgrade'
  attemptId: string
  status: V9ActivationStatus
  sourceV8Digest: `sha256:${string}`
  sourceActivationKey: typeof V8_BOOTSTRAP_KEY | typeof V8_TRANSACTION_KEY
  sourceActivationDigest: `sha256:${string}`
  sourceV7Digest: `sha256:${string}` | null
  backupKey: string
  initialDigest: `sha256:${string}`
  currentDigest: `sha256:${string}`
  documentRevision: number
  createdAt: string
  updatedAt: string
  activatedAt: string | null
}

export interface V9FreshActivationRecord {
  schemaVersion: 1
  kind: 'fresh-v9-initialization'
  attemptId: string
  status: V9ActivationStatus
  backupKey: string
  initialDigest: `sha256:${string}`
  currentDigest: `sha256:${string}`
  documentRevision: number
  createdAt: string
  updatedAt: string
  activatedAt: string | null
}

export type V9ActivationRecord = V9SubjectUpgradeActivationRecord | V9FreshActivationRecord

export interface V9FreshBackupRecord {
  schemaVersion: 1
  kind: 'fresh-v9-initialization-backup'
  attemptId: string
  candidateRaw: string
  candidateDigest: `sha256:${string}`
  createdAt: string
}

export function createEmptyAppDataV9(): AppDataV9 {
  return { ...createEmptyAppDataV8(), schemaVersion: 9, projects: [], subjects: [] }
}

export interface V9BackupRecord {
  schemaVersion: 1
  kind: 'timetable-subject-upgrade-backup'
  attemptId: string
  sourceV8Key: typeof APP_DATA_V8_KEY
  sourceV8Raw: string
  sourceV8Digest: `sha256:${string}`
  sourceActivationKey: typeof V8_BOOTSTRAP_KEY | typeof V8_TRANSACTION_KEY
  sourceActivationRaw: string
  sourceActivationDigest: `sha256:${string}`
  sourceV7Digest: `sha256:${string}` | null
  candidateRaw: string
  candidateDigest: `sha256:${string}`
  decisions: SubjectMigrationDecisionV9[]
  createdAt: string
}

const record = (value: unknown): value is Record<string, unknown> => value !== null
  && typeof value === 'object' && !Array.isArray(value)
const digest = (value: unknown): value is `sha256:${string}` => typeof value === 'string'
  && /^sha256:[0-9a-f]{64}$/.test(value)
const iso = (value: unknown): value is string => typeof value === 'string'
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value

export function isV9ActivationRecord(value: unknown): value is V9ActivationRecord {
  if (!record(value)) return false
  const shared = value.schemaVersion === 1
    && typeof value.attemptId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value.attemptId)
    && ['preparing', 'active', 'interrupted'].includes(value.status as string)
    && value.backupKey === `${V9_BACKUP_PREFIX}${value.attemptId}`
    && digest(value.initialDigest) && digest(value.currentDigest)
    && Number.isSafeInteger(value.documentRevision) && Number(value.documentRevision) >= 0
    && iso(value.createdAt) && iso(value.updatedAt) && value.updatedAt >= value.createdAt
    && (value.status === 'active' ? iso(value.activatedAt)
      && value.activatedAt >= value.createdAt && value.activatedAt <= value.updatedAt
      : value.activatedAt === null && value.documentRevision === 0
        && value.currentDigest === value.initialDigest)
  if (!shared) return false
  if (value.kind === 'fresh-v9-initialization') return Object.keys(value).length === 11
  return Object.keys(value).length === 15 && value.kind === 'timetable-subject-upgrade'
    && digest(value.sourceV8Digest)
    && [V8_BOOTSTRAP_KEY, V8_TRANSACTION_KEY].includes(value.sourceActivationKey as typeof V8_BOOTSTRAP_KEY)
    && digest(value.sourceActivationDigest)
    && (value.sourceV7Digest === null || digest(value.sourceV7Digest))
}

export function isV9FreshBackupRecord(value: unknown): value is V9FreshBackupRecord {
  return record(value) && Object.keys(value).length === 6 && value.schemaVersion === 1
    && value.kind === 'fresh-v9-initialization-backup'
    && typeof value.attemptId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value.attemptId)
    && typeof value.candidateRaw === 'string' && digest(value.candidateDigest) && iso(value.createdAt)
}

export function parseAppDataV9Raw(raw: string): AppDataV9 {
  const value: unknown = JSON.parse(raw)
  if (!isCompatibleAppDataV9(value)) throw new Error('invalid-v9-document')
  return value
}

function isEmptyV9CandidateRaw(raw: string): boolean {
  try {
    const data = parseAppDataV9Raw(raw)
    return data.activeProjectId === null && [data.projects, data.timetables, data.schools,
      data.teachingUnits, data.subjects, data.teachingUnitSubjects, data.classes,
      data.recurringLessons, data.events, data.overrides, data.oneOffLessons,
      data.teachingProgress, data.migrationWarnings].every((items) => items.length === 0)
  } catch { return false }
}

export type V9LoadStatus = 'absent' | 'preparing' | 'active' | 'interrupted'
  | 'corrupt-document' | 'corrupt-metadata' | 'inconsistent' | 'read-error'
export interface V9LoadResult {
  status: V9LoadStatus
  document: AppDataV9 | null
  metadata: V9ActivationRecord | null
  rawDocument: string | null
  rawMetadata: string | null
}

/** Inspection is read-only and never treats a partial transaction as writable. */
export function loadAppDataV9(storage: Pick<Storage, 'getItem'>): V9LoadResult {
  let rawDocument: string | null = null
  let rawMetadata: string | null = null
  const result = (status: V9LoadStatus, document: AppDataV9 | null = null,
    metadata: V9ActivationRecord | null = null): V9LoadResult => ({ status, document,
    metadata, rawDocument, rawMetadata })
  try {
    rawDocument = storage.getItem(APP_DATA_V9_KEY)
    rawMetadata = storage.getItem(V9_ACTIVATION_KEY)
  } catch { return result('read-error') }
  if (rawDocument === null && rawMetadata === null) return result('absent')
  let metadata: V9ActivationRecord
  try {
    const parsed: unknown = JSON.parse(rawMetadata ?? '')
    if (!isV9ActivationRecord(parsed)) return result('corrupt-metadata')
    metadata = parsed
  } catch { return result('corrupt-metadata') }
  if (rawDocument === null) return result(metadata.status === 'active' ? 'inconsistent' : metadata.status, null, metadata)
  let document: AppDataV9
  try { document = parseAppDataV9Raw(rawDocument) }
  catch { return result('corrupt-document', null, metadata) }
  return result(metadata.status, document, metadata)
}

export async function checkV9WriteEvidence(storage: Pick<Storage, 'getItem'>,
  expectedRaw: string, expectedMetadataRaw: string): Promise<boolean> {
  try {
    // New clients stop V9 writes as soon as V10 preparation begins. Published old
    // clients may lack this check; V10 separately detects their source divergence.
    if (storage.getItem(V10_ACTIVATION_KEY) !== null || storage.getItem(APP_DATA_V10_KEY) !== null) return false
    const enumerableV10 = storage as Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'key' | 'length'>>
    if (typeof enumerableV10.key === 'function' && typeof enumerableV10.length === 'number') {
      for (let index = 0; index < enumerableV10.length; index += 1) {
        if (enumerableV10.key(index)?.startsWith(V10_BACKUP_PREFIX)) return false
      }
    }
    const loaded = loadAppDataV9(storage)
    if (loaded.status !== 'active' || loaded.rawDocument !== expectedRaw
      || loaded.rawMetadata !== expectedMetadataRaw || !loaded.metadata) return false
    const meta = loaded.metadata
    if (await fingerprintV7Raw(expectedRaw) !== meta.currentDigest) return false
    const backupRaw = storage.getItem(meta.backupKey)
    if (backupRaw === null) return false
    const backup: unknown = JSON.parse(backupRaw)
    if (meta.kind === 'fresh-v9-initialization') {
      const enumerable = storage as Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'key' | 'length'>>
      if (typeof enumerable.key !== 'function' || typeof enumerable.length !== 'number'
        || !isV9FreshBackupRecord(backup) || backup.attemptId !== meta.attemptId
        || backup.createdAt !== meta.createdAt || backup.candidateDigest !== meta.initialDigest
        || !isEmptyV9CandidateRaw(backup.candidateRaw)
        || await fingerprintV7Raw(backup.candidateRaw) !== meta.initialDigest
        || TOKI_LEGACY_DATA_KEYS.some((key) => storage.getItem(key) !== null)
        || storage.getItem(APP_DATA_V8_KEY) !== null
        || storage.getItem(V8_BOOTSTRAP_KEY) !== null
        || storage.getItem(V8_TRANSACTION_KEY) !== null) return false
      for (let index = 0; index < enumerable.length; index += 1) {
        const key = enumerable.key(index)
        if (key === null || ((key.startsWith('aster-timetable-') || key.startsWith('toki-v9-'))
          && key !== APP_DATA_V9_KEY && key !== V9_ACTIVATION_KEY && key !== meta.backupKey
          && !key.startsWith(V9_AUTO_BACKUP_PREFIX))) return false
      }
      return storage.getItem(meta.backupKey) === backupRaw
        && storage.getItem(APP_DATA_V9_KEY) === expectedRaw
        && storage.getItem(V9_ACTIVATION_KEY) === expectedMetadataRaw
    }
    if (!record(backup) || backup.schemaVersion !== 1
      || backup.kind !== 'timetable-subject-upgrade-backup'
      || backup.attemptId !== meta.attemptId || backup.sourceV8Key !== APP_DATA_V8_KEY
      || backup.sourceV8Digest !== meta.sourceV8Digest
      || backup.sourceActivationDigest !== meta.sourceActivationDigest
      || backup.sourceActivationKey !== meta.sourceActivationKey
      || backup.sourceV7Digest !== meta.sourceV7Digest
      || backup.createdAt !== meta.createdAt
      || backup.candidateDigest !== meta.initialDigest
      || typeof backup.sourceV8Raw !== 'string' || typeof backup.sourceActivationRaw !== 'string'
      || typeof backup.candidateRaw !== 'string' || !Array.isArray(backup.decisions)
      || await fingerprintV7Raw(backup.sourceV8Raw) !== meta.sourceV8Digest
      || await fingerprintV7Raw(backup.sourceActivationRaw) !== meta.sourceActivationDigest
      || await fingerprintV7Raw(backup.candidateRaw) !== meta.initialDigest) return false
    const v8Raw = storage.getItem(APP_DATA_V8_KEY)
    const activationRaw = storage.getItem(meta.sourceActivationKey)
    const v7Raw = storage.getItem(APP_DATA_V7_KEY)
    if (v8Raw === null || activationRaw === null
      || await fingerprintV7Raw(v8Raw) !== meta.sourceV8Digest
      || await fingerprintV7Raw(activationRaw) !== meta.sourceActivationDigest
      || (v7Raw === null ? null : await fingerprintV7Raw(v7Raw)) !== meta.sourceV7Digest
      || storage.getItem(APP_DATA_V9_KEY) !== expectedRaw
      || storage.getItem(V9_ACTIVATION_KEY) !== expectedMetadataRaw
      || storage.getItem(APP_DATA_V8_KEY) !== v8Raw
      || storage.getItem(meta.sourceActivationKey) !== activationRaw
      || storage.getItem(APP_DATA_V7_KEY) !== v7Raw) return false
    return true
  } catch { return false }
}

export type V9PersistenceErrorCode = 'invalid-current' | 'invalid-next' | 'unsafe-update'
  | 'stale-snapshot' | 'activation-conflict' | 'write-failure' | 'readback-failure'
  | 'lock-unavailable' | 'digest-failure' | 'backup-failure' | 'backup-readback-failure'
  | 'backup-rotation-failure' | 'rollback-failure' | 'post-write-state-unknown'
export class V9PersistenceError extends Error {
  constructor(readonly code: V9PersistenceErrorCode) { super(code) }
}
export interface V9PersistenceReceipt { raw: string; revision: number; attemptId: string;
  mutationAttemptId?: string
  preMutationBackup?: V9PreMutationBackupEvidence }
export interface V9ConfirmedExportSnapshot {
  raw: string
  revision: number
  digest: `sha256:${string}`
}

type AutoBackupStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
function isAutoBackupStorage(storage: Pick<Storage, 'getItem' | 'setItem'>): storage is AutoBackupStorage {
  const candidate = storage as Partial<AutoBackupStorage>
  return typeof candidate.removeItem === 'function' && typeof candidate.key === 'function'
    && Number.isSafeInteger(candidate.length) && Number(candidate.length) >= 0
}
async function verifiedAutoBackup(raw: string, key: string): Promise<V9PreMutationBackup | null> {
  try {
    const value: unknown = JSON.parse(raw)
    if (!record(value) || Object.keys(value).length !== 8 || value.schemaVersion !== 1
      || value.kind !== 'v9-pre-mutation-backup' || typeof value.mutationAttemptId !== 'string'
      || !/^[0-9a-f-]{36}$/.test(value.mutationAttemptId)
      || key !== `${V9_AUTO_BACKUP_PREFIX}${value.mutationAttemptId}`
      || !['delete-recurring-lesson', 'permanently-update-lesson', 'permanently-end-lesson',
        'permanently-swap-lessons', 'delete-one-off-lesson',
        'delete-project', 'delete-timetable', 'delete-event', 'import-json',
        'ordinary-update'].includes(String(value.operation))
      || !Number.isSafeInteger(value.revision) || Number(value.revision) < 0
      || !digest(value.digest) || typeof value.rawDocument !== 'string' || !iso(value.createdAt)
      || await fingerprintV7Raw(value.rawDocument) !== value.digest) return null
    parseAppDataV9Raw(value.rawDocument)
    return value as unknown as V9PreMutationBackup
  } catch { return null }
}

/** Runs only inside the existing V9 persistence lock, after current-document evidence has passed. */
async function writePreMutationBackup(storage: AutoBackupStorage, expected: {
  raw: string; revision: number; digest: `sha256:${string}` }, operation: V9BackupOperation,
  mutationAttemptId: string,
): Promise<V9PreMutationBackupEvidence> {
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (!key?.startsWith(V9_AUTO_BACKUP_PREFIX)) continue
    let raw: string | null
    try { raw = storage.getItem(key) }
    catch { throw new V9PersistenceError('backup-readback-failure') }
    const parsed = raw && await verifiedAutoBackup(raw, key)
    if (!parsed) throw new V9PersistenceError('backup-readback-failure')
  }
  const key = `${V9_AUTO_BACKUP_PREFIX}${mutationAttemptId}`
  try { if (storage.getItem(key) !== null) throw new V9PersistenceError('backup-failure') }
  catch { throw new V9PersistenceError('backup-failure') }
  const backup: V9PreMutationBackup = { schemaVersion: 1, kind: 'v9-pre-mutation-backup',
    mutationAttemptId, operation, revision: expected.revision, digest: expected.digest,
    rawDocument: expected.raw, createdAt: new Date().toISOString() }
  const raw = JSON.stringify(backup)
  try { storage.setItem(key, raw) }
  catch { throw new V9PersistenceError('backup-failure') }
  const discardUncommitted = () => { try { storage.removeItem(key) } catch { /* fail closed below */ } }
  let confirmed = false
  try { confirmed = storage.getItem(key) === raw && !!(await verifiedAutoBackup(raw, key)) }
  catch { confirmed = false }
  if (!confirmed) {
    discardUncommitted()
    throw new V9PersistenceError('backup-readback-failure')
  }
  return { key, mutationAttemptId, operation, revision: backup.revision,
    digest: backup.digest, rawDocument: backup.rawDocument }
}

/** Rotate only after commit; copies from this revision may still be unfinished evidence. */
async function rotateCommittedAutoBackups(storage: AutoBackupStorage, currentKey: string,
  previousRevision: number): Promise<void> {
  try {
    const keys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key?.startsWith(V9_AUTO_BACKUP_PREFIX)) keys.push(key)
    }
    if (keys.length <= V9_AUTO_BACKUP_LIMIT) return
    const backups: Array<{ key: string; record: V9PreMutationBackup }> = []
    for (const key of keys) {
      const raw = storage.getItem(key)
      const record = raw && await verifiedAutoBackup(raw, key)
      if (!record) return
      backups.push({ key, record })
    }
    let excess = backups.length - V9_AUTO_BACKUP_LIMIT
    if (excess <= 0) return
    const eligible = backups.filter(({ key, record }) => key !== currentKey
      && record.revision < previousRevision)
      .sort((left, right) => left.record.createdAt.localeCompare(right.record.createdAt)
        || left.key.localeCompare(right.key))
    for (const { key } of eligible) {
      if (excess <= 0) break
      storage.removeItem(key)
      if (storage.getItem(key) !== null) return
      excess -= 1
    }
  } catch { /* A committed receipt remains valid; retain evidence if cleanup cannot be verified. */ }
}
async function hasPreMutationBackupEvidence(storage: Pick<Storage, 'getItem'>,
  evidence: V9PreMutationBackupEvidence): Promise<boolean> {
  const raw = storage.getItem(evidence.key)
  const record = raw && await verifiedAutoBackup(raw, evidence.key)
  return !!record && record.mutationAttemptId === evidence.mutationAttemptId
    && record.operation === evidence.operation && record.revision === evidence.revision
    && record.digest === evidence.digest && record.rawDocument === evidence.rawDocument
}

type V9ExpectedSnapshot = { raw: string; metadataRaw: string; revision: number;
  /** Ephemeral Host ownership; can veto a write, never replace persistence evidence. */
  isCurrent?: () => boolean }

function assertSnapshotOwner(expected: V9ExpectedSnapshot): void {
  if (expected.isCurrent !== undefined && expected.isCurrent() !== true) {
    throw new V9PersistenceError('stale-snapshot')
  }
}

function matchesExpectedDocument(document: AppDataV9, raw: string): boolean {
  try { return JSON.stringify(parseAppDataV9Raw(raw)) === JSON.stringify(document) }
  catch { return false }
}

/** Captures exact confirmed bytes while holding the same lock used by V9 writes. */
export async function createConfirmedV9ExportSnapshot(storage: Pick<Storage, 'getItem'>,
  expected: V9ExpectedSnapshot): Promise<V9ConfirmedExportSnapshot> {
  try {
    return await withV8StorageLock(async () => {
      if (!(await checkV9WriteEvidence(storage, expected.raw, expected.metadataRaw))) {
        throw new V9PersistenceError('activation-conflict')
      }
      const loaded = loadAppDataV9(storage)
      if (loaded.status !== 'active' || !loaded.metadata
        || loaded.rawDocument !== expected.raw || loaded.rawMetadata !== expected.metadataRaw
        || loaded.metadata.documentRevision !== expected.revision) {
        throw new V9PersistenceError('stale-snapshot')
      }
      const digestValue = await fingerprintV7Raw(loaded.rawDocument)
      if (digestValue !== loaded.metadata.currentDigest
        || storage.getItem(APP_DATA_V9_KEY) !== loaded.rawDocument
        || storage.getItem(V9_ACTIVATION_KEY) !== loaded.rawMetadata) {
        throw new V9PersistenceError('stale-snapshot')
      }
      return Object.freeze({ raw: loaded.rawDocument, revision: loaded.metadata.documentRevision,
        digest: digestValue })
    })
  } catch (cause) {
    if (cause instanceof V9PersistenceError) throw cause
    throw new V9PersistenceError('lock-unavailable')
  }
}

async function persistConfirmedV9Raw(storage: Pick<Storage, 'getItem' | 'setItem'>,
  raw: string, expectedDigest: `sha256:${string}` | null, expected: V9ExpectedSnapshot,
  highRiskOperation?: V9BackupOperation): Promise<V9PersistenceReceipt> {
  try {
    return await withV8StorageLock(async () => {
      if (hasV12Artifacts(storage)) throw new V9PersistenceError('activation-conflict')
      assertSnapshotOwner(expected)
      if (!(await checkV9WriteEvidence(storage, expected.raw, expected.metadataRaw))) {
        throw new V9PersistenceError('activation-conflict')
      }
      const meta: V9ActivationRecord = JSON.parse(expected.metadataRaw)
      if (meta.documentRevision !== expected.revision) throw new V9PersistenceError('stale-snapshot')
      try { parseAppDataV9Raw(raw) }
      catch { throw new V9PersistenceError('invalid-next') }
      let digestNext: `sha256:${string}`
      try { digestNext = await fingerprintV7Raw(raw) }
      catch { throw new V9PersistenceError('digest-failure') }
      if (expectedDigest !== null && digestNext !== expectedDigest) {
        throw new V9PersistenceError('stale-snapshot')
      }
      // Every write needs a verified old revision for a crash between the two storage keys.
      // Ordinary writes discard their temporary backup once the new revision is confirmed.
      if (hasV12Artifacts(storage)) throw new V9PersistenceError('activation-conflict')
      assertSnapshotOwner(expected)
      if (!isAutoBackupStorage(storage)) throw new V9PersistenceError('backup-failure')
      const mutationAttemptId = crypto.randomUUID()
      let preMutationBackup: V9PreMutationBackupEvidence
      try {
        preMutationBackup = await writePreMutationBackup(storage, {
          raw: expected.raw, revision: expected.revision, digest: meta.currentDigest,
        }, highRiskOperation ?? 'ordinary-update', mutationAttemptId)
      } catch (cause) {
        if (cause instanceof V9PersistenceError) throw cause
        throw new V9PersistenceError('backup-failure')
      }
      const discardOrdinaryBackup = () => {
        if (highRiskOperation) return false
        try {
          if (storage.getItem(preMutationBackup.key) !== null) storage.removeItem(preMutationBackup.key)
          return storage.getItem(preMutationBackup.key) === null
        } catch { /* A retained verified backup is safer than a failed cleanup. */ }
        return false
      }
      const finishCommittedBackup = async () => {
        if (highRiskOperation) {
          await rotateCommittedAutoBackups(storage, preMutationBackup.key, expected.revision)
        } else if (discardOrdinaryBackup()) {
          // A prior committed write may have left an over-limit pool after cleanup failed.
          await rotateCommittedAutoBackups(storage, preMutationBackup.key, expected.revision)
        }
      }
      if (!(await checkV9WriteEvidence(storage, expected.raw, expected.metadataRaw))) {
        throw new V9PersistenceError('activation-conflict')
      }
      const updated: V9ActivationRecord = { ...meta, currentDigest: digestNext,
        documentRevision: meta.documentRevision + 1,
        updatedAt: new Date(Math.max(Date.now(), Date.parse(meta.updatedAt))).toISOString() }
      if (!isV9ActivationRecord(updated)) throw new V9PersistenceError('invalid-next')
      if (storage.getItem(APP_DATA_V9_KEY) !== expected.raw
        || storage.getItem(V9_ACTIVATION_KEY) !== expected.metadataRaw) {
        throw new V9PersistenceError('stale-snapshot')
      }
      let backupConfirmed = false
      try { backupConfirmed = await hasPreMutationBackupEvidence(storage, preMutationBackup) }
      catch { /* Treat an unreadable backup as failed evidence. */ }
      if (!backupConfirmed) {
        throw new V9PersistenceError('backup-readback-failure')
      }
      // The last asynchronous evidence check may outlive the Host. Recheck ownership
      // and exact bytes before the synchronous document/metadata commit begins.
      if (hasV12Artifacts(storage)) throw new V9PersistenceError('activation-conflict')
      assertSnapshotOwner(expected)
      if (storage.getItem(APP_DATA_V9_KEY) !== expected.raw
        || storage.getItem(V9_ACTIVATION_KEY) !== expected.metadataRaw) {
        throw new V9PersistenceError('stale-snapshot')
      }
      const updatedRaw = JSON.stringify(updated)
      const receipt: V9PersistenceReceipt = { raw, revision: updated.documentRevision,
        attemptId: updated.attemptId,
        ...(highRiskOperation && { mutationAttemptId, preMutationBackup }) }
      try {
        try { storage.setItem(APP_DATA_V9_KEY, raw) }
        catch { throw new V9PersistenceError('write-failure') }
        if (storage.getItem(APP_DATA_V9_KEY) !== raw) throw new V9PersistenceError('readback-failure')
        if (storage.getItem(V9_ACTIVATION_KEY) !== expected.metadataRaw) {
          throw new V9PersistenceError('activation-conflict')
        }
        try { storage.setItem(V9_ACTIVATION_KEY, updatedRaw) }
        catch { throw new V9PersistenceError('write-failure') }
        if (!(await checkV9WriteEvidence(storage, raw, updatedRaw))) {
          throw new V9PersistenceError('readback-failure')
        }
      } catch (cause) {
        // Reconcile while still holding the Web Lock. Never overwrite an unknown or newer state.
        let storedDocument: string | null
        let storedMetadata: string | null
        try {
          storedDocument = storage.getItem(APP_DATA_V9_KEY)
          storedMetadata = storage.getItem(V9_ACTIVATION_KEY)
        } catch { throw new V9PersistenceError('post-write-state-unknown') }
        if (storedDocument === raw && storedMetadata === updatedRaw) {
          if (await checkV9WriteEvidence(storage, raw, updatedRaw)) {
            await finishCommittedBackup()
            return receipt
          }
          throw new V9PersistenceError('post-write-state-unknown')
        }
        if (storedDocument === expected.raw && storedMetadata === expected.metadataRaw) {
          discardOrdinaryBackup()
        } else if (storedDocument === raw && storedMetadata === expected.metadataRaw) {
          try { storage.setItem(APP_DATA_V9_KEY, expected.raw) }
          catch { throw new V9PersistenceError('rollback-failure') }
          let restored = false
          try {
            restored = storage.getItem(APP_DATA_V9_KEY) === expected.raw
              && await checkV9WriteEvidence(storage, expected.raw, expected.metadataRaw)
          } catch { /* A failed readback cannot confirm restoration. */ }
          if (!restored) {
            throw new V9PersistenceError('rollback-failure')
          }
          discardOrdinaryBackup()
        } else {
          throw new V9PersistenceError('post-write-state-unknown')
        }
        if (cause instanceof V9PersistenceError) throw cause
        throw new V9PersistenceError('post-write-state-unknown')
      }
      await finishCommittedBackup()
      return receipt
    })
  } catch (cause) {
    if (cause instanceof V9PersistenceError) throw cause
    throw new V9PersistenceError('lock-unavailable')
  }
}

/** One ordinary confirmed write. Its incremental safe-update contract is unchanged. */
export async function persistAppDataV9(storage: Pick<Storage, 'getItem' | 'setItem'>,
  current: AppDataV9, next: AppDataV9, expected: V9ExpectedSnapshot,
  highRiskOperation?: V9HighRiskOperation): Promise<V9PersistenceReceipt> {
  if (!isCompatibleAppDataV9(current)) throw new V9PersistenceError('invalid-current')
  if (!isCompatibleAppDataV9(next)) throw new V9PersistenceError('invalid-next')
  if (!isSafeAppDataV9Update(current, next)) throw new V9PersistenceError('unsafe-update')
  if (!matchesExpectedDocument(current, expected.raw)) throw new V9PersistenceError('stale-snapshot')
  return persistConfirmedV9Raw(storage, JSON.stringify(next), null, expected, highRiskOperation)
}

/** The sole persistence path allowed to remove one resolved Event. No candidate or bypass callback is accepted. */
export async function persistAuthorizedEventDeletionV9(storage: Pick<Storage, 'getItem' | 'setItem'>,
  current: AppDataV9, authorization: EventV9DeleteAuthorization,
  expected: V9ExpectedSnapshot): Promise<V9PersistenceReceipt> {
  if (!isCompatibleAppDataV9(current)) throw new V9PersistenceError('invalid-current')
  if (!authorization || authorization.originalRevision !== expected.revision
    || !matchesExpectedDocument(current, expected.raw)) throw new V9PersistenceError('stale-snapshot')
  const next = prepareEventDeletionV9(current, authorization)
  if (!isExactAppDataV9EventDeletion(current, next, authorization.eventId)) {
    throw new V9PersistenceError('unsafe-update')
  }
  return persistConfirmedV9Raw(storage, JSON.stringify(next), null, expected, 'delete-event')
}

/** Dedicated import-only whole-document replacement. Never exposed through ordinary Host updates. */
export async function replaceAppDataV9FromValidatedImport(
  storage: Pick<Storage, 'getItem' | 'setItem'>, current: AppDataV9,
  candidateRaw: string, candidateDigest: `sha256:${string}`, expected: V9ExpectedSnapshot,
): Promise<V9PersistenceReceipt> {
  if (!isCompatibleAppDataV9(current)) throw new V9PersistenceError('invalid-current')
  if (!matchesExpectedDocument(current, expected.raw)) throw new V9PersistenceError('stale-snapshot')
  try { parseAppDataV9Raw(candidateRaw) }
  catch { throw new V9PersistenceError('invalid-next') }
  let actualDigest: `sha256:${string}`
  try { actualDigest = await fingerprintV7Raw(candidateRaw) }
  catch { throw new V9PersistenceError('digest-failure') }
  if (actualDigest !== candidateDigest) throw new V9PersistenceError('stale-snapshot')
  return persistConfirmedV9Raw(storage, candidateRaw, candidateDigest, expected, 'import-json')
}
