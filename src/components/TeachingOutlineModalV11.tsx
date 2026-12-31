import { outlineSubjectIdV13, outlineDisplaySubjectIdV13 } from '../data/subjectBindingsV13'
import { inspectPlanSubjectChangeV12 } from '../data/planSubjectChangePreflightV12'
import { enabledTeachingSubjectsV11, selectTeachingClassPairsV11 } from '../data/teachingClassRelationsV11'
import { inspectOutlineDeletionV11 as inspectSubjectChangeV12 } from '../data/outlineDeletionV11'
import { inspectOutlineDeletionV11, type OutlineDeletionAuthorizationV11 } from '../data/outlineDeletionV11'
import { V11_ACTIVATION_KEY } from '../data/storageV11'
import { sameTeachingScopeV11 } from '../data/outlineAssignmentsV11'
import { useAccountSpaceExitGuard } from '../auth/AccountSpaceExitContext'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronDown, ChevronRight } from 'lucide-react'
import { Modal } from './Modal'
import type { OutlineChapterV11, OutlineUnitV11, TeachingScopeV11 } from '../types/v11'
import type { V11HostSnapshot } from '../data/teachingHostV11'
import type { V11Receipt } from '../data/storageV11'
import { previewOutlineAssignmentV11 } from '../data/teachingDomainV11'
import { teachingErrorV11, teachingOutlineNameV11, teachingScopeV11, teachingTodayV11, type TeachingOperationV11 } from '../teachingUIV11'
import { fingerprintV7Raw } from '../data/activationV8'
import { readTeachingDraftV11, teachingDraftKeyV11 } from '../data/teachingLocalV11'
import { groupPendingChaptersV11, parseOutlinePlanningPayloadV11, type OutlinePlanningPayloadV11 } from '../data/outlinePlanningV11'
import { distributeOutlineLessonsV11, planLessonDistributionV11, recalculateOutlineLessonsV11, displayPlannedLessonSumV11 } from '../data/outlineLessonPlanningV11'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'

interface Props {
  readOnly?: boolean
  snapshot: V11HostSnapshot; scope: TeachingScopeV11
  write: (base: V11HostSnapshot, operation: TeachingOperationV11) => Promise<V11Receipt>
  store: TeachingStoreV11
  onClose: () => void
  onSaved?: () => void
  onDeleted?: () => void
}
const newNode = (order: number): OutlineUnitV11 => ({ id: crypto.randomUUID(), name: '', note: '', order })
const ordered = <T extends OutlineUnitV11>(nodes: T[]) => nodes.map((node, order) => ({ ...node, order }))
export function TeachingOutlineModalV11({ snapshot: initialSnapshot, scope, write, onClose, onSaved, onDeleted, store, readOnly = false }: Props) {
  const [snapshot, setSnapshot] = useState(initialSnapshot)
  const { data } = snapshot
  const outlines = data.courseOutlines.filter((o) => o.projectId === scope.projectId
    && o.timetableId === scope.timetableId)
  const subjects = enabledTeachingSubjectsV11(data, scope.projectId, scope.timetableId)
  const relations = selectTeachingClassPairsV11(data, scope)
  const [subjectId, setSubjectId] = useState(scope.subjectId)
  const baselineSubject = useRef(scope.subjectId)
  const eligible = relations.filter((p) => p.scope.subjectId === subjectId)
  const [selected, setSelected] = useState<string | null>(null)
  const [chapters, setChapters] = useState<OutlineChapterV11[]>([])
  const chaptersRef = useRef(chapters)
  chaptersRef.current = chapters
  const automaticTotals = useRef(new Set<string>())
  const [totalInput, setTotalInput] = useState<{ id: string; value: string } | null>(null)
  const totalInputRef = useRef(totalInput)
  const [allocation, setAllocation] = useState<{
    original: string; candidate: OutlineChapterV11; total: number | undefined
    overwrite: boolean; after: () => void
  } | null>(null)
  const allocationRef = useRef(allocation)
  const [extraIds, setExtraIds] = useState<string[]>([])
  const [allocationError, setAllocationError] = useState('')
  const [name, setName] = useState('')
  const baselineName = useRef('')
  const baseline = useRef('[]')
  const [collapsedUnits, setCollapsedUnits] = useState<Set<string>>(() => new Set())
  const [chapterId, setChapterId] = useState<string | null>(null)
  const [sectionId, setSectionId] = useState<string | null>(null)
  const [panel, setPanel] = useState<'list' | 'plan' | 'unit' | 'section'>('list')
  const [creating, setCreating] = useState(false)
  const [batchMode, setBatchMode] = useState<'units' | 'sections' | 'pending' | null>(null)
  const [batch, setBatch] = useState('')
  const [pending, setPending] = useState<OutlineUnitV11[]>([])
  const [pendingIds, setPendingIds] = useState<string[]>([])
  const [groupName, setGroupName] = useState('')
  const [restorable, setRestorable] = useState<{ payload: OutlinePlanningPayloadV11 | null; stale: boolean } | null>(null)
  const [draftLoaded, setDraftLoaded] = useState(false)
  const draftRaw = useRef<string | null>(null)
  const draftId = JSON.stringify(['outline-planning', scope.classId, scope.subjectId])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [leaving, setLeaving] = useState<(() => void) | null>(null)
  const [deletePrompt, setDeletePrompt] = useState<{ impact: ReturnType<typeof inspectOutlineDeletionV11>; authorization: OutlineDeletionAuthorizationV11 } | null>(null)
  const cancelDelete = useRef<HTMLButtonElement>(null)
  const outlineList = useRef<HTMLElement>(null)
  useEffect(() => { if (deletePrompt) queueMicrotask(() => cancelDelete.current?.focus()) }, [deletePrompt])
  const [subjectConfirmation, setSubjectConfirmation] = useState<{ date: string; impact: ReturnType<typeof inspectPlanSubjectChangeV12>; operation: TeachingOperationV11 } | null>(null)
  const [confirmation, setConfirmation] = useState<{ text: string; operation: TeachingOperationV11 } | null>(null)
  const [classIds, setClassIds] = useState(relations.some((p) => p.scope.classId === scope.classId && p.scope.subjectId === scope.subjectId) ? [scope.classId] : [])
  const unit = data.teachingUnits.find((u) => u.id === scope.teachingUnitId)!
  const [effectiveStart, setEffectiveStart] = useState(unit.startDate)
  const drag = useRef<{ kind: 'chapter' | 'unit'; id: string } | null>(null)
  const outline = outlines.find((o) => o.id === selected)
  const chapter = chapters.find((c) => c.id === chapterId)
  const section = chapter?.units.find((u) => u.id === sectionId)
  const dirty = subjectId !== baselineSubject.current || name !== baselineName.current || JSON.stringify(chapters) !== baseline.current || !!batch.trim() || pending.length > 0 || totalInput !== null
  const deletionReferences = deletePrompt ? ([
    ['班級配置（含歷史）', deletePrompt.impact.assignments.length],
    ['教學紀錄', deletePrompt.impact.sessions.length],
    ['進度紀錄', deletePrompt.impact.states.length],
    ['授課時間紀錄', deletePrompt.impact.groups.length],
    ['資料復原紀錄', deletePrompt.impact.warnings.length],
  ] satisfies [string, number][]).filter(([, count]) => count > 0) : []
  const writable = !readOnly && !data.projects.find((p) => p.id === scope.projectId)?.archivedAt
  useEffect(() => {
    let alive = true
    void fingerprintV7Raw(initialSnapshot.expected.raw).then((digest) => {
      if (!alive) return
      const found = readTeachingDraftV11(store, { ...scope, draftId, data: initialSnapshot.data,
        currentRevision: initialSnapshot.expected.revision, currentDigest: digest, lessonSourceDigest: null })
      draftRaw.current = found.raw
      const payload = parseOutlinePlanningPayloadV11(found.draft?.payload)
      const validOwner = payload?.selected === null || initialSnapshot.data.courseOutlines.some((o) => o.id === payload?.selected
        && o.projectId === scope.projectId && o.timetableId === scope.timetableId && outlineSubjectIdV13(initialSnapshot.data, o) === scope.subjectId)
      if (found.raw) setRestorable({ payload, stale: found.status !== 'ready' || !validOwner })
      setDraftLoaded(true)
    }).catch((e) => { if (alive) setError(teachingErrorV11(e)) })
    return () => { alive = false }
  }, [initialSnapshot, scope, store, draftId])
  const guard = (action: () => void) => { if (busyRef.current || deletePrompt || subjectConfirmation || allocationRef.current || totalInputRef.current) return; if (dirty) setLeaving(() => action); else action() }
  useAccountSpaceExitGuard(true, () => guard(onClose), 100)
  const choose = (id: string | null) => guard(() => {
    const next = data.outlineRevisions.find((r) => r.id === outlines.find((o) => o.id === id)?.currentRevisionId)?.chapters ?? []
    automaticTotals.current.clear()
    setSelected(id); setChapters(structuredClone(next)); baseline.current = JSON.stringify(next)
    const nextName = outlines.find((o) => o.id === id)?.name ?? ''
    setName(nextName); baselineName.current = nextName
    const chosen = outlines.find((o) => o.id === id)
    const nextSubject = chosen ? outlineSubjectIdV13(data, chosen) ?? '' : scope.subjectId
    setSubjectId(nextSubject); baselineSubject.current = nextSubject
    setClassIds(relations.some((p) => p.scope.classId === scope.classId && p.scope.subjectId === nextSubject) ? [scope.classId] : [])
    setCreating(id === null); setChapterId(null); setSectionId(null); setPanel('plan'); setBatchMode(null)
    setBatch(''); setPending([]); setPendingIds([]); setError(''); setNotice('')
  })
  const navigate = (next: 'list' | 'plan' | 'unit' | 'section') => {
    if (allocationRef.current || totalInputRef.current) return
    if (batch.trim()) { setError('請先加入或清除目前輸入的批次名稱。'); return }
    setBatchMode(null); setPanel(next); setError('')
  }
  const openBatch = (next: 'units' | 'sections' | 'pending') => {
    if (batch.trim() && batchMode !== null) { setError('請先加入或清除目前輸入的批次名稱。'); return }
    setBatchMode(batchMode === next ? null : next); setError('')
  }
  const addUnit = () => {
    const next = { ...newNode(chapters.length), units: [] }
    setChapters([...chapters, next]); setChapterId(next.id); setSectionId(null); setBatchMode(null); setPanel('unit')
  }
  const replaceChapter = (next: OutlineChapterV11) => {
    const updated = chaptersRef.current.map((node) => node.id === next.id ? next : node)
    chaptersRef.current = updated; setChapters(updated)
  }
  const resetTotalInput = () => { totalInputRef.current = null; setTotalInput(null) }
  const cancelAllocation = () => {
    allocationRef.current = null; setAllocation(null); setExtraIds([]); setAllocationError(''); resetTotalInput()
  }
  const requestAllocation = (original: OutlineChapterV11, candidate: OutlineChapterV11,
    total: number | undefined, after: () => void = () => {}) => {
    if (allocationRef.current) return
    try {
      const plan = planLessonDistributionV11(total, candidate.units.length)
      const overwrite = !automaticTotals.current.has(original.id)
        && original.units.some((node) => node.plannedLessons !== undefined)
      if (plan.remainder || overwrite) {
        const next = { original: JSON.stringify(original), candidate, total, overwrite, after }
        allocationRef.current = next; setAllocation(next); setExtraIds([]); setAllocationError('')
      } else {
        replaceChapter(distributeOutlineLessonsV11(candidate, total))
        automaticTotals.current.add(original.id); resetTotalInput(); setError(''); after()
      }
    } catch (e) { resetTotalInput(); setError(teachingErrorV11(e)) }
  }
  const confirmAllocation = () => {
    const pending = allocationRef.current
    if (!pending) return
    try {
      if (JSON.stringify(chaptersRef.current.find((node) => node.id === pending.candidate.id)) !== pending.original) {
        throw new Error('單元內容已變更，請取消後重新分配；原配置已保留。')
      }
      const next = distributeOutlineLessonsV11(pending.candidate, pending.total, extraIds)
      replaceChapter(next); automaticTotals.current.add(next.id)
      cancelAllocation(); setError(''); pending.after()
    } catch (e) { setAllocationError(teachingErrorV11(e)) }
  }
  const commitTotalInput = () => {
    const input = totalInputRef.current
    if (!input || allocationRef.current) return
    const current = chaptersRef.current.find((node) => node.id === input.id)
    if (current) requestAllocation(current, current, input.value === '' ? undefined : Number(input.value))
  }
  const editChapter = (patch: Partial<OutlineChapterV11>) => {
    const current = chaptersRef.current.find((node) => node.id === chapterId)
    if (current && !allocationRef.current) replaceChapter({ ...current, ...patch })
  }
  const changeSections = (units: OutlineUnitV11[], after: () => void = () => {}) => {
    const current = chaptersRef.current.find((node) => node.id === chapterId)
    if (!current || allocationRef.current) return
    // A total entered before chapters exist remains the source while building them.
    if (units.length > current.units.length && (automaticTotals.current.has(current.id)
      || !current.units.length && current.plannedLessons !== undefined)) {
      requestAllocation(current, { ...current, units }, current.plannedLessons, after)
    } else {
      try {
        replaceChapter(recalculateOutlineLessonsV11(current, units)); automaticTotals.current.delete(current.id)
        setError(''); after()
      }
      catch (e) { setError(teachingErrorV11(e)) }
    }
  }
  const addSection = () => {
    if (!chapter) return
    const next = newNode(chapter.units.length)
    changeSections([...chapter.units, next], () => { setSectionId(next.id); setBatchMode(null); setPanel('section') })
  }
  const editUnit = (id: string, patch: Partial<OutlineUnitV11>) => {
    if (!chapter || allocationRef.current) return
    const units = chapter.units.map((node) => node.id === id ? { ...node, ...patch } : node)
    if ('plannedLessons' in patch) {
      try {
        replaceChapter(recalculateOutlineLessonsV11(chapter, units))
        automaticTotals.current.delete(chapter.id); setError('')
      } catch (e) { setError(teachingErrorV11(e)) }
    } else editChapter({ units })
  }
  const move = (kind: 'chapter' | 'unit', id: string, target: number) => {
    if (kind === 'chapter') {
      const next = [...chapters], index = next.findIndex((c) => c.id === id)
      if (target < 0 || target >= next.length || index < 0) return
      next.splice(target, 0, next.splice(index, 1)[0]); setChapters(ordered(next))
    } else if (chapter) {
      const next = [...chapter.units], index = next.findIndex((u) => u.id === id)
      if (target < 0 || target >= next.length || index < 0) return
      next.splice(target, 0, next.splice(index, 1)[0]); editChapter({ units: ordered(next) })
    }
  }
  const sortButtons = (kind: 'chapter' | 'unit', node: OutlineUnitV11, count: number) => <span className="teaching-sort">
    <button type="button" aria-label={`上移 ${node.name || '未命名'}`} disabled={!writable || node.order === 0} onClick={() => move(kind, node.id, node.order - 1)}>↑</button>
    <button type="button" aria-label={`下移 ${node.name || '未命名'}`} disabled={!writable || node.order === count - 1} onClick={() => move(kind, node.id, node.order + 1)}>↓</button>
  </span>
  const save = () => {
    if (deletePrompt || allocationRef.current || totalInputRef.current) return
    const chapters = chaptersRef.current
    if (!(data.schemaVersion === 13 && outline && outlineSubjectIdV13(data, outline) === null && subjectId === '') && !subjects.some((s) => s.id === subjectId)) { setError('請選擇目前教師已勾選啟用的科目。'); return }
    if (outline && subjectId !== outlineSubjectIdV13(data, outline) && data.schemaVersion !== 13 && (data.schemaVersion !== 12 || !inspectSubjectChangeV12(data, outline.id).canDelete)) { setError('此計畫已有班級配置、歷史或修復引用，不能直接更換科目；原關聯與歷史均保留。'); return }
    const at = new Date().toISOString()
    if ((creating || outline?.name !== undefined || name !== '') && !name.trim()) { setError('請填寫課程計畫名稱。'); return }
    if (chapters.some((c) => !c.name.trim() || c.units.some((u) => !u.name.trim()))) { setError('單元與章節名稱不可空白。'); return }
    if (batch.trim()) { setError('請先加入批次貼上的內容，再儲存。'); return }
    if (pending.length) { setError('請先將所有待整理章節歸入單元，再儲存計畫。'); return }
    const today = teachingTodayV11()
    const selectedDate = today < unit.startDate ? unit.startDate : today > unit.endDate ? unit.endDate : today
    const contentChanged = JSON.stringify(chapters) !== baseline.current
    const input = outline && contentChanged ? { outlineId: outline.id, revisionId: crypto.randomUUID(), expectedRevisionId: outline.currentRevisionId,
      chapters, at, confirmed: true as const } : null
    if (outline && !contentChanged && name === baselineName.current && subjectId === (outlineSubjectIdV13(data, outline) ?? '')) { setNotice('沒有未儲存的計畫變更。'); return }
    const relinkInput = outline && data.schemaVersion === 13 && subjectId !== (outlineSubjectIdV13(data, outline) ?? '')
      ? { projectId: scope.projectId, timetableId: scope.timetableId, outlineId: outline.id, targetSubjectId: subjectId, date: selectedDate } : null
    const impact = relinkInput ? inspectPlanSubjectChangeV12(data, relinkInput) : null
    const relink = relinkInput && impact ? { ...relinkInput, at, bindingId: crypto.randomUUID(),
      assignmentIds: Object.fromEntries(impact.changes.map((c) => [c.assignmentId, crypto.randomUUID()])), expectedRaw: snapshot.expected.raw, confirmed: true as const } : undefined
    const operation: TeachingOperationV11 = outline
        ? (host, base) => host.saveLinkedOutline(base, { outlineId: outline.id, name: name.trim() ? name : undefined, subjectId: subjectId || undefined, relink,
          expectedRaw: JSON.stringify(outline), confirmed: true, revision: input ?? undefined })
        : (host, base) => host.createScopedOutline(base,
          { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), projectId: scope.projectId, timetableId: scope.timetableId, subjectId, name, chapters, at },
          eligible.filter((p) => classIds.includes(p.scope.classId)).map((p) => {
            const target = p.scope, targetUnit = data.teachingUnits.find((u) => u.id === target.teachingUnitId)!
            const start = data.classOutlineAssignments.some((a) => sameTeachingScopeV11(a, target))
              ? (selectedDate < targetUnit.startDate ? targetUnit.startDate : selectedDate > targetUnit.endDate ? targetUnit.endDate : selectedDate) : targetUnit.startDate
            return { id: crypto.randomUUID(), scope: target, effectiveStart: start, at,
              expectedAffectedIds: previewOutlineAssignmentV11(data, target, start).affected.map((a) => a.id), confirmed: true as const }
          }))
    if (impact && (impact.assignmentIds.length || impact.preservedSessionIds.length || impact.preservedStateIds.length || impact.preservedTimeGroupIds.length)) {
      setSubjectConfirmation({ date: selectedDate, impact, operation }); return
    }
    void commit(operation)
  }
  const assign = () => {
    if (allocationRef.current || totalInputRef.current) return
    if (!outline || !classIds.length || classIds.some((id) => !eligible.some((p) => p.scope.classId === id))) { setError('請重新選擇此科目的有效任課班級。'); return }
    const inputs = classIds.map((classId) => {
      const targetScope = teachingScopeV11(data, scope.projectId, scope.timetableId, classId, subjectId)!
      const impact = previewOutlineAssignmentV11(data, targetScope, effectiveStart)
      return { id: crypto.randomUUID(), scope: targetScope, outlineId: outline.id,
        revisionId: outline.currentRevisionId, effectiveStart, at: new Date().toISOString(),
        expectedAffectedIds: impact.affected.map((a) => a.id), confirmed: true as const }
    })
    const history = inputs.flatMap((input) => previewOutlineAssignmentV11(data, input.scope, effectiveStart).sessions)
    setConfirmation({ text: `自 ${effectiveStart} 起將此計畫套用至 ${classIds.map((id) => data.classes.find((c) => c.id === id)?.name).join('、')}。保留原計畫配置及 ${history.length} 筆歷史紀錄；既有狀態不複製到新配置。`,
      operation: (host, base) => host.assignTeachingOutlines(base, inputs) })
  }
  const commit = async (operation: TeachingOperationV11) => {
    if (busyRef.current) return
    busyRef.current = true; setBusy(true); setError('')
    try {
      await write(snapshot, operation)
      // The existing write boundary verifies the Host receipt and refreshes the workspace.
      // Legacy planning drafts remain until the teacher explicitly discards them.
      onSaved?.(); onClose()
    } catch (e) { setError(teachingErrorV11(e)); setConfirmation(null); setSubjectConfirmation(null) }
    finally { busyRef.current = false; setBusy(false) }
  }
  const requestDelete = () => {
    if (deletePrompt || !outline || !writable || busyRef.current || allocationRef.current || totalInputRef.current) return
    const impact = inspectOutlineDeletionV11(data, outline.id)
    setError('')
    setDeletePrompt({ impact, authorization: { outlineId: outline.id, projectId: outline.projectId,
      timetableId: outline.timetableId, subjectId: outline.subjectId, expectedOutlineRaw: JSON.stringify(outline),
      expectedRevisionsRaw: JSON.stringify(impact.revisions), confirmed: true } })
  }
  const confirmDelete = async () => {
    if (!deletePrompt?.impact.canDelete || busyRef.current || !writable) return
    busyRef.current = true; setBusy(true); setError('')
    try {
      const receipt = await write(snapshot, (host, base) => host.deleteOutline(base, deletePrompt.authorization))
      setSnapshot({ data: JSON.parse(receipt.raw), expected: { raw: receipt.raw,
        metadataRaw: store.getItem(V11_ACTIVATION_KEY)!, revision: receipt.revision } })
      setSelected(null); setCreating(false); setChapters([]); chaptersRef.current = []; baseline.current = '[]'
      setName(''); baselineName.current = ''; setPending([]); setBatch(''); setBatchMode(null)
      setChapterId(null); setSectionId(null); setPanel('list'); automaticTotals.current.clear()
      setDeletePrompt(null); setNotice('已刪除此課程計畫。'); onDeleted?.()
      queueMicrotask(() => outlineList.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus())
    } catch (e) { setError(teachingErrorV11(e)) }
    finally { busyRef.current = false; setBusy(false) }
  }
  const fields = (node: OutlineUnitV11, update: (patch: Partial<OutlineUnitV11>) => void, kind: string) => <div className="outline-field-grid">
    <label className="outline-field-wide">{kind}名稱<input value={node.name} onChange={(e) => update({ name: e.target.value })} /></label>
    <label>{kind}預計授課節數<input type="number" min="0" step="any" value={kind === '單元' && totalInput?.id === node.id ? totalInput.value : node.plannedLessons ?? ''}
      onChange={(e) => {
        if (kind === '單元') {
          const input = { id: node.id, value: e.target.value }; totalInputRef.current = input; setTotalInput(input)
        } else update({ plannedLessons: e.target.value ? Number(e.target.value) : undefined })
      }} onBlur={() => { if (kind === '單元') commitTotalInput() }}
      onKeyDown={(e) => { if (kind === '單元' && e.key === 'Enter') { e.preventDefault(); commitTotalInput() } }} /></label>
    <label className="outline-field-wide">{kind}備註<textarea value={node.note} onChange={(e) => update({ note: e.target.value })} /></label>
  </div>
  const names = batch.split(/\r?\n/).map((name) => name.trim()).filter(Boolean)
  const batchInput = (label: string) => <label className="outline-batch-input">{label}<textarea value={batch} onChange={(e) => setBatch(e.target.value)} placeholder="每行一個名稱" /></label>
  const outlineSummary = (id: string) => data.outlineRevisions.find((r) => r.id === outlines.find((o) => o.id === id)?.currentRevisionId)?.chapters.map((c) => c.name).join('、') || '空白課程計畫'
  const tree = () => <div className="outline-tree" aria-label="單元與章節">{chapters.map((c) => <div className="outline-tree-unit" key={c.id}>
    <div className="outline-tree-heading">
      <button type="button" className="outline-tree-toggle" aria-label={'展開／收合單元 ' + (c.name || '未命名')}
        aria-expanded={!collapsedUnits.has(c.id)} aria-controls={'outline-children-' + c.id}
        onClick={() => setCollapsedUnits((previous) => { const next = new Set(previous); if (next.has(c.id)) next.delete(c.id); else next.add(c.id); return next })}>
        {collapsedUnits.has(c.id) ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
      </button>
      <button type="button" aria-label={'編輯單元 ' + (c.name || '未命名')} aria-pressed={chapterId === c.id && panel === 'unit'} onClick={() => { if (allocationRef.current || totalInputRef.current) return; if (batch.trim()) { setError('請先加入或清除目前輸入的批次名稱。'); return }; setChapterId(c.id); setSectionId(null); navigate('unit') }}>{c.name || '未命名單元'}</button>
    </div>
    <div id={'outline-children-' + c.id} hidden={collapsedUnits.has(c.id)}>
      {c.units.map((u) => <button type="button" className="outline-tree-section" key={u.id} aria-label={'編輯章節 ' + (u.name || '未命名')} aria-pressed={sectionId === u.id && panel === 'section'} onClick={() => { if (allocationRef.current || totalInputRef.current) return; if (batch.trim()) { setError('請先加入或清除目前輸入的批次名稱。'); return }; setChapterId(c.id); setSectionId(u.id); navigate('section') }}>{u.name || '未命名章節'}</button>)}
    </div>
  </div>)}</div>
  return <div className="teaching-modal teaching-outline-modal"><Modal trapFocus title="學期課程計畫" onClose={() => guard(onClose)}>
    <div className={'teaching-outline-layout panel-' + panel}>
      <aside ref={outlineList} className="teaching-outline-list" aria-label="課程計畫清單">
        <div className="outline-list-heading"><h3>課程計畫</h3><button type="button" className="outline-create-button primary-button" aria-pressed={creating} disabled={!writable || busy} onClick={() => choose(null)}>建立課程計畫</button></div>
        {restorable && <section className="outline-message" role="status"><p>{restorable.stale ? '計畫草稿的資料已變更，請核對後再繼續。' : '找到尚未完成的課程計畫草稿。'}</p>
          <div className="outline-inline-actions"><button disabled={restorable.stale || !restorable.payload} onClick={() => { const p = restorable.payload!; automaticTotals.current.clear();
            const restored = outlines.find((o) => o.id === p.selected); const restoredSubject = restored ? outlineSubjectIdV13(data, restored) ?? '' : scope.subjectId; setSubjectId(restoredSubject); baselineSubject.current = restoredSubject; setClassIds([]);
            setSelected(p.selected); setCreating(p.selected === null); setChapters(p.chapters); setPending(p.pending); setBatch(p.batch);
            baselineName.current = outlines.find((o) => o.id === p.selected)?.name ?? '';
            setName(p.name ?? baselineName.current);
            setBatchMode(p.pending.length ? 'pending' : null); setChapterId(null); setSectionId(null); setPanel('plan');
            baseline.current = JSON.stringify(data.outlineRevisions.find((r) => r.id === outlines.find((o) => o.id === p.selected)?.currentRevisionId)?.chapters ?? []);
            setRestorable(null)
          }}>恢復規劃草稿</button>
          <button disabled={!writable} onClick={() => { const key = teachingDraftKeyV11(scope.projectId, scope.timetableId, draftId);
            if (store.getItem(key) !== draftRaw.current) { setError('其他分頁已修改草稿，不能刪除。'); return }
            try { store.removeItem(key); if (store.getItem(key) !== null) throw new Error('草稿清除失敗。'); draftRaw.current = null; setRestorable(null) } catch (e) { setError(teachingErrorV11(e)) }
          }}>捨棄此規劃草稿</button></div></section>}
        {!outlines.length && !creating && <p className="outline-list-empty">尚無課程計畫。</p>}
        {data.subjects.filter((subject) => subject.projectId === scope.projectId && subject.timetableId === scope.timetableId
          && (outlines.some((o) => outlineDisplaySubjectIdV13(data, o) === subject.id) || creating && subject.id === subjectId)).map((subject) => <section className="outline-subject-group" key={subject.id} aria-label={'科目 ' + subject.name}>
          <h4>{subject.name}</h4>
        {creating && subject.id === subjectId && <div className="outline-plan-item"><button type="button" className="outline-plan-choice" aria-label="尚未儲存的課程計畫" aria-pressed={true} onClick={() => navigate('plan')}><strong>{name || '新課程計畫'}</strong><small>尚未儲存</small></button>{tree()}</div>}
        {outlines.filter((o) => outlineDisplaySubjectIdV13(data, o) === subject.id).map((o) => <div className="outline-plan-item" key={o.id}>
          <button type="button" className="outline-plan-choice" aria-label={teachingOutlineNameV11(o)} aria-pressed={o.id === selected} onClick={() => choose(o.id)}>
            <strong>{teachingOutlineNameV11(o)}</strong><small>{outlineSummary(o.id)}</small>
          </button>
          {o.id === selected && tree()}
        </div>)}
        </section>)}
      </aside>
      <div className="teaching-outline-editor">
        {panel !== 'list' && <button type="button" className="teaching-mobile-back" disabled={busy} onClick={() => panel === 'plan' ? guard(() => setPanel('list')) : navigate(panel === 'section' ? 'unit' : 'plan')}><ArrowLeft size={18} aria-hidden="true" />返回{panel === 'section' ? '單元' : panel === 'unit' ? '課程計畫' : '課程計畫清單'}</button>}
        {notice && <p className="outline-message" role="status">{notice}</p>}
        {error && !deletePrompt && <p role="alert" className="form-error">{error}</p>}
        {panel === 'list' && <section className="outline-empty-workspace"><h3>選擇課程計畫</h3><p>從左側選擇計畫，或建立一份新計畫。</p></section>}
        {panel !== 'list' && <fieldset disabled={!writable || busy || !draftLoaded || !!restorable || !!allocation || !!deletePrompt || !!subjectConfirmation} className="teaching-outline-fields">
          {panel === 'plan' && <>
            <div className="outline-workspace-heading"><span>{creating ? '課程計畫' : teachingOutlineNameV11(outline ?? {})}</span><h3>{creating ? '建立課程計畫' : '計畫設定'}</h3><p>管理單元、章節與適用班級。</p></div>
            <label className="outline-name-slot">科目<select aria-label="課程計畫科目" required value={subjectId} onChange={(e) => {
              setSubjectId(e.target.value); setClassIds([]); setConfirmation(null); setError('')
            }}><option value="">請選擇科目</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
            <label className="outline-name-slot">計畫名稱<input value={name} placeholder="未命名課程計畫" required={creating || outline?.name !== undefined} onChange={(e) => setName(e.target.value)} /></label>
            <section className="outline-section"><div className="outline-section-heading"><div><h4>單元</h4><p>依授課順序整理。</p></div><button type="button" onClick={addUnit}>新增單元</button></div>
              {!chapters.length && <p className="outline-muted">尚無單元，先新增第一個單元。</p>}
              <div className="outline-node-list">{chapters.map((c) => <div className="outline-node-row" key={c.id}
                onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (drag.current?.kind === 'chapter') move('chapter', drag.current.id, c.order); drag.current = null }}>
                <button type="button" className="outline-drag" draggable aria-label={'拖曳單元 ' + (c.name || '未命名')} onDragStart={(e) => { drag.current = { kind: 'chapter', id: c.id }; e.dataTransfer.setData('text/plain', c.id) }} onDragEnd={() => { drag.current = null }}>↕</button>
                <button type="button" className="outline-node-choice" aria-label={c.name || '未命名單元'} onClick={() => { setChapterId(c.id); setSectionId(null); navigate('unit') }}>{c.name || '未命名單元'}<small>{c.units.length} 個章節</small></button>{sortButtons('chapter', c, chapters.length)}
              </div>)}</div>
              <div className="outline-tool-choices"><button type="button" aria-expanded={batchMode === 'units'} onClick={() => openBatch('units')}>批次新增單元</button><button type="button" aria-expanded={batchMode === 'pending'} onClick={() => openBatch('pending')}>整理尚未分配章節{pending.length ? '（' + pending.length + '）' : ''}</button></div>
              {batchMode === 'units' && <div className="outline-tool-panel"><h5>批次新增單元</h5>{batchInput('批次單元名稱（每行一個）')}<button type="button" disabled={!names.length} onClick={() => { setChapters([...chapters, ...names.map((name, i) => ({ ...newNode(chapters.length + i), name, units: [] }))]); setBatch(''); setBatchMode(null) }}>加入單元</button></div>}
              {batchMode === 'pending' && <div className="outline-tool-panel"><h5>整理尚未分配章節</h5>{batchInput('待整理章節（每行一個）')}<button type="button" disabled={!names.length} onClick={() => { setPending((old) => [...old, ...names.map((name, i) => ({ ...newNode(old.length + i), name }))]); setBatch('') }}>加入待整理章節</button>
                {!pending.length && <p className="outline-muted">尚無未分配章節。</p>}
                {!!pending.length && <><div className="outline-pending-heading"><strong>待整理章節</strong><div><button type="button" onClick={() => setPendingIds(pending.map((p) => p.id))}>全選章節</button><button type="button" onClick={() => setPendingIds([])}>取消選取章節</button></div></div>
                  {pending.map((p) => <label className="checkbox-row" key={p.id}><input type="checkbox" checked={pendingIds.includes(p.id)} onChange={() => setPendingIds((ids) => ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id])} />{p.name}</label>)}
                  <label>歸入單元名稱<input value={groupName} onChange={(e) => setGroupName(e.target.value)} /></label>
                  <button type="button" className="primary-button" disabled={!pendingIds.length || !groupName.trim()} onClick={() => { try { const result = groupPendingChaptersV11(chapters, pending, pendingIds, groupName, crypto.randomUUID()); setChapters(result.chapters); setPending(result.pending); setPendingIds([]); setGroupName(''); setChapterId(result.chapters.at(-1)!.id); setError('') } catch (e) { setError(teachingErrorV11(e)) } }}>建立單元並歸入所選章節</button></>}
              </div>}
            </section>
            {(outline || creating) && <section className="outline-section outline-assignment"><div className="outline-section-heading"><div><h4>適用班級</h4><p>儲存計畫後可配置或更換。</p></div></div>
              <fieldset disabled={!creating && dirty}><div className="outline-class-grid">{eligible.map((p) => p.schoolClass).map((c) => <label key={c.id} className="checkbox-row"><input type="checkbox" checked={classIds.includes(c.id)} onChange={() => setClassIds((ids) => ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id])} />{c.name}</label>)}</div>
                {outline && <><label>配置生效日期<input type="date" value={effectiveStart} onChange={(e) => setEffectiveStart(e.target.value)} /></label>
                <div className="outline-inline-actions"><button type="button" disabled={!classIds.length} onClick={assign}>預覽班級配置</button><button type="button" onClick={() => { if (!name.trim()) { setError('請填寫課程計畫名稱，再複製計畫。'); return }; setConfirmation({ text: `複製計畫「${name.trim()}」的單元與章節，建立新計畫；班級進度及紀錄不會複製。`, operation: (host, base) => host.copyOutline(base, { sourceOutlineId: outline.id, name, outlineId: crypto.randomUUID(), revisionId: crypto.randomUUID(), at: new Date().toISOString(), idForNode: () => crypto.randomUUID() }) }) }}>複製計畫</button></div></>}
              </fieldset>
            </section>}
          </>}
          {panel === 'unit' && chapter && <><div className="outline-workspace-heading"><span>單元設定</span><h3>{chapter.name || '新增單元'}</h3><p>編輯單元後，加入所屬章節。</p></div>
            {fields(chapter, editChapter, '單元')}
            <div className="outline-inline-actions"><button type="button" className="outline-danger" onClick={() => { setChapters(ordered(chapters.filter((c) => c.id !== chapter.id))); setChapterId(null); setPanel('plan') }}>移除單元</button></div>
            <section className="outline-section"><div className="outline-section-heading"><div><h4>章節</h4><p>預計授課節數合計 {displayPlannedLessonSumV11(chapter.units)} 節</p></div><button type="button" onClick={addSection}>新增章節</button></div>
              {!chapter.units.length && <p className="outline-muted">尚無章節，可逐筆或批次新增。</p>}
              <div className="outline-node-list">{chapter.units.map((u) => <div className="outline-node-row" key={u.id} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (drag.current?.kind === 'unit') move('unit', drag.current.id, u.order); drag.current = null }}>
                <button type="button" className="outline-drag" draggable aria-label={'拖曳章節 ' + (u.name || '未命名')} onDragStart={(e) => { drag.current = { kind: 'unit', id: u.id }; e.dataTransfer.setData('text/plain', u.id) }} onDragEnd={() => { drag.current = null }}>↕</button>
                <button type="button" className="outline-node-choice" aria-label={u.name || '未命名章節'} onClick={() => { setSectionId(u.id); navigate('section') }}>{u.name || '未命名章節'}</button>{sortButtons('unit', u, chapter.units.length)}
              </div>)}</div>
              <div className="outline-tool-choices"><button type="button" aria-expanded={batchMode === 'sections'} onClick={() => openBatch('sections')}>批次新增章節</button></div>
              {batchMode === 'sections' && <div className="outline-tool-panel"><h5>批次新增章節</h5>{batchInput('批次章節名稱（每行一個）')}<button type="button" disabled={!names.length} onClick={() => { changeSections([...chapter.units, ...names.map((name, i) => ({ ...newNode(chapter.units.length + i), name }))], () => { setBatch(''); setBatchMode(null) }) }}>加入章節</button></div>}
            </section>
          </>}
          {panel === 'section' && chapter && section && <><div className="outline-workspace-heading"><span>{chapter.name || '單元'} / 章節設定</span><h3>{section.name || '新增章節'}</h3></div>{fields(section, (patch) => editUnit(section.id, patch), '章節')}
            <div className="outline-inline-actions"><button type="button" className="outline-danger" onClick={() => { changeSections(ordered(chapter.units.filter((u) => u.id !== section.id)), () => { setSectionId(null); setPanel('unit') }) }}>移除章節</button></div>
          </>}
        </fieldset>}
      </div>
    </div>
    <footer className={'form-actions teaching-sticky-actions teaching-outline-actions panel-' + panel}>
      {panel !== 'list' && outline && !creating && <button type="button" className="danger-outline outline-delete-plan" disabled={!writable || busy || !draftLoaded || !!restorable || !!allocation || !!deletePrompt || !!subjectConfirmation} onClick={requestDelete}>刪除此計畫</button>}
      {panel !== 'list' && <button className="primary-button" disabled={!writable || busy || !draftLoaded || !!restorable || !!allocation || !!deletePrompt || (!creating && !outline)} onClick={save}>{busy ? '儲存中…' : '儲存'}</button>}
    </footer>
    {deletePrompt && <Modal trapFocus title="刪除課程計畫？" className="outline-delete-modal" onClose={() => { if (!busyRef.current) setDeletePrompt(null) }}>
      <div className="outline-delete-body">
        <p className="outline-delete-question">確定要刪除「{teachingOutlineNameV11(deletePrompt.impact.outline ?? {})}」嗎？</p>
        <dl className="outline-delete-summary">
          <div><dt>單元數量</dt><dd>{deletePrompt.impact.chapterCount}</dd></div>
          <div><dt>章節數量</dt><dd>{deletePrompt.impact.unitCount}</dd></div>
        </dl>
        {deletePrompt.impact.revisions.length > 1 && <p className="outline-delete-note">以上為所有已儲存版本合計；刪除時會一併移除這些版本。</p>}
        {deletePrompt.impact.canDelete ? <p className="outline-delete-warning">此操作無法直接復原。刪除前將自動建立備份，不影響原有科目及其他課程計畫。</p>
          : <div role="status" className="outline-delete-warning"><p>{deletionReferences.length ? '此計畫仍有資料引用保護，無法刪除：' : deletePrompt.impact.reason}</p>
            {deletionReferences.length > 0 && <ul>{deletionReferences.map(([label, count]) => <li key={label}>{label} {count} 筆</li>)}</ul>}
            <p>本次不會刪除任何資料。</p></div>}
        {dirty && <p className="outline-delete-note">尚未儲存的編輯將會放棄；取消可繼續編輯。</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
      <div className="form-actions outline-delete-footer"><button ref={cancelDelete} type="button" disabled={busy} onClick={() => setDeletePrompt(null)}>取消</button>
        <button type="button" className="danger-primary" disabled={busy || !deletePrompt.impact.canDelete || !writable} onClick={() => { void confirmDelete() }}>{busy ? '刪除中…' : '刪除計畫'}</button></div>
    </Modal>}
    {allocation && <Modal trapFocus title={planLessonDistributionV11(allocation.total, allocation.candidate.units.length).remainder ? '分配剩餘節數' : '確認重新分配節數'} onClose={cancelAllocation}>
      {allocation.overwrite && <p>重新分配將覆蓋此單元既有的章節預計節數；取消會保留原配置。</p>}
      {(() => {
        const plan = planLessonDistributionV11(allocation.total, allocation.candidate.units.length)
        return <>
          <p>{allocation.total === undefined ? '清除單元及所屬章節的預計節數，恢復為尚未設定。'
            : `單元共 ${allocation.total} 節，每個章節先分配 ${plan.base ?? 0} 節。`}</p>
          {!!plan.remainder && <><p>請選取 {plan.remainder} 個章節，每個增加 {plan.increment} 節。已選取 {extraIds.length} 個。</p>
            {allocation.candidate.units.map((node, index) => <label className="checkbox-row" key={node.id}>
              <input type="checkbox" checked={extraIds.includes(node.id)} disabled={!extraIds.includes(node.id) && extraIds.length === plan.remainder}
                onChange={() => setExtraIds((ids) => ids.includes(node.id) ? ids.filter((id) => id !== node.id) : [...ids, node.id])} />
              {node.name || `未命名章節 ${index + 1}`}
            </label>)}</>}
          {allocationError && <p role="alert" className="form-error">{allocationError}</p>}
          <div className="form-actions"><button onClick={cancelAllocation}>取消</button>
            <button className="primary-button" disabled={extraIds.length !== plan.remainder} onClick={confirmAllocation}>確認分配</button></div>
        </>
      })()}
    </Modal>}
    {subjectConfirmation && <Modal trapFocus title="確認變更科目" onClose={() => { if (!busyRef.current) setSubjectConfirmation(null) }}>
      <div className="form-grid"><p className="full">計畫「{name}」：{subjectConfirmation.impact.sourceSubjectName} → {subjectConfirmation.impact.targetSubjectName}</p>
        <p className="full">自 {subjectConfirmation.date} 起建立新的科目關聯；保留計畫、單元及章節身分。</p>
        <ul className="full">{subjectConfirmation.impact.changes.map((c) => <li key={c.assignmentId}>{c.className}：{c.action === 'reassign' ? '重新配置' : c.action === 'conflict' ? '存在配置衝突，不能確認' : '無目標科目任教關聯，不帶入新配置'}（原配置 {c.originalStart}～{c.originalEnd ?? '學期末'}；{c.action === 'end-current' ? '停止現行引用，不新增配置' : `目標期間 ${c.proposedStart}～${c.proposedEnd}`}）</li>)}</ul>
        <p className="full">保留 {subjectConfirmation.impact.preservedSessionIds.length} 筆教學紀錄、{subjectConfirmation.impact.preservedStateIds.length} 筆進度及 {subjectConfirmation.impact.preservedTimeGroupIds.length} 筆授課時間引用。原歷史科目、配置、分鐘與版本均不改寫。</p>
        <div className="form-actions full"><button disabled={busy} onClick={() => setSubjectConfirmation(null)}>取消</button><button className="primary-button" disabled={busy || subjectConfirmation.impact.hasConfigurationConflict} onClick={() => { void commit(subjectConfirmation.operation) }}>確認變更科目</button></div>
      </div>
    </Modal>}
    {confirmation && <Modal trapFocus title="確認計畫操作" onClose={() => { if (!busy) setConfirmation(null) }}><p>{confirmation.text}</p>
      {chapters.map((c) => <p key={c.id}>{c.name}：{c.units.map((u) => u.name).join('、')}</p>)}
      <div className="form-actions"><button disabled={busy} onClick={() => setConfirmation(null)}>返回</button><button className="primary-button" disabled={busy} onClick={() => { void commit(confirmation.operation) }}>確認執行</button></div></Modal>}
    {leaving && <Modal trapFocus title="放棄未儲存變更？" onClose={() => setLeaving(null)}><div className="form-actions">
      <button className="danger-outline" onClick={() => {
        automaticTotals.current.clear(); setChapters(JSON.parse(baseline.current)); setName(baselineName.current); setSubjectId(baselineSubject.current); setClassIds([]);
        setBatch(''); setPending([]); leaving(); setLeaving(null)
      }}>放棄變更</button>
      <button className="primary-button" onClick={() => setLeaving(null)}>繼續編輯</button></div></Modal>}
  </Modal></div>
}
