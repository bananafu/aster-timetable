import { useMemo, useRef, useState } from 'react'
import type { useAppDataV11 } from './useAppDataV11'
import { useFormalProjectTimetableV9AdapterFromPort } from './useFormalProjectTimetableV9Adapter'
import type { FormalV9HostPort } from '../formalRuntime'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import { projectV11ToV9 } from '../data/validators/v11'
import { sameTeachingV11 } from '../data/managementV11'
import { checkV11Evidence, parseAppDataV11Raw, type V11Receipt } from '../data/storageV11'
import type { FormalJsonTransfer, PreparedFormalJson } from '../components/FormalV9DataManagement'
import type { V11HostSnapshot } from '../data/teachingHostV11'

type Adapter = ReturnType<typeof useAppDataV11>
const summary = (raw: string) => {
  const d = parseAppDataV11Raw(raw)
  return { projects: d.projects.length, timetables: d.timetables.length,
    recurringLessons: d.recurringLessons.length, oneOffLessons: d.oneOffLessons.length, events: d.events.length }
}

/** Reuses management controllers without mounting a V9/V10 Host or accessing an unscoped store. */
export function useFormalV11Management(adapter: Adapter, store: TeachingStoreV11) {
  const latest = useRef(adapter)
  latest.current = adapter
  const [receipt, setReceipt] = useState<V11Receipt | null>(null)
  const last = useRef<V11HostSnapshot | null>(null)
  if (adapter.state.status === 'active') last.current = adapter.state.snapshot
  const snapshot = adapter.state.snapshot ?? last.current
  const data = useMemo(() => snapshot ? projectV11ToV9(snapshot.data) : null, [snapshot])
  const port = useMemo<FormalV9HostPort>(() => ({
    configureCreatedSubjects: true,
    deleteAcademicResourceInternal: async (authorization) => {
      const r = await latest.current.run((host, base) => host.deleteAcademicResource(base, authorization)); setReceipt(r); return r
    },
    document: data, status: adapter.state.status === 'active' ? 'active' : 'conflict',
    writable: adapter.state.status === 'active' && !adapter.pending, pending: adapter.pending,
    receipt, revision: snapshot?.expected.revision ?? 0,
    errorCode: adapter.state.status === 'blocked' ? 'write-evidence-failed' : null,
    update: async (produce) => { const r = await latest.current.run((host, base) => host.manage(base, produce)); setReceipt(r); return r },
    updateHighRisk: async (produce, operation) => {
      if (operation === 'import-json') throw new Error('use-confirmed-v11-import')
      const r = await latest.current.run((host, base) => host.manage(base, produce, operation)); setReceipt(r); return r
    },
    deleteResolvedEventInternal: async (authorization) => {
      const r = await latest.current.run((host, base) => host.deleteEvent(base, authorization)); setReceipt(r); return r
    },
    verifyProjectedReceipt: async (r, confirmed, initial, revision, operation) => {
      try {
        const checked = await checkV11Evidence(store)
        if (checked.status !== 'active' || checked.raw !== r.raw || checked.metadata?.revision !== revision + 1
          || checked.metadata.attemptId !== r.attemptId) return false
        const evidence = JSON.parse(store.getItem(checked.metadata.evidenceKey)!)
        if (evidence.attemptId !== r.attemptId || evidence.nextRaw !== r.raw
          || evidence.nextDigest !== checked.metadata.documentDigest
          || evidence.operation !== (operation ?? 'management-update')) return false
        const before = parseAppDataV11Raw(evidence.previousRaw), after = parseAppDataV11Raw(r.raw)
        return sameTeachingV11(before, after) && JSON.stringify(projectV11ToV9(before)) === JSON.stringify(initial)
          && JSON.stringify(projectV11ToV9(after)) === JSON.stringify(confirmed)
      } catch { return false }
    },
  }), [adapter.state, adapter.pending, data, receipt, snapshot, store])
  const json = useMemo<FormalJsonTransfer>(() => {
    const prepared = new WeakMap<PreparedFormalJson, { base: V11HostSnapshot; raw: string; identity: `sha256:${string}` }>()
    return {
      exportVerified: async () => {
        const base = await latest.current.host.exportVerified()
        if (latest.current.state.status !== 'active' || latest.current.pending
          || base.raw !== latest.current.state.snapshot.expected.raw) throw new Error('stale-export')
        return base
      },
      prepareImport: async (fileName, raw) => {
        const base = await latest.current.host.read()
        const preview = await latest.current.host.prepareImport(base, raw)
        const value: PreparedFormalJson = { candidate: { fileName, identity: preview.identity,
          schemaVersion: 11, summary: summary(raw) }, current: summary(base.expected.raw) }
        prepared.set(value, { base, raw, identity: preview.identity })
        return value
      },
      confirmImport: async (value, identity, acknowledged) => {
        const pending = prepared.get(value)
        if (!pending || acknowledged !== true || identity !== pending.identity) throw new Error('invalid-import-confirmation')
        const r = await latest.current.run((host, base) => {
          if (base.expected.raw !== pending.base.expected.raw || base.expected.metadataRaw !== pending.base.expected.metadataRaw) throw new Error('stale-import')
          return host.importJson(base, pending.raw, pending.identity)
        })
        prepared.delete(value); setReceipt(r); return r
      },
    }
  }, [])
  const initial = useMemo(() => { const query = new URLSearchParams(window.location.search)
    return { projectId: query.get('project'), timetableId: query.get('timetable') } }, [])
  return useFormalProjectTimetableV9AdapterFromPort({ data, status: port.status, writable: port.writable,
    pending: port.pending, receipt, revision: port.revision, errorCode: port.errorCode }, port, undefined, json, 11, initial)
}
