import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createTeachingHostV11, type V11HostSnapshot } from '../data/teachingHostV11'
import { v11StorageScope, trackV11Operation } from '../data/v11StorageScope'
import type { V11Receipt } from '../data/storageV11'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
export type V11HostState = { status: 'loading' | 'blocked'; snapshot: null; error: string | null }
  | { status: 'active'; snapshot: V11HostSnapshot; error: null }

/** Future UI adapter hook. It does not activate V11 or mount in the R5-D-5B formal Runtime. */
export function useAppDataV11(storage: Store, onCommitted?: (receipt: V11Receipt) => Promise<void> | void): {
  state: V11HostState
  host: ReturnType<typeof createTeachingHostV11>
  pending: boolean
  refresh: () => Promise<V11HostState>
  run: (operation: (host: ReturnType<typeof createTeachingHostV11>,
    snapshot: V11HostSnapshot) => Promise<V11Receipt>) => Promise<V11Receipt>
} {
  const host = useMemo(() => createTeachingHostV11(storage), [storage])
  const [state, setState] = useState<V11HostState>({ status: 'loading', snapshot: null, error: null })
  const stateRef = useRef(state)
  const epoch = useRef(0)
  const pendingRef = useRef(false)
  const [pending, setPending] = useState(false)
  stateRef.current = state
  const refresh = useCallback(async () => {
    const generation = ++epoch.current
    try {
      const snapshot = await host.read()
      const next: V11HostState = { status: 'active', snapshot, error: null }
      if (generation === epoch.current) setState(next)
      return next
    } catch (error) {
      const next: V11HostState = { status: 'blocked', snapshot: null,
        error: error instanceof Error ? error.message : 'read-failed' }
      if (generation === epoch.current) setState(next)
      return next
    }
  }, [host])
  useEffect(() => {
    void refresh()
    const onStorage = (event: StorageEvent) => {
      const scope = v11StorageScope(storage)
      if (scope && event.key?.startsWith(scope.id.replace(/:v13$/, '') + 'toki-r6-sync:')) return
      if (scope ? !scope.acceptsEvent(event.key) : event.key !== null && !event.key.startsWith('aster-timetable-')
        && !event.key.startsWith('toki-v9-') && !event.key.startsWith('toki-v10-')
        && !event.key.startsWith('toki-v11-evidence:')
        && !event.key.startsWith('toki-v11-resolution:')) return
      void refresh()
    }
    window.addEventListener('storage', onStorage)
    return () => { epoch.current += 1; window.removeEventListener('storage', onStorage) }
  }, [refresh, storage])
  const run = useCallback(async (operation: (host: ReturnType<typeof createTeachingHostV11>,
    snapshot: V11HostSnapshot) => Promise<V11Receipt>): Promise<V11Receipt> => {
    return trackV11Operation(storage, async () => {
    const visible = stateRef.current
    if (visible.status !== 'active' || pendingRef.current) throw new Error('v11-host-blocked')
    pendingRef.current = true; setPending(true)
    try {
    const checked = await host.read()
    if (checked.expected.raw !== visible.snapshot.expected.raw
      || checked.expected.metadataRaw !== visible.snapshot.expected.metadataRaw) {
      await refresh()
      throw new Error('stale-v11-snapshot')
    }
    try {
      const receipt = await operation(host, checked)
      const after = await refresh()
      if (after.status !== 'active' || after.snapshot.expected.raw !== receipt.raw
        || after.snapshot.expected.revision !== receipt.revision) throw new Error('v11-receipt-unverified')
      try { await onCommitted?.(receipt) } catch { /* Cloud scheduling never changes a successful local Host receipt. */ }
      return receipt
    } catch (error) {
      await refresh()
      throw error
    }
    } finally { pendingRef.current = false; setPending(false) }
    })
  }, [host, refresh, storage, onCommitted])
  return { state, host, pending, refresh, run }
}
