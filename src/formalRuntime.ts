import { hasV13Artifacts, isV13StorageKey } from './data/v13Keys'
import { verifyV13Runtime } from './data/activationV13'
import { hasV12Artifacts, isV12StorageKey } from './data/v12Keys'
import { verifyV12Runtime } from './data/activationV12'
import type { TeachingStoreV11 } from './data/v11PreviewFixture'
import type { Dispatch, SetStateAction } from 'react'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY, V9_BACKUP_PREFIX, checkV9WriteEvidence,
  loadAppDataV9, type V9LoadStatus } from './data/storageV9'
import { useAppDataV4 } from './hooks/useAppDataV4'
import type { StorageControls, StoragePersistence, StorageStatus } from './hooks/useLocalStorage'
import type { V9Host } from './hooks/useAppDataV9'
import type { AppDataV4 } from './types'
import type { AppDataV9 } from './types/v9'
import type { V9PersistenceReceipt } from './data/storageV9'
import type { FormalReceiptOperation } from './formalReceiptV9'
import type { AcademicResourceDeleteAuthorizationV9 } from './data/managementV9'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY, V10_BACKUP_PREFIX } from './data/v10Keys'
import { checkV10Evidence, type V10LoadStatus } from './data/storageV10'
import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY, V11_BACKUP_PREFIX, V11_RESOLUTION_PREFIX } from './data/v11Keys'
import { checkV11Evidence, type V11LoadStatus } from './data/storageV11'

export type FormalRuntimeDecision =
  | { runtime: 'v7'; v9Status: 'absent' }
  | { runtime: 'v9'; v9Status: 'active' }
  | { runtime: 'v10'; v9Status: 'active' }
  | { runtime: 'v13'; v9Status: 'active' }
  | { runtime: 'blocked-v13'; v9Status: 'invalid-or-incomplete' }
  | { runtime: 'v12'; v9Status: 'active' }
  | { runtime: 'upgrade-v11'; v9Status: 'active' }
  | { runtime: 'blocked-v12'; v9Status: 'invalid-or-incomplete' }
  | { runtime: 'blocked-v10'; v9Status: Exclude<V10LoadStatus, 'absent' | 'active'> | 'orphan-evidence' }
  | { runtime: 'blocked-v11'; v9Status: V11LoadStatus | 'orphan-evidence' }
  | { runtime: 'blocked-v9'; v9Status: Exclude<V9LoadStatus, 'absent'>
    | 'unknown-evidence' | 'invalid-evidence' }

type RuntimeStorage = Pick<Storage, 'getItem' | 'key' | 'length'>

function hasUnknownV9Evidence(storage: RuntimeStorage, allowed: ReadonlySet<string>): boolean {
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (key && (key.startsWith(APP_DATA_V9_KEY) || key.startsWith(V9_BACKUP_PREFIX))
      && !allowed.has(key)) return true
  }
  return false
}

/** Structural recheck used after mount; cryptographic evidence remains owned by the V9 Host. */
export function hasActiveFormalV9Structure(storage: RuntimeStorage): boolean {
  try {
    const loaded = loadAppDataV9(storage)
    if (loaded.status !== 'active' || !loaded.document || !loaded.metadata
      || !loaded.rawDocument || !loaded.rawMetadata
      || storage.getItem(loaded.metadata.backupKey) === null) return false
    return !hasUnknownV9Evidence(storage,
      new Set([APP_DATA_V9_KEY, V9_ACTIVATION_KEY, loaded.metadata.backupKey]))
  } catch { return false }
}

/**
 * Read-only production gate. V7 mounts only when every V9 artifact is absent.
 * V9 mounts only after its active document, activation, backup, source evidence,
 * and digests have all been verified. Every ambiguous state stays blocked.
 */
export async function inspectFormalRuntime(storage: RuntimeStorage): Promise<FormalRuntimeDecision> {
  try {
    if (hasV13Artifacts(storage)) {
      try { await verifyV13Runtime(storage as TeachingStoreV11); return { runtime: 'v13', v9Status: 'active' } }
      catch { return { runtime: 'blocked-v13', v9Status: 'invalid-or-incomplete' } }
    }
    if (hasV12Artifacts(storage)) {
      try { await verifyV12Runtime(storage as TeachingStoreV11); return { runtime: 'v12', v9Status: 'active' } }
      catch { return { runtime: 'blocked-v12', v9Status: 'invalid-or-incomplete' } }
    }
    let hasV11Artifact = storage.getItem(APP_DATA_V11_KEY) !== null
      || storage.getItem(V11_ACTIVATION_KEY) !== null
    for (let index = 0; index < storage.length; index += 1) {
      if (storage.key(index)?.startsWith(V11_BACKUP_PREFIX)
        || storage.key(index)?.startsWith(V11_RESOLUTION_PREFIX)) hasV11Artifact = true
    }
    if (hasV11Artifact) {
      const v11 = await checkV11Evidence(storage)
      if (v11.status === 'active') return { runtime: 'upgrade-v11', v9Status: 'active' }
      return { runtime: 'blocked-v11', v9Status: v11.status === 'absent' ? 'orphan-evidence' : v11.status }
    }
    let hasV10Artifact = storage.getItem(APP_DATA_V10_KEY) !== null
      || storage.getItem(V10_ACTIVATION_KEY) !== null
    for (let index = 0; index < storage.length; index += 1) {
      if (storage.key(index)?.startsWith(V10_BACKUP_PREFIX)) hasV10Artifact = true
    }
    if (hasV10Artifact) {
      const v10 = await checkV10Evidence(storage)
      if (v10.status === 'active') return { runtime: 'v10', v9Status: 'active' }
      return { runtime: 'blocked-v10', v9Status: v10.status === 'absent' ? 'orphan-evidence' : v10.status }
    }
  } catch { return { runtime: 'blocked-v9', v9Status: 'read-error' } }
  const loaded = loadAppDataV9(storage)
  if (loaded.status === 'active') {
    if (!hasActiveFormalV9Structure(storage)) {
      return { runtime: 'blocked-v9', v9Status: 'invalid-evidence' }
    }
    if (!loaded.rawDocument || !loaded.rawMetadata
      || !(await checkV9WriteEvidence(storage, loaded.rawDocument, loaded.rawMetadata))) {
      return { runtime: 'blocked-v9', v9Status: 'invalid-evidence' }
    }
    return { runtime: 'v9', v9Status: 'active' }
  }
  if (loaded.status !== 'absent') return { runtime: 'blocked-v9', v9Status: loaded.status }
  try {
    if (hasUnknownV9Evidence(storage, new Set())) {
      return { runtime: 'blocked-v9', v9Status: 'unknown-evidence' }
    }
  } catch {
    return { runtime: 'blocked-v9', v9Status: 'read-error' }
  }
  return { runtime: 'v7', v9Status: 'absent' }
}

export function isV9RuntimeStorageKey(key: string | null): boolean {
  return key === null || isV13StorageKey(key) || isV12StorageKey(key) || key.startsWith(APP_DATA_V9_KEY) || key.startsWith(V9_BACKUP_PREFIX)
    || key.startsWith(APP_DATA_V10_KEY) || key.startsWith(V10_BACKUP_PREFIX)
    || key.startsWith(APP_DATA_V11_KEY) || key.startsWith(V11_BACKUP_PREFIX)
    || key.startsWith(V11_RESOLUTION_PREFIX)
}

export interface FormalV7AppController {
  runtime: 'v7'
  document: AppDataV4
  updateDocument: Dispatch<SetStateAction<AppDataV4>>
  storageStatus: StorageStatus
  storageControls: StorageControls
  storagePersistence: StoragePersistence
}

/** Keeps the established V7 Host behavior behind a narrow formal-App port. */
export function useFormalV7AppController(): FormalV7AppController {
  const [document, updateDocument, storageStatus, storageControls, storagePersistence] = useAppDataV4()
  return { runtime: 'v7', document, updateDocument, storageStatus, storageControls, storagePersistence }
}

/**
 * Compile-time boundary for the later formal V9 controller. Mapping does not
 * mount the Host or perform a write. Event deletion uses only the dedicated Host capability.
 */
export type FormalV9HostPort = {
  subjectPlanDeletion?: {
    plans: Array<{ id: string; name?: string; projectId: string; timetableId: string; subjectId: string; relatedSubjectIds?: string[] }>
    expectedRaw: string
    archive?: (input: { projectId: string; timetableId: string; subjectId: string; expectedRaw: string; confirmed: true }) => Promise<void>
    remove: (input: { projectId: string; timetableId: string; subjectId: string; expectedRaw: string; confirmed: true }) => Promise<void>
  }
  configureCreatedSubjects?: boolean
  deleteAcademicResourceInternal?: (authorization: AcademicResourceDeleteAuthorizationV9) => Promise<V9PersistenceReceipt>
  document: V9Host['data']
  status: V9Host['status']
  writable: V9Host['writable']
  pending: V9Host['pending']
  receipt: V9Host['receipt']
  revision: V9Host['revision']
  errorCode: V9Host['errorCode']
  update: V9Host['update']
  updateHighRisk?: V9Host['updateHighRisk']
  deleteResolvedEventInternal?: V9Host['deleteResolvedEventInternal']
  verifyProjectedReceipt?: (receipt: V9PersistenceReceipt, confirmed: AppDataV9,
    initial: AppDataV9, revision: number, operation?: FormalReceiptOperation) => Promise<boolean>
}

export function toFormalV9HostPort(host: V9Host): FormalV9HostPort {
  return { document: host.data, status: host.status, writable: host.writable, pending: host.pending,
    receipt: host.receipt, revision: host.revision, errorCode: host.errorCode,
    update: host.update, updateHighRisk: host.updateHighRisk,
    deleteResolvedEventInternal: host.deleteResolvedEventInternal }
}
