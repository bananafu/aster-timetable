import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppDataV9 } from '../types/v9'
import { prepareEventDeletionV9, type EventV9DeleteAuthorization } from '../data/eventMutationsV9'
import { APP_DATA_V7_KEY } from '../data/storageV7'
import { APP_DATA_V8_KEY } from '../data/storageV8'
import { V8_BOOTSTRAP_KEY, V8_TRANSACTION_KEY } from '../data/activationV8'
import { APP_DATA_V9_KEY, V9_ACTIVATION_KEY, checkV9WriteEvidence, loadAppDataV9,
  createConfirmedV9ExportSnapshot, persistAppDataV9, persistAuthorizedEventDeletionV9,
  replaceAppDataV9FromValidatedImport,
  type V9ConfirmedExportSnapshot, type V9HighRiskOperation, type V9LoadStatus,
  type V9PersistenceReceipt } from '../data/storageV9'
import { isCompatibleAppDataV9 } from '../data/validators/v9'
import { inspectFormalRuntime } from '../formalRuntime'
import { APP_DATA_V10_KEY, V10_ACTIVATION_KEY, V10_BACKUP_PREFIX } from '../data/v10Keys'

export type V9HostStatus = V9LoadStatus | 'conflict' | 'write-error' | 'lock-unavailable'
export interface V9Host {
  data: AppDataV9 | null
  status: V9HostStatus
  writable: boolean
  pending: boolean
  receipt: V9PersistenceReceipt | null
  revision: number
  errorCode: string | null
  /** Returns a verified persistence receipt; rejected writes leave the caller's form draft intact. */
  update: (produce: (current: AppDataV9) => AppDataV9) => Promise<V9PersistenceReceipt>
  updateHighRisk?: (produce: (current: AppDataV9) => AppDataV9,
    operation: V9HighRiskOperation) => Promise<V9PersistenceReceipt>
  /** Internal single-Event transaction; ordinary update cannot use this authorization. */
  deleteResolvedEventInternal?: (authorization: EventV9DeleteAuthorization) => Promise<V9PersistenceReceipt>
  createConfirmedExportSnapshot: () => Promise<V9ConfirmedExportSnapshot>
  replaceDocumentFromValidatedImport: (input: {
    raw: string
    digest: `sha256:${string}`
  }) => Promise<V9PersistenceReceipt>
  exportLocalJson: () => string | null
  exportStoredJson: () => string | null
  exportActivationJson: () => string | null
  exportBackupJson: () => string | null
  adoptExternal: () => Promise<boolean>
}

/** V9 never mounts the V8 Host or writes to an older key. */
export function useAppDataV9(): V9Host {
  const [initial] = useState(() => loadAppDataV9(localStorage))
  const [data, setData] = useState(initial.document)
  const [status, setStatus] = useState<V9HostStatus>(initial.status)
  const [writable, setWritable] = useState(false)
  const [pending, setPending] = useState(false)
  const [receipt, setReceipt] = useState<V9PersistenceReceipt | null>(null)
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const rawRef = useRef(initial.rawDocument)
  const metadataRawRef = useRef(initial.rawMetadata)
  const backupKeyRef = useRef(initial.metadata?.backupKey ?? null)
  const revisionRef = useRef(initial.metadata?.documentRevision ?? 0)
  const documentRef = useRef(initial.document)
  const writableRef = useRef(false)
  const pendingRef = useRef(false)
  const generationRef = useRef(0)
  const mountedRef = useRef(false)
  const usedEventDeletionsRef = useRef(new WeakSet<object>())

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      generationRef.current += 1
      writableRef.current = false
    }
  }, [])

  const revoke = useCallback((code: string, next: V9HostStatus = 'conflict') => {
    generationRef.current += 1
    writableRef.current = false
    setWritable(false)
    setStatus(next)
    setErrorCode(code)
    setReceipt(null)
  }, [])

  const verify = useCallback(async () => {
    const generation = generationRef.current
    const hasLock = typeof navigator !== 'undefined' && !!navigator.locks?.request
    if (!hasLock) { revoke('web-locks-unavailable', 'lock-unavailable'); return false }
    const valid = rawRef.current !== null && metadataRawRef.current !== null
      && await checkV9WriteEvidence(localStorage, rawRef.current, metadataRawRef.current)
    if (!mountedRef.current || generationRef.current !== generation) return false
    if (!valid) {
      revoke('activation-or-source-conflict'); return false
    }
    writableRef.current = true
    setWritable(true)
    setStatus('active')
    setErrorCode(null)
    return true
  }, [revoke])

  useEffect(() => {
    if (initial.status !== 'active') return
    void verify()
  }, [initial.status, verify])

  useEffect(() => {
    const watched = new Set([APP_DATA_V7_KEY, APP_DATA_V8_KEY, V8_BOOTSTRAP_KEY,
      V8_TRANSACTION_KEY, APP_DATA_V9_KEY, V9_ACTIVATION_KEY, APP_DATA_V10_KEY, V10_ACTIVATION_KEY])
    const handle = (event: StorageEvent) => {
      if (event.key === null || watched.has(event.key)
        || event.key === backupKeyRef.current || event.key?.startsWith(V10_BACKUP_PREFIX)) {
        revoke('external-storage-change')
      }
    }
    window.addEventListener('storage', handle)
    return () => window.removeEventListener('storage', handle)
  }, [revoke])

  const commit = useCallback(async (write: (current: AppDataV9, expected: {
    raw: string; metadataRaw: string; revision: number; isCurrent: () => boolean }) => Promise<V9PersistenceReceipt>,
    before: (current: AppDataV9) => void) => {
    const current = documentRef.current
    const expectedRaw = rawRef.current
    const expectedMetadataRaw = metadataRawRef.current
    if (!writableRef.current || pendingRef.current || !current || !expectedRaw || !expectedMetadataRaw) {
      throw new Error('v9-not-writable')
    }
    before(current)
    pendingRef.current = true
    setPending(true)
    const generation = generationRef.current
    try {
      const expected = { raw: expectedRaw, metadataRaw: expectedMetadataRaw, revision: revisionRef.current,
        isCurrent: () => mountedRef.current && writableRef.current && generationRef.current === generation }
      const confirmed = await write(current, expected)
      if (generationRef.current !== generation) {
        revoke('external-storage-change')
        throw new Error('external-storage-change')
      }
      const loaded = loadAppDataV9(localStorage)
      if (loaded.rawDocument !== confirmed.raw || !loaded.rawMetadata || !loaded.document
        || loaded.metadata?.documentRevision !== confirmed.revision) {
        revoke('post-write-readback-failed')
        throw new Error('post-write-readback-failed')
      }
      rawRef.current = loaded.rawDocument
      metadataRawRef.current = loaded.rawMetadata
      backupKeyRef.current = loaded.metadata.backupKey
      revisionRef.current = confirmed.revision
      documentRef.current = loaded.document
      setData(loaded.document)
      setReceipt(confirmed)
      setStatus('active')
      return confirmed
    } catch (cause) {
      revoke(cause instanceof Error ? cause.message : 'v9-write-failed', 'write-error')
      throw cause
    } finally {
      pendingRef.current = false
      setPending(false)
    }
  }, [revoke])

  const update = useCallback((produce: (current: AppDataV9) => AppDataV9,
    highRiskOperation?: V9HighRiskOperation) => {
    let next: AppDataV9
    return commit((current, expected) => persistAppDataV9(localStorage, current, next, expected,
      highRiskOperation), (current) => {
      next = produce(current)
      if (!isCompatibleAppDataV9(next)) throw new Error('invalid-v9-update')
    })
  }, [commit])

  const deleteResolvedEventInternal = useCallback((authorization: EventV9DeleteAuthorization) =>
    commit((current, expected) => persistAuthorizedEventDeletionV9(localStorage, current,
      authorization, expected), (current) => {
      if (usedEventDeletionsRef.current.has(authorization)) throw new Error('event-deletion-reused')
      if (authorization?.originalRevision !== revisionRef.current) throw new Error('stale-snapshot')
      prepareEventDeletionV9(current, authorization)
      usedEventDeletionsRef.current.add(authorization)
    }), [commit])

  const adoptExternal = useCallback(async () => {
    if (!mountedRef.current || pendingRef.current) return false
    const generation = generationRef.current
    const loaded = loadAppDataV9(localStorage)
    if (loaded.status !== 'active' || !loaded.rawDocument || !loaded.rawMetadata || !loaded.document
      || !(await checkV9WriteEvidence(localStorage, loaded.rawDocument, loaded.rawMetadata))) return false
    if (generationRef.current !== generation) return false
    generationRef.current += 1
    rawRef.current = loaded.rawDocument
    metadataRawRef.current = loaded.rawMetadata
    backupKeyRef.current = loaded.metadata!.backupKey
    revisionRef.current = loaded.metadata!.documentRevision
    documentRef.current = loaded.document
    setData(loaded.document)
    setReceipt(null)
    setStatus('active')
    setErrorCode(null)
    return verify()
  }, [verify])

  const createConfirmedExportSnapshot = useCallback(async () => {
    const expectedRaw = rawRef.current
    const expectedMetadataRaw = metadataRawRef.current
    if (!writableRef.current || pendingRef.current || !expectedRaw || !expectedMetadataRaw) {
      throw new Error('v9-not-exportable')
    }
    const generation = generationRef.current
    try {
      const snapshot = await createConfirmedV9ExportSnapshot(localStorage, {
        raw: expectedRaw, metadataRaw: expectedMetadataRaw, revision: revisionRef.current,
      })
      if (generationRef.current !== generation) throw new Error('external-storage-change')
      return snapshot
    } catch (cause) {
      revoke(cause instanceof Error ? cause.message : 'v9-export-evidence-failed')
      throw cause
    }
  }, [revoke])

  const replaceDocumentFromValidatedImport = useCallback(async (input: {
    raw: string; digest: `sha256:${string}`
  }) => {
    const current = documentRef.current
    const expectedRaw = rawRef.current
    const expectedMetadataRaw = metadataRawRef.current
    if (!writableRef.current || pendingRef.current || !current || !expectedRaw || !expectedMetadataRaw) {
      throw new Error('v9-not-writable')
    }
    pendingRef.current = true
    setPending(true)
    const generation = generationRef.current
    try {
      const confirmed = await replaceAppDataV9FromValidatedImport(localStorage, current,
        input.raw, input.digest, { raw: expectedRaw, metadataRaw: expectedMetadataRaw,
          revision: revisionRef.current,
          isCurrent: () => mountedRef.current && writableRef.current && generationRef.current === generation })
      if (generationRef.current !== generation) throw new Error('external-storage-change')
      const expectedMetadata = JSON.parse(expectedMetadataRaw) as { attemptId: string;
        currentDigest: `sha256:${string}` }
      if (confirmed.raw !== input.raw || confirmed.revision !== revisionRef.current + 1
        || confirmed.attemptId !== expectedMetadata.attemptId
        || confirmed.preMutationBackup?.operation !== 'import-json'
        || confirmed.preMutationBackup.rawDocument !== expectedRaw
        || confirmed.preMutationBackup.revision !== revisionRef.current
        || confirmed.preMutationBackup.digest !== expectedMetadata.currentDigest
        || confirmed.mutationAttemptId !== confirmed.preMutationBackup.mutationAttemptId) {
        throw new Error('post-import-receipt-mismatch')
      }
      const loaded = loadAppDataV9(localStorage)
      if (loaded.rawDocument !== confirmed.raw || !loaded.rawMetadata || !loaded.document
        || loaded.metadata?.documentRevision !== confirmed.revision) {
        throw new Error('post-write-readback-failed')
      }
      const runtime = await inspectFormalRuntime(localStorage)
      if (runtime.runtime !== 'v9') throw new Error('post-import-runtime-gate-failed')
      rawRef.current = loaded.rawDocument
      metadataRawRef.current = loaded.rawMetadata
      backupKeyRef.current = loaded.metadata.backupKey
      revisionRef.current = confirmed.revision
      documentRef.current = loaded.document
      setData(loaded.document)
      setReceipt(confirmed)
      setStatus('active')
      setErrorCode(null)
      return confirmed
    } catch (cause) {
      revoke(cause instanceof Error ? cause.message : 'v9-import-failed', 'write-error')
      throw cause
    } finally {
      pendingRef.current = false
      setPending(false)
    }
  }, [revoke])

  return { data, status, writable, pending, receipt, revision: revisionRef.current, errorCode,
    update, updateHighRisk: (produce, operation) => update(produce, operation),
    deleteResolvedEventInternal, adoptExternal,
    createConfirmedExportSnapshot, replaceDocumentFromValidatedImport,
    exportLocalJson: () => documentRef.current ? JSON.stringify(documentRef.current) : null,
    exportStoredJson: () => { try { return localStorage.getItem(APP_DATA_V9_KEY) } catch { return null } },
    exportActivationJson: () => { try { return localStorage.getItem(V9_ACTIVATION_KEY) } catch { return null } },
    exportBackupJson: () => {
      try {
        const raw = localStorage.getItem(V9_ACTIVATION_KEY)
        const backupKey: string | undefined = raw ? JSON.parse(raw).backupKey : undefined
        return backupKey ? localStorage.getItem(backupKey) : null
      } catch { return null }
    },
  }
}
