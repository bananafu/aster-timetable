import { ComparisonNodePickerV11 } from './ComparisonNodePickerV11'
import { SubjectColorBadge } from './SubjectColorBadge'
import { TeachingUnitAccordionV11 } from './TeachingUnitAccordionV11'
import { outlineUnitStateV11 } from '../data/outlineAssignmentsV11'
import { teachingOutlineNameV11 } from '../teachingUIV11'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { TimetableSwitcher } from './TimetableControls'
import { PreviewProjectSwitcher } from './PreviewProjectSwitcher'
import { BookOpen, CheckCircle2, ChevronDown, Circle, Clock, ListChecks } from 'lucide-react'
import { Modal } from './Modal'
import { TeachingOutlineModalV11 } from './TeachingOutlineModalV11'
import { TeachingAllocationPreviewV11, TeachingRecordModalV11, type RecordContextV11 } from './TeachingRecordModalV11'
import type { V11HostSnapshot } from '../data/teachingHostV11'
import { V11_ACTIVATION_KEY, type V11Receipt } from '../data/storageV11'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import type { AppDataV11, SessionUnitRefV11, TeachingSessionV11, TeachingScopeV11, UnitStatusV11 } from '../types/v11'
import { compareClassesV11, projectClassWorkspaceV11, projectLessonTeachingV11,
  projectTeachingTimelineV11, selectTeachingClassPairsV11, comparisonOutlinesV11, comparisonChaptersV11, comparisonNodeValueV11 } from '../data/teachingPresentationV11'
import { correctTeachingTimeV11, permanentlyDeleteTeachingSessionV11, previewGroupImpactV11,
  relinkTeachingSessionV11, relinkTeachingGroupV11, setManualAllocationV11, setTeachingSessionStatusV11 } from '../data/teachingDomainV11'
import { readTeachingPreferencesV11, saveTeachingPreferencesV11,
  type TeachingViewPreferencesV11 } from '../data/teachingLocalV11'
import { teachingCandidatesV11, teachingErrorV11, teachingRecordUnitsV11,
  teachingScopeV11, teachingStatusLabel, teachingTodayV11, type TeachingOperationV11,
  type TeachingShellV11 } from '../teachingUIV11'
import type { ScheduleDisplayOccurrence } from '../lib/scheduleDisplay'

interface Props {
  snapshot: V11HostSnapshot; store: TeachingStoreV11; projectId: string; timetableId: string
  run: (operation: TeachingOperationV11) => Promise<V11Receipt>
  refresh: () => Promise<unknown>
  children: (port: TeachingShellV11) => ReactNode
  blockedReason?: string
  onProjectChange?: (id: string) => void
  onTimetableChange?: (id: string) => void
}
type ConfirmAction = { title: string; text: string; snapshot: V11HostSnapshot
  operation: TeachingOperationV11; candidate?: AppDataV11; groupId?: string; after?: () => void }
const defaults = { from: '', through: '', search: '', chapterId: '', unitId: '',
  recordStatus: 'active' as const, association: 'all' as const }

/** Shared production-capable presentation; the DEV fixture only provides the existing Host/storage ports. */
export function TeachingWorkspaceV11({ snapshot, store, projectId, timetableId, run, refresh, children, blockedReason, onProjectChange, onTimetableChange }: Props) {
  const { data } = snapshot
  const initial = useRef<ReturnType<typeof readTeachingPreferencesV11> | null>(null)
  if (!initial.current) initial.current = readTeachingPreferencesV11(store, data, projectId, timetableId)
  const [prefs, setPrefs] = useState<TeachingViewPreferencesV11>(() => initial.current!.preferences ?? {
    version: 1, projectId, timetableId, view: 'class', classId: null, subjectId: null,
    sort: 'newest', includeCancelled: false, updatedAt: new Date().toISOString() })
  const [error, setError] = useState('')
  const prefsChanged = useRef(false)
  const [notice, setNotice] = useState(initial.current.staleFields.includes('read-error') ? '無法讀取本機篩選偏好；原偏好已保留，暫不儲存偏好變更。'
    : initial.current.staleFields.length ? '部分篩選對象已失效，已清除失效條件。' : '')
  const [recordContext, setRecordContext] = useState<{ base: V11HostSnapshot; context: RecordContextV11; key: string } | null>(null)
  const leaveGuard = useRef<((intent: () => void) => void) | null>(null)
  const pageExit = useRef<(() => void) | null>(null)
  const registerLeaveGuard = useCallback((guard: ((intent: () => void) => void) | null) => { leaveGuard.current = guard }, [])
  const registerPageExit = useCallback((exit: (() => void) | null) => { pageExit.current = exit }, [])
  const [outlineScope, setOutlineScope] = useState<{ base: V11HostSnapshot; scope: TeachingScopeV11 } | null>(null)
  const [lessonList, setLessonList] = useState<{ scope: TeachingScopeV11; occurrence: ScheduleDisplayOccurrence } | null>(null)
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [ambiguous, setAmbiguous] = useState(false)
  const [classPicker, setClassPicker] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const [postSave, setPostSave] = useState<SessionUnitRefV11[] | null>(null)
  const [recordTools, setRecordTools] = useState<{ base: V11HostSnapshot; record: TeachingSessionV11; mode: 'relink' | 'allocation' | 'time' | 'delete' } | null>(null)
  const [toolDate, setToolDate] = useState(teachingTodayV11())
  const [toolLesson, setToolLesson] = useState('')
  const [toolMinutes, setToolMinutes] = useState('')
  const [toolBasis, setToolBasis] = useState('')
  const [allocations, setAllocations] = useState<Array<SessionUnitRefV11 & { minutes: number }>>([])
  const [authorizedDelete, setAuthorizedDelete] = useState(false)
  const [compared, setCompared] = useState<string[] | null>(null)
  const scopeKey = `${projectId}:${timetableId}`
  const loadedScope = useRef(scopeKey)
  useEffect(() => {
    if (loadedScope.current === scopeKey) return
    loadedScope.current = scopeKey
    const next = readTeachingPreferencesV11(store, data, projectId, timetableId)
    initial.current = next; prefsChanged.current = false
    setPrefs(next.preferences ?? { version: 1, projectId, timetableId, view: 'class', classId: null, subjectId: null,
      sort: 'newest', includeCancelled: false, updatedAt: new Date().toISOString() })
    setRecordContext(null); setOutlineScope(null); setLessonList(null); setConfirm(null); setPostSave(null); setRecordTools(null)
    setCompared(null); setLookupOutline(''); setLookupNode(''); setClassPicker(false); setError(''); setNotice(next.staleFields.includes('read-error') ? '無法讀取本機篩選偏好，原資料已保留。' : '')
  }, [scopeKey, store, data, projectId, timetableId])
  const lookupDirection = prefs.lookupDirection ?? 'class'
  const setLookupDirection = (lookupDirection: 'class' | 'unit') => changePrefs({ lookupDirection })
  const [lookupOutline, setLookupOutline] = useState('')
  const [lookupNode, setLookupNode] = useState('')
  const progressDate = (scope: TeachingScopeV11) => {
    const unit = data.teachingUnits.find((u) => u.id === scope.teachingUnitId)!, today = teachingTodayV11()
    return today < unit.startDate ? unit.startDate : today > unit.endDate ? unit.endDate : today
  }
  const pairs = selectTeachingClassPairsV11(data, { projectId, timetableId }).map((pair) => ({ ...pair,
    view: projectClassWorkspaceV11(data, { projectId, timetableId, classId: pair.scope.classId, date: progressDate(pair.scope) })!
      .subjects.find((s) => s.subjectId === pair.scope.subjectId)!,
  }))
  const subjects = data.subjects.filter((s) => pairs.some((p) => p.subject.id === s.id))
  const selected = pairs.find((p) => p.scope.classId === prefs.classId && p.scope.subjectId === prefs.subjectId)
    ?? (prefs.classId || prefs.subjectId ? undefined : pairs[0])
  const readonly = !!data.projects.find((p) => p.id === projectId)?.archivedAt
  const currentSelectionValid = pairs.some((p) => p.scope.classId === prefs.classId && p.scope.subjectId === prefs.subjectId)
  useEffect(() => {
    if (prefs.view !== 'timeline' && (prefs.classId || prefs.subjectId) && !currentSelectionValid) {
      setPrefs((p) => ({ ...p, classId: null, subjectId: null })); setCompared(null); setLookupOutline(''); setLookupNode('')
    }
  }, [prefs.view, prefs.classId, prefs.subjectId, currentSelectionValid])
  const scopeCurrent = prefs.projectId === projectId && prefs.timetableId === timetableId
  const writable = scopeCurrent && !readonly && !busy && !ambiguous && !blockedReason
  const filters = prefs.filters ?? defaults

  useEffect(() => {
    if (!scopeCurrent || !prefsChanged.current || initial.current?.staleFields.includes('read-error')) return
    try { saveTeachingPreferencesV11(store, prefs) } catch (e) { setError(teachingErrorV11(e)) }
  }, [prefs, store, scopeCurrent])
  useEffect(() => {
    if (!classPicker) return
    const close = (e: MouseEvent) => { if (!pickerRef.current?.contains(e.target as Node)) setClassPicker(false) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setClassPicker(false); pickerRef.current?.querySelector('button')?.focus() } }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', escape)
    pickerRef.current?.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus()
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', escape) }
  }, [classPicker])
  const changePrefs = useCallback((patch: Partial<TeachingViewPreferencesV11>) => { prefsChanged.current = true; setPrefs((p) => ({ ...p, ...patch, updatedAt: new Date().toISOString() })) }, [])
  const onScheduleChange = useCallback((schedule: NonNullable<TeachingViewPreferencesV11['schedule']>) => changePrefs({ schedule }), [changePrefs])
  const changeFilter = (patch: Partial<NonNullable<TeachingViewPreferencesV11['filters']>>) => changePrefs({ filters: { ...filters, ...patch } })
  const requestNavigation = (intent: () => void) => {
    if (busyRef.current || ambiguous || blockedReason) return
    if (recordContext) { leaveGuard.current?.(intent); return }
    intent()
  }
  const select = (classId: string, subjectId: string) => requestNavigation(() => { changePrefs({ classId, subjectId }); setClassPicker(false); if (subjectId !== prefs.subjectId) { setCompared(null); setLookupOutline(''); setLookupNode('') } })
  const write = async (base: V11HostSnapshot, operation: TeachingOperationV11) => {
    if (busyRef.current || readonly || ambiguous || blockedReason) throw new Error('v11-host-blocked')
    busyRef.current = true; setBusy(true)
    try {
      return await run((host, checked) => {
        if (checked.expected.raw !== base.expected.raw || checked.expected.metadataRaw !== base.expected.metadataRaw) throw new Error('stale-v11-editor')
        return operation(host, base)
      })
    } catch (e) {
      if (/receipt|readback|document-failure|active-failure|preparing-failure/.test(e instanceof Error ? e.message : '')) setAmbiguous(true)
      throw e
    } finally { busyRef.current = false; setBusy(false) }
  }
  const commit = async () => {
    if (!confirm || busyRef.current) return
    try {
      const receipt = await write(confirm.snapshot, confirm.operation)
      if (postSave && recordContext && !recordContext.context.record) {
        setRecordContext({ ...recordContext, key: crypto.randomUUID(), base: { data: JSON.parse(receipt.raw),
          expected: { raw: receipt.raw, metadataRaw: store.getItem(V11_ACTIVATION_KEY)!, revision: receipt.revision } } })
      }
      setNotice('已儲存至此裝置。'); setConfirm(null); setRecordTools(null); confirm.after?.()
    } catch (e) { setError(teachingErrorV11(e)); setConfirm(null) }
  }
  const openRecord = (context: RecordContextV11) => {
    if (!writable) return
    setRecordContext({ base: snapshot, context, key: crypto.randomUUID() }); setLessonList(null); setError('')
  }
  const statusChange = (scope: TeachingScopeV11, ref: SessionUnitRefV11, status: UnitStatusV11) => {
    const old = data.unitProgressStates.find((s) => s.kind === 'outline-unit' && s.assignmentId === ref.assignmentId && s.unitId === ref.unitId)
    const assignment = data.classOutlineAssignments.find((a) => a.id === ref.assignmentId)
    const visible = assignment ? outlineUnitStateV11(data, assignment, ref.unitId) : old
    setConfirm({ title: '確認章節狀態', snapshot, text: `將章節狀態由「${teachingStatusLabel[visible?.status ?? 'unknown']}」改為「${teachingStatusLabel[status]}」。此操作獨立於教學紀錄。`,
      operation: (host, base) => host.setUnitProgress(base, { id: old?.id ?? crypto.randomUUID(), scope, ...ref,
        status, at: new Date().toISOString(), expectedStatus: old?.status ?? null, confirmed: true }),
      after: () => setPostSave(null) })
  }
  const recordStatus = (record: TeachingSessionV11) => {
    try {
    const group = data.teachingTimeGroups.find((g) => g.id === record.timeGroupId)!
      const input = { id: record.id, expectedRaw: JSON.stringify(record), status: record.status === 'active' ? 'cancelled' as const : 'active' as const,
        at: new Date().toISOString(), confirmation: { approved: true as const, before: previewGroupImpactV11(data, record.timeGroupId).before,
          ...(group.allocationMode === 'manual' ? { manualAllocation: [...group.unitMinutes,
            ...record.unitRefs.filter((ref) => !group.unitMinutes.some((m) => m.assignmentId === ref.assignmentId && m.unitId === ref.unitId)).map((ref) => ({ ...ref, minutes: 0 }))] } : {}) } }
      const candidate = setTeachingSessionStatusV11(data, input)
      setConfirm({ title: record.status === 'active' ? '確認取消紀錄' : '確認恢復紀錄', text: '教學歷史保留，檢查以下共用時間分配影響。章節狀態不會自動改變。', snapshot,
        candidate, groupId: record.timeGroupId, operation: (host, base) => host.setSessionStatus(base, input) })
    } catch (e) { setError(teachingErrorV11(e)) }
  }
  const tools = (record: TeachingSessionV11, mode: NonNullable<typeof recordTools>['mode']) => {
    const group = data.teachingTimeGroups.find((g) => g.id === record.timeGroupId)!
    setRecordTools({ base: snapshot, record, mode }); setToolDate(record.date); setToolLesson('')
    setToolMinutes('durationMinutes' in group.snapshot ? String(group.snapshot.durationMinutes) : '')
    setToolBasis(group.standardMinutes ? String(group.standardMinutes) : ''); setAuthorizedDelete(false)
    const refs = previewGroupImpactV11(data, group.id).activeUnitRefs
    setAllocations(refs.map((r) => ({ ...r, minutes: group.unitMinutes.find((m) => m.assignmentId === r.assignmentId && m.unitId === r.unitId)?.minutes ?? 0 })))
  }
  const prepareTools = () => {
    if (!recordTools) return
    try {
      const { record, base, mode } = recordTools
      const source = base.data
      const group = source.teachingTimeGroups.find((g) => g.id === record.timeGroupId)!
      const at = new Date().toISOString()
      const impact = { approved: true as const, before: JSON.stringify(group) }
      let candidate: AppDataV11, operation: TeachingOperationV11
      if (mode === 'allocation') {
        const input = { groupId: group.id, expectedGroupRaw: JSON.stringify(group), allocations, at, confirmed: true as const }
        candidate = setManualAllocationV11(source, input); operation = (host, state) => host.setManualAllocation(state, input)
      } else if (mode === 'relink') {
        const members = source.teachingSessions.filter((s) => s.timeGroupId === group.id)
        if (members.length > 1) {
          if (!toolLesson) throw new Error('shared-group-requires-target-lesson')
          const input = { groupId: group.id, expectedGroupRaw: JSON.stringify(group), expectedSessionsRaw: JSON.stringify(members),
            newLesson: JSON.parse(toolLesson), at, confirmed: true as const }
          candidate = relinkTeachingGroupV11(source, input); operation = (host, state) => host.relinkGroup(state, input)
        } else {
        const input = { id: record.id, expectedRaw: JSON.stringify(record), newLesson: toolLesson ? JSON.parse(toolLesson) : null,
          newGroupId: crypto.randomUUID(), at, confirmed: true as const, sourceConfirmation: impact }
        candidate = relinkTeachingSessionV11(source, input); operation = (host, state) => host.relinkSession(state, input)
        }
      } else if (mode === 'time') {
        const unit = source.teachingUnits.find((u) => u.id === record.teachingUnitId)!
        const lengths = [...new Set(unit.periods.map((p) => (Number(p.endTime.slice(0, 2)) - Number(p.startTime.slice(0, 2))) * 60
          + Number(p.endTime.slice(3)) - Number(p.startTime.slice(3))))]
        const minutes = Number(toolMinutes), basis = Number(toolBasis)
        const linkedOverride = source.overrides.find((o) => o.id === record.lesson?.overrideId)
        const sourceDate = linkedOverride?.action === 'move' ? linkedOverride.target!.date : record.lesson?.occurrenceDate
        const currentCandidate = teachingCandidatesV11(source, record, sourceDate ?? toolDate).find((c) => JSON.stringify(c.lesson) === JSON.stringify(record.lesson))
        if (group.association.kind === 'lesson' && !currentCandidate) throw new Error('lesson-source-changed')
        const nextSnapshot = group.association.kind === 'unlinked' ? !toolMinutes ? { kind: 'none' as const }
          : { kind: 'unlinked-minutes' as const, durationMinutes: minutes }
            : currentCandidate ? { kind: 'scheduled' as const, startTime: currentCandidate.occurrence.startTime,
              endTime: currentCandidate.occurrence.endTime, timezone: 'Asia/Taipei' as const,
              durationMinutes: (Number(currentCandidate.occurrence.endTime.slice(0, 2)) - Number(currentCandidate.occurrence.startTime.slice(0, 2))) * 60
                + Number(currentCandidate.occurrence.endTime.slice(3)) - Number(currentCandidate.occurrence.startTime.slice(3)), capturedAt: at }
              : group.snapshot
        const input = { groupId: group.id, expectedGroupRaw: JSON.stringify(group), snapshot: nextSnapshot,
          standardMinutes: nextSnapshot.kind === 'none' ? null : basis, standardSource: nextSnapshot.kind === 'none' ? 'legacy-unknown' as const
            : lengths.length === 1 ? 'configuration' as const : 'teacher' as const,
          at, confirmed: true as const, allocationConfirmation: impact }
        candidate = correctTeachingTimeV11(source, input); operation = (host, state) => host.correctTime(state, input)
      } else {
        if (!authorizedDelete) throw new Error('independent-delete-authorization-required')
        const input = { id: record.id, expectedRaw: JSON.stringify(record), at, acknowledged: true as const, confirmation: impact }
        candidate = permanentlyDeleteTeachingSessionV11(source, input); operation = (host, state) => host.deleteSession(state, input)
      }
      setConfirm({ title: mode === 'delete' ? '再次確認永久刪除' : '確認教學紀錄變更',
        text: mode === 'delete' ? `永久刪除 ${record.date} 的紀錄「${record.content}」。Host 會先檢查引用並建立保護備份。`
          : mode === 'relink' ? '只變更課堂關聯，原實際日期、原始課堂、時間快照與換算基準保留。'
            : '獨立修正以下時間或分鐘分配，保留原值與操作歷史。', snapshot: base, candidate,
        groupId: mode === 'relink' ? candidate.teachingSessions.find((s) => s.id === record.id)!.timeGroupId : group.id, operation })
    } catch (e) { setError(teachingErrorV11(e)) }
  }
  const sessionCard = (session: TeachingSessionV11) => <details className="teaching-session-card" key={session.id}>
    <summary><span className="teaching-record-summary">{data.classes.find((c) => c.id === session.classId)?.name}・{data.subjects.find((s) => s.id === session.subjectId)?.name} · {session.content || teachingRecordUnitsV11(data, session)}{session.status === 'cancelled' ? '（已取消）' : ''}</span></summary>
    <p>實際教學日期：{session.date}</p><p>課堂關聯：{session.lesson ? `${session.lesson.kind === 'recurring' ? '固定課程' : '單日課程'} · ${(() => {
      const override = data.overrides.find((o) => o.id === session.lesson?.overrideId)
      return override?.action === 'move' ? override.target?.date : session.lesson!.occurrenceDate
    })()}` : '未關聯'}</p><p>授課時間快照：{(() => {
      const group = data.teachingTimeGroups.find((g) => g.id === session.timeGroupId)
      return group?.snapshot.kind === 'scheduled' ? `${group.snapshot.startTime}–${group.snapshot.endTime}`
        : group?.snapshot.kind === 'unlinked-minutes' ? `${group.snapshot.durationMinutes} 分鐘`
          : group?.snapshot.kind === 'legacy-unknown' ? '歷史時間未知' : '未填寫'
    })()}</p><p>授課項目：{teachingRecordUnitsV11(data, session) || '無'}</p>
    <p className="teaching-multiline">{session.content}</p><p>下次預計進度：{session.nextPlan || '尚未填寫'}</p>
    <p className="teaching-multiline">教學備註：{session.note || '無'}</p>
    <div className="teaching-actions">
      {session.status === 'active' && <button disabled={!writable} onClick={() => openRecord({ scope: session, date: session.date, lesson: session.lesson, record: session })}>編輯紀錄</button>}
      <button disabled={!writable} onClick={() => recordStatus(session)}>{session.status === 'active' ? '取消紀錄' : '恢復紀錄'}</button>
      <button disabled={!writable} onClick={() => tools(session, 'relink')}>重新關聯</button>
      <button disabled={!writable} onClick={() => tools(session, 'allocation')}>調整時間分配</button>
      <button disabled={!writable} onClick={() => tools(session, 'time')}>獨立時間修正</button>
      <button disabled={!writable} className="danger-button" onClick={() => tools(session, 'delete')}>永久刪除</button>
    </div>
  </details>
  const picker = (mobile: boolean) => <div className={mobile ? 'teaching-class-menu' : 'teaching-class-list'} role={mobile ? 'menu' : undefined} aria-label="依科目選擇班級"
    onKeyDown={(event) => {
      if (!mobile || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')]
      if (!items.length) return
      const index = items.findIndex((item) => item === document.activeElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      items[next]?.focus()
    }}>
    {subjects.map((subject) => <section key={subject.id}><h3>{subject.name}</h3>{pairs.filter((p) => p.subject.id === subject.id).map((p) =>
      <button key={`${p.scope.classId}:${subject.id}`} role={mobile ? 'menuitemradio' : undefined} aria-checked={mobile ? selected === p : undefined}
        aria-pressed={!mobile ? selected === p : undefined} onClick={() => select(p.scope.classId, subject.id)}>
        <strong>{p.schoolClass.name}</strong><small>{p.view.chapters.flatMap((c) => c.units).filter((u) => u.status === 'in-progress').map((u) => u.name).join('、') || '尚無進行中章節'}</small>
      </button>)}</section>)}
  </div>
  const classView = selected?.view
  const comparisonScope = { projectId, timetableId, subjectId: selected?.scope.subjectId ?? '',
    classIds: pairs.filter((p) => p.scope.subjectId === selected?.scope.subjectId).map((p) => p.scope.classId), date: teachingTodayV11() }
  const outlineOptions = comparisonOutlinesV11(data, comparisonScope)
  const chosenOutline = outlineOptions.find((o) => o.id === (lookupDirection === 'unit' ? lookupOutline : classView?.outlineId)) ?? outlineOptions.find((o) => o.id === classView?.outlineId) ?? outlineOptions[0]
  const comparisonIds = lookupDirection === 'unit' ? pairs.filter((p) => p.scope.subjectId === selected?.scope.subjectId && p.view.outlineId === chosenOutline?.id).map((p) => p.scope.classId)
    : compared !== null ? compared.filter((id) => pairs.some((p) => p.scope.classId === id && p.scope.subjectId === selected?.scope.subjectId))
    : pairs.filter((p) => p.scope.subjectId === selected?.scope.subjectId && p.view.outlineId === classView?.outlineId).map((p) => p.scope.classId)
  const comparison = selected ? compareClassesV11(data, { ...comparisonScope, classIds: comparisonIds }) : null
  const lookupChapters = chosenOutline ? comparisonChaptersV11(data, { ...comparisonScope, classIds: comparisonIds, outlineId: chosenOutline.id }) : []
  const nodeValue = (kind: 'chapter' | 'unit', id: string) => comparisonNodeValueV11(chosenOutline?.id ?? '', kind, id)
  const validNode = lookupChapters.some((c) => nodeValue('chapter', c.id) === lookupNode || c.units.some((u) => nodeValue('unit', u.id) === lookupNode))
  const currentLookupNode = validNode ? lookupNode : ''
  useEffect(() => { if (lookupNode && !validNode) setLookupNode('') }, [lookupNode, validNode])
  const outlineValid = outlineOptions.some((o) => o.id === lookupOutline)
  useEffect(() => { if (lookupOutline && !outlineValid) setLookupOutline('') }, [lookupOutline, outlineValid])
  const lookupRows = comparison?.rows.filter((row) => lookupDirection === 'class' || !currentLookupNode || nodeValue('unit', row.unitId) === currentLookupNode
    || lookupChapters.some((c) => nodeValue('chapter', c.id) === currentLookupNode && c.units.some((u) => u.id === row.unitId))) ?? []
  const historyScopes = [...pairs.map((p) => p.scope), ...data.teachingSessions.filter((s) => s.projectId === projectId && s.timetableId === timetableId)]
  const historySubjects = data.subjects.filter((s) => historyScopes.some((p) => p.subjectId === s.id))
  const timeline = projectTeachingTimelineV11(data, { projectId, timetableId,
    classId: prefs.classId ?? undefined, subjectId: prefs.subjectId ?? undefined,
    from: filters.from || undefined, through: filters.through || undefined, search: filters.search,
    chapterId: filters.chapterId || undefined, unitId: filters.unitId || undefined,
    includeCancelled: filters.recordStatus !== 'active', oldestFirst: prefs.sort === 'oldest' })
    .filter((s) => (filters.recordStatus !== 'cancelled' || s.status === 'cancelled')
      && (filters.association === 'all' || (filters.association === 'linked') === !!s.lesson))
  const timelineDates = [...new Set(timeline.map((s) => s.date))]
  const filterChapters = [...new Map(data.outlineRevisions.filter((r) => data.courseOutlines.some((o) => o.id === r.outlineId
    && o.projectId === projectId && o.timetableId === timetableId && (!prefs.subjectId || data.classOutlineAssignments.some((a) => a.outlineId === o.id && a.revisionId === r.id && a.subjectId === prefs.subjectId))))
    .flatMap((r) => r.chapters).map((c) => [c.id, c])).values()]
  const retainedOutline = data.courseOutlines.find((o) => o.projectId === projectId && o.timetableId === timetableId)
  const retainedClass = data.classes.find((c) => c.projectId === projectId && c.timetableId === timetableId)
  const retainedUnit = data.teachingUnits.find((u) => u.id === retainedClass?.teachingUnitId) ?? data.teachingUnits.find((u) => u.projectId === projectId)
  const retainedScope = retainedOutline && retainedUnit ? { projectId, timetableId, classId: retainedClass?.id ?? '',
    teachingUnitId: retainedUnit.id, subjectId: retainedOutline.subjectId } : null
  const workspace = <section className="panel teaching-workspace" aria-label="教學進度工作區">
    {readonly && <p role="status">此學期已封存，所有教學內容僅供查閱。</p>}
    {blockedReason && <p role="alert">資料安全驗證已停止寫入，原始資料、證據與草稿保留。{blockedReason}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {ambiguous && <p role="alert">寫入結果尚待確認，已停用後續提交。請保留草稿並檢查最新資料。<button onClick={() => { void refresh() }}>檢查最新資料</button></p>}
    <div className="teaching-mobile-picker" ref={pickerRef}><button aria-haspopup="menu" aria-expanded={classPicker} onClick={() => setClassPicker(!classPicker)}><span>{selected ? `${selected.subject.name} · ${selected.schoolClass.name}` : '選擇班級與科目'}</span><ChevronDown size={16} aria-hidden="true" /></button>{classPicker && picker(true)}</div>
    <div className="teaching-workspace-columns">{picker(false)}<div className="teaching-detail">
      <nav className="view-switch" aria-label="教學進度檢視">
        <button aria-pressed={prefs.view === 'class'} onClick={() => changePrefs({ view: 'class' })}>依班級查閱</button>
        <button aria-pressed={prefs.view === 'compare' && lookupDirection === 'unit'} onClick={() => { setLookupDirection('unit'); changePrefs({ view: 'compare' }) }}>依單元查閱</button>
        <button aria-pressed={prefs.view === 'compare' && lookupDirection === 'class'} onClick={() => { setLookupDirection('class'); changePrefs({ view: 'compare' }) }}>跨班比較</button>
        <button aria-pressed={prefs.view === 'timeline'} onClick={() => changePrefs({ view: 'timeline' })}>時間軸</button>
      </nav>
      {prefs.view === 'class' && (selected && classView ? <>
        <div className="panel-heading"><h2>{selected.schoolClass.name}・{selected.subject.name}</h2><div className="teaching-actions">
          <button disabled={!writable} onClick={() => setOutlineScope({ base: snapshot, scope: selected.scope })}>學期課程計畫</button>
          <button disabled={!writable} className="primary-button" onClick={() => openRecord({ scope: selected.scope, date: teachingTodayV11(), lesson: null })}>新增教學紀錄</button></div></div>
        <dl className="teaching-class-summary" aria-label="教學摘要">
          <div><dt>進行中章節</dt><dd>{classView.chapters.flatMap((c) => c.units).filter((u) => u.status === 'in-progress').map((u) => u.name).join('、') || '尚無'}</dd></div>
          <div><dt>實際授課</dt><dd className="teaching-summary-number">{classView.statistics.lessons.display}<span> 節</span></dd></div>
          <div><dt>未分配時間</dt><dd className="teaching-summary-number">{classView.statistics.unallocatedMinutes}<span> 分鐘</span></dd></div>
        </dl>
        {!classView.assignmentId && <section className="teaching-outline-empty" aria-label="課程大綱空狀態"><h3>尚未建立課程大綱</h3><p>仍可新增自由文字教學紀錄。</p><button className="secondary-button" disabled={!writable} onClick={() => setOutlineScope({ base: snapshot, scope: selected.scope })}>選擇既有大綱或建立新大綱</button></section>}
        {classView.chapters.map((chapter, index) => <TeachingUnitAccordionV11
          key={JSON.stringify([projectId, timetableId, selected.scope.classId, selected.scope.subjectId, chapter.id])}
          name={chapter.name} plannedLessons={chapter.plannedLessons} actualLessons={chapter.actual?.lessons.display ?? '0.00'}
          initiallyOpen={chapter.units.some((u) => u.status === 'in-progress')
            || index === 0 && !classView.chapters.some((c) => c.units.some((u) => u.status === 'in-progress'))}>
          {chapter.note && <p>{chapter.note}</p>}{chapter.units.map((u) => <div className="teaching-unit-row" key={u.id}>
            <div><strong>{u.name}</strong><p>預計 {u.plannedLessons ?? '未設定'} 節 · 實際 {u.actual?.lessons.display ?? '0.00'} 節</p>{u.note && <p>{u.note}</p>}</div>
            <label>章節狀態<select disabled={!writable} value={u.status} onChange={(e) => statusChange(selected.scope, { assignmentId: classView.assignmentId!, unitId: u.id }, e.target.value as UnitStatusV11)}>
              <option value="unknown" disabled>尚未設定</option>{(['not-started', 'in-progress', 'completed'] as const).map((v) => <option key={v} value={v}>{teachingStatusLabel[v]}</option>)}</select></label>
          </div>)}
        </TeachingUnitAccordionV11>)}
        {!!classView.statistics.unknownTimeGroups.length && <p>部分歷史紀錄時間未知，未納入已確認授課節數。</p>}
        <section className="teaching-recent-records" aria-label="最近教學紀錄"><h3>最近教學紀錄</h3>{classView.recentSessions.length ? classView.recentSessions.map(sessionCard) : <p className="teaching-empty-copy">尚無教學紀錄</p>}</section>
        <dl className="teaching-info-rows teaching-next-plan" aria-label="下次預計進度"><div><dt>下次預計進度</dt><dd>{classView.recentSessions.find((s) => s.nextPlan)?.nextPlan || '尚未填寫'}</dd></div></dl>
      </> : <><p>請選擇班級與科目。</p>{data.schemaVersion === 13 && retainedScope && <button disabled={!writable} onClick={() => setOutlineScope({ base: snapshot, scope: retainedScope })}>學期課程計畫</button>}</>)}
      {prefs.view === 'compare' && <section className="teaching-comparison" aria-label="跨班比較內容">
        <div className="comparison-filter-grid">
          <label>查閱方向<select aria-label="查閱方向" value={lookupDirection} onChange={(e) => { setLookupDirection(e.target.value as 'class' | 'unit'); setLookupNode('') }}><option value="class">依班級比較</option><option value="unit">依單元／章節查閱各班</option></select></label>
          <div className="comparison-subject-field"><span id="comparison-subject-label">科目</span>
            <div className="comparison-subject-value" role="group" aria-labelledby="comparison-subject-label">
              {selected && <SubjectColorBadge color={selected.subject.color}>{selected.subject.name}</SubjectColorBadge>}
            </div>
          </div>
          <label>可比較的大綱<select aria-label="可比較的大綱" disabled={lookupDirection !== 'unit' || !outlineOptions.length} value={chosenOutline?.id ?? ''} onChange={(e) => { setLookupOutline(e.target.value); setLookupNode('') }}>
            {!outlineOptions.length && <option value="">尚無可比較的大綱</option>}
            {outlineOptions.map((o) => <option key={o.id} value={o.id}>{teachingOutlineNameV11(o)}</option>)}</select></label>
          <ComparisonNodePickerV11 key={JSON.stringify([projectId, timetableId, selected?.scope.subjectId, chosenOutline?.id])}
            outlineId={chosenOutline?.id ?? ''} chapters={lookupChapters} value={currentLookupNode} onChange={setLookupNode}
            disabled={lookupDirection !== 'unit' || !chosenOutline} />
        </div>
        {lookupDirection === 'unit' && lookupChapters.some((c) => nodeValue('chapter', c.id) === currentLookupNode && !c.units.length)
          && <p>此單元尚未建立章節；適用班級仍列於比較表，目前沒有可計量的授課項目。</p>}
        {lookupDirection === 'class' && <div className="teaching-actions">{pairs.filter((p) => p.scope.subjectId === selected?.scope.subjectId).map((p) => <label className="checkbox-row" key={p.scope.classId}>
          <input type="checkbox" checked={comparisonIds.includes(p.scope.classId)} onChange={() => setCompared(comparisonIds.includes(p.scope.classId)
            ? comparisonIds.filter((id) => id !== p.scope.classId) : [...comparisonIds, p.scope.classId])} />{p.schoolClass.name}</label>)}</div>}
        {comparison?.comparable ? <div className="teaching-comparison-scroll"><table><thead><tr><th scope="col">授課章節</th>{comparisonIds.map((id) => <th scope="col" key={id}>
          <button onClick={() => { select(id, selected!.scope.subjectId); changePrefs({ view: 'class' }) }}>{data.classes.find((c) => c.id === id)?.name}</button></th>)}</tr></thead>
          <tbody>{lookupRows.map((row) => <tr key={row.unitId}><th scope="row"><button onClick={() => { setLookupDirection('unit'); setLookupOutline(comparison!.outlineId); setLookupNode(comparisonNodeValueV11(comparison!.outlineId, 'unit', row.unitId)) }}>{row.name}</button></th>{row.classes.map((c) => <td key={c.classId}>{c.applicable ? <button onClick={() => { select(c.classId, selected!.scope.subjectId); changePrefs({ view: 'class' }) }}>
            <span>{teachingStatusLabel[c.status as keyof typeof teachingStatusLabel]}</span><small>預計 {c.plannedLessons ?? '未設定'}／實際 {c.actualLessons} 節</small></button> : '此版本無對應單元'}</td>)}</tr>)}</tbody></table></div>
          : <p>請選擇使用同一大綱的班級。不同大綱或未配置的班級無法對應比較。</p>}
      </section>}
      {prefs.view === 'timeline' && <><div className="panel-heading"><h2>教學時間軸</h2><button disabled={!selected || !writable} onClick={() => selected && openRecord({ scope: selected.scope, date: teachingTodayV11(), lesson: null })}>新增教學紀錄</button></div>
        <div className="teaching-timeline-filters">
          <label>班級篩選<select value={prefs.classId ?? ''} onChange={(e) => changePrefs({ classId: e.target.value || null })}><option value="">全部班級</option>{data.classes.filter((c) => c.projectId === projectId && historyScopes.some((p) => p.classId === c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>科目篩選<select value={prefs.subjectId ?? ''} onChange={(e) => changePrefs({ subjectId: e.target.value || null })}><option value="">全部科目</option>{historySubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>開始日期<input type="date" value={filters.from} onChange={(e) => changeFilter({ from: e.target.value })} /></label>
          <label>結束日期<input type="date" value={filters.through} onChange={(e) => changeFilter({ through: e.target.value })} /></label>
          <label>單元篩選<select value={filters.chapterId} onChange={(e) => changeFilter({ chapterId: e.target.value, unitId: '' })}><option value="">全部單元</option>{filterChapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>章節篩選<select value={filters.unitId} onChange={(e) => changeFilter({ unitId: e.target.value })}><option value="">全部授課章節</option>{filterChapters.filter((c) => !filters.chapterId || c.id === filters.chapterId).flatMap((c) => c.units).filter((u, i, all) => all.findIndex((x) => x.id === u.id) === i).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <label>紀錄狀態<select aria-label="紀錄狀態" value={filters.recordStatus} onChange={(e) => changeFilter({ recordStatus: e.target.value as typeof filters.recordStatus })}><option value="active">有效紀錄</option><option value="cancelled">已取消紀錄</option><option value="all">全部紀錄</option></select></label>
          <label>課堂關聯篩選<select value={filters.association} onChange={(e) => changeFilter({ association: e.target.value as typeof filters.association })}><option value="all">全部關聯狀態</option><option value="linked">已關聯</option><option value="unlinked">未關聯</option></select></label>
          <label>關鍵字搜尋<input type="search" value={filters.search} onChange={(e) => changeFilter({ search: e.target.value })} /></label>
          <label>日期排序<select value={prefs.sort} onChange={(e) => changePrefs({ sort: e.target.value as 'newest' | 'oldest' })}><option value="newest">最新日期在前</option><option value="oldest">最早日期在前</option></select></label>
        </div>
        {timelineDates.length ? timelineDates.map((date) => <section className="teaching-timeline-day" key={date}><h3>{date}</h3>{timeline.filter((s) => s.date === date).map(sessionCard)}</section>) : <p>沒有符合篩選條件的教學紀錄。</p>}
      </>}
    </div></div>
  </section>

  const scopeForOccurrence = (occurrence: ScheduleDisplayOccurrence) => {
    const source = occurrence.kind === 'recurring' ? data.recurringLessons.find((l) => l.id === occurrence.id) : data.oneOffLessons.find((l) => l.id === occurrence.id)
    if (!source) return null
    const replacement = occurrence.overrideId ? data.overrides.find((o) => o.id === occurrence.overrideId && o.action === 'replace')?.replacement : undefined
    return teachingScopeV11(data, projectId, timetableId, replacement?.classId ?? source.classId, replacement?.subjectId ?? source.subjectId)
  }
  const lessonRef = (o: ScheduleDisplayOccurrence) => ({ kind: o.kind, lessonId: o.id, occurrenceDate: o.sourceDate ?? o.date, ...(o.overrideId ? { overrideId: o.overrideId } : {}) })
  const shortcut = (occurrence: ScheduleDisplayOccurrence) => {
    const scope = scopeForOccurrence(occurrence)
    if (!scope || occurrence.movementRole === 'source') return null
    const view = projectLessonTeachingV11(data, { ...scope, lesson: lessonRef(occurrence), date: occurrence.date })
    const future = Date.parse(`${occurrence.date}T${occurrence.startTime}:00+08:00`) > Date.now()
    const cancelled = occurrence.status === 'cancelled'
    const label = cancelled ? '已取消課程' : future ? '尚未授課' : view.activeCount ? '已有有效紀錄' : '尚未記錄'
    const Icon = cancelled ? Circle : future ? Clock : view.activeCount ? CheckCircle2 : BookOpen
    return <button type="button" className="teaching-record-shortcut icon-button" aria-label={`${label} · ${occurrence.className} ${occurrence.subjectName} ${occurrence.date} ${occurrence.startTime}`} title={label}
      onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} onDragStart={(e) => { e.preventDefault(); e.stopPropagation() }}
      onClick={(e) => { e.stopPropagation(); if (!view.records.length && !future && !cancelled) openRecord({ scope, date: occurrence.date, lesson: lessonRef(occurrence) }); else setLessonList({ scope, occurrence }) }}><Icon size={17} /></button>
  }
  const lessonInfo: TeachingShellV11['lessonInfo'] = (lessonId, date, onProgress) => {
    const lesson = data.recurringLessons.find((l) => l.id === lessonId)
    if (!lesson || !date) return null
    const scope = teachingScopeV11(data, projectId, timetableId, lesson.classId, lesson.subjectId)
    if (!scope) return null
    const view = projectClassWorkspaceV11(data, { ...scope, date })?.subjects.find((s) => s.subjectId === scope.subjectId)
    const previous = projectTeachingTimelineV11(data, { ...scope, through: date })[0]
    const occurrence = teachingCandidatesV11(data, scope, date).find((c) => c.lesson.lessonId === lessonId)?.occurrence
    return <details className="full teaching-lesson-info" open><summary>教學資訊</summary>
      <dl className="teaching-info-rows">
        <div><dt>進行中章節</dt><dd>{view?.chapters.flatMap((c) => c.units).filter((u) => u.status === 'in-progress').map((u) => u.name).join('、') || '尚無'}</dd></div>
        <div><dt>上次教學紀錄</dt><dd>{previous?.content || '尚無'}</dd></div>
        <div><dt>下次預計進度</dt><dd>{previous?.nextPlan || '尚未填寫'}</dd></div>
      </dl>
      <div className="teaching-actions teaching-lesson-actions">
        <button type="button" className="secondary-button" disabled={!occurrence} onClick={() => occurrence && setLessonList({ scope, occurrence: {
          ...occurrence, key: occurrence.occurrenceId,
          sourceDate: occurrence.kind === 'recurring' ? occurrence.sourceDate : undefined,
        } })}><BookOpen size={16} aria-hidden="true" />本堂教學紀錄</button>
        <button type="button" className="secondary-button" onClick={() => { select(scope.classId, scope.subjectId); changePrefs({ view: 'class' }); onProgress() }}><ListChecks size={16} aria-hidden="true" />查看班級教學進度</button>
      </div>
    </details>
  }
  const toolsGroup = recordTools?.base.data.teachingTimeGroups.find((g) => g.id === recordTools.record.timeGroupId)
  const overlays = <>
    {recordContext && <TeachingRecordModalV11 key={recordContext.key} snapshot={recordContext.base} context={recordContext.context} store={store} write={write}
      readOnly={readonly || !!blockedReason || ambiguous} registerLeaveGuard={registerLeaveGuard}
      navigation={<div className="teaching-actions">
        {onProjectChange && <PreviewProjectSwitcher projects={data.projects.filter((p) => !p.archivedAt)} selectedId={projectId} disabled={busy || ambiguous}
          onSelect={(id) => requestNavigation(() => onProjectChange(id))} />}
        {onTimetableChange && <TimetableSwitcher timetables={data.timetables.filter((t) => t.projectId === projectId)} selectedId={timetableId}
          onSelect={(id) => requestNavigation(() => onTimetableChange(id))} />}
        <div aria-label="切換班級與科目">{pairs.map((p) => <button key={`${p.scope.classId}:${p.scope.subjectId}`} onClick={() => select(p.scope.classId, p.scope.subjectId)} type="button">{p.subject.name}・{p.schoolClass.name}</button>)}</div>
        <button type="button" onClick={() => requestNavigation(() => pageExit.current?.())}>返回我的課表</button>
      </div>}
      onClose={() => setRecordContext(null)} onSaved={(_id, refs, next) => {
        setNotice('教學紀錄已儲存。章節狀態尚未變更。'); setPostSave(refs.length ? refs : null)
        if (recordContext.context.record) setRecordContext(null)
        else setRecordContext({ base: next, context: { ...recordContext.context, record: undefined }, key: crypto.randomUUID() })
      }} />}
    {outlineScope && <TeachingOutlineModalV11 snapshot={outlineScope.base} scope={outlineScope.scope} store={store} write={write}
      readOnly={readonly || !!blockedReason || ambiguous} onSaved={() => setNotice('已儲存至此裝置。')} onDeleted={() => setNotice('已刪除課程計畫。')} onClose={() => setOutlineScope(null)} />}
    {lessonList && <Modal trapFocus title="本堂教學紀錄" onClose={() => setLessonList(null)}>
      <p>{lessonList.occurrence.date} · {lessonList.occurrence.className} · {lessonList.occurrence.startTime}–{lessonList.occurrence.endTime}</p>
      {projectLessonTeachingV11(data, { ...lessonList.scope, lesson: lessonRef(lessonList.occurrence), date: lessonList.occurrence.date }).records.map(sessionCard)}
      {Date.parse(`${lessonList.occurrence.date}T${lessonList.occurrence.startTime}:00+08:00`) > Date.now() && <p>尚未授課，僅供查看教學資訊。</p>}
      <button className="primary-button" disabled={!writable || Date.parse(`${lessonList.occurrence.date}T${lessonList.occurrence.startTime}:00+08:00`) > Date.now() || lessonList.occurrence.status === 'cancelled'} onClick={() => openRecord({ scope: lessonList.scope, date: lessonList.occurrence.date, lesson: lessonRef(lessonList.occurrence) })}>新增另一筆紀錄</button>
    </Modal>}
    {postSave && <Modal trapFocus title="更新授課章節狀態？" onClose={() => setPostSave(null)}><p>紀錄已成功儲存。可略過此獨立操作；狀態更新失敗不影響已儲存紀錄。</p>
      {error && <p role="alert" className="form-error">{error}</p>}
      {postSave.map((ref) => {
        const assignment = data.classOutlineAssignments.find((a) => a.id === ref.assignmentId)
        return assignment && <label key={`${ref.assignmentId}:${ref.unitId}`}>{teachingRecordUnitsV11(data, { unitRefs: [ref] } as TeachingSessionV11)}
          <select defaultValue="" onChange={(e) => statusChange(assignment, ref, e.target.value as UnitStatusV11)}><option value="" disabled>選擇狀態</option>
            {(['not-started', 'in-progress', 'completed'] as const).map((s) => <option value={s} key={s}>{teachingStatusLabel[s]}</option>)}</select></label>
      })}<button onClick={() => setPostSave(null)}>略過</button>
    </Modal>}
    {recordTools && toolsGroup && <div className="teaching-modal"><Modal trapFocus title={({ relink: '重新關聯教學紀錄', allocation: '授課時間分配', time: '獨立時間修正', delete: '永久刪除教學紀錄' })[recordTools.mode]} onClose={() => { if (!busy) setRecordTools(null) }}>
      {error && <p role="alert" className="form-error">{error}</p>}
      {recordTools.mode === 'relink' && <><p>原實際日期 {recordTools.record.date} 與原始時間保持不變。</p>
        <p>時間群組 {toolsGroup.id}。原關聯：{JSON.stringify(toolsGroup.association)}。本次影響：{recordTools.base.data.teachingSessions.filter((s) => s.timeGroupId === toolsGroup.id).map((s) => `${s.date} ${s.content}${s.status === 'cancelled' ? '（已取消）' : ''}`).join('；')}。共用群組將整組原子重新關聯，保留分鐘、基準及分配。</p>
        <label>目標課堂日期<input type="date" value={toolDate} onChange={(e) => { setToolDate(e.target.value); setToolLesson('') }} /></label>
        <label>重新關聯至<select value={toolLesson} onChange={(e) => setToolLesson(e.target.value)}><option value="">未關聯課堂</option>
          {teachingCandidatesV11(recordTools.base.data, recordTools.record, toolDate).map((c) => <option key={JSON.stringify(c.lesson)} value={JSON.stringify(c.lesson)}>{c.occurrence.startTime}–{c.occurrence.endTime}</option>)}</select></label></>}
      {recordTools.mode === 'allocation' && allocations.map((a, i) => <label key={`${a.assignmentId}:${a.unitId}`}>{teachingRecordUnitsV11(data, { unitRefs: [a] })}（分鐘）
        <input type="number" min="0" step="1" value={a.minutes} onChange={(e) => setAllocations((values) => values.map((v, index) => index === i ? { ...v, minutes: Number(e.target.value) } : v))} /></label>)}
      {recordTools.mode === 'time' && <><p>此操作會保留原時間證據，並影響共用此時間群組的全部紀錄。</p>
        {toolsGroup.association.kind === 'unlinked' ? <label>修正授課分鐘<input type="number" min="1" step="1" value={toolMinutes} onChange={(e) => setToolMinutes(e.target.value)} /></label>
          : <p>使用關聯課堂目前可驗證的排定時間建立修正預覽；實際教學日期保持不變。</p>}
        <label>標準課堂分鐘<input type="number" min="1" step="1" value={toolBasis} onChange={(e) => setToolBasis(e.target.value)} /></label></>}
      {recordTools.mode === 'delete' && <><p>永久刪除後無法從紀錄列表恢復。受引用保護的紀錄不可刪除。</p>
        <label className="checkbox-row"><input type="checkbox" checked={authorizedDelete} onChange={(e) => setAuthorizedDelete(e.target.checked)} />我獨立授權永久刪除此筆教學紀錄</label></>}
      <div className="form-actions"><button disabled={busy} onClick={() => setRecordTools(null)}>取消</button><button disabled={!writable || recordTools.mode === 'delete' && !authorizedDelete} onClick={prepareTools}>預覽影響</button></div>
    </Modal></div>}
    {confirm && <Modal trapFocus title={confirm.title} onClose={() => { if (!busy) setConfirm(null) }}><p>{confirm.text}</p>
      {confirm.candidate && confirm.groupId && <TeachingAllocationPreviewV11 before={confirm.snapshot.data} after={confirm.candidate} groupId={confirm.groupId} />}
      <div className="form-actions"><button disabled={busy} onClick={() => setConfirm(null)}>取消</button><button className="primary-button" disabled={!writable} onClick={() => { void commit() }}>確認執行</button></div></Modal>}
  </>
  return children({ workspace, overlays,
    storageStatus: blockedReason || ambiguous ? 'read-error' : error ? 'write-error' : 'saved',
    storageLabel: blockedReason || ambiguous ? '教學資料安全檢查未通過，已停止寫入'
      : busy ? '正在確認教學資料寫入…' : error ? '最近操作未完成；輸入已保留'
        : '教學資料已通過驗證',
    busy: busy || !!recordContext || !!outlineScope || !!lessonList || !!recordTools || !!confirm || !!postSave,
    recordOpen: !!recordContext, requestNavigation, registerPageExit,
    scheduleView: prefs.schedule, onScheduleChange,
    shortcut, lessonInfo })
}
