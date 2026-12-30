import { hasV13Artifacts, APP_DATA_V13_KEY } from './v13Keys'
import { createV13Store } from './v13Store'
import { initializeV13Space, verifyV13Runtime } from './activationV13'
import { hasV12Artifacts, APP_DATA_V12_KEY } from './v12Keys'
import { createV12Store } from './v12Store'
import { initializeV12Space, verifyV12Runtime } from './activationV12'
import { fingerprintV7Raw } from './activationV8'
import { inspectV11Recovery, resolveV11Transaction } from './recoveryV11'
import { createTeachingHostV11 } from './teachingHostV11'
import { initializeFreshV11, checkV11Evidence } from './storageV11'
import { scopedV11PreviewStore, V11_PREVIEW_PREFIX, type TeachingStoreV11 } from './v11PreviewFixture'
import { registerV11StorageScope, v11StorageScope, withV11StorageLock } from './v11StorageScope'

export const ACCOUNT_SPACE_PREFIX = 'toki-disposable-r6-account:v1:'
export const LAST_SPACE_KEY = 'toki-r6-auth-preview:last-space-v1'
export const IDENTITY_FENCE_KEY = 'toki-r6-auth-preview:identity-fence-v1'
export const SPACE_SELECTION_KEY = 'toki-v11-teaching-local:selection'
export interface SpaceOwner { projectId: string; uid: string | null }
export interface LastSpace extends SpaceOwner { version: 1; label: string }
interface Association extends SpaceOwner {
  version: 1; kind: 'r6-account-space'; status: 'preparing' | 'ready'; method: 'empty' | 'copy'
  attemptId: string; createdAt: string
}
interface CopyEvidence { kind: 'r6-account-space-copy'; version: 1; owner: SpaceOwner
  entries: Array<[string, string]>; digest: string }
const ownerEqual = (a: SpaceOwner, b: SpaceOwner) => a.projectId === b.projectId && a.uid === b.uid
export const accountSpacePrefix = ({ projectId, uid }: SpaceOwner) => {
  if (!projectId.trim() || uid !== null && !uid.trim()) throw new Error('invalid-space-owner')
  return uid === null ? V11_PREVIEW_PREFIX : `${ACCOUNT_SPACE_PREFIX}${encodeURIComponent(projectId)}:${encodeURIComponent(uid)}:`
}
const associationKey = (owner: SpaceOwner) => `${accountSpacePrefix(owner)}@association`
const copyKey = (owner: SpaceOwner) => `${accountSpacePrefix(owner)}@copy-evidence`
const parse = (raw: string | null): unknown => { if (raw === null) return null; return JSON.parse(raw) }
const readback = (backend: TeachingStoreV11, key: string, raw: string) => {
  backend.setItem(key, raw)
  if (backend.getItem(key) !== raw) throw new Error('space-readback-failed')
}
export function readLastSpace(backend: TeachingStoreV11, projectId: string): LastSpace | null {
  const value = parse(backend.getItem(LAST_SPACE_KEY)) as LastSpace | null
  if (value === null) return null
  if (value.version !== 1 || value.projectId !== projectId || typeof value.label !== 'string'
    || value.uid !== null && (typeof value.uid !== 'string' || !value.uid.trim())) throw new Error('invalid-last-space')
  return value
}
export function rememberSpace(backend: TeachingStoreV11, owner: SpaceOwner, label: string) {
  readback(backend, LAST_SPACE_KEY, JSON.stringify({ version: 1, ...owner, label } satisfies LastSpace))
}
export function publishSpaceIdentity(backend: TeachingStoreV11, owner: SpaceOwner) {
  readback(backend, IDENTITY_FENCE_KEY, JSON.stringify(owner))
}
export function inspectAccountSpace(backend: TeachingStoreV11, owner: SpaceOwner) {
  if (owner.uid === null) throw new Error('account-owner-required')
  const value = parse(backend.getItem(associationKey(owner))) as Association | null
  if (value === null) {
    // Orphan bytes are not an empty space and may never be replaced.
    const prefix = accountSpacePrefix(owner)
    for (let i = 0; i < backend.length; i++) if (backend.key(i)?.startsWith(prefix)) throw new Error('orphan-account-space')
    return null
  }
  if (value.kind !== 'r6-account-space' || value.version !== 1 || !ownerEqual(value, owner)
    || !['preparing', 'ready'].includes(value.status) || !['empty', 'copy'].includes(value.method)
    || typeof value.attemptId !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.attemptId)
    || typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))) throw new Error('invalid-space-association')
  return value
}

/** Every reference captures one immutable namespace. No mutable "current account" storage proxy. */
export function createSpaceLease(backend: TeachingStoreV11, owner: SpaceOwner, current: () => boolean = () => true) {
  const prefix = accountSpacePrefix(owner)
  let accepting = true, disposed = false, transactions = 0, operations = 0
  const waiters = new Set<() => void>()
  const idle = () => { if (!transactions && !operations) { waiters.forEach((resolve) => resolve()); waiters.clear() } }
  const readable = () => { if (disposed) throw new Error('space-session-closed') }
  const eligible = () => { if (disposed || !accepting || !current()) throw new Error('space-session-revoked') }
  const keys = () => {
    readable()
    return Array.from({ length: backend.length }, (_, i) => backend.key(i))
      .filter((key): key is string => key !== null && key.startsWith(prefix) && !key.slice(prefix.length).startsWith('@'))
  }
  const writable = (key: string) => {
    readable()
    // Draft preservation stays bound to the departing namespace; canonical commands require a lease.
    if (!transactions && !key.startsWith('toki-v11-teaching-local:') && !key.startsWith('toki-v12-teaching-local:') && !key.startsWith('toki-v13-teaching-local:')) eligible()
  }
  const store: TeachingStoreV11 = {
    get length() { return keys().length },
    key: (i) => keys()[i]?.slice(prefix.length) ?? null,
    getItem: (key) => { readable(); return key.startsWith('@') ? null : backend.getItem(prefix + key) },
    setItem: (key, raw) => { if (key.startsWith('@')) throw new Error('reserved-space-key'); writable(key); backend.setItem(prefix + key, raw) },
    removeItem: (key) => { if (key.startsWith('@')) throw new Error('reserved-space-key'); writable(key); backend.removeItem(prefix + key) },
  }
  registerV11StorageScope(store, { id: prefix, lockName: `${prefix}transaction`, owner,
    acceptsEvent: (key) => key === null || key.startsWith(prefix) && !key.slice(prefix.length).startsWith('@'),
    transaction: async (operation) => {
      eligible(); transactions++
      try { return await operation() } finally { transactions--; idle() }
    },
    trackOperation: async (operation) => {
      eligible(); operations++
      try { return await operation() } finally { operations--; idle() }
    },
  })
  return { store, owner, id: prefix,
    freeze: () => { accepting = false },
    drain: () => !transactions && !operations ? Promise.resolve() : new Promise<void>((resolve) => waiters.add(resolve)),
    close: () => { if (transactions || operations) throw new Error('space-write-pending'); accepting = false; disposed = true },
  }
}
export type SpaceLease = ReturnType<typeof createSpaceLease>

async function capture(store: TeachingStoreV11) {
  if (hasV13Artifacts(store)) await verifyV13Runtime(store); else if (hasV12Artifacts(store)) await verifyV12Runtime(store); else await createTeachingHostV11(store).read()
  const entries: Array<[string, string]> = []
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (key === null) throw new Error('space-copy-source-changed')
    const raw = store.getItem(key)
    if (raw === null) throw new Error('space-copy-source-changed')
    entries.push([key, raw])
  }
  entries.sort(([a], [b]) => a.localeCompare(b))
  return entries
}

/** Explicit first-use bootstrap only; all ongoing product writes remain in the existing V11 Host. */
export async function establishAccountSpace(backend: TeachingStoreV11, owner: SpaceOwner,
  method: 'empty' | 'copy', current: () => boolean, version: 11 | 12 | 13 = 11) {
  if (owner.uid === null) throw new Error('account-owner-required')
  const target = createSpaceLease(backend, owner, current)
  const source = version >= 12 ? createSpaceLease(backend, { projectId: owner.projectId, uid: null }, current).store : scopedV11PreviewStore(backend)
  // Consistent source -> target order, also shared by concurrent first-use attempts.
  return withV11StorageLock(hasV13Artifacts(source) ? createV13Store(source) : hasV12Artifacts(source) ? createV12Store(source) : source, async () => {
    const setupLock = `${accountSpacePrefix(owner)}setup`
    return navigator.locks.request(setupLock, { mode: 'exclusive' }, async (lock) => {
      if (!lock || !current()) throw new Error('space-identity-changed')
      let association = inspectAccountSpace(backend, owner)
      if (association?.status === 'ready') {
        if (hasV13Artifacts(target.store)) await verifyV13Runtime(target.store); else if (hasV12Artifacts(target.store)) await verifyV12Runtime(target.store); else await createTeachingHostV11(target.store).read()
        if (!current()) throw new Error('space-identity-changed')
        return target
      }
      if (association && association.method !== method) throw new Error('unfinished-space-setup')
      if (!association) {
        const entries = method === 'copy' && source.length ? await capture(source) : null
        if (!current()) throw new Error('space-identity-changed')
        association = { version: 1, kind: 'r6-account-space', ...owner, status: 'preparing', method,
          attemptId: crypto.randomUUID(), createdAt: new Date().toISOString() }
        readback(backend, associationKey(owner), JSON.stringify(association))
        if (entries) {
          const evidence: CopyEvidence = { kind: 'r6-account-space-copy', version: 1, owner, entries,
            digest: await fingerprintV7Raw(JSON.stringify(entries)) }
          if (JSON.stringify(await capture(source)) !== JSON.stringify(entries)) throw new Error('space-copy-source-changed')
          readback(backend, copyKey(owner), JSON.stringify(evidence))
        }
      }
      let evidenceRaw = backend.getItem(copyKey(owner))
      if (method === 'copy' && evidenceRaw === null && source.length) {
        // An explicit retry may prepare a new verified snapshot only while no target product bytes exist.
        if (target.store.length) throw new Error('space-copy-evidence-missing')
        const entries = await capture(source)
        const evidence: CopyEvidence = { kind: 'r6-account-space-copy', version: 1, owner, entries,
          digest: await fingerprintV7Raw(JSON.stringify(entries)) }
        if (!current() || JSON.stringify(await capture(source)) !== JSON.stringify(entries)) throw new Error('space-copy-source-changed')
        evidenceRaw = JSON.stringify(evidence)
        readback(backend, copyKey(owner), evidenceRaw)
      }
      if (evidenceRaw !== null) {
        const evidence = parse(evidenceRaw) as CopyEvidence
        if (evidence.kind !== 'r6-account-space-copy' || evidence.version !== 1 || !ownerEqual(evidence.owner, owner)
          || !Array.isArray(evidence.entries) || evidence.entries.some((entry) => !Array.isArray(entry)
            || entry.length !== 2 || entry.some((part) => typeof part !== 'string') || entry[0].startsWith('@'))
          || new Set(evidence.entries.map(([key]) => key)).size !== evidence.entries.length
          || await fingerprintV7Raw(JSON.stringify(evidence.entries)) !== evidence.digest) throw new Error('invalid-copy-evidence')
        if (version === 13 && new Map(evidence.entries).has(APP_DATA_V13_KEY)) {
          const data = JSON.parse(new Map(evidence.entries).get(APP_DATA_V13_KEY)!)
          const localEntries = evidence.entries.filter(([key]) => key.startsWith('toki-v13-teaching-local:'))
            .map(([key, raw]): [string, string] => ['toki-v11-teaching-local:' + key.slice('toki-v13-teaching-local:'.length), raw])
          await initializeV13Space(target.store, true, { data, localEntries })
        } else if (version >= 12 && new Map(evidence.entries).has(APP_DATA_V12_KEY)) {
          // Preserve the complete original copy evidence; replay only the verified active document/local data,
          // never another namespace's activation/owner journal.
          const data = JSON.parse(new Map(evidence.entries).get(APP_DATA_V12_KEY)!)
          const localEntries = evidence.entries.filter(([key]) => key.startsWith('toki-v12-teaching-local:'))
            .map(([key, raw]): [string, string] => ['toki-v11-teaching-local:' + key.slice('toki-v12-teaching-local:'.length), raw])
          await initializeV12Space(target.store, true, { data, localEntries })
        } else await withV11StorageLock(target.store, async () => {
          const expected = new Map(evidence.entries)
          for (let i = 0; i < target.store.length; i++) {
            const key = target.store.key(i)!
            if (!expected.has(key) || target.store.getItem(key) !== expected.get(key)) throw new Error('space-copy-target-conflict')
          }
          if (!current()) throw new Error('space-identity-changed')
          // Synchronous replay cannot overwrite divergent bytes; partial writes retain the journal for explicit retry.
          for (const [key, raw] of evidence.entries) {
            const existing = target.store.getItem(key)
            if (existing !== null && existing !== raw) throw new Error('space-copy-target-conflict')
            target.store.setItem(key, raw)
            if (target.store.getItem(key) !== raw) throw new Error('space-copy-readback-failed')
          }
          if (JSON.stringify(await capture(target.store)) !== JSON.stringify(evidence.entries)) throw new Error('space-copy-readback-failed')
        })
      } else if (version === 13) {
        await initializeV13Space(target.store, true)
      } else if (version === 12) {
        await initializeV12Space(target.store, true)
      } else if (!target.store.length) {
        await initializeFreshV11(target.store)
      } else {
        const recovery = await inspectV11Recovery(target.store)
        if (recovery.canComplete && recovery.identity) {
          // The teacher explicitly chose to continue the unfinished setup.
          await resolveV11Transaction(target.store, { identity: recovery.identity, action: 'complete', acknowledged: true })
        }
      }
      if (!current()) throw new Error('space-identity-changed')
      const checked = hasV13Artifacts(target.store) ? (await verifyV13Runtime(target.store), { status: 'active' }) : hasV12Artifacts(target.store) ? (await verifyV12Runtime(target.store), { status: 'active' }) : await checkV11Evidence(target.store)
      if (checked.status !== 'active') throw new Error(`space-setup-${checked.status}`)
      if (!current()) throw new Error('space-identity-changed')
      readback(backend, associationKey(owner), JSON.stringify({ ...association, status: 'ready' }))
      return target
    })
  })
}

export async function openAccountSpace(backend: TeachingStoreV11, owner: SpaceOwner, current: () => boolean) {
  const association = inspectAccountSpace(backend, owner)
  if (association?.status !== 'ready') throw new Error('space-setup-required')
  const lease = createSpaceLease(backend, owner, current)
  if (hasV13Artifacts(lease.store)) await verifyV13Runtime(lease.store); else if (hasV12Artifacts(lease.store)) await verifyV12Runtime(lease.store); else await createTeachingHostV11(lease.store).read()
  if (!current()) { lease.close(); throw new Error('space-identity-changed') }
  return lease
}

export function canResumeLastSpace(backend: TeachingStoreV11, last: LastSpace) {
  const current = readLastSpace(backend, last.projectId)
  if (!current || !ownerEqual(current, last)) return false
  const fence = parse(backend.getItem(IDENTITY_FENCE_KEY)) as SpaceOwner | null
  return fence !== null && fence.projectId === last.projectId && (fence.uid === null || fence.uid === last.uid)
}

export const acceptsSpaceEvent = (store: object, key: string | null) => v11StorageScope(store)?.acceptsEvent(key) ?? false
