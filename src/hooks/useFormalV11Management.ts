import { outlineSubjectIdV13 } from '../data/subjectBindingsV13'
import { teachingTodayV11 } from '../teachingUIV11'
import { prepareTimetableDeletionV11 } from '../data/timetableDeletionV11'
import { reconcileFormalProjectTimetableV9Selection } from '../formalProjectTimetableV9'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { useAppDataV11 } from './useAppDataV11'
import { useFormalProjectTimetableV9AdapterFromPort } from './useFormalProjectTimetableV9Adapter'
import type { FormalV9HostPort } from '../formalRuntime'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import { projectV11ToV9 } from '../data/validators/v11'
import { sameTeachingV11 } from '../data/managementV11'
import { SPACE_SELECTION_KEY } from '../data/accountSpacesV11'
import { decodeV11SpaceImport, encodeV11SpaceExport, v11StorageScope } from '../data/v11StorageScope'
import { checkV11Evidence, parseTeachingDataRaw, type V11Receipt } from '../data/storageV11'
import type { FormalJsonTransfer, PreparedFormalJson } from '../components/FormalV9DataManagement'
import type { V11HostSnapshot } from '../data/teachingHostV11'

type Adapter = ReturnType<typeof useAppDataV11>
const summary = (raw: string) => {
  const d = parseTeachingDataRaw(raw)
  return { projects: d.projects.length, timetables: d.timetables.length,
    recurringLessons: d.recurringLessons.length, oneOffLessons: d.oneOffLessons.length, events: d.events.length }
}

/** Reuses management controllers without mounting a V9/V10 Host or accessing an unscoped store. */
export function useFormalV11Management(adapter: Adapter, store: TeachingStoreV11, resolveLegacy?: (raw: string) => Promise<string>) {
  const latest = useRef(adapter)
  latest.current = adapter
  const [receipt, setReceipt] = useState<V11Receipt | null>(null)
  const last = useRef<V11HostSnapshot | null>(null)
  if (adapter.state.status === 'active') last.current = adapter.state.snapshot
  const snapshot = adapter.state.snapshot ?? last.current
  const data = useMemo(() => snapshot ? projectV11ToV9(snapshot.data) : null, [snapshot])
  const port = useMemo<FormalV9HostPort>(() => ({
    configureCreatedSubjects: true,
    subjectPlanDeletion: snapshot && [12, 13].includes(snapshot.data.schemaVersion) ? {
      plans: snapshot.data.courseOutlines.map((o) => ({ ...o, subjectId: outlineSubjectIdV13(snapshot.data, o) ?? '', relatedSubjectIds: [...new Set([o.subjectId, ...(snapshot.data.outlineSubjectBindings?.filter((b) => b.outlineId === o.id && b.subjectId !== null).map((b) => b.subjectId!) ?? [])])] })), expectedRaw: snapshot.expected.raw,
      archive: snapshot.data.schemaVersion === 13 ? async (input) => {
        const at = new Date().toISOString(), date = teachingTodayV11()
        const bindingIds = Object.fromEntries(snapshot.data.courseOutlines.filter((o) => outlineSubjectIdV13(snapshot.data, o) === input.subjectId).map((o) => [o.id, crypto.randomUUID()]))
        const r = await latest.current.run((host, base) => host.archiveSubject(base, { ...input, at, date, bindingIds })); setReceipt(r)
      } : undefined,
      remove: async (input) => {
        const r = await latest.current.run((host, base) => host.deleteSubjectPlans(base, input)); setReceipt(r)
      },
    } : undefined,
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
        const before = parseTeachingDataRaw(evidence.previousRaw), after = parseTeachingDataRaw(r.raw)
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
        return { ...base, raw: encodeV11SpaceExport(store, base.raw) }
      },
      prepareImport: async (fileName, fileRaw) => {
        const decoded = decodeV11SpaceImport(store, fileRaw)
        const raw = resolveLegacy ? await resolveLegacy(decoded) : decoded
        const base = await latest.current.host.read()
        const preview = await latest.current.host.prepareImport(base, raw)
        const value: PreparedFormalJson = { candidate: { fileName, identity: preview.identity,
          schemaVersion: parseTeachingDataRaw(raw).schemaVersion, summary: summary(raw) }, current: summary(base.expected.raw) }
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
  }, [store, resolveLegacy])
  const [preferenceError, setPreferenceError] = useState<string | null>(null)
  const initial = useMemo(() => {
    const query = new URLSearchParams(window.location.search)
    let selected: { projectId: string | null; timetableId: string | null } | null = null
    if (v11StorageScope(store)?.owner) {
      try {
        const raw = store.getItem(SPACE_SELECTION_KEY)
        const value = raw === null ? null : JSON.parse(raw)
        if (value?.version === 1 && (value.projectId === null || typeof value.projectId === 'string')
          && (value.timetableId === null || typeof value.timetableId === 'string')) selected = value
      } catch { /* Invalid local preferences never select another data space. */ }
    }
    return { projectId: query.get('project') ?? selected?.projectId ?? null,
      timetableId: query.get('timetable') ?? selected?.timetableId ?? null }
  }, [store])
  const management = useFormalProjectTimetableV9AdapterFromPort({ data, status: port.status, writable: port.writable,
    pending: port.pending, receipt, revision: port.revision, errorCode: port.errorCode }, port, undefined, json, snapshot?.data.schemaVersion ?? 11, initial)
  const selected = management.selection
  useEffect(() => {
    if (!data || !v11StorageScope(store)?.owner) return
    if (selected.projectId !== null && !data.projects.some((p) => p.id === selected.projectId)
      || selected.timetableId !== null && !data.timetables.some((t) => t.id === selected.timetableId && t.projectId === selected.projectId)) return
    try {
      const raw = JSON.stringify({ version: 1, ...selected })
      if (store.getItem(SPACE_SELECTION_KEY) !== raw) store.setItem(SPACE_SELECTION_KEY, raw)
      if (store.getItem(SPACE_SELECTION_KEY) !== raw) throw new Error('selection-readback')
      setPreferenceError(null)
    } catch { setPreferenceError('無法保存此資料空間的課表選擇；正式資料未受影響。') }
  }, [data, selected, store])
  const selectionRef = useRef(management.selection)
  selectionRef.current = management.selection
  const actions = management.actions && snapshot ? { ...management.actions, timetable: { ...management.actions.timetable,
    deletionImpact: (projectId: string, timetableId: string) => {
      const prepared = prepareTimetableDeletionV11(snapshot.data, projectId, timetableId)
      return { timetable: prepared.target, recurringLessons: snapshot.data.recurringLessons.filter((l) => l.timetableId === timetableId).length,
        oneOffLessons: snapshot.data.oneOffLessons.filter((l) => l.timetableId === timetableId).length,
        changes: snapshot.data.overrides.filter((l) => l.timetableId === timetableId).length,
        events: snapshot.data.events.filter((e) => e.ownershipStatus === 'resolved' && e.timetableId === timetableId).length,
        progress: snapshot.data.teachingProgress.filter((l) => l.timetableId === timetableId).length, owned: prepared.preview }
    },
    delete: async (projectId: string, timetableId: string) => {
      try {
        if (selectionRef.current.projectId !== projectId || selectionRef.current.timetableId !== timetableId) throw new Error('scope')
        const r = await latest.current.run((host, base) => {
          if (base.expected.raw !== snapshot.expected.raw || base.expected.metadataRaw !== snapshot.expected.metadataRaw) throw new Error('stale')
          return host.deleteTimetable(base, { projectId, timetableId, expectedRaw: snapshot.expected.raw, confirmed: true })
        })
        setReceipt(r)
        const document = projectV11ToV9(parseTeachingDataRaw(r.raw))
        return { document, receipt: r, selection: reconcileFormalProjectTimetableV9Selection(document, { projectId }) }
      } catch {
        throw new Error('課表刪除尚未確認，未顯示成功。原始資料保護備份與編輯內容已保留；請確認儲存狀態，重新開啟視窗核對最新影響後再試。')
      }
    },
  } } : management.actions
  return { ...management, actions, preferenceError }
}
