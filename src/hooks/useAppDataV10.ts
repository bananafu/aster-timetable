import { useCallback, useEffect, useRef, useState } from 'react'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY } from '../data/storageV9'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY, V10_BACKUP_PREFIX,
  checkV10Evidence, importAppDataV10, loadAppDataV10, persistAppDataV10,
  persistAuthorizedEventDeletionV10,
  persistTeachingMutationV10, persistTeachingSessionDeletionV10,
  type V10LoadStatus, type V10Receipt } from '../data/storageV10'
import { fingerprintV7Raw } from '../data/activationV8'
import { withV8StorageLock } from '../data/v8Coordination'
import type { V9HighRiskOperation } from '../data/storageV9'
import type { EventV9DeleteAuthorization } from '../data/eventMutationsV9'
import type { AppDataV10 } from '../types/v10'
import type { TeachingMutationV10, TeachingSessionDeleteAuthorizationV10 } from '../data/teachingMutationsV10'
import { verifyTeachingReceiptV10, type TeachingWriteExpectationV10 } from '../formalTeachingManagementV10'

/** Sole V10 Host. It never calls the V9 Host and never writes an older key. */
export function useAppDataV10() {
  const [initial] = useState(() => loadAppDataV10(localStorage))
  const [data, setData] = useState(initial.document)
  const [status, setStatus] = useState<V10LoadStatus | 'conflict' | 'write-error'>(initial.status)
  const [writable, setWritable] = useState(false)
  const [pending, setPending] = useState(false)
  const [receipt, setReceipt] = useState<V10Receipt | null>(null)
  const rawRef = useRef(initial.raw)
  const metadataRef = useRef(initial.metadataRaw)
  const revisionRef = useRef(initial.metadata?.revision ?? 0)
  const documentRef = useRef(initial.document)
  const writableRef = useRef(false)
  const pendingRef = useRef(false)
  const generationRef = useRef(0)
  const revoke = useCallback((state: V10LoadStatus | 'conflict' | 'write-error') => {
    generationRef.current += 1
    writableRef.current = false
    setWritable(false)
    setStatus(state)
    setReceipt(null)
  }, [])
  useEffect(() => {
    if (initial.status !== 'active') return
    void checkV10Evidence(localStorage).then((checked) => {
      if (checked.status !== 'active' || !navigator.locks?.request) { revoke(checked.status); return }
      writableRef.current = true
      setWritable(true)
      setStatus('active')
    }).catch(() => revoke('conflict'))
  }, [initial.status, revoke])
  useEffect(() => {
    const listener = (event: StorageEvent) => {
      if (event.key === null || event.key === APP_DATA_V9_KEY || event.key === V9_ACTIVATION_KEY
        || event.key === APP_DATA_V10_KEY || event.key === V10_ACTIVATION_KEY
        || event.key.startsWith(V10_BACKUP_PREFIX)) revoke('conflict')
    }
    window.addEventListener('storage', listener)
    return () => window.removeEventListener('storage', listener)
  }, [revoke])
  const commit = useCallback(async (nextRaw: string, importJson: boolean,
    operation?: Exclude<V9HighRiskOperation, 'import-json'>,
    deletion?: EventV9DeleteAuthorization,
    teaching?: TeachingMutationV10,
    teachingDeletion?: TeachingSessionDeleteAuthorizationV10) => {
    const current = documentRef.current
    const expectedRaw = rawRef.current
    const metadataRaw = metadataRef.current
    if (!writableRef.current || pendingRef.current || !current || !expectedRaw || !metadataRaw) {
      throw new Error('v10-not-writable')
    }
    const generation = generationRef.current
    pendingRef.current = true; setPending(true)
    try {
      const expected = { raw: expectedRaw, metadataRaw, revision: revisionRef.current }
      const result = teachingDeletion
        ? await persistTeachingSessionDeletionV10(localStorage, current, teachingDeletion, expected)
        : teaching
        ? await persistTeachingMutationV10(localStorage, current, teaching, expected)
        : deletion
        ? await persistAuthorizedEventDeletionV10(localStorage, current, deletion, expected)
        : importJson
          ? await importAppDataV10(localStorage, current, nextRaw, expected)
          : await persistAppDataV10(localStorage, current, JSON.parse(nextRaw) as AppDataV10,
            expected, operation)
      const loaded = await checkV10Evidence(localStorage)
      if (generationRef.current !== generation || loaded.status !== 'active'
        || loaded.raw !== result.raw || loaded.metadata?.revision !== result.revision
        || loaded.metadata.attemptId !== result.attemptId || loaded.metadata.evidenceKey !== result.evidenceKey
        || loaded.metadata?.documentDigest !== result.digest || !loaded.document || !loaded.metadataRaw) {
        throw new Error('v10-post-write-conflict')
      }
      rawRef.current = loaded.raw
      metadataRef.current = loaded.metadataRaw
      revisionRef.current = result.revision
      documentRef.current = loaded.document
      setData(loaded.document)
      setReceipt(result)
      return result
    } catch (cause) { revoke('write-error'); throw cause }
    finally { pendingRef.current = false; setPending(false) }
  }, [revoke])
  return {
    data, status, writable, pending, receipt, revision: revisionRef.current,
    update: (produce: (current: AppDataV10) => AppDataV10) => {
      if (!documentRef.current) throw new Error('v10-not-loaded')
      return commit(JSON.stringify(produce(documentRef.current)), false)
    },
    updateHighRisk: (produce: (current: AppDataV10) => AppDataV10, operation: V9HighRiskOperation) => {
      if (operation === 'import-json') throw new Error('use-v10-import-route')
      if (!documentRef.current) throw new Error('v10-not-loaded')
      return commit(JSON.stringify(produce(documentRef.current)), false, operation)
    },
    deleteResolvedEventInternal: (authorization: EventV9DeleteAuthorization) =>
      commit('', false, undefined, authorization),
    mutateTeaching: (command: TeachingMutationV10) => commit('', false, undefined, undefined, command),
    deleteTeachingSession: (authorization: TeachingSessionDeleteAuthorizationV10) =>
      commit('', false, undefined, undefined, undefined, authorization),
    verifyTeachingReceipt: (candidate: V10Receipt, expected: TeachingWriteExpectationV10) =>
      withV8StorageLock(async () => {
        const generation = generationRef.current
        if (!writableRef.current || pendingRef.current) return false
        const verified = await verifyTeachingReceiptV10(localStorage, candidate, expected)
        if (!verified || generationRef.current !== generation || rawRef.current !== candidate.raw
          || revisionRef.current !== candidate.revision
          || localStorage.getItem(APP_DATA_V10_KEY) !== rawRef.current
          || localStorage.getItem(V10_ACTIVATION_KEY) !== metadataRef.current) { revoke('conflict'); return false }
        return true
      }),
    exportVerified: () => withV8StorageLock(async () => {
      const checked = await checkV10Evidence(localStorage)
      if (!writableRef.current || pendingRef.current || checked.status !== 'active'
        || checked.raw !== rawRef.current || checked.metadataRaw !== metadataRef.current) {
        revoke('conflict'); throw new Error('v10-export-conflict')
      }
      const digest = await fingerprintV7Raw(checked.raw!)
      if (localStorage.getItem(APP_DATA_V10_KEY) !== checked.raw
        || localStorage.getItem(V10_ACTIVATION_KEY) !== checked.metadataRaw) {
        revoke('conflict'); throw new Error('v10-export-conflict')
      }
      return { raw: checked.raw!, digest, revision: checked.metadata!.revision }
    }),
    importValidated: (raw: string) => commit(raw, true),
  }
}
