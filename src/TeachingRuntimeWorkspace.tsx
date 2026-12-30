import { useV13LegacyImport } from './hooks/useV13LegacyImport'
import { useEffect, useRef, useState } from 'react'
import { FormalCompositionWithManagement, FormalV9Workspace } from './FormalV9Composition'
import { useFormalV11Management } from './hooks/useFormalV11Management'
import { TeachingWorkspaceV11 } from './components/TeachingWorkspaceV11'
import type { TeachingStoreV11 } from './data/v11PreviewFixture'
import { projectV11ToV9 } from './data/validators/v11'
import { useAppDataV11 } from './hooks/useAppDataV11'
import { reconcileFormalProjectTimetableV9Selection, type FormalProjectTimetableV9Selection } from './formalProjectTimetableV9'
import { fromDateKey } from './lib/date'
import { acceptsSpaceEvent } from './data/accountSpacesV11'

export function TeachingRuntimeWorkspace({ store, preview = false }: { store: TeachingStoreV11; preview?: boolean }) {
  const adapter = useAppDataV11(store)
  const { state, run, refresh } = adapter
  const legacyImport = useV13LegacyImport(state.snapshot?.data.schemaVersion)
  const management = useFormalV11Management(adapter, store, legacyImport.resolveLegacy)
  const lastSnapshot = useRef(state.snapshot)
  if (state.status === 'active') lastSnapshot.current = state.snapshot
  const [selection, setSelection] = useState<FormalProjectTimetableV9Selection>(() => {
    const query = new URLSearchParams(window.location.search)
    return { projectId: query.get('project'), timetableId: query.get('timetable') }
  })
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (acceptsSpaceEvent(store, event.key)) void refresh() }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [refresh, store])
  const snapshot = state.snapshot ?? lastSnapshot.current
  if (!snapshot) return <main role="alert">{preview ? 'V11 隔離預覽' : '資料驗證'}：{state.status === 'loading' ? '正在驗證測試資料…' : `已停止寫入；原資料與證據保留。${state.error}`}</main>
  const data = projectV11ToV9(snapshot.data)
  const managedSelection = management.controller?.selection ?? management.selection
  const requested = data.projects.find((p) => p.id === (selection.projectId ?? managedSelection.projectId ?? data.activeProjectId))
  const selected = requested?.archivedAt ? { projectId: requested.id,
    timetableId: data.timetables.find((t) => t.projectId === requested.id
      && (!selection.timetableId || t.id === selection.timetableId))?.id ?? null }
    : managedSelection
  return <>{legacyImport.dialog}{management.preferenceError && <p role="alert">{management.preferenceError}</p>}<TeachingWorkspaceV11 snapshot={snapshot} store={store}
    blockedReason={state.status === 'blocked' ? state.error ?? '資料驗證未通過' : undefined}
    projectId={selected.projectId ?? ''} timetableId={selected.timetableId ?? ''} run={run} refresh={refresh}
    onProjectChange={(id) => management.actions?.selectProject(id)} onTimetableChange={(id) => management.actions?.selectTimetable(id)}>
    {(teaching) => requested?.archivedAt ? <FormalV9Workspace data={data} selection={selected} source={{ kind: 'preview' }} teaching={teaching}
      initialPage={preview ? 'teaching' : undefined} initialWeekStart={preview ? fromDateKey('2026-03-01') : undefined}
      onProjectChange={(projectId) => setSelection(reconcileFormalProjectTimetableV9Selection(data, { projectId }))}
      onTimetableChange={(timetableId) => setSelection({ ...selected, timetableId })} />
      : <FormalCompositionWithManagement management={management} teaching={teaching}
        initialPage={preview ? 'teaching' : undefined} initialWeekStart={preview ? fromDateKey('2026-03-01') : undefined} />}
  </TeachingWorkspaceV11></>
}
