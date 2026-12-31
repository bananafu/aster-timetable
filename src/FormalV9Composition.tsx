import type { TimetableDeletionPreviewV11 } from './data/timetableDeletionV11'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { TeachingShellV11 } from './teachingUIV11'
import { Plus } from 'lucide-react'
import { AddChoiceDialog, type AddChoiceFocus } from './components/AddChoiceDialog'
import { FormalAcademicSettingsV9 } from './components/FormalAcademicSettingsV9'
import { FormalV9DataManagement } from './components/FormalV9DataManagement'
import { FormalEventManagerV9 } from './components/FormalEventManagerV9'
import { LessonEditor } from './components/LessonEditor'
import { OneOffLessonEditor } from './components/OneOffLessonEditor'
import { CourseResourceManagerDialog } from './components/CourseResourceManager'
import { FirstUseView, ProjectLifecycleView, type ProjectLifecycleViewData } from './components/ProjectLifecycleView'
import { MultiSchoolSchedule } from './components/MultiSchoolSchedule'
import { OverviewCalendar } from './components/OverviewCalendar'
import { Sidebar } from './components/Sidebar'
import { useAccountSpaceExitGuard } from './auth/AccountSpaceExitContext'
import { usePreviewAccount } from './auth/PreviewAccountContext'
import { useSyncRuntime } from './sync/SyncRuntimeContext'
import { TimetableControls, TimetableForm, TimetableInfoDialog } from './components/TimetableControls'
import { Topbar } from './components/Topbar'
import type { ProjectLifecycleActions } from './formalV7ProjectTimetableActions'
import type { FormalProjectTimetableV9Result, FormalProjectTimetableV9Selection } from './formalProjectTimetableV9'
import { useFormalAcademicSettingsV9Adapter } from './hooks/useFormalAcademicSettingsV9Adapter'
import { useFormalClassManagementV9Adapter } from './hooks/useFormalClassManagementV9Adapter'
import { useFormalEventManagementV9Adapter } from './hooks/useFormalEventManagementV9Adapter'
import { useFormalLessonManagementV9Adapter,
  toFormalLessonEditorDataV9,
  type FormalLessonEditorV9Session,
  type FormalOneOffLessonEditorV9Session } from './hooks/useFormalLessonManagementV9Adapter'
import { useFormalProjectTimetableV9Adapter } from './hooks/useFormalProjectTimetableV9Adapter'
import { useFormalSubjectManagementV9Adapter } from './hooks/useFormalSubjectManagementV9Adapter'
import type { StorageStatus } from './hooks/useLocalStorage'
import { addDays, getTermWeekNumber, startOfWeek, toDateKey } from './lib/date'
import type { LessonDragIntent } from './lib/lessonDrag'
import { toScheduleDisplayDays, toScheduleDisplayEvents } from './lib/scheduleDisplay'
import { resolveV9WeekResult, selectV9HeaderWeekPatternResult,
  selectV9ResolvedEventsResult, type V9ReadStatus } from './lib/scheduleV9'
import type { TimetableDetails } from './data/timetablesV6'
import type { Timetable } from './types'
import type { AppDataV9 } from './types/v9'
import type { FormalTeachingManagementV10Adapter } from './hooks/useFormalTeachingManagementV10Adapter'

type Management = ReturnType<typeof useFormalProjectTimetableV9Adapter>
type Actions = NonNullable<Management['actions']>
type ResourceMode = 'subjects' | 'classes'
type ResourceDialogState = { mode: ResourceMode;
  source: 'add-choice' | 'workspace' | 'lesson-editor' | 'one-off-editor' }
type WorkspacePage = 'dashboard' | 'timetable' | 'teaching'
type TimetableDialog = {
  mode: 'create' | 'edit'
  projectId: string
  source?: Timetable
  defaultDate: string
  actions: Actions['timetable']
  impact: { lessons: number; overrides: number; oneOffLessons: number; owned?: TimetableDeletionPreviewV11 }
}
type LifecycleDialog = { initialPage: 'root' | 'blank' | 'term' | 'schools'; data: ProjectLifecycleViewData;
  actions: ProjectLifecycleActions; deletionMessage: (id: string) => string }
type PendingTerm = { projectId: string; raw: string; revision: number; attemptId: string }
type SubjectPort = ReturnType<typeof useFormalSubjectManagementV9Adapter>
type ClassPort = ReturnType<typeof useFormalClassManagementV9Adapter>
type AcademicPort = ReturnType<typeof useFormalAcademicSettingsV9Adapter>
type LessonPort = ReturnType<typeof useFormalLessonManagementV9Adapter>
type EventPort = ReturnType<typeof useFormalEventManagementV9Adapter>
type FormalWorkspaceSource = {
  kind: 'formal'
  management: Management
  subjectPort: SubjectPort
  classPort: ClassPort
  academicPort: AcademicPort
  lessonPort: LessonPort
  eventPort: EventPort
  teachingPort?: FormalTeachingManagementV10Adapter
}
type PreviewWorkspaceSource = { kind: 'preview' }

export interface FormalV9WorkspaceProps {
  data: AppDataV9
  selection: FormalProjectTimetableV9Selection
  onProjectChange: (projectId: string) => void
  onTimetableChange: (timetableId: string) => void
  source: FormalWorkspaceSource | PreviewWorkspaceSource
  initialWeekStart?: Date
  initialPage?: WorkspacePage
  teaching?: TeachingShellV11
}

function lifecycleActions(actions: Actions, onDeleted?: () => void,
  onCreated?: (result: FormalProjectTimetableV9Result) => void): ProjectLifecycleActions {
  return {
    runtime: 'v9', creationMode: 'empty-v9', copyRequiresSourceEffectiveDate: true,
    createProject: async (input) => { const result = await actions.project.createEmptyFromName(input); onCreated?.(result) },
    configureTerm: async (input) => { await actions.project.configureTerm(input) },
    copyProject: async (input) => { await actions.project.copy(input) },
    archiveProject: async (id) => { await actions.project.archive(id) },
    reactivateProject: async (id) => { await actions.project.reactivate(id) },
    deleteProject: async (id) => { await actions.project.delete(id); onDeleted?.() },
  }
}
function deletionMessage(snapshot: ProjectLifecycleViewData, actions: Actions, id: string) {
  const target = snapshot.projects.find((item) => item.id === id)
  const impact = actions.project.deletionImpact(id)
  return `永久刪除「${target?.name ?? ''}」？\n目前有 ${impact.timetables} 份教師課表、${impact.subjects} 個科目、${impact.classes} 個班級、${impact.recurringLessons} 筆固定課程、${impact.oneOffLessons} 筆單日課程、${impact.events} 筆事件及 ${impact.teachingProgress} 筆進度。\n僅能刪除無教學依賴的空白專案，不會級聯刪除其他資料。`
}

/** Formal V9 management tree mounted by the verified formal Runtime Gate. */
export function FormalV9Composition() {
  const management = useFormalProjectTimetableV9Adapter()
  return <FormalCompositionWithManagement management={management} />
}

/** Reuses the confirmed Formal shell with whichever single versioned Host the Runtime Gate mounted. */
export function FormalCompositionWithManagement({ management, teachingPort, teaching, initialPage, initialWeekStart }: {
  management: Management; teachingPort?: FormalTeachingManagementV10Adapter
  teaching?: TeachingShellV11; initialPage?: WorkspacePage; initialWeekStart?: Date
}) {
  const { host, controller, actions } = management
  const selection = controller?.selection ?? management.selection
  const data = host.data
  const project = data?.projects.find((item) => item.id === selection.projectId)
  const [unitSelection, setUnitSelection] = useState<{ projectId: string | null; id: string | null }>({ projectId: null, id: null })
  const units = useMemo(() => data?.teachingUnits.filter((item) => item.projectId === project?.id) ?? [],
    [data, project?.id])
  const sameProject = unitSelection.projectId === project?.id
  const unit = sameProject && unitSelection.id === null ? undefined
    : (sameProject ? units.find((item) => item.id === unitSelection.id) : undefined) ?? units[0]
  const managementScope = { ...selection, teachingUnitId: unit?.id ?? null }
  const port = management.port
  const selectUnit = (next: typeof managementScope) => {
    if (next.projectId !== selection.projectId || next.timetableId !== selection.timetableId) return
    if (next.teachingUnitId !== null && !units.some((item) => item.id === next.teachingUnitId)) return
    setUnitSelection({ projectId: next.projectId, id: next.teachingUnitId })
  }
  const subjectPort = useFormalSubjectManagementV9Adapter(port, managementScope, selectUnit)
  const classPort = useFormalClassManagementV9Adapter(port, managementScope, (next) => {
    selectUnit({ ...selection, teachingUnitId: next.teachingUnitId, projectId: next.projectId })
  })
  const selectAcademicUnit = useCallback((next: typeof managementScope) => {
    if (next.projectId !== selection.projectId || next.timetableId !== selection.timetableId) return
    setUnitSelection({ projectId: next.projectId, id: next.teachingUnitId })
  }, [selection.projectId, selection.timetableId])
  const academicPort = useFormalAcademicSettingsV9Adapter(port, managementScope, selectAcademicUnit)
  const lessonPort = useFormalLessonManagementV9Adapter(port, selection)
  const eventPort = useFormalEventManagementV9Adapter(port, selection)
  if (!data) return null
  return <FormalV9Workspace data={data} selection={selection} teaching={teaching} initialPage={initialPage} initialWeekStart={initialWeekStart}
    onProjectChange={(id) => actions?.selectProject(id)}
    onTimetableChange={(id) => actions?.selectTimetable(id)}
    source={{ kind: 'formal', management, subjectPort, classPort, academicPort, lessonPort, eventPort, teachingPort }} />
}

/** Shared V9 shell. Preview callers provide only memory data and selection callbacks. */
export function FormalV9Workspace({ data, selection, onProjectChange, onTimetableChange, source,
  initialWeekStart, initialPage = 'dashboard', teaching }: FormalV9WorkspaceProps) {
  const account = usePreviewAccount()
  const sync = useSyncRuntime()
  const formal = source.kind === 'formal' ? source : null
  const host = formal?.management.host ?? null
  const controller = formal?.management.controller ?? null
  const actions = formal?.management.actions ?? null
  const subjectPort = formal?.subjectPort ?? null
  const classPort = formal?.classPort ?? null
  const academicPort = formal?.academicPort ?? null
  const lessonPort = formal?.lessonPort ?? null
  const eventPort = formal?.eventPort ?? null
  const project = data.projects.find((item) => item.id === selection.projectId)
  const timetables = data.timetables.filter((item) => item.projectId === project?.id)
  const timetable = timetables.find((item) => item.id === selection.timetableId)
  const units = useMemo(() => data.teachingUnits.filter((item) => item.projectId === project?.id),
    [data, project?.id])
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
  const [firstUseDraft, setFirstUseDraft] = useState(false)
  const [weekStart, setWeekStart] = useState(() => startOfWeek(initialWeekStart ?? new Date(), 0))
  const [activePage, setActivePage] = useState<WorkspacePage>(initialPage)
  const registerPageExit = teaching?.registerPageExit
  useEffect(() => {
    registerPageExit?.(() => setActivePage('timetable'))
    return () => registerPageExit?.(null)
  }, [registerPageExit])
  const [headerUnitSelection, setHeaderUnitSelection] = useState<{
    projectId: string | null; timetableId: string | null; schoolId: string | null; teachingUnitId: string | null
  }>({ projectId: null, timetableId: null, schoolId: null, teachingUnitId: null })
  const [resource, setResource] = useState<ResourceDialogState | null>(null)
  const [lifecycle, setLifecycle] = useState<LifecycleDialog | null>(null)
  const [pendingTerm, setPendingTerm] = useState<PendingTerm | null>(null)
  const [tableDialog, setTableDialog] = useState<TimetableDialog | null>(null)
  const [addChoiceOpen, setAddChoiceOpen] = useState(false)
  const [eventManagerOpen, setEventManagerOpen] = useState(false)
  const [eventToEditId, setEventToEditId] = useState<string | null>(null)
  const [addChoiceFocus, setAddChoiceFocus] = useState<AddChoiceFocus>(null)
  const [lessonEditor, setLessonEditor] = useState<FormalLessonEditorV9Session | null>(null)
  const [previewLesson, setPreviewLesson] = useState<{ id: string; date: string; overrideId?: string } | null>(null)
  const [lessonDragIntent, setLessonDragIntent] = useState<LessonDragIntent | null>(null)
  const [oneOffEditor, setOneOffEditor] = useState<FormalOneOffLessonEditorV9Session | null>(null)
  const [tableError, setTableError] = useState('')
  const [tableNotice, setTableNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const subjectTrigger = useRef<HTMLButtonElement>(null)
  const classTrigger = useRef<HTMLButtonElement>(null)
  const lessonResourceCreated = useRef<{ mode: 'classes' | 'subjects'; projectId: string;
    timetableId: string; teachingUnitId: string; select: (id: string) => void } | null>(null)
  const modalTrigger = useRef<HTMLElement | null>(null)
  const modalReturnSelector = useRef('')
  const restoreModalFocus = useRef(false)
  const pending = Boolean(host?.pending || submitting || subjectPort?.pending || classPort?.pending
    || academicPort?.pending || lessonPort?.pending)
  const hostWritable = Boolean(host?.status === 'active' && host.writable)
  const writable = hostWritable && !pending
  const modalOpen = Boolean(resource || lifecycle || tableDialog || addChoiceOpen || lessonEditor || oneOffEditor
    || eventManagerOpen || teaching?.busy || previewLesson)
  const setEditorBlocked = sync?.setEditorBlocked
  useEffect(() => {
    setEditorBlocked?.(modalOpen || pending || firstUseDraft)
  }, [setEditorBlocked, modalOpen, pending, firstUseDraft])
  useEffect(() => () => setEditorBlocked?.(false), [setEditorBlocked])
  useAccountSpaceExitGuard(modalOpen || pending)
  const status: StorageStatus = teaching?.storageStatus ?? (source.kind === 'preview' ? 'conflict'
    : host?.status === 'conflict' ? 'conflict'
      : host?.status === 'write-error' ? 'write-error' : writable ? 'saved' : 'read-error')
  const storageLabel = teaching?.storageLabel ?? (pending ? '正在確認儲存至此裝置…'
    : writable ? '已儲存至此裝置'
      : source.kind === 'preview' ? '資料目前為唯讀，已暫停寫入'
        : host?.status === 'conflict' ? '偵測到多分頁衝突'
          : host?.status === 'active' && !host.errorCode ? '正在驗證資料寫入資格…' : '資料目前為唯讀，已暫停寫入')
  const headerTeachingUnitId = activePage === 'timetable'
    && headerUnitSelection.projectId === selection.projectId
    && headerUnitSelection.timetableId === selection.timetableId
    && units.some((item) => item.id === headerUnitSelection.teachingUnitId)
    ? headerUnitSelection.teachingUnitId : null
  const headerSchoolId = activePage === 'timetable'
    && headerUnitSelection.projectId === selection.projectId
    && headerUnitSelection.timetableId === selection.timetableId
    && data.schools.some((item) => item.id === headerUnitSelection.schoolId && item.projectId === project?.id)
    ? headerUnitSelection.schoolId : null
  const readScope = useMemo(() => ({ ...selection, teachingUnitId: headerTeachingUnitId }),
    [headerTeachingUnitId, selection])
  const calendarDates = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart])
  const weekDays = useMemo(() => Array.from({ length: 5 }, (_, index) => addDays(weekStart, index + 1)), [weekStart])
  const weekResult = useMemo(() => data ? resolveV9WeekResult(data, readScope, calendarDates)
    : { status: 'invalid-document' as const, value: calendarDates.map((date) => ({ date, lessons: [] })) },
  [calendarDates, data, readScope])
  const eventResult = useMemo(() => data ? selectV9ResolvedEventsResult(data, readScope,
    undefined, { schoolId: headerSchoolId ?? undefined,
      teachingUnitId: headerTeachingUnitId ?? undefined })
    : { status: 'invalid-document' as const, value: [] }, [data, headerSchoolId, headerTeachingUnitId, readScope])
  const headerPatterns = useMemo(() => {
    if (weekResult.status !== 'ready' || !timetable) return []
    const firstDay = toDateKey(weekDays[0])
    const lastDay = toDateKey(weekDays[weekDays.length - 1])
    const visibleUnits = units.filter((item) => (!headerSchoolId || item.schoolId === headerSchoolId)
      && (!headerTeachingUnitId || item.id === headerTeachingUnitId)
      && item.startDate <= lastDay && item.endDate >= firstDay)
    if (!visibleUnits.length) return []
    const patterns = new Set<'A' | 'B'>()
    for (const unit of visibleUnits) {
      const result = selectV9HeaderWeekPatternResult(data,
        { ...selection, teachingUnitId: unit.id }, weekDays[0])
      if (result.status !== 'ready' || !result.value) return []
      patterns.add(result.value)
    }
    return (['A', 'B'] as const).filter((pattern) => patterns.has(pattern))
  }, [data, headerSchoolId, headerTeachingUnitId, selection, timetable, units, weekDays, weekResult.status])
  const headerTermWeeks = useMemo(() => {
    if (weekResult.status !== 'ready' || !timetable) return []
    const weeks = new Set<number>()
    for (const unit of units) {
      if (headerSchoolId && unit.schoolId !== headerSchoolId) continue
      if (headerTeachingUnitId && unit.id !== headerTeachingUnitId) continue
      const number = getTermWeekNumber(weekStart, unit.startDate, unit.endDate)
      if (number !== null) weeks.add(number)
    }
    return [...weeks].sort((left, right) => left - right)
  }, [headerSchoolId, headerTeachingUnitId, timetable, units, weekResult.status, weekStart])
  const calendarReadStatus: V9ReadStatus = weekResult.status === 'ready' ? eventResult.status : weekResult.status
  const displayDays = useMemo(() => toScheduleDisplayDays(weekResult.value), [weekResult.value])
  const displayEvents = useMemo(() => toScheduleDisplayEvents(eventResult.value, units),
    [eventResult.value, units])
  const openActivityBar = (id: string) => {
    if (modalOpen || pending || !eventResult.value.some((event) => event.id === id && event.type === 'activity')) return
    setEventToEditId(id)
    setEventManagerOpen(true)
  }
  const displaySchools = useMemo(() => data?.schools.filter((item) => item.projectId === project?.id)
    .map(({ id, name }) => ({ id, name })) ?? [], [data, project?.id])
  const displayUnits = useMemo(() => units.map(({ id, schoolId, name, schoolLevel }) =>
    ({ id, schoolId, name, schoolLevel })), [units])
  const selectHeaderUnit = useCallback((teachingUnitId: string | null, schoolId: string | null) => {
    if (schoolId !== null && !data.schools.some((item) => item.id === schoolId && item.projectId === project?.id)) return
    if (teachingUnitId !== null && !units.some((item) => item.id === teachingUnitId
      && (schoolId === null || item.schoolId === schoolId))) return
    setHeaderUnitSelection((current) => current.projectId === selection.projectId
      && current.timetableId === selection.timetableId && current.schoolId === schoolId
      && current.teachingUnitId === teachingUnitId
      ? current : { projectId: selection.projectId, timetableId: selection.timetableId, schoolId, teachingUnitId })
  }, [data.schools, project?.id, selection.projectId, selection.timetableId, units])
  const viewData: ProjectLifecycleViewData | null = useMemo(() => data ? { projects: data.projects,
    activeProjectId: selection.projectId, teachingUnits: data.teachingUnits,
    migrationWarnings: data.migrationWarnings } : null, [data, selection.projectId])
  const queueCreatedTerm = (result: FormalProjectTimetableV9Result) => {
    const projectId = result.selection.projectId
    if (!projectId || projectId !== result.document.activeProjectId
      || result.document.projects.find((item) => item.id === projectId)?.term !== null) return
    setPendingTerm({ projectId, raw: JSON.stringify(result.document), revision: result.receipt.revision,
      attemptId: result.receipt.attemptId })
  }
  const projectActions = actions ? lifecycleActions(actions, undefined, queueCreatedTerm) : null
  const clearFeedback = () => {
    subjectPort?.clearFeedback(); classPort?.clearFeedback(); academicPort?.clearFeedback(); setTableNotice('')
  }
  const closeLifecycle = () => { restoreModalFocus.current = true; setLifecycle(null) }
  const completeImport = () => {
    setLessonEditor(null)
    setLessonDragIntent(null)
    setOneOffEditor(null)
    setTableDialog(null)
    setPendingTerm(null)
    setResource(null)
  }
  const closeTimetable = () => { restoreModalFocus.current = true; setTableDialog(null) }
  useEffect(() => {
    if (lifecycle || tableDialog || !restoreModalFocus.current) return
    restoreModalFocus.current = false
    const original = modalTrigger.current
    const target = original?.isConnected ? original : document.querySelector<HTMLElement>(modalReturnSelector.current)
    if (target && !target.matches(':disabled')) target.focus()
    else document.querySelector<HTMLElement>('.brand-toggle')?.focus()
  }, [lifecycle, tableDialog])
  useEffect(() => {
    if (!pendingTerm || !host || host.revision < pendingTerm.revision || lifecycle || modalOpen || pending) return
    const valid = host.revision === pendingTerm.revision
      && host.receipt?.revision === pendingTerm.revision
      && (formal?.management.port.verifyProjectedReceipt
        ? host.receipt !== null : host.receipt?.raw === pendingTerm.raw)
      && host.receipt.attemptId === pendingTerm.attemptId
      && JSON.stringify(data) === pendingTerm.raw
      && selection.projectId === pendingTerm.projectId
      && data.projects.find((item) => item.id === pendingTerm.projectId)?.term === null
    setPendingTerm(null)
    if (!valid || !actions || !viewData) return
    modalReturnSelector.current = '.sidebar [aria-label="專案設定"]'
    modalTrigger.current = document.querySelector<HTMLElement>('.topbar-add > button')
    setLifecycle({ initialPage: 'term', data: viewData,
      actions: lifecycleActions(actions, closeLifecycle),
      deletionMessage: (id) => deletionMessage(viewData, actions, id) })
  }, [pendingTerm, data, host, selection.projectId, lifecycle, modalOpen, pending, actions, viewData,
    formal?.management.port.verifyProjectedReceipt])
  const openLifecycle = (initialPage: 'root' | 'blank' | 'schools', afterTeachingLeave = false) => {
    if (!actions || !controller || !viewData || modalOpen && !afterTeachingLeave || pending) return
    clearFeedback()
    modalReturnSelector.current = initialPage === 'blank' ? '.topbar-add > button'
      : initialPage === 'schools' ? '.sidebar [aria-label="管理學校與學制"]' : '.sidebar [aria-label="專案設定"]'
    modalTrigger.current = document.querySelector<HTMLElement>(modalReturnSelector.current)
    const snapshot = viewData
    setLifecycle({ initialPage, data: snapshot, actions: lifecycleActions(actions, closeLifecycle, queueCreatedTerm),
      deletionMessage: (id) => deletionMessage(snapshot, actions, id) })
  }
  const openTimetable = (mode: 'create' | 'edit') => {
    if (!actions || !project || !writable || modalOpen || (mode === 'edit' && !timetable)) return
    modalReturnSelector.current = mode === 'create' ? '.topbar-add > button' : '.timetable-control-row > button'
    modalTrigger.current = mode === 'create' ? document.querySelector<HTMLElement>('.topbar-add > button')
      : document.activeElement instanceof HTMLElement ? document.activeElement : null
    const impact = timetable ? actions.timetable.deletionImpact(project.id, timetable.id) : null
    setTableError('')
    setTableNotice('')
    setTableDialog({ mode, projectId: project.id, source: mode === 'edit' ? timetable : undefined, defaultDate: toDateKey(new Date()),
      actions: actions.timetable, impact: { lessons: impact?.recurringLessons ?? 0,
        overrides: impact?.changes ?? 0, oneOffLessons: impact?.oneOffLessons ?? 0, owned: impact?.owned } })
  }
  const writeTimetable = async (operation: () => Promise<unknown>, message: string) => {
    if (!writable || submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    setTableError('')
    setTableNotice('')
    try {
      await operation()
      setTableNotice(message)
      closeTimetable()
    } catch (cause) { setTableError(cause instanceof Error ? cause.message : '課表尚未確認儲存，草稿已保留。') }
    finally { submittingRef.current = false; setSubmitting(false) }
  }
  const submitTimetable = (details: TimetableDetails) => {
    if (!tableDialog) return
    if (!details.teacherName?.trim()) { setTableError('請填寫授課教師姓名。'); return }
    const draft = { name: details.name, teacherName: details.teacherName }
    void writeTimetable(() => tableDialog.mode === 'create'
      ? tableDialog.actions.create(tableDialog.projectId, draft)
      : tableDialog.actions.update(tableDialog.projectId, tableDialog.source!.id, draft), '已儲存課表資訊。')
  }
  const closeResource = () => {
    const current = resource
    const fromEditor = current?.source === 'lesson-editor' || current?.source === 'one-off-editor'
    lessonResourceCreated.current = null
    const trigger = current?.mode === 'subjects' ? subjectTrigger : classTrigger
    setResource(null)
    if (current?.source === 'add-choice') {
      setAddChoiceFocus(current.mode)
      setAddChoiceOpen(true)
    } else if (!fromEditor) trigger.current?.focus()
  }
  const canAddLesson = Boolean(source.kind === 'formal' && writable && project?.term && timetable
    && lessonPort?.open(null))
  const canAddOneOff = Boolean(source.kind === 'formal' && writable && project?.term && timetable
    && lessonPort?.openOneOff(null))
  const canManageSubjects = Boolean(source.kind === 'formal' && !pending && subjectPort?.writable)
  const canManageClasses = Boolean(source.kind === 'formal' && !pending && classPort?.writable)
  const canOpenAddChoice = canAddLesson || canAddOneOff || canManageSubjects || canManageClasses
  const openAddChoice = () => {
    if (!canOpenAddChoice || modalOpen || pending) return
    setAddChoiceFocus(null)
    setAddChoiceOpen(true)
  }
  const openResourceFromAddChoice = (mode: ResourceMode) => {
    const allowed = mode === 'subjects' ? canManageSubjects : canManageClasses
    if (!allowed || !addChoiceOpen || resource || pending) return
    clearFeedback()
    setAddChoiceOpen(false)
    setAddChoiceFocus(mode)
    setResource({ mode, source: 'add-choice' })
  }
  const openLesson = (lessonId: string | null, occurrenceDate: string | null = null,
    occurrenceOverrideId: string | null = null, dragIntent: LessonDragIntent | null = null) => {
    if (!lessonPort || !writable || pending) return
    const session = lessonPort.open(lessonId, occurrenceDate, occurrenceOverrideId)
    if (!session) return
    setAddChoiceOpen(false)
    setLessonDragIntent(dragIntent)
    setLessonEditor(session)
  }
  const openOneOff = (oneOffLessonId: string | null) => {
    if (!lessonPort || !writable || pending) return
    const session = lessonPort.openOneOff(oneOffLessonId)
    if (!session) return
    setAddChoiceOpen(false)
    setOneOffEditor(session)
  }

  return <div className={`app-shell ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''}`}>
    <Sidebar activePage={activePage} onNavigate={(page) => {
      if (teaching?.recordOpen) {
        teaching.requestNavigation(() => {
          if (page === 'dashboard' || page === 'timetable' || page === 'teaching') setActivePage(page)
          else if (page === 'subjects' || page === 'classes') setResource({ mode: page, source: 'workspace' })
          else if (page === 'events') { setEventToEditId(null); setEventManagerOpen(true) }
          else if (page === 'schools') openLifecycle('schools', true)
        })
        return
      }
      if (page === 'events' && !modalOpen) { setEventToEditId(null); setEventManagerOpen(true); return }
      if (modalOpen || pending) return
      if (page === 'subjects' || page === 'classes') {
        clearFeedback(); setResource({ mode: page, source: 'workspace' })
      }
      if (page === 'dashboard' || page === 'timetable' || page === 'teaching' && teaching) {
        clearFeedback(); setResource(null); setActivePage(page)
        if (page === 'dashboard') setHeaderUnitSelection({ projectId: selection.projectId,
          timetableId: selection.timetableId, schoolId: null, teachingUnitId: null })
      }
      if (page === 'settings') openLifecycle('root')
      if (page === 'schools') openLifecycle('schools')
    }} open={sidebarOpen} onOpen={() => setSidebarOpen(true)} onClose={() => setSidebarOpen(false)}
      collapsed={sidebarCollapsed} onCollapsedChange={setSidebarCollapsed} storageStatus={status} storageLabel={storageLabel}
      projects={data.projects} activeProjectId={selection.projectId} projectSelectionDisabled={modalOpen || pending}
      onProjectChange={(id) => { if (teaching?.recordOpen) { teaching.requestNavigation(() => onProjectChange(id)); return }; if (modalOpen || pending) return; clearFeedback(); onProjectChange(id) }}
      canManageResources={Boolean(project) && writable} resourceMode={resource?.mode ?? null}
      academicManagementEnabled={Boolean(project) && Boolean(academicPort)}
      subjectCount={subjectPort?.view?.configuredSubjects.length ?? 0} classCount={classPort?.classes.length ?? 0}
      subjectManagerButtonRef={subjectTrigger} classManagerButtonRef={classTrigger} teachingEnabled={!!teaching}
      accountExitBlocked={modalOpen || pending || firstUseDraft || Boolean(teaching?.busy && !teaching.recordOpen)}
      onAccountSignOut={() => {
        if (!account || modalOpen || pending) return
        if (teaching?.recordOpen) teaching.requestNavigation(() => { void account.signOut() })
        else if (!teaching?.busy) void account.signOut()
      }} />
    <main className={`main-area ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''}`}>
      <Topbar weekStart={weekStart} weekEndOffset={6}
        onWeekChange={(offset) => setWeekStart((current) => addDays(current, offset))}
        onToday={() => setWeekStart(startOfWeek(new Date(), 0))}
        onMenu={() => setSidebarOpen(true)} readOnly={!hostWritable}
        addActions={source.kind === 'preview' || activePage === 'dashboard' ? [] : [{ id: 'project', label: '新增專案', onSelect: () => openLifecycle('blank'), disabled: modalOpen || pending },
          { id: 'timetable', label: '新增空白課表', onSelect: () => openTimetable('create'),
            disabled: !project || modalOpen || pending, reason: !project ? '請先建立課表專案。' : undefined }]} />
      {viewData && (!project && projectActions
        ? <FirstUseView data={viewData} actions={projectActions} pending={pending} readOnly={!writable} protectDrafts
          onDraftChange={setFirstUseDraft} />
        : project ? <div className="content"><section className="page-heading">
          <div><h1>{activePage === 'dashboard' ? '總覽' : activePage === 'teaching' ? '教學進度' : '課表'}</h1></div><div className="page-heading-side">
            {timetables.length > 0 && <TimetableControls timetables={timetables} selected={timetable}
              canManage={hostWritable} selectionDisabled={modalOpen || pending} notice={tableNotice}
              onSelect={(id) => { if (teaching?.recordOpen) { teaching.requestNavigation(() => onTimetableChange(id)); return }; if (modalOpen || pending) return; clearFeedback(); onTimetableChange(id) }}
              onEdit={() => openTimetable('edit')} />}
            {activePage === 'timetable' && (headerPatterns.length > 0 || headerTermWeeks.length > 0)
              && <div className="week-pill">
                {headerPatterns.map((pattern) => <strong key={pattern}>{pattern} 週</strong>)}
                {headerTermWeeks.map((number) => <b key={number}>第 {number} 週</b>)}
              </div>}
          </div>
        </section>
        {activePage === 'teaching' && teaching?.workspace}
        {activePage === 'dashboard' && <section className="panel overview-panel">
          <div className="panel-heading"><div><h2>本週行事曆</h2><p>課程、會議與活動依實際日期和時間排列，包含週末與已取消課程。</p></div></div>
          <OverviewCalendar mode="resolved" weekStart={weekStart} readStatus={calendarReadStatus}
            projectId={project.id} timetableId={timetable?.id} dragUnits={units}
            onLessonDrop={source.kind === 'formal' && writable && timetable
              ? (intent) => openLesson(intent.lessonId, intent.sourceDate, null, intent) : undefined}
            days={displayDays} events={displayEvents}
            onActivityClick={openActivityBar}
            onLessonClick={source.kind === 'formal' && writable
              ? (id, date, overrideId) => openLesson(id, date, overrideId ?? null) : undefined}
            onOneOffClick={source.kind === 'formal' && writable ? (id) => openOneOff(id) : undefined} />
        </section>}
        {activePage === 'timetable' && <section className="panel timetable-panel">
          <div className="panel-heading"><div><h2>跨校週課表</h2><p>依各校學制的實際節次與輪週設定逐日整合。</p></div>
            {source.kind === 'formal' && project && <button className="primary-button" data-course-add
              onClick={openAddChoice} disabled={!canOpenAddChoice}><Plus size={16} />新增課程</button>}</div>
          <MultiSchoolSchedule key={timetable?.id ?? project.id} mode="resolved" weekDays={weekDays}
            projectId={project.id} timetableId={timetable?.id ?? ''}
            readStatus={calendarReadStatus} days={displayDays} events={displayEvents} schools={displaySchools}
            teachingShortcut={teaching?.shortcut}
            viewPreference={teaching?.scheduleView} onViewPreferenceChange={teaching?.onScheduleChange}
            onActivityClick={openActivityBar}
            teachingUnits={displayUnits} onHeaderTeachingUnitChange={selectHeaderUnit}
            dragUnits={units}
            onLessonClick={source.kind === 'formal' && writable
              ? (id, date, overrideId) => openLesson(id, date, overrideId ?? null)
              : teaching && !project.archivedAt ? (id, date, overrideId) => setPreviewLesson({ id, date, overrideId }) : undefined}
            onLessonDrop={source.kind === 'formal' && writable && timetable
              ? (intent) => openLesson(intent.lessonId, intent.sourceDate, null, intent) : undefined}
            onOneOffClick={source.kind === 'formal' && writable ? (id) => openOneOff(id) : undefined} />
        </section>}
        </div> : null)}
    </main>
    {previewLesson && teaching && <LessonEditor data={toFormalLessonEditorDataV9(data, selection, previewLesson.id)!}
      hideTeachingUnitNames
      lessonId={previewLesson.id} occurrenceDate={previewLesson.date} occurrenceOverrideId={previewLesson.overrideId}
      timetableId={selection.timetableId ?? undefined} storageStatus="conflict"
      teachingInfo={teaching.lessonInfo(previewLesson.id, previewLesson.date, () => { setPreviewLesson(null); setActivePage('teaching') })}
      onClose={() => setPreviewLesson(null)} onSaved={() => undefined} />}
    {eventManagerOpen && <FormalEventManagerV9 data={data} selection={selection}
      revision={host?.revision ?? 0} events={eventResult.value} port={eventPort}
      initialEventId={eventToEditId}
      onClose={() => setEventManagerOpen(false)} />}
    {lifecycle && academicPort && <ProjectLifecycleView {...lifecycle} pending={pending} readOnly={!writable} protectDrafts externalAcademicManagement
      jsonVersion={formal?.management.jsonVersion}
      onClose={closeLifecycle} renderAcademicSettings={(page) =>
        <FormalAcademicSettingsV9 port={academicPort} page={page} />}
      renderDataManagement={(onImported) => formal?.management.jsonTransfer
        ? <FormalV9DataManagement transfer={formal.management.jsonTransfer}
          version={formal.management.jsonVersion}
          disabled={!hostWritable || pending} onImported={() => { completeImport(); onImported() }} /> : null} />}
    {tableDialog?.mode === 'create' && <TimetableForm error={tableError} onSubmit={submitTimetable}
      submitting={pending} readOnly={!writable} protectDrafts onClose={closeTimetable} />}
    {tableDialog?.mode === 'edit' && tableDialog.source && <TimetableInfoDialog timetable={tableDialog.source}
      defaultDate={tableDialog.defaultDate} error={tableError} submitting={pending} readOnly={!writable}
      copyMode="settings" deleteMode="guarded" deleteImpact={tableDialog.impact} onEdit={submitTimetable}
      onCopy={(input) => { void writeTimetable(() => tableDialog.actions.copySettings(tableDialog.projectId,
        tableDialog.source!.id, input), '已複製並儲存課表設定。') }}
      onDelete={() => { void writeTimetable(() => tableDialog.actions.delete(tableDialog.projectId,
        tableDialog.source!.id), '已刪除並儲存課表。') }} onClose={closeTimetable} />}
    {addChoiceOpen && <AddChoiceDialog initialFocus={addChoiceFocus} canAddLesson={canAddLesson}
      addLessonReason="請先完成目前專案、教師課表與課程基本資料。" canAddOneOff={canAddOneOff}
      addOneOffReason="請先完成目前專案、教師課表與課程基本資料。"
      canManageSubjects={canManageSubjects} manageSubjectsReason="目前無法管理科目，請先確認課表與儲存狀態。"
      canManageClasses={canManageClasses} manageClassesReason="目前無法管理班級，請先確認專案、學制與儲存狀態。"
      onAddLesson={() => openLesson(null)} onAddOneOff={() => openOneOff(null)}
      onManage={openResourceFromAddChoice}
      onClose={() => { setAddChoiceOpen(false); setAddChoiceFocus(null) }} />}
    {lessonEditor && <LessonEditor key={`${lessonEditor.lessonId ?? 'new'}:${selection.projectId}:${selection.timetableId}`}
      hideTeachingUnitNames={Boolean(teaching)}
      data={lessonEditor.data} fixedLessonPort={lessonEditor.port} timetableId={selection.timetableId ?? undefined}
      lessonId={lessonEditor.lessonId} occurrenceDate={lessonEditor.occurrenceDate}
      occurrenceOverrideId={lessonEditor.occurrenceOverrideId}
      teachingInfo={lessonEditor.lessonId ? teaching?.lessonInfo(lessonEditor.lessonId, lessonEditor.occurrenceDate,
        () => { setLessonEditor(null); setActivePage('teaching') }) : undefined}
      dragIntent={lessonDragIntent}
      storageStatus={writable ? 'saved' : 'conflict'}
      onManageResource={(mode, context, onCreated) => {
        if (!subjectPort || !classPort || pending) return
        lessonResourceCreated.current = { mode, projectId: context.projectId,
          timetableId: selection.timetableId!, teachingUnitId: context.teachingUnitId, select: onCreated }
        if (mode === 'subjects') subjectPort.selectTeachingUnit(context.teachingUnitId)
        else classPort.selectTeachingUnit(context.teachingUnitId)
        setResource({ mode, source: 'lesson-editor' })
	      }} onClose={() => { if (!lessonPort?.pending && !resource) { setLessonEditor(null); setLessonDragIntent(null) } }}
	      onSaved={() => { setLessonEditor(null); setLessonDragIntent(null) }} />}
    {oneOffEditor && selection.projectId && selection.timetableId && <OneOffLessonEditor
      key={`${oneOffEditor.oneOffLessonId ?? 'new'}:${selection.projectId}:${selection.timetableId}`}
      data={oneOffEditor.data} projectId={selection.projectId} timetableId={selection.timetableId}
      oneOffLessonId={oneOffEditor.oneOffLessonId ?? undefined} persistencePort={oneOffEditor.port}
      onManageResource={(mode, context, onCreated) => {
        if (!subjectPort || !classPort || pending) return
        lessonResourceCreated.current = { mode, projectId: context.projectId,
          timetableId: selection.timetableId!, teachingUnitId: context.teachingUnitId, select: onCreated }
        if (mode === 'subjects') subjectPort.selectTeachingUnit(context.teachingUnitId)
        else classPort.selectTeachingUnit(context.teachingUnitId)
        setResource({ mode, source: 'one-off-editor' })
      }} onClose={() => { if (!lessonPort?.pending && !resource) setOneOffEditor(null) }}
      onSaved={() => setOneOffEditor(null)} />}
    {resource?.mode === 'subjects' && subjectPort && <CourseResourceManagerDialog mode="subjects" subjectPort={subjectPort}
      onCreated={(mode, id, scope) => {
        const pending = lessonResourceCreated.current
        if (pending && scope && pending.mode === mode && pending.projectId === scope.projectId
          && pending.timetableId === scope.timetableId && pending.teachingUnitId === scope.teachingUnitId) pending.select(id)
      }} onClose={closeResource} />}
    {resource?.mode === 'classes' && classPort && <CourseResourceManagerDialog mode="classes" classPort={classPort}
      onCreated={(mode, id, scope) => {
        const pending = lessonResourceCreated.current
        if (pending && scope && pending.mode === mode && pending.projectId === scope.projectId
          && pending.timetableId === scope.timetableId && pending.teachingUnitId === scope.teachingUnitId) pending.select(id)
      }} onClose={closeResource} />}
    {teaching?.overlays}
  </div>
}
