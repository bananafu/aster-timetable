import { fingerprintV7Raw } from '../data/activationV8'
import { parseTeachingDataRaw } from '../data/storageV11'
import type { SpaceOwner } from '../data/accountSpacesV11'

export type Digest = `sha256:${string}`
export interface SyncEnvelope {
  protocolVersion: 1
  schemaVersion: 13
  owner: { projectId: string; uid: string }
  datasetId: string
  snapshotId: string
  parentIds: string[]
  deviceId: string
  deviceName?: string
  localRevision: number
  payloadChecksum: Digest
  createdAt: string
  payload: string
  envelopeChecksum: Digest
}
const digest = (value: unknown): value is Digest => typeof value === 'string' && /^sha256:[0-9a-f]{64}$/.test(value)
const id = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value)
const utc = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value
const body = (e: Omit<SyncEnvelope, 'envelopeChecksum'>) => JSON.stringify([
  e.protocolVersion, e.schemaVersion, e.owner.projectId, e.owner.uid, e.datasetId, e.snapshotId,
  e.parentIds, e.deviceId, e.localRevision, e.payloadChecksum, e.createdAt, e.payload,
  ...(e.deviceName === undefined ? [] : [e.deviceName]),
])
export const sameOwner = (a: SpaceOwner, b: SpaceOwner) => a.projectId === b.projectId && a.uid === b.uid

export async function createSyncEnvelope(input: Omit<SyncEnvelope, 'protocolVersion' | 'schemaVersion' | 'payloadChecksum' | 'envelopeChecksum' | 'createdAt'> & { createdAt?: string }): Promise<SyncEnvelope> {
  if (parseTeachingDataRaw(input.payload).schemaVersion !== 13) throw new Error('sync-schema-incompatible')
  const { deviceName, ...base } = input
  const value = { ...base, ...(deviceName === undefined ? {} : { deviceName }), protocolVersion: 1 as const, schemaVersion: 13 as const,
    createdAt: input.createdAt ?? new Date().toISOString(), payloadChecksum: await fingerprintV7Raw(input.payload) }
  return { ...value, envelopeChecksum: await fingerprintV7Raw(body(value)) }
}

export async function verifySyncEnvelope(value: unknown, owner: SpaceOwner): Promise<SyncEnvelope> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('sync-snapshot-corrupt')
  const e = value as SyncEnvelope
  if (Object.keys(e).sort().join('|') !== ['protocolVersion', 'schemaVersion', 'owner', 'datasetId', 'snapshotId', 'parentIds',
    'deviceId', 'localRevision', 'payloadChecksum', 'createdAt', 'payload', 'envelopeChecksum',
    ...(e.deviceName === undefined ? [] : ['deviceName'])].sort().join('|')
    || !e.owner || Object.keys(e.owner).sort().join('|') !== 'projectId|uid') throw new Error('sync-snapshot-corrupt')
  if (e.protocolVersion !== 1 || e.schemaVersion !== 13) throw new Error('sync-schema-incompatible')
  if (!owner.uid || !e.owner || !sameOwner(e.owner, owner)) throw new Error('sync-account-mismatch')
  if (!id(e.datasetId) || !id(e.snapshotId) || !id(e.deviceId)
    || e.deviceName !== undefined && (typeof e.deviceName !== 'string' || !e.deviceName.trim() || e.deviceName.length > 60)
    || !Array.isArray(e.parentIds)
    || e.parentIds.some((parent) => !id(parent) || parent === e.snapshotId)
    || new Set(e.parentIds).size !== e.parentIds.length || !Number.isSafeInteger(e.localRevision)
    || e.localRevision < 0 || !utc(e.createdAt) || !digest(e.payloadChecksum)
    || !digest(e.envelopeChecksum) || typeof e.payload !== 'string') throw new Error('sync-snapshot-corrupt')
  if (await fingerprintV7Raw(e.payload) !== e.payloadChecksum
    || await fingerprintV7Raw(body(e)) !== e.envelopeChecksum) throw new Error('sync-snapshot-corrupt')
  let schema: number
  try { schema = parseTeachingDataRaw(e.payload).schemaVersion } catch { throw new Error('sync-snapshot-corrupt') }
  if (schema !== 13) throw new Error('sync-schema-incompatible')
  return e
}

/** Immutable graph: every referenced parent must remain available. Explicit resolution may join datasets. */
export function cloudHeads(envelopes: SyncEnvelope[]): SyncEnvelope[] {
  const byId = new Map(envelopes.map((e) => [e.snapshotId, e]))
  if (byId.size !== envelopes.length) throw new Error('sync-cloud-corrupt')
  const parents = new Set<string>()
  for (const e of envelopes) for (const parent of e.parentIds) {
    if (!byId.has(parent)) throw new Error('sync-cloud-history-missing')
    parents.add(parent)
  }
  const visiting = new Set<string>(), visited = new Set<string>()
  const visit = (snapshotId: string) => {
    if (visiting.has(snapshotId)) throw new Error('sync-cloud-corrupt')
    if (visited.has(snapshotId)) return
    visiting.add(snapshotId)
    for (const parent of byId.get(snapshotId)!.parentIds) visit(parent)
    visiting.delete(snapshotId); visited.add(snapshotId)
  }
  for (const snapshotId of byId.keys()) visit(snapshotId)
  const heads = envelopes.filter((e) => !parents.has(e.snapshotId))
  if (envelopes.length && !heads.length) throw new Error('sync-cloud-corrupt')
  return heads
}
export function isDescendant(candidate: SyncEnvelope, ancestorId: string, byId: Map<string, SyncEnvelope>): boolean {
  const seen = new Set<string>(), pending = [...candidate.parentIds]
  while (pending.length) {
    const id = pending.pop()!
    if (id === ancestorId) return true
    if (seen.has(id)) continue
    seen.add(id)
    pending.push(...(byId.get(id)?.parentIds ?? []))
  }
  return false
}
