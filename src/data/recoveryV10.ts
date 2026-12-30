import { assertNoV12Writer } from './v12Keys'
import { fingerprintV7Raw } from './activationV8'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY } from './storageV9'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY, V10_BACKUP_PREFIX,
  checkV10Evidence, loadAppDataV10, parseAppDataV10Raw, parseV10ActivationRaw,
  parseV10EvidenceRaw, V10PersistenceError } from './storageV10'
import { withV8StorageLock } from './v8Coordination'
import { inspectFormalRuntime } from '../formalRuntime'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'key' | 'length'>
export type V10RecoveryKind = 'absent' | 'backup-only' | 'preparing-old-document'
  | 'preparing-new-document' | 'committed' | 'source-changed' | 'main-corrupt'
  | 'conflict' | 'read-error'
export interface V10RecoveryInspection {
  kind: V10RecoveryKind
  identity: `sha256:${string}` | null
  revision: number | null
  evidenceKey: string | null
  canComplete: boolean
  canRestore: boolean
}

export interface V10RecoveryPreparation {
  inspection: V10RecoveryInspection
  actions: Array<'complete' | 'restore'>
  impact: null | {
    operation: string
    previousRevision: number | null
    candidateRevision: number
    changedDataKeys: string[]
  }
}

const result = (kind: V10RecoveryKind, identity: `sha256:${string}` | null = null,
  revision: number | null = null, evidenceKey: string | null = null): V10RecoveryInspection => ({
    kind, identity, revision, evidenceKey,
    canComplete: kind === 'preparing-old-document' || kind === 'preparing-new-document',
    canRestore: kind === 'preparing-old-document',
  })

/** Read-only classification; unknown bytes never become a writable fallback. */
export async function inspectV10Recovery(storage: Store): Promise<V10RecoveryInspection> {
  try {
    const loaded = loadAppDataV10(storage)
    if (loaded.status === 'read-error') return result('read-error')
    if (loaded.status === 'absent') {
      for (let index = 0; index < storage.length; index += 1) {
        if (storage.key(index)?.startsWith(V10_BACKUP_PREFIX)) return result('backup-only')
      }
      return result('absent')
    }
    if (loaded.status === 'active') {
      const checked = await checkV10Evidence(storage)
      if (checked.status === 'active' && loaded.raw && loaded.metadataRaw && loaded.metadata) {
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index)
          if (!key?.startsWith(V10_BACKUP_PREFIX) || key === loaded.metadata.evidenceKey) continue
          const raw = storage.getItem(key)
          if (!raw) continue
          try {
            const candidate = JSON.parse(raw) as { previousRaw?: unknown; previousMetadataRaw?: unknown }
            if (candidate.previousRaw === loaded.raw && candidate.previousMetadataRaw === loaded.metadataRaw) {
              return result('backup-only', await fingerprintV7Raw(JSON.stringify([loaded.raw,
                loaded.metadataRaw, raw])), loaded.metadata.revision, key)
            }
          } catch { /* Unknown evidence remains available for export. */ }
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
    const evidence = parseV10EvidenceRaw(evidenceRaw, meta)
    if (storage.getItem(APP_DATA_V9_KEY) !== evidence.sourceV9Raw
      || storage.getItem(V9_ACTIVATION_KEY) !== evidence.sourceV9ActivationRaw) {
      return result('source-changed')
    }
    if (await fingerprintV7Raw(evidence.sourceV9Raw) !== meta.sourceV9Digest
      || await fingerprintV7Raw(evidence.sourceV9ActivationRaw) !== meta.sourceV9ActivationDigest
      || await fingerprintV7Raw(evidence.nextRaw) !== meta.documentDigest
      || evidence.nextDigest !== meta.documentDigest) return result('conflict')
    parseAppDataV10Raw(evidence.nextRaw)
    if (evidence.previousRaw !== null) {
      if (!evidence.previousMetadataRaw) return result('conflict')
      const previousMeta = parseV10ActivationRaw(evidence.previousMetadataRaw)
      if (previousMeta.status !== 'active' || previousMeta.revision + 1 !== meta.revision
        || await fingerprintV7Raw(evidence.previousRaw) !== previousMeta.documentDigest) return result('conflict')
      parseAppDataV10Raw(evidence.previousRaw)
    } else if (meta.revision !== 0 || evidence.previousMetadataRaw !== null) return result('conflict')
    const identity = await fingerprintV7Raw(JSON.stringify([loaded.raw, loaded.metadataRaw, evidenceRaw]))
    if (loaded.raw === evidence.nextRaw) return result('preparing-new-document', identity, meta.revision, meta.evidenceKey)
    if (evidence.previousRaw !== null && loaded.raw === evidence.previousRaw) {
      const previous = await checkV10Evidence({ getItem: (key) => key === V10_ACTIVATION_KEY
        ? evidence.previousMetadataRaw : storage.getItem(key) })
      if (previous.status !== 'active') return result('conflict')
      return result('preparing-old-document', identity, meta.revision, meta.evidenceKey)
    }
    if (loaded.raw === null && evidence.previousRaw === null) return {
      ...result('preparing-old-document', identity, meta.revision, meta.evidenceKey), canRestore: false,
    }
    return result('main-corrupt')
  } catch { return result('conflict') }
}

/** Read-only facts for a confirmation view. The identity must still be rechecked by resolve. */
export async function prepareV10Recovery(storage: Store): Promise<V10RecoveryPreparation> {
  const inspection = await inspectV10Recovery(storage)
  const blocked = { inspection, actions: [], impact: null } satisfies V10RecoveryPreparation
  if (!inspection.identity || !inspection.evidenceKey || !inspection.canComplete) return blocked
  try {
    const metadataRaw = storage.getItem(V10_ACTIVATION_KEY)
    if (!metadataRaw) return blocked
    const meta = parseV10ActivationRaw(metadataRaw)
    if (meta.evidenceKey !== inspection.evidenceKey) return blocked
    const evidenceRaw = storage.getItem(meta.evidenceKey)
    if (!evidenceRaw) return blocked
    const evidence = parseV10EvidenceRaw(evidenceRaw, meta)
    const next = parseAppDataV10Raw(evidence.nextRaw)
    const previous = evidence.previousRaw ? parseAppDataV10Raw(evidence.previousRaw) : null
    if ((await inspectV10Recovery(storage)).identity !== inspection.identity) return blocked
    return {
      inspection,
      actions: inspection.canRestore ? ['complete', 'restore'] : ['complete'],
      impact: { operation: evidence.operation,
        previousRevision: previous ? meta.revision - 1 : null,
        candidateRevision: meta.revision,
        changedDataKeys: Object.keys(next).filter((key) =>
          !previous || JSON.stringify(previous[key as keyof typeof previous])
            !== JSON.stringify(next[key as keyof typeof next])),
      },
    }
  } catch { return blocked }
}

/** Explicit, snapshot-bound decision. Only exact old/new bytes may be completed or restored. */
export async function resolveV10Transaction(storage: Store, input: {
  identity: `sha256:${string}`
  action: 'complete' | 'restore'
  acknowledged: true
}): Promise<V10RecoveryInspection> {
  if (!input.acknowledged || !input.identity) throw new V10PersistenceError('confirmation-required')
  return withV8StorageLock(async () => {
    assertNoV12Writer(storage)
    const inspection = await inspectV10Recovery(storage)
    if (inspection.identity !== input.identity || !inspection.evidenceKey
      || input.action === 'complete' && !inspection.canComplete
      || input.action === 'restore' && !inspection.canRestore) {
      throw new V10PersistenceError('stale-or-unsafe-recovery')
    }
    const metaRaw = storage.getItem(V10_ACTIVATION_KEY)!
    const meta = parseV10ActivationRaw(metaRaw)
    const evidenceRaw = storage.getItem(meta.evidenceKey)!
    const evidence = parseV10EvidenceRaw(evidenceRaw, meta)
    if (input.action === 'restore') {
      if (!evidence.previousMetadataRaw || storage.getItem(APP_DATA_V10_KEY) !== evidence.previousRaw) {
        throw new V10PersistenceError('stale-or-unsafe-recovery')
      }
      storage.setItem(V10_ACTIVATION_KEY, evidence.previousMetadataRaw)
    } else {
      if (inspection.kind === 'preparing-old-document') {
        storage.setItem(APP_DATA_V10_KEY, evidence.nextRaw)
        if (storage.getItem(APP_DATA_V10_KEY) !== evidence.nextRaw) throw new V10PersistenceError('recovery-readback-failure')
      }
      if (storage.getItem(V10_ACTIVATION_KEY) !== metaRaw
        || storage.getItem(APP_DATA_V9_KEY) !== evidence.sourceV9Raw
        || storage.getItem(V9_ACTIVATION_KEY) !== evidence.sourceV9ActivationRaw) {
        throw new V10PersistenceError('recovery-conflict')
      }
      storage.setItem(V10_ACTIVATION_KEY, JSON.stringify({ ...meta, status: 'active' }))
    }
    const checked = await checkV10Evidence(storage)
    if (checked.status !== 'active') throw new V10PersistenceError('recovery-readback-failure')
    const after = await inspectV10Recovery(storage)
    if (!['committed', 'backup-only'].includes(after.kind)
      || (await inspectFormalRuntime(storage)).runtime !== 'v10') {
      throw new V10PersistenceError('recovery-runtime-blocked')
    }
    return after
  })
}
