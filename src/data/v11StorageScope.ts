import { withV8StorageLock } from './v8Coordination'

/** Transport metadata only. Canonical V11 documents and keys are unchanged. */
export interface V11StorageScope {
  id: string
  documentVersion?: 11 | 12 | 13
  lockName: string
  acceptsEvent: (key: string | null) => boolean
  transaction?: <T>(operation: () => Promise<T>) => Promise<T>
  trackOperation?: <T>(operation: () => Promise<T>) => Promise<T>
  owner?: { projectId: string; uid: string | null }
}
const scopes = new WeakMap<object, V11StorageScope>()
export const registerV11StorageScope = (store: object, scope: V11StorageScope) => { scopes.set(store, scope) }
export const v11StorageScope = (store: object) => scopes.get(store)

export async function withV11StorageLock<T>(store: object, operation: () => Promise<T>): Promise<T> {
  const scope = scopes.get(store)
  if (!scope) return withV8StorageLock(operation)
  if (typeof navigator === 'undefined' || !navigator.locks?.request) throw new Error('lock-unavailable')
  const result = await navigator.locks.request(scope.lockName, { mode: 'exclusive' }, async (lock) => {
    if (!lock) throw new Error('lock-unavailable')
    return { value: await (scope.transaction ? scope.transaction(operation) : operation()) }
  })
  if (!result) throw new Error('lock-unavailable')
  return result.value
}

export function encodeV11SpaceExport(store: object, raw: string): string {
  const owner = scopes.get(store)?.owner
  return owner ? JSON.stringify({ kind: 'toki-account-v11-export', version: 1, owner, raw }) : raw
}
export function decodeV11SpaceImport(store: object, raw: string): string {
  const owner = scopes.get(store)?.owner
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new Error('invalid-document') }
  if (owner) {
    if (owner.uid === null && (value as { kind?: unknown })?.kind !== 'toki-account-v11-export') return raw
    const v = value as { kind?: unknown; version?: unknown; owner?: { projectId?: unknown; uid?: unknown }; raw?: unknown }
    if (v?.kind !== 'toki-account-v11-export' || v.version !== 1 || v.owner?.projectId !== owner.projectId
      || v.owner?.uid !== owner.uid || typeof v.raw !== 'string') throw new Error('foreign-or-unowned-space-import')
    return v.raw
  }
  if ((value as { kind?: unknown })?.kind === 'toki-account-v11-export') throw new Error('foreign-space-import')
  return raw
}

export function trackV11Operation<T>(store: object, operation: () => Promise<T>): Promise<T> {
  return scopes.get(store)?.trackOperation?.(operation) ?? operation()
}
