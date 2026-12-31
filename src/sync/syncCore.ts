import { fingerprintV7Raw } from '../data/activationV8'
import type { SpaceOwner } from '../data/accountSpacesV11'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import type { V11Receipt } from '../data/storageV11'
import { createV13Store } from '../data/v13Store'
import { v11StorageScope, withV11StorageLock } from '../data/v11StorageScope'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import type { CloudSnapshotAdapter } from './cloudAdapter'
import { cloudHeads, createSyncEnvelope, isDescendant, sameOwner, verifySyncEnvelope, type Digest, type SyncEnvelope } from './syncEnvelope'

export const SYNC_STATE_KEY = 'toki-r6-sync:v1:state'
export type SyncStatus = 'disabled' | 'awaiting-first-confirmation' | 'pending' | 'syncing' | 'synced' | 'offline'
  | 'unauthorized' | 'conflict' | 'failed' | 'incompatible'
export type SyncRelation = 'first-upload' | 'first-download' | 'first-identical' | 'first-conflict' | 'first-empty'
  | 'synced' | 'local-ahead' | 'cloud-ahead' | 'identical' | 'divergent' | 'different-source' | 'cloud-missing'
export interface SyncInspection { relation: SyncRelation; token: Digest; localDigest: Digest; localRevision: number; heads: SyncEnvelope[] }
export interface ResolutionBasis { version: 1; owner: { projectId: string; uid: string }; datasetId: string | null;
  localDigest: Digest; localRevision: number; localUpdatedAt: string | null;
  heads: Array<{ id: string; checksum: Digest }>; token: Digest }
interface SyncJournal {
  version: 1; owner: { projectId: string; uid: string }; datasetId: string; deviceId: string
  baseId: string; baseDigest: Digest; pendingDigest: Digest | null; pendingRevision: number | null
  pendingUpload: SyncEnvelope | null
}
type LocalKind = 'new-empty' | 'existing'
const digest = (value: unknown): value is Digest => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value)
const id = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value)
const current = (owner: SpaceOwner, value: unknown): value is SyncJournal => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const j = value as SyncJournal
  return j.version === 1 && !!owner.uid && !!j.owner && sameOwner(owner, j.owner)
    && id(j.datasetId) && id(j.deviceId) && id(j.baseId) && digest(j.baseDigest)
    && (j.pendingDigest === null && j.pendingRevision === null
      || digest(j.pendingDigest) && Number.isSafeInteger(j.pendingRevision) && j.pendingRevision! >= 0)
    && (j.pendingUpload === null || typeof j.pendingUpload === 'object')
}

/** Explicitly constructed for a verified, fixed account lease; never mounted by formal runtime in R6-2A. */
export function createSyncCore(input: { accountStore: TeachingStoreV11; owner: SpaceOwner; deviceId: string;
  cloud: CloudSnapshotAdapter; isCurrent: () => boolean; isOnline: () => boolean; isAuthorized: () => boolean;
  host?: ReturnType<typeof createTeachingHostV11>; deviceName?: () => string }) {
  const { accountStore, owner, deviceId, cloud } = input
  if (!owner.uid || !id(deviceId) || !sameOwner(v11StorageScope(accountStore)?.owner ?? { projectId: '', uid: null }, owner)) throw new Error('sync-account-scope-required')
  const host = input.host ?? createTeachingHostV11(createV13Store(accountStore))
  const abort = new AbortController()
  let status: SyncStatus = 'disabled'
  const leaseCurrent = () => {
    if (abort.signal.aborted || !input.isCurrent()) { status = 'unauthorized'; throw new Error('sync-session-revoked') }
  }
  const session = () => {
    leaseCurrent()
    if (!input.isAuthorized()) { status = 'unauthorized'; throw new Error('sync-authorization-required') }
  }
  const alive = () => {
    session()
    if (!input.isOnline()) { status = 'offline'; throw new Error('sync-offline') }
  }
  const load = () => {
    const raw = accountStore.getItem(SYNC_STATE_KEY)
    if (raw === null) return { raw, journal: null }
    let value: unknown
    try { value = JSON.parse(raw) } catch { throw new Error('sync-metadata-corrupt') }
    if (!current(owner, value) || value.deviceId !== deviceId) throw new Error('sync-metadata-corrupt')
    return { raw, journal: value }
  }
  const save = async (expectedRaw: string | null, journal: SyncJournal) => withV11StorageLock(accountStore, async () => {
    leaseCurrent()
    if (accountStore.getItem(SYNC_STATE_KEY) !== expectedRaw) throw new Error('sync-metadata-stale')
    const raw = JSON.stringify(journal)
    accountStore.setItem(SYNC_STATE_KEY, raw)
    if (accountStore.getItem(SYNC_STATE_KEY) !== raw) throw new Error('sync-metadata-readback-failed')
  })
  const local = async () => {
    session()
    const snapshot = await host.read()
    if (snapshot.data.schemaVersion !== 13) throw new Error('sync-schema-incompatible')
    const checksum = await fingerprintV7Raw(snapshot.expected.raw)
    session()
    return { snapshot, checksum }
  }
  const remote = async () => {
    alive()
    const received = await cloud.list(owner, abort.signal)
    alive()
    const envelopes = await Promise.all(received.map((item) => verifySyncEnvelope(item, owner)))
    const heads = cloudHeads(envelopes)
    alive()
    return { envelopes, heads }
  }
  const token = (checksum: Digest, revision: number, heads: SyncEnvelope[], relation: SyncRelation, datasetId: string | null) =>
    fingerprintV7Raw(JSON.stringify([owner, checksum, revision, heads.map((head) => [head.snapshotId, head.envelopeChecksum]).sort(), relation, datasetId]))
  const inspect = async (localKind: LocalKind = 'existing'): Promise<SyncInspection> => {
    try {
      const l = await local(), c = await remote(), j = load().journal
      if (j) {
        const base = c.envelopes.find((item) => item.snapshotId === j.baseId)
        if (base && (base.payloadChecksum !== j.baseDigest || base.datasetId !== j.datasetId)) throw new Error('sync-metadata-corrupt')
        if (j.pendingUpload) {
          const pending = await verifySyncEnvelope(j.pendingUpload, owner)
          if (pending.datasetId !== j.datasetId || pending.deviceId !== deviceId
            || (pending.parentIds.length ? pending.parentIds.length !== 1 || pending.parentIds[0] !== j.baseId
              : pending.snapshotId !== j.baseId)) throw new Error('sync-metadata-corrupt')
        }
      }
      let relation: SyncRelation
      if (!j) {
        relation = c.heads.length > 1 ? 'first-conflict' : !c.heads.length ? localKind === 'new-empty' ? 'first-empty' : 'first-upload'
          : c.heads[0].payloadChecksum === l.checksum ? 'first-identical' : localKind === 'new-empty' ? 'first-download' : 'first-conflict'
      } else if (!c.heads.length) relation = j.pendingUpload?.parentIds.length === 0 ? 'local-ahead' : 'cloud-missing'
      else if (c.heads.some((head) => head.datasetId !== j.datasetId)) relation = 'different-source'
      else if (!c.envelopes.some((item) => item.snapshotId === j.baseId)) relation = j.pendingUpload?.snapshotId === j.baseId
        && c.envelopes.length === 0 ? 'local-ahead' : 'cloud-missing'
      else if (c.heads.length > 1) relation = 'divergent'
      else {
        const head = c.heads[0], unchanged = l.checksum === j.baseDigest
        relation = head.snapshotId === j.baseId ? unchanged ? 'synced' : 'local-ahead'
          : head.payloadChecksum === l.checksum ? 'identical'
            : isDescendant(head, j.baseId, new Map(c.envelopes.map((item) => [item.snapshotId, item])))
              ? unchanged ? 'cloud-ahead' : 'divergent' : 'divergent'
      }
      const result = { relation, localDigest: l.checksum, localRevision: l.snapshot.expected.revision,
        heads: c.heads, token: await token(l.checksum, l.snapshot.expected.revision, c.heads, relation, j?.datasetId ?? null) }
      status = relation === 'first-conflict' ? 'conflict' : relation.startsWith('first-') ? 'awaiting-first-confirmation'
        : ['divergent', 'different-source', 'cloud-missing'].includes(relation) ? 'conflict'
          : j?.pendingUpload || relation === 'local-ahead' || relation === 'cloud-ahead' ? 'pending' : 'synced'
      return result
    } catch (error) {
      if (status !== 'offline' && status !== 'unauthorized') status = String(error).includes('schema') ? 'incompatible' : 'failed'
      throw error
    }
  }
  const updateBase = async (head: SyncEnvelope, localDigest: Digest, localRevision: number) => {
    const { raw, journal } = load()
    if (!journal) throw new Error('sync-not-enabled')
    await save(raw, { ...journal, baseId: head.snapshotId, baseDigest: head.payloadChecksum,
      pendingUpload: null, pendingDigest: localDigest === head.payloadChecksum ? null : localDigest,
      pendingRevision: localDigest === head.payloadChecksum ? null : localRevision })
    status = localDigest === head.payloadChecksum ? 'synced' : 'pending'
  }
  const applyCloud = async (head: SyncEnvelope, expected: SyncInspection) => {
    alive()
    const base = await host.read()
    if (base.expected.revision !== expected.localRevision
      || await fingerprintV7Raw(base.expected.raw) !== expected.localDigest) throw new Error('sync-local-changed')
    const preview = await host.prepareImport(base, head.payload)
    alive()
    const receipt = await host.importJson(base, head.payload, preview.identity)
    alive()
    if (receipt.digest !== head.payloadChecksum) throw new Error('sync-receipt-mismatch')
    return receipt
  }
  const confirmFirst = async (basis: SyncInspection, localKind: LocalKind = 'existing') => {
    if (load().journal) throw new Error('sync-already-enabled')
    const fresh = await inspect(localKind)
    if (fresh.token !== basis.token || fresh.relation !== basis.relation) throw new Error('sync-confirmation-stale')
    if (fresh.relation === 'first-conflict') { status = 'conflict'; throw new Error('sync-first-conflict') }
    const l = await local(), head = fresh.heads[0]
    if (fresh.relation === 'first-download') {
      const receipt = await applyCloud(head, fresh)
      await save(null, { version: 1, owner: owner as SyncJournal['owner'], datasetId: head.datasetId, deviceId,
        baseId: head.snapshotId, baseDigest: head.payloadChecksum, pendingDigest: null, pendingRevision: null, pendingUpload: null })
      status = 'synced'; return receipt
    }
    if (fresh.relation === 'first-identical') {
      await save(null, { version: 1, owner: owner as SyncJournal['owner'], datasetId: head.datasetId, deviceId,
        baseId: head.snapshotId, baseDigest: head.payloadChecksum, pendingDigest: null, pendingRevision: null, pendingUpload: null })
      status = 'synced'; return null
    }
    const snapshot = await createSyncEnvelope({ owner: owner as SyncEnvelope['owner'], datasetId: crypto.randomUUID(),
      snapshotId: crypto.randomUUID(), parentIds: [], deviceId, deviceName: input.deviceName?.(),
      localRevision: l.snapshot.expected.revision, payload: l.snapshot.expected.raw })
    const journal: SyncJournal = { version: 1, owner: owner as SyncJournal['owner'], datasetId: snapshot.datasetId,
      deviceId, baseId: snapshot.snapshotId, baseDigest: snapshot.payloadChecksum, pendingDigest: l.checksum,
      pendingRevision: l.snapshot.expected.revision, pendingUpload: snapshot }
    await save(null, journal)
    await publishPending()
    return null
  }
  const publishPending = async () => {
    alive()
    const { journal } = load()
    if (!journal?.pendingUpload) throw new Error('sync-no-pending-upload')
    const pending = await verifySyncEnvelope(journal.pendingUpload, owner)
    const c = await remote()
    const already = c.envelopes.find((item) => item.snapshotId === pending.snapshotId)
    if (already && already.envelopeChecksum !== pending.envelopeChecksum) throw new Error('sync-snapshot-id-collision')
    if (!already && (pending.parentIds.length ? c.heads.length !== 1 || c.heads[0].snapshotId !== pending.parentIds[0] : c.heads.length > 0)) {
      status = 'conflict'; throw new Error('sync-cloud-diverged')
    }
    if (!already) { alive(); await cloud.putIfAbsent(pending, abort.signal); alive() }
    const latest = await local()
    await updateBase(pending, latest.checksum, latest.snapshot.expected.revision)
    const after = await remote(), byId = new Map(after.envelopes.map((item) => [item.snapshotId, item]))
    if (after.heads.some((head) => head.datasetId !== pending.datasetId
      || head.snapshotId !== pending.snapshotId && !isDescendant(head, pending.snapshotId, byId))) {
      status = 'conflict'; throw new Error('sync-cloud-diverged')
    }
  }
  const sync = async () => {
    alive()
    const j = load().journal
    if (!j) throw new Error('sync-not-enabled')
    status = 'syncing'
    try {
      if (j.pendingUpload) { await publishPending(); return }
      const basis = await inspect()
      if (basis.relation === 'synced') return
      if (basis.relation === 'identical') { const l = await local(); await updateBase(basis.heads[0], l.checksum, l.snapshot.expected.revision); return }
      if (basis.relation === 'cloud-ahead') {
        const receipt = await applyCloud(basis.heads[0], basis)
        await updateBase(basis.heads[0], receipt.digest, receipt.revision)
        return
      }
      if (basis.relation !== 'local-ahead') { status = 'conflict'; throw new Error(`sync-${basis.relation}`) }
      const l = await local(), loaded = load()
      if (l.checksum !== basis.localDigest || !loaded.journal) throw new Error('sync-local-changed')
      if (loaded.journal.pendingDigest !== l.checksum
        || loaded.journal.pendingRevision !== l.snapshot.expected.revision) throw new Error('sync-receipt-required')
      const snapshot = await createSyncEnvelope({ owner: owner as SyncEnvelope['owner'], datasetId: loaded.journal.datasetId,
        snapshotId: crypto.randomUUID(), parentIds: [loaded.journal.baseId], deviceId, deviceName: input.deviceName?.(),
        localRevision: l.snapshot.expected.revision, payload: l.snapshot.expected.raw })
      await save(loaded.raw, { ...loaded.journal, pendingUpload: snapshot,
        pendingDigest: l.checksum, pendingRevision: l.snapshot.expected.revision })
      await publishPending()
    } catch (error) {
      if (!input.isCurrent() || !input.isAuthorized()) status = 'unauthorized'
      else if (!input.isOnline()) status = 'offline'
      else if (status !== 'conflict') status = String(error).includes('schema') ? 'incompatible' : 'failed'
      throw error
    }
  }
  const onReceipt = async (receipt: V11Receipt) => {
    leaseCurrent()
    const snapshot = await host.read(), checksum = await fingerprintV7Raw(snapshot.expected.raw)
    leaseCurrent()
    if (snapshot.expected.revision !== receipt.revision || checksum !== receipt.digest
      || snapshot.expected.raw !== receipt.raw) throw new Error('sync-invalid-local-receipt')
    const loaded = load()
    if (!loaded.journal) return
    await save(loaded.raw, { ...loaded.journal, pendingDigest: checksum, pendingRevision: snapshot.expected.revision })
    status = !input.isAuthorized() ? 'unauthorized' : input.isOnline() ? 'pending' : 'offline'
  }
  const prepareResolution = async (): Promise<ResolutionBasis> => {
    const basis = await inspect(), j = load().journal
    if (!['first-conflict', 'divergent', 'different-source', 'cloud-missing'].includes(basis.relation)) throw new Error('sync-no-conflict')
    const checked = await local()
    if (checked.checksum !== basis.localDigest || checked.snapshot.expected.revision !== basis.localRevision)
      throw new Error('sync-resolution-stale')
    const localUpdatedAt = checked.snapshot.expected.metadataRaw
      ? (JSON.parse(checked.snapshot.expected.metadataRaw) as { updatedAt?: string }).updatedAt ?? null : null
    return { version: 1, owner: owner as ResolutionBasis['owner'], datasetId: j?.datasetId ?? null,
      localDigest: basis.localDigest, localRevision: basis.localRevision, localUpdatedAt,
      heads: basis.heads.map((head) => ({ id: head.snapshotId, checksum: head.envelopeChecksum })), token: basis.token }
  }
  const assertResolutionCurrent = async (basis: ResolutionBasis) => {
    const fresh = await prepareResolution()
    if (JSON.stringify(fresh) !== JSON.stringify(basis)) throw new Error('sync-resolution-stale')
  }
  const resolve = async (basis: ResolutionBasis, choice: { kind: 'local' } | { kind: 'cloud'; snapshotId: string }) => {
    alive()
    await assertResolutionCurrent(basis)
    const before = load(), localBefore = await local(), remoteBefore = await remote()
    const selected = choice.kind === 'cloud'
      ? remoteBefore.heads.find((item) => item.snapshotId === choice.snapshotId) : null
    if (choice.kind === 'cloud' && !selected) throw new Error('sync-resolution-stale')
    const expectedHeads = remoteBefore.heads.map((item) => item.snapshotId).sort().join('|')
    const datasetId = selected?.datasetId ?? before.journal?.datasetId ?? remoteBefore.heads[0]?.datasetId ?? crypto.randomUUID()
    const localCopy = remoteBefore.envelopes.find((item) => item.payloadChecksum === localBefore.checksum)
    let localEvidence = localCopy
    if (!localEvidence) {
      localEvidence = await createSyncEnvelope({ owner: owner as SyncEnvelope['owner'], datasetId,
        snapshotId: crypto.randomUUID(), parentIds: before.journal && remoteBefore.envelopes.some((item) => item.snapshotId === before.journal?.baseId)
          ? [before.journal.baseId] : [], deviceId, deviceName: input.deviceName?.(), localRevision: localBefore.snapshot.expected.revision,
        payload: localBefore.snapshot.expected.raw })
      await cloud.putIfAbsent(localEvidence, abort.signal)
      alive()
    }
    const afterEvidence = await remote()
    const permitted = new Set([...remoteBefore.heads.map((item) => item.snapshotId), localEvidence.snapshotId])
    if (afterEvidence.heads.some((item) => !permitted.has(item.snapshotId))
      || remoteBefore.heads.some((item) => !afterEvidence.envelopes.some((seen) => seen.snapshotId === item.snapshotId))) throw new Error('sync-resolution-stale')
    const currentLocal = await local()
    if (currentLocal.checksum !== basis.localDigest || currentLocal.snapshot.expected.revision !== basis.localRevision
      || load().raw !== before.raw) throw new Error('sync-resolution-stale')
    if (selected) await applyCloud(selected, { relation: 'divergent', token: basis.token,
      localDigest: basis.localDigest, localRevision: basis.localRevision, heads: remoteBefore.heads })
    alive()
    const chosen = selected ? await local() : currentLocal
    const parents = [...new Set([...afterEvidence.heads.map((item) => item.snapshotId), localEvidence.snapshotId])]
    const merged = await createSyncEnvelope({ owner: owner as SyncEnvelope['owner'], datasetId,
      snapshotId: crypto.randomUUID(), parentIds: parents, deviceId, deviceName: input.deviceName?.(), localRevision: chosen.snapshot.expected.revision,
      payload: chosen.snapshot.expected.raw })
    const beforePublish = await remote()
    if (beforePublish.heads.map((item) => item.snapshotId).sort().join('|') !== afterEvidence.heads.map((item) => item.snapshotId).sort().join('|')
      || expectedHeads !== remoteBefore.heads.map((item) => item.snapshotId).sort().join('|')) throw new Error('sync-resolution-stale')
    await cloud.putIfAbsent(merged, abort.signal)
    alive()
    const finalRemote = await remote()
    if (!finalRemote.envelopes.some((item) => item.snapshotId === merged.snapshotId)) throw new Error('sync-resolution-unverified')
    const latest = await local(), latestJournal = load()
    if (latestJournal.raw !== before.raw) throw new Error('sync-resolution-stale')
    const journal: SyncJournal = { version: 1, owner: owner as SyncJournal['owner'], datasetId,
      deviceId, baseId: merged.snapshotId, baseDigest: merged.payloadChecksum,
      pendingDigest: latest.checksum === merged.payloadChecksum ? null : latest.checksum,
      pendingRevision: latest.checksum === merged.payloadChecksum ? null : latest.snapshot.expected.revision,
      pendingUpload: null }
    await save(latestJournal.raw, journal)
    status = finalRemote.heads.length === 1 && finalRemote.heads[0].snapshotId === merged.snapshotId
      ? journal.pendingDigest ? 'pending' : 'synced' : 'conflict'
    return merged
  }
  return { inspect, confirmFirst, sync, onReceipt, prepareResolution, assertResolutionCurrent,
    resolve,
    getStatus: () => !input.isCurrent() ? 'unauthorized' as const : !input.isOnline() ? 'offline' as const
      : !input.isAuthorized() ? 'unauthorized' as const : status,
    stop: () => { abort.abort(); status = 'unauthorized' } }
}
