import { useEffect, useMemo, useRef, useState } from 'react'
import { FormalCompositionWithManagement, FormalV9Workspace } from './FormalV9Composition'
import { useFormalV11Management } from './hooks/useFormalV11Management'
import { TeachingWorkspaceV11 } from './components/TeachingWorkspaceV11'
import { scopedV11PreviewStore, initializeV11PreviewFixture, V11_PREVIEW_PREFIX } from './data/v11PreviewFixture'
import { projectV11ToV9 } from './data/validators/v11'
import { useAppDataV11 } from './hooks/useAppDataV11'
import { reconcileFormalProjectTimetableV9Selection, type FormalProjectTimetableV9Selection } from './formalProjectTimetableV9'
import { fromDateKey } from './lib/date'
import { PreviewAccountGate } from './auth/PreviewAccount'

function PreviewWorkspace({ store }: { store: ReturnType<typeof scopedV11PreviewStore> }) {
  const adapter = useAppDataV11(store)
  const { state, run, refresh } = adapter
  const management = useFormalV11Management(adapter, store)
  const lastSnapshot = useRef(state.snapshot)
  if (state.status === 'active') lastSnapshot.current = state.snapshot
  const [selection, setSelection] = useState<FormalProjectTimetableV9Selection>(() => {
    const query = new URLSearchParams(window.location.search)
    return { projectId: query.get('project'), timetableId: query.get('timetable') }
  })
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === null || event.key.startsWith(V11_PREVIEW_PREFIX)) void refresh() }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [refresh])
  const snapshot = state.snapshot ?? lastSnapshot.current
  if (!snapshot) return <main role="alert">V11 隔離預覽：{state.status === 'loading' ? '正在驗證測試資料…' : `已停止寫入；原資料與證據保留。${state.error}`}</main>
  const data = projectV11ToV9(snapshot.data)
  const managedSelection = management.controller?.selection ?? management.selection
  const requested = data.projects.find((p) => p.id === (selection.projectId ?? managedSelection.projectId ?? data.activeProjectId))
  const selected = requested?.archivedAt ? { projectId: requested.id,
    timetableId: data.timetables.find((t) => t.projectId === requested.id
      && (!selection.timetableId || t.id === selection.timetableId))?.id ?? null }
    : managedSelection
  return <TeachingWorkspaceV11 snapshot={snapshot} store={store}
    blockedReason={state.status === 'blocked' ? state.error ?? '資料驗證未通過' : undefined}
    projectId={selected.projectId ?? ''} timetableId={selected.timetableId ?? ''} run={run} refresh={refresh}
    onProjectChange={(id) => management.actions?.selectProject(id)} onTimetableChange={(id) => management.actions?.selectTimetable(id)}>
    {(teaching) => requested?.archivedAt ? <FormalV9Workspace data={data} selection={selected} source={{ kind: 'preview' }} teaching={teaching}
      initialPage="teaching" initialWeekStart={fromDateKey('2026-03-01')}
      onProjectChange={(projectId) => setSelection(reconcileFormalProjectTimetableV9Selection(data, { projectId }))}
      onTimetableChange={(timetableId) => setSelection({ ...selected, timetableId })} />
      : <FormalCompositionWithManagement management={management} teaching={teaching}
        initialPage="teaching" initialWeekStart={fromDateKey('2026-03-01')} />}
  </TeachingWorkspaceV11>
}

/** Only reachable from the explicit localhost DEV entry. Never receives the unscoped store. */
export function V11TeachingPreview() {
  const store = useMemo(() => scopedV11PreviewStore(localStorage), [])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    let active = true
    // StrictMode and simultaneous tabs share the existing storage lock via initialization.
    void initializeV11PreviewFixture(store).then(() => { if (active) setStatus('ready') },
      () => { if (active) setStatus('error') })
    return () => { active = false }
  }, [store])
  if (status !== 'ready') return <main role="alert">{status === 'loading' ? '正在準備隔離測試資料…' : '隔離測試資料初始化未完成，證據已保留；正式資料未操作。'}</main>
  return <PreviewWorkspace store={store} />
}

/** The account exercise is a separate opt-in wrapper around the same disposable V11 fixture. */
export function V11AccountPreview() {
  return <PreviewAccountGate><V11TeachingPreview /></PreviewAccountGate>
}
