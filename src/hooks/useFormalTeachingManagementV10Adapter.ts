import { useMemo, useRef, useState } from 'react'
import { classDisplayName } from '../lib/classes'
import { createFormalTeachingManagementV10Controller, type FormalTeachingHostV10,
  type TeachingEditorV10, type TeachingSelectionV10 } from '../formalTeachingManagementV10'
import { hasTeachingScope, sameTeachingScope } from '../data/teachingRelationsV10'
import type { SessionContentV10, TeachingScopeV10 } from '../data/teachingMutationsV10'
import type { TeachingSessionLessonRefV10 } from '../types/v10'

export type TeachingViewV10 = 'class' | 'timeline'
export type TeachingFiltersV10 = { classId: string | null; subjectId: string | null }
type Preferences = TeachingFiltersV10 & { view: TeachingViewV10; notice?: string | null }
type EditorState = { baseline: TeachingEditorV10; draft: TeachingEditorV10 }
const empty: Preferences = { classId: null, subjectId: null, view: 'class' }

export function teachingWriteErrorMessageV10(error: unknown): string {
  const code = error instanceof Error ? ('code' in error ? String(error.code) : error.message) : ''
  if (['stale-document', 'stale-snapshot', 'selection-changed', 'invalid-lesson-candidate'].includes(code)) {
    return '課堂來源、資料或選取範圍已變更。草稿已保留，請重新檢視後再操作。'
  }
  if (code === 'archived-project') return '封存專案為唯讀，請先重新啟用後再修改。'
  if (code === 'confirmation-required' || code === 'delete-authorization-required') return '請完成這筆操作所需的明確確認。'
  if (code === 'referenced-session') return '這筆紀錄仍有引用，無法永久刪除。'
  if (code === 'lesson-selection-required') return '請明確選擇要關聯的課堂。'
  return '這次操作未獲完整寫入驗證，未回報成功。草稿已保留，請檢查儲存狀態。'
}

/** No storage or layout ownership. One native V10 Host supplies all reads and writes. */
export function useFormalTeachingManagementV10Adapter(host: FormalTeachingHostV10,
  selection: TeachingSelectionV10, createId: () => string = defaultId, now: () => string = defaultNow) {
  const hostRef = useRef(host)
  hostRef.current = host
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const busyRef = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preferences, setPreferences] = useState<Record<string, Preferences>>({})
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [discardRequested, setDiscardRequested] = useState(false)
  const liveHost = useMemo<FormalTeachingHostV10>(() => ({
    get data() { return hostRef.current.data }, get revision() { return hostRef.current.revision },
    get status() { return hostRef.current.status }, get writable() { return hostRef.current.writable },
    get pending() { return hostRef.current.pending },
    mutateTeaching: (command) => hostRef.current.mutateTeaching(command),
    deleteTeachingSession: (authorization) => hostRef.current.deleteTeachingSession(authorization),
    verifyTeachingReceipt: (receipt, expected) => hostRef.current.verifyTeachingReceipt(receipt, expected),
  }), [])
  const controller = useMemo(() => createFormalTeachingManagementV10Controller(liveHost,
    () => selectionRef.current, createId, now), [liveHost, createId, now])
  const key = JSON.stringify([selection.projectId, selection.timetableId])
  const remembered = preferences[key] ?? empty
  const document = host.data
  const classes = document?.classes.filter((item) => item.projectId === selection.projectId) ?? []
  const subjects = document?.subjects.filter((item) => item.projectId === selection.projectId
    && item.timetableId === selection.timetableId) ?? []
  const classId = classes.some((item) => item.id === remembered.classId) ? remembered.classId : null
  const schoolClass = classes.find((item) => item.id === classId)
  const subjectId = subjects.some((item) => item.id === remembered.subjectId
    && (!schoolClass || document?.teachingUnitSubjects.some((relation) => relation.projectId === selection.projectId
      && relation.teachingUnitId === schoolClass.teachingUnitId && relation.subjectId === item.id))) ? remembered.subjectId : null
  const filters = { classId, subjectId }
  const filterNotice = remembered.classId !== classId || remembered.subjectId !== subjectId
    ? '原篩選對象已失效，已清除失效的篩選條件。' : null
  // Reconcile invalid filters during render, so a later ID reappearance cannot restore them silently.
  if (filterNotice) setPreferences((current) => ({ ...current, [key]: { ...remembered, ...filters, notice: filterNotice } }))

  const scopes: TeachingScopeV10[] = document ? classes.flatMap((row) => subjects.map((subject) => ({
    projectId: selection.projectId!, timetableId: selection.timetableId!, teachingUnitId: row.teachingUnitId,
    classId: row.id, subjectId: subject.id,
  })).filter((scope) => (!classId || scope.classId === classId) && (!subjectId || scope.subjectId === subjectId)
    && hasTeachingScope(document, scope))) : []
  const records = document ? scopes.flatMap((scope) => controller.readHistory(scope))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) : []
  const progress = scopes.map((scope) => ({ scope, ...controller.readProgress(scope) }))
  const timeline = [...new Set(records.map((row) => row.date))].map((date) => ({ date,
    records: records.filter((row) => row.date === date) }))
  const dirty = !!editor && JSON.stringify([editor.baseline.content, editor.baseline.lesson])
    !== JSON.stringify([editor.draft.content, editor.draft.lesson])
  const writable = host.status === 'active' && host.writable && !host.pending && !pending
    && !!selection.projectId && !!selection.timetableId
    && !document?.projects.find((item) => item.id === selection.projectId)?.archivedAt
  const run = async <T,>(operation: () => Promise<T>) => {
    if (busyRef.current || hostRef.current.pending) throw new Error('duplicate-submit')
    busyRef.current = true
    setPending(true); setError(null)
    try { return await operation() }
    catch (cause) { setError(teachingWriteErrorMessageV10(cause)); throw cause }
    finally { busyRef.current = false; setPending(false) }
  }
  const open = (draft: TeachingEditorV10) => {
    if (busyRef.current || hostRef.current.pending) throw new Error('duplicate-submit')
    if (editor && dirty) throw new Error('unsaved-editor')
    setEditor({ baseline: structuredClone(draft), draft }); setError(null); setDiscardRequested(false)
  }
  const actions = {
    ...controller,
    saveEditor: (draft: TeachingEditorV10, content: SessionContentV10, lesson?: TeachingSessionLessonRefV10 | null) =>
      run(() => controller.saveEditor(draft, content, lesson)),
    confirmChange: (...args: Parameters<typeof controller.confirmChange>) => run(() => controller.confirmChange(...args)),
    confirmRelink: (...args: Parameters<typeof controller.confirmRelink>) => run(() => controller.confirmRelink(...args)),
    confirmDelete: (...args: Parameters<typeof controller.confirmDelete>) => run(() => controller.confirmDelete(...args)),
  }
  return {
    actions, writable, pending: pending || host.pending, error, filters, view: remembered.view,
    filterNotice: filterNotice ?? remembered.notice ?? null,
    dismissFilterNotice: () => setPreferences((current) => ({ ...current, [key]: { ...(current[key] ?? empty), notice: null } })),
    classes: classes.map((item) => ({ id: item.id, name: classDisplayName(item) })),
    subjects: subjects.map((item) => ({ id: item.id, name: item.name })),
    scopes, progress, records, timeline,
    setView: (view: TeachingViewV10) => setPreferences((current) => ({ ...current, [key]: { ...(current[key] ?? empty), view } })),
    setFilters: (next: TeachingFiltersV10) => setPreferences((current) => ({ ...current, [key]: { ...(current[key] ?? empty), ...next } })),
    editor: editor?.draft ?? null, dirty, discardRequested,
    editorStale: !!editor && (editor.draft.scope.projectId !== selection.projectId
      || editor.draft.scope.timetableId !== selection.timetableId || editor.draft.snapshot.revision !== host.revision
      || editor.draft.snapshot.documentRaw !== JSON.stringify(document)),
    openCreate: (scope: TeachingScopeV10, date: string, lesson: TeachingSessionLessonRefV10 | null = null) =>
      open(controller.openCreate(scope, date, lesson)),
    openEdit: (scope: TeachingScopeV10, id: string) => open(controller.openEdit(scope, id)),
    changeContent: (content: SessionContentV10) => {
      if (!busyRef.current) setEditor((current) => current && ({ ...current,
        draft: { ...current.draft, content: structuredClone(content) } }))
    },
    selectLesson: (lesson: TeachingSessionLessonRefV10) => {
      if (!busyRef.current) setEditor((current) => current && ({ ...current,
        draft: { ...current.draft, lesson: structuredClone(lesson) } }))
    },
    requestClose: () => {
      if (busyRef.current) return false
      if (dirty) { setDiscardRequested(true); return false }
      setEditor(null); return true
    },
    confirmDiscard: (acknowledged: boolean) => {
      if (busyRef.current) return false
      setDiscardRequested(false)
      if (acknowledged !== true) return false
      setEditor(null); return true
    },
    save: async () => {
      if (!editor) throw new Error('editor-required')
      const result = await actions.saveEditor(editor.draft, editor.draft.content, editor.draft.lesson)
      if (!result.selectionCurrent) return result
      if (editor.draft.mode === 'edit') setEditor(null)
      else {
        const next: TeachingEditorV10 = { ...editor.draft, id: createId(),
          snapshot: { revision: result.receipt.revision, documentRaw: JSON.stringify(result.document) }, lesson: null,
          content: { date: editor.draft.content.date, chapter: '', unit: '', content: '', note: '' } }
        setEditor({ baseline: structuredClone(next), draft: next })
      }
      return result
    },
    matchesScope: (scope: TeachingScopeV10) => scopes.some((current) => sameTeachingScope(current, scope)),
  }
}
const defaultId = () => crypto.randomUUID()
const defaultNow = () => new Date().toISOString()

export type FormalTeachingManagementV10Adapter = ReturnType<typeof useFormalTeachingManagementV10Adapter>
