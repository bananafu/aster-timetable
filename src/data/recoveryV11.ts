import { assertNoV12Writer } from './v12Keys'
import { fingerprintV7Raw } from './activationV8'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY } from './v10Keys'
import { checkV10Evidence } from './storageV10'
import { withV11StorageLock, v11StorageScope } from './v11StorageScope'
import { APP_DATA_V11_KEY, V11_ACTIVATION_KEY, V11_BACKUP_PREFIX, V11_RESOLUTION_PREFIX } from './v11Keys'
import { checkV11Evidence, loadAppDataV11, parseScopedTeachingDataRaw, parseV11ActivationRaw,
  parseV11EvidenceRaw, V11PersistenceError } from './storageV11'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>
export type V11RecoveryKind = 'absent' | 'backup-only' | 'preparing-old-document'
  | 'preparing-new-document' | 'backup-only-fresh' | 'committed' | 'aborted' | 'source-changed'
  | 'main-corrupt' | 'conflict' | 'read-error'
export interface V11RecoveryInspection {
  kind: V11RecoveryKind
  identity: `sha256:${string}` | null
  revision: number | null
  evidenceKey: string | null
  canComplete: boolean
  canAbort: boolean
  canRestore: boolean
}
const result = (kind: V11RecoveryKind, identity: `sha256:${string}` | null = null,
  revision: number | null = null, evidenceKey: string | null = null): V11RecoveryInspection => ({
  kind, identity, revision, evidenceKey,
  canComplete: kind === 'backup-only-fresh' || kind === 'preparing-old-document' || kind === 'preparing-new-document',
  canAbort: kind === 'backup-only' || kind === 'preparing-old-document' && revision === 0,
  canRestore: kind === 'preparing-old-document' && revision !== null && revision > 0,
})

/** V12/V13 can resume the exact verified empty fresh backup when metadata has not yet been written.
 * Legacy V11 classification is unchanged; unknown/multiple artifacts stay blocked. */
async function freshBackupV12(storage: Store) {
  if (![12, 13].includes(v11StorageScope(storage)?.documentVersion ?? 11) || storage.length !== 1
    || storage.getItem(APP_DATA_V11_KEY) !== null || storage.getItem(V11_ACTIVATION_KEY) !== null) return null
  const key = storage.key(0)
  if (!key?.startsWith(V11_BACKUP_PREFIX)) return null
  const raw = storage.getItem(key)
  if (!raw) return null
  const value = JSON.parse(raw)
  const meta = parseV11ActivationRaw(JSON.stringify({ kind: 'formal-v11-activation', status: 'preparing',
    attemptId: value.attemptId, evidenceKey: key, sourceV10Digest: null, sourceV10MetadataDigest: null,
    documentDigest: value.nextDigest, revision: 0, updatedAt: value.createdAt }))
  const evidence = parseV11EvidenceRaw(raw, meta), data = parseScopedTeachingDataRaw(storage, evidence.nextRaw)
  if (evidence.operation !== 'fresh' || evidence.previousRaw !== null || evidence.previousMetadataRaw !== null
    || evidence.sourceV10Raw !== null || evidence.sourceV10MetadataRaw !== null
    || data.activeProjectId !== null || Object.values(data).some((entry) => Array.isArray(entry) && entry.length)
    || evidence.nextDigest !== await fingerprintV7Raw(evidence.nextRaw)) return null
  return { meta, raw, identity: await fingerprintV7Raw(JSON.stringify([null, null, raw])) }
}

/** Read-only classification. No older document is ever selected as an automatic fallback. */
export async function inspectV11Recovery(storage: Store): Promise<V11RecoveryInspection> {
  try {
    const loaded = loadAppDataV11(storage)
    if (loaded.status === 'read-error') return result('read-error')
    if (loaded.status === 'absent') {
      const fresh = await freshBackupV12(storage)
      if (fresh) return result('backup-only-fresh', fresh.identity, 0, fresh.meta.evidenceKey)
      for (let i = 0; i < storage.length; i++) {
        if (storage.key(i)?.startsWith(V11_BACKUP_PREFIX)) return result('backup-only')
      }
      return result('absent')
    }
    if (loaded.status === 'aborted') return result('aborted', null,
      loaded.metadata?.revision ?? null, loaded.metadata?.evidenceKey ?? null)
    if (loaded.status === 'active') {
      const checked = await checkV11Evidence(storage)
      if (checked.status === 'incomplete' && loaded.raw && loaded.metadataRaw && loaded.metadata) {
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i)
          if (!key?.startsWith(V11_BACKUP_PREFIX) || key === loaded.metadata.evidenceKey) continue
          const extraRaw = storage.getItem(key)
          if (!extraRaw) continue
          try {
            const extra = JSON.parse(extraRaw) as { attemptId: string; previousRaw: string | null;
              previousMetadataRaw: string | null; nextRaw: string; nextDigest: string;
              sourceV10Raw: string | null; sourceV10MetadataRaw: string | null }
            if (extra.previousRaw !== loaded.raw || extra.previousMetadataRaw !== loaded.metadataRaw
              || storage.getItem(`${V11_RESOLUTION_PREFIX}${extra.attemptId}`) !== null
              || await fingerprintV7Raw(extra.nextRaw) !== extra.nextDigest) continue
            parseScopedTeachingDataRaw(storage, extra.nextRaw)
            const identity = await fingerprintV7Raw(JSON.stringify([loaded.raw, loaded.metadataRaw, extraRaw]))
            return result('backup-only', identity, loaded.metadata.revision, key)
          } catch { return result('conflict') }
        }
      }
      return result(checked.status === 'active' ? 'committed'
        : checked.status === 'source-changed' ? 'source-changed' : 'conflict',
      null, loaded.metadata?.revision ?? null, loaded.metadata?.evidenceKey ?? null)
    }
    if (!loaded.metadata || !loaded.metadataRaw || loaded.metadata.status !== 'preparing') {
      return result(loaded.status === 'corrupt' ? 'main-corrupt' : 'conflict')
    }
    const meta = loaded.metadata
    const evidenceRaw = storage.getItem(meta.evidenceKey)
    if (!evidenceRaw) return result('conflict')
    const evidence = parseV11EvidenceRaw(evidenceRaw, meta)
    if (await fingerprintV7Raw(evidence.nextRaw) !== meta.documentDigest
      || evidence.nextDigest !== meta.documentDigest
      || evidence.sourceV10Raw !== null && await fingerprintV7Raw(evidence.sourceV10Raw) !== meta.sourceV10Digest
      || evidence.sourceV10MetadataRaw !== null
        && await fingerprintV7Raw(evidence.sourceV10MetadataRaw) !== meta.sourceV10MetadataDigest) return result('conflict')
    parseScopedTeachingDataRaw(storage, evidence.nextRaw)
    if (evidence.sourceV10Raw !== null) {
      const source = await checkV10Evidence(storage)
      if (source.status !== 'active' || source.raw !== evidence.sourceV10Raw
        || source.metadataRaw !== evidence.sourceV10MetadataRaw) return result('source-changed')
    } else if (storage.getItem(APP_DATA_V10_KEY) !== null
      || storage.getItem(V10_ACTIVATION_KEY) !== null) return result('source-changed')
    if (meta.revision === 0 ? evidence.previousRaw !== null || evidence.previousMetadataRaw !== null
      : evidence.previousRaw === null || evidence.previousMetadataRaw === null) return result('conflict')
    if (evidence.previousRaw !== null && evidence.previousMetadataRaw !== null) {
      const previous = parseV11ActivationRaw(evidence.previousMetadataRaw)
      if (previous.status !== 'active' || previous.revision + 1 !== meta.revision
        || previous.sourceV10Digest !== meta.sourceV10Digest
        || previous.sourceV10MetadataDigest !== meta.sourceV10MetadataDigest
        || await fingerprintV7Raw(evidence.previousRaw) !== previous.documentDigest) return result('conflict')
      parseScopedTeachingDataRaw(storage, evidence.previousRaw)
    }
    const identity = await fingerprintV7Raw(JSON.stringify([loaded.raw, loaded.metadataRaw, evidenceRaw]))
    if (loaded.raw === evidence.nextRaw) return result('preparing-new-document', identity, meta.revision, meta.evidenceKey)
    if (loaded.raw === evidence.previousRaw) return result('preparing-old-document', identity, meta.revision, meta.evidenceKey)
    return result('main-corrupt')
  } catch { return result('conflict') }
}

export async function resolveV11Transaction(storage: Store, input: {
  identity: `sha256:${string}`; action: 'complete' | 'abort' | 'restore'; acknowledged: true
}): Promise<V11RecoveryInspection> {
  if (!input.acknowledged || !input.identity) throw new V11PersistenceError('confirmation-required')
  return withV11StorageLock(storage, async () => {
    if ((v11StorageScope(storage)?.documentVersion ?? 11) === 11) assertNoV12Writer(storage)
    const inspection = await inspectV11Recovery(storage)
    if (inspection.identity !== input.identity || !inspection.evidenceKey
      || input.action === 'complete' && !inspection.canComplete
      || input.action === 'abort' && !inspection.canAbort
      || input.action === 'restore' && !inspection.canRestore) {
      throw new V11PersistenceError('stale-or-unsafe-recovery')
    }
    if (inspection.kind === 'backup-only-fresh' && input.action === 'complete') {
      const fresh = await freshBackupV12(storage)
      if (!fresh || fresh.identity !== input.identity) throw new V11PersistenceError('stale-or-unsafe-recovery')
      const preparing = JSON.stringify(fresh.meta)
      storage.setItem(V11_ACTIVATION_KEY, preparing)
      if (storage.getItem(V11_ACTIVATION_KEY) !== preparing) throw new V11PersistenceError('recovery-readback-failure')
    }
    if (inspection.kind === 'backup-only' && input.action === 'abort') {
      const loaded = loadAppDataV11(storage)
      const extraRaw = storage.getItem(inspection.evidenceKey)
      if (loaded.status !== 'active' || !loaded.raw || !loaded.metadataRaw || !extraRaw) {
        throw new V11PersistenceError('recovery-conflict')
      }
      const extra = JSON.parse(extraRaw) as { attemptId: string; previousRaw: string; previousMetadataRaw: string }
      if (extra.previousRaw !== loaded.raw || extra.previousMetadataRaw !== loaded.metadataRaw) {
        throw new V11PersistenceError('recovery-conflict')
      }
      const key = `${V11_RESOLUTION_PREFIX}${extra.attemptId}`
      if (storage.getItem(key) !== null) throw new V11PersistenceError('recovery-conflict')
      const raw = JSON.stringify({ kind: 'v11-aborted-attempt', attemptId: extra.attemptId,
        evidenceDigest: await fingerprintV7Raw(extraRaw), previousRaw: loaded.raw,
        previousMetadataRaw: loaded.metadataRaw, confirmedAt: new Date().toISOString() })
      storage.setItem(key, raw)
      if (storage.getItem(key) !== raw || (await checkV11Evidence(storage)).status !== 'active') {
        throw new V11PersistenceError('recovery-readback-failure')
      }
      return inspectV11Recovery(storage)
    }
    const metaRaw = storage.getItem(V11_ACTIVATION_KEY)
    if (!metaRaw) throw new V11PersistenceError('recovery-conflict')
    const meta = parseV11ActivationRaw(metaRaw)
    const evidenceRaw = storage.getItem(meta.evidenceKey)
    if (!evidenceRaw) throw new V11PersistenceError('recovery-conflict')
    const evidence = parseV11EvidenceRaw(evidenceRaw, meta)
    if (input.action === 'restore') {
      if (evidence.previousRaw === null || evidence.previousMetadataRaw === null
        || storage.getItem(APP_DATA_V11_KEY) !== evidence.previousRaw) {
        throw new V11PersistenceError('recovery-conflict')
      }
      const resolutionKey = `${V11_RESOLUTION_PREFIX}${evidence.attemptId}`
      if (storage.getItem(resolutionKey) !== null) throw new V11PersistenceError('recovery-conflict')
      const resolutionRaw = JSON.stringify({ kind: 'v11-aborted-attempt', attemptId: evidence.attemptId,
        evidenceDigest: await fingerprintV7Raw(evidenceRaw), previousRaw: evidence.previousRaw,
        previousMetadataRaw: evidence.previousMetadataRaw, confirmedAt: new Date().toISOString() })
      storage.setItem(resolutionKey, resolutionRaw)
      if (storage.getItem(resolutionKey) !== resolutionRaw
        || storage.getItem(V11_ACTIVATION_KEY) !== metaRaw) throw new V11PersistenceError('recovery-conflict')
      storage.setItem(V11_ACTIVATION_KEY, evidence.previousMetadataRaw)
      if ((await checkV11Evidence(storage)).status !== 'active') {
        throw new V11PersistenceError('recovery-readback-failure')
      }
    } else if (input.action === 'abort') {
      // Only an unwritten first candidate can be marked aborted without discarding V11 data.
      if (storage.getItem(APP_DATA_V11_KEY) !== null || evidence.previousRaw !== null) {
        throw new V11PersistenceError('recovery-conflict')
      }
      const aborted = JSON.stringify({ ...meta, status: 'aborted' })
      storage.setItem(V11_ACTIVATION_KEY, aborted)
      if (storage.getItem(V11_ACTIVATION_KEY) !== aborted) throw new V11PersistenceError('recovery-readback-failure')
    } else {
      if (inspection.kind === 'preparing-old-document' || inspection.kind === 'backup-only-fresh') {
        storage.setItem(APP_DATA_V11_KEY, evidence.nextRaw)
        if (storage.getItem(APP_DATA_V11_KEY) !== evidence.nextRaw) {
          throw new V11PersistenceError('recovery-readback-failure')
        }
      }
      if (storage.getItem(V11_ACTIVATION_KEY) !== metaRaw) throw new V11PersistenceError('recovery-conflict')
      const active = JSON.stringify({ ...meta, status: 'active' })
      storage.setItem(V11_ACTIVATION_KEY, active)
      if ((await checkV11Evidence(storage)).status !== 'active') {
        throw new V11PersistenceError('recovery-readback-failure')
      }
    }
    return inspectV11Recovery(storage)
  })
}
