import { currentAssignmentV13 } from '../data/subjectBindingsV13'
import { latestOutlineAssignmentsV11 } from '../data/outlineAssignmentsV11'
import { useAccountSpaceExitGuard } from '../auth/AccountSpaceExitContext'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Modal } from './Modal'
import type { AppDataV11, SessionUnitRefV11, TeachingDraftLocalV1, TeachingScopeV11,
  TeachingSessionV11 } from '../types/v11'
import type { TeachingSessionLessonRefV10 } from '../types/v10'
import type { V11HostSnapshot } from '../data/teachingHostV11'
import { V11_ACTIVATION_KEY, type V11Receipt } from '../data/storageV11'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import { fingerprintV7Raw } from '../data/activationV8'
import { readTeachingDraftV11, saveTeachingDraftV11, teachingDraftKeyV11,
  clearTeachingDraftAfterReceiptV11 } from '../data/teachingLocalV11'
import { createTeachingSessionV11, editTeachingSessionV11, projectTeachingStatisticsV11,
  previewGroupImpactV11 } from '../data/teachingDomainV11'
import { projectTeachingTimelineV11 } from '../data/teachingPresentationV11'
import { teachingCandidatesV11, teachingErrorV11, teachingRecordUnitsV11, teachingTodayV11,
  type TeachingOperationV11 } from '../teachingUIV11'

interface Form {
  date: string; lesson: TeachingSessionLessonRefV10 | null; unitRefs: SessionUnitRefV11[]
  content: string; note: string; nextPlan: string; actualMinutes: string; basis: string
}
export interface RecordContextV11 {
  scope: TeachingScopeV11; date: string; lesson: TeachingSessionLessonRefV10 | null
  record?: TeachingSessionV11
}
interface Props {
  readOnly?: boolean
  navigation?: ReactNode
  registerLeaveGuard?: (guard: ((intent: () => void) => void) | null) => void
  snapshot: V11HostSnapshot; context: RecordContextV11; store: TeachingStoreV11
  write: (base: V11HostSnapshot, operation: TeachingOperationV11) => Promise<V11Receipt>
  onClose: () => void; onSaved: (id: string, unitRefs: SessionUnitRefV11[], next: V11HostSnapshot) => void
}
const keyOf = (ref: SessionUnitRefV11) => `${ref.assignmentId}:${ref.unitId}`
export function TeachingRecordModalV11({ snapshot, context, store, write, onClose, onSaved, readOnly = false, navigation, registerLeaveGuard }: Props) {
  const { data } = snapshot
  const { scope, record } = context
  const endDate = data.teachingUnits.find((u) => u.id === scope.teachingUnitId)!.endDate
  const initial: Form = { date: record?.date ?? (context.date > endDate ? endDate : context.date), lesson: record ? record.lesson : context.lesson,
    unitRefs: record?.unitRefs ?? [], content: record?.content ?? '', note: record?.note ?? '',
    nextPlan: record?.nextPlan ?? '', actualMinutes: '', basis: '' }
  const [form, setForm] = useState(initial)
  const baseline = useRef(JSON.stringify(initial))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [committed, setCommitted] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [draftLoaded, setDraftLoaded] = useState(false)
  const busyRef = useRef(false)
  const [leaving, setLeaving] = useState(false)
  const leaveIntent = useRef<(() => void) | null>(null)
  const [preview, setPreview] = useState<{ candidate: AppDataV11; operation: TeachingOperationV11; id: string } | null>(null)
  const [draftState, setDraftState] = useState<{ status: string; draft: TeachingDraftLocalV1 | null } | null>(null)
  const draftRaw = useRef<string | null>(null)
  const draft = useRef<TeachingDraftLocalV1 | null>(null)
  const draftReady = useRef(false)
  const draftId = JSON.stringify([record ? 'edit' : 'create', scope.classId, scope.subjectId,
    record?.id ?? context.lesson ?? 'unlinked'])
  const dirty = JSON.stringify(form) !== baseline.current
  const unit = data.teachingUnits.find((u) => u.id === scope.teachingUnitId)!
  const candidates = teachingCandidatesV11(data, scope, form.date)
  const assignmentCandidates = data.classOutlineAssignments.filter((a) => a.projectId === scope.projectId
    && a.timetableId === scope.timetableId && a.classId === scope.classId && a.subjectId === scope.subjectId
    && (record ? true : currentAssignmentV13(data, a, form.date) && a.effectiveStart <= form.date && (!a.effectiveEnd || a.effectiveEnd >= form.date)))
  const assignments = record ? assignmentCandidates : latestOutlineAssignmentsV11(data, assignmentCandidates)
  const availableUnits = assignments.flatMap((a) => data.outlineRevisions.find((r) => r.id === a.revisionId)?.chapters
    .flatMap((c) => c.units.map((u) => ({ ...u, chapter: c.name, chapterId: c.id, assignmentId: a.id }))) ?? [])
  const [chosenGroups, setChosenGroups] = useState<string[]>([])
  const teachingGroups = assignments.flatMap((a) => data.outlineRevisions.find((r) => r.id === a.revisionId)?.chapters
    .map((c) => ({ ...c, assignmentId: a.id, groupKey: `${a.id}:${c.id}` })) ?? [])
  const previous = projectTeachingTimelineV11(data, { ...scope, through: form.date })
    .filter((s) => s.id !== record?.id && (s.date < form.date || s.createdAt < (record?.createdAt ?? '\uffff')))[0]
  const lengths = [...new Set(unit.periods.map((p) => {
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
    return minutes(p.endTime) - minutes(p.startTime)
  }))]
  const existingGroup = record ? data.teachingTimeGroups.find((g) => g.id === record.timeGroupId)
    : form.lesson ? data.teachingTimeGroups.find((g) => !g.retiredAt && g.association.kind === 'lesson'
      && g.classId === scope.classId && g.subjectId === scope.subjectId
      && JSON.stringify(g.association.lesson) === JSON.stringify(form.lesson)) : undefined

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const source = await fingerprintV7Raw(JSON.stringify([context.lesson, data.recurringLessons,
          data.oneOffLessons, data.overrides, data.teachingUnits]))
        const result = readTeachingDraftV11(store, { ...scope, draftId,
          currentRevision: snapshot.expected.revision,
          currentDigest: JSON.parse(snapshot.expected.metadataRaw).documentDigest,
          lessonSourceDigest: source, data })
        if (!active) return
        draftRaw.current = result.raw
        draft.current = { version: 1, draftId, ...scope, mode: record ? 'edit' : 'create',
          ...(record ? { recordId: record.id } : {}), baseRevision: snapshot.expected.revision,
          baseDigest: JSON.parse(snapshot.expected.metadataRaw).documentDigest,
          lessonSourceDigest: source, updatedAt: new Date().toISOString(), payload: {} }
        if (result.raw !== null) setDraftState({ status: result.status, draft: result.draft })
        draftReady.current = result.raw === null
        setDraftLoaded(true)
      } catch (e) { if (active) setError(teachingErrorV11(e)) }
    })()
    return () => { active = false }
  // This editor is deliberately bound to the snapshot captured when opened.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const saveDraft = () => {
    if (!draftReady.current || !draft.current) throw new Error('draft-review-required')
    const value = { ...draft.current, updatedAt: new Date().toISOString(), payload: { ...form } }
    draftRaw.current = saveTeachingDraftV11(store, value, draftRaw.current)
    draft.current = value
  }
  useEffect(() => {
    if (!dirty || !draftReady.current || busy) return
    const timer = window.setTimeout(() => { try { saveDraft() } catch (e) { setError(teachingErrorV11(e)) } }, 250)
    return () => window.clearTimeout(timer)
  // Only form changes trigger draft persistence, never canonical refreshes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, dirty, busy, draftLoaded])
  useEffect(() => {
    const preserve = () => {
      if (dirty && draftReady.current && !committed) {
        try { saveDraft() } catch { /* Preserve the previous raw on storage/CAS failure. */ }
      }
    }
    window.addEventListener('beforeunload', preserve)
    return () => window.removeEventListener('beforeunload', preserve)
  // The listener must capture the latest form, and never changes canonical data.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, dirty, committed])

  useEffect(() => {
    registerLeaveGuard?.((intent) => {
      if (busyRef.current || uncertain) return
      if (dirty && !committed) { leaveIntent.current = intent; setLeaving(true) }
      else { onClose(); intent() }
    })
    return () => registerLeaveGuard?.(null)
  }, [registerLeaveGuard, dirty, committed, uncertain, onClose])
  const finishLeave = () => { const intent = leaveIntent.current; leaveIntent.current = null; onClose(); intent?.() }
  const close = () => { leaveIntent.current = null; if (!busyRef.current) { if (dirty && !committed) setLeaving(true); else onClose() } }
  const discard = () => {
    try {
      const key = teachingDraftKeyV11(scope.projectId, scope.timetableId, draftId)
      if (store.getItem(key) !== draftRaw.current) throw new Error('stale-draft')
      if (draftRaw.current !== null) store.removeItem(key)
      finishLeave()
    } catch (e) { setError(teachingErrorV11(e)); setLeaving(false) }
  }
  const prepare = () => {
    try {
      saveDraft()
      const at = new Date().toISOString()
      const confirmation = existingGroup ? { approved: true as const,
        before: previewGroupImpactV11(data, existingGroup.id).before,
        ...(existingGroup.allocationMode === 'manual' ? { manualAllocation: [
          ...existingGroup.unitMinutes,
          ...form.unitRefs.filter((ref) => !existingGroup.unitMinutes.some((v) => keyOf(v) === keyOf(ref)))
            .map((ref) => ({ ...ref, minutes: 0 })),
        ] } : {}) } : undefined
      if (record) {
        const input = { id: record.id, expectedRaw: JSON.stringify(record), at, content: form.content,
          note: form.note, nextPlan: form.nextPlan || null, unitRefs: form.unitRefs, confirmation }
        const candidate = editTeachingSessionV11(data, { ...input, today: teachingTodayV11() })
        setPreview({ candidate, id: record.id, operation: (host, base) => host.editSession(base, input) })
      } else {
        const id = crypto.randomUUID()
        const input = { id, groupId: crypto.randomUUID(), scope, date: form.date, at,
          lesson: form.lesson, unitRefs: form.unitRefs, content: form.content, note: form.note,
          nextPlan: form.nextPlan || null, confirmation,
          ...(!existingGroup && !form.lesson && form.actualMinutes ? { actualMinutes: Number(form.actualMinutes) } : {}),
          ...(!existingGroup && form.basis ? { selectedStandardMinutes: Number(form.basis) } : {}) }
        const candidate = createTeachingSessionV11(data, { ...input, today: teachingTodayV11() })
        setPreview({ candidate, id, operation: (host, base) => host.createSession(base, input) })
      }
      setError('')
    } catch (e) { setError(teachingErrorV11(e)) }
  }
  const commit = async () => {
    if (!preview || busyRef.current) return
    busyRef.current = true; setBusy(true)
    try {
      const receipt = await write(snapshot, preview.operation)
      setCommitted(true)
      if (draft.current && draftRaw.current !== null) {
        try { await clearTeachingDraftAfterReceiptV11(store, draft.current, draftRaw.current, receipt) }
        catch (e) { setError(`紀錄已儲存，但草稿清除未完成。${teachingErrorV11(e)}`); setPreview(null); return }
      }
      onSaved(preview.id, form.unitRefs, { data: JSON.parse(receipt.raw), expected: {
        raw: receipt.raw, metadataRaw: store.getItem(V11_ACTIVATION_KEY)!, revision: receipt.revision } })
    } catch (e) {
      if (/receipt|readback|active-failure|document-failure|preparing-failure/.test(e instanceof Error ? e.message : '')) setUncertain(true)
      setError(teachingErrorV11(e)); setPreview(null)
    }
    finally { busyRef.current = false; setBusy(false) }
  }
  const update = <K extends keyof Form>(key: K, value: Form[K]) => { setForm((f) => ({ ...f, [key]: value })); setPreview(null) }
  useAccountSpaceExitGuard(true, close, 100)
  const stats = preview ? projectTeachingStatisticsV11(preview.candidate, scope) : null
  return <div className="teaching-modal"><Modal trapFocus title={record ? '編輯教學紀錄' : '新增教學紀錄'} onClose={close}>
    <form className="teaching-record-form" onSubmit={(e) => { e.preventDefault(); prepare() }}>
      <div className="teaching-form-scroll form-grid">
        {readOnly && <p className="form-error full" role="alert">目前資料僅供查閱，已停止寫入；完整輸入與草稿保留。</p>}
        <p className="full">{data.classes.find((c) => c.id === scope.classId)?.name}・{data.subjects.find((s) => s.id === scope.subjectId)?.name}</p>
        {navigation && <details className="full"><summary>切換教學範圍或離開</summary>{navigation}</details>}
        {draftState && <section className="full" role="status">
          <p>{draftState.status === 'ready' ? '此處有尚未儲存的本機草稿。' : '草稿來源或版本已變更，已保留原稿，無法直接套用。'}</p>
          {draftState.status === 'ready' && draftState.draft?.classId === scope.classId
            && draftState.draft.subjectId === scope.subjectId && <button type="button" onClick={() => {
              const payload = draftState.draft!.payload
              if (typeof payload.date !== 'string' || typeof payload.content !== 'string'
                || typeof payload.note !== 'string' || typeof payload.nextPlan !== 'string'
                || !Array.isArray(payload.unitRefs) || payload.unitRefs.some((ref) => !ref || typeof ref !== 'object'
                  || typeof ref.assignmentId !== 'string' || typeof ref.unitId !== 'string')
                || (payload.lesson !== null && (!payload.lesson || typeof payload.lesson !== 'object'
                  || !('kind' in payload.lesson) || !['recurring', 'one-off'].includes(String(payload.lesson.kind))
                  || !('lessonId' in payload.lesson) || typeof payload.lesson.lessonId !== 'string'
                  || !('occurrenceDate' in payload.lesson) || typeof payload.lesson.occurrenceDate !== 'string'))
                || typeof payload.actualMinutes !== 'string'
                || typeof payload.basis !== 'string') { setError('草稿格式無法驗證，已保留原稿。'); return }
              setForm(payload as unknown as Form); draftReady.current = true; setDraftState(null)
            }}>恢復草稿</button>}
          <details><summary>查看保留草稿</summary>{(['date', 'content', 'nextPlan', 'note'] as const).map((key) =>
            <p className="teaching-multiline" key={key}>{({ date: '授課日期', content: '本堂教學內容', nextPlan: '下次預計進度', note: '教學備註' })[key]}：
              {typeof draftState.draft?.payload[key] === 'string' ? String(draftState.draft.payload[key]) : '未填寫'}</p>)}</details>
          <button type="button" onClick={() => {
            if (store.getItem(teachingDraftKeyV11(scope.projectId, scope.timetableId, draftId)) !== draftRaw.current) {
              setError('草稿已在其他分頁變更，無法捨棄。'); return
            }
            store.removeItem(teachingDraftKeyV11(scope.projectId, scope.timetableId, draftId))
            draftRaw.current = null; draftReady.current = true; setDraftState(null)
          }}>捨棄此草稿</button>
        </section>}
        <label>實際教學日期<input type="date" required min={unit.startDate} max={unit.endDate < teachingTodayV11() ? unit.endDate : teachingTodayV11()}
          value={form.date} disabled={!!record || busy} onChange={(e) => { update('date', e.target.value); update('lesson', null) }} /></label>
        <label>關聯課堂<select disabled={!!record || busy} value={form.lesson ? JSON.stringify(form.lesson) : ''}
          onChange={(e) => update('lesson', e.target.value ? JSON.parse(e.target.value) : null)}>
          <option value="">未關聯課堂</option>{candidates.map((c) => <option key={JSON.stringify(c.lesson)} value={JSON.stringify(c.lesson)}>
            {'periodLabel' in c.occurrence ? c.occurrence.periodLabel : '自訂時間'} {c.occurrence.startTime}–{c.occurrence.endTime}</option>)}
          {record?.lesson && !candidates.some((c) => JSON.stringify(c.lesson) === JSON.stringify(record.lesson))
            && <option value={JSON.stringify(record.lesson)}>歷史課堂（保留原關聯）</option>}
        </select></label>
        <fieldset className="full"><legend>本堂授課單元（可複選）</legend>
          {teachingGroups.map((g) => {
            const selected = chosenGroups.includes(g.groupKey) || g.units.some((u) => form.unitRefs.some((r) => r.assignmentId === g.assignmentId && r.unitId === u.id))
            return <div key={g.groupKey}><label className="checkbox-row"><input type="checkbox" checked={selected} disabled={busy || !g.units.length}
              onChange={() => { setChosenGroups((groups) => selected ? groups.filter((id) => id !== g.groupKey) : [...groups, g.groupKey]);
                if (selected) update('unitRefs', form.unitRefs.filter((r) => r.assignmentId !== g.assignmentId || !g.units.some((u) => u.id === r.unitId)))
              }} />{g.name}</label>
              {!g.units.length && <p>此單元尚未建立章節，可先填寫本堂教學內容。</p>}
              {selected && <fieldset><legend>{g.name}的授課章節（可複選）</legend>{availableUnits.filter((u) => u.assignmentId === g.assignmentId && u.chapterId === g.id).map((u) => {
            const ref = { assignmentId: u.assignmentId, unitId: u.id }
            const checked = form.unitRefs.some((r) => keyOf(r) === keyOf(ref))
            return <label className="checkbox-row" key={keyOf(ref)}><input type="checkbox" checked={checked} disabled={busy}
              onChange={() => update('unitRefs', checked ? form.unitRefs.filter((r) => keyOf(r) !== keyOf(ref)) : [...form.unitRefs, ref])} />{u.chapter}／{u.name}</label>
              })}</fieldset>}
            </div>
          })}
          {!teachingGroups.length && <p>尚無課程計畫，仍可填寫自由文字紀錄。</p>}
        </fieldset>
        <label className="full">本堂教學內容<textarea aria-label="本堂教學內容" value={form.content} onChange={(e) => update('content', e.target.value)} disabled={busy} /></label>
        {previous && <details className="full"><summary>上次教學紀錄 · {previous.date}</summary>
          <p>{teachingRecordUnitsV11(data, previous)}</p><p>{previous.content}</p><p>下次預計進度：{previous.nextPlan || '尚未填寫'}</p>
          {previous.nextPlan && <button type="button" onClick={() => update('content', previous.nextPlan!)}>帶入上次預計進度</button>}
        </details>}
        <label className="full">下次預計進度<textarea aria-label="下次預計進度" value={form.nextPlan} onChange={(e) => update('nextPlan', e.target.value)} disabled={busy} /></label>
        <details className="full"><summary>教學備註</summary><label>備註<textarea value={form.note} onChange={(e) => update('note', e.target.value)} disabled={busy} /></label></details>
        {!record && !form.lesson && <label>實際授課分鐘（選填）<input type="number" min="1" step="1" value={form.actualMinutes} onChange={(e) => update('actualMinutes', e.target.value)} /></label>}
        {!record && !existingGroup && lengths.length > 1 && (form.lesson || form.actualMinutes) && <label>標準課堂分鐘<select required value={form.basis} onChange={(e) => update('basis', e.target.value)}>
          <option value="">請選擇換算基準</option>{lengths.map((m) => <option key={m} value={m}>{m} 分鐘</option>)}</select></label>}
        {existingGroup && <p className="full">沿用歷史時間快照與換算基準。同堂紀錄共用一次授課時間；時間修正與重新關聯為獨立操作。</p>}
        {error && <p className="form-error full" role="alert">{error}</p>}
      </div>
      <footer className="form-actions teaching-sticky-actions"><button type="button" onClick={close} disabled={busy}>取消</button>
        <button className="primary-button" type="submit" disabled={busy || !!draftState || !draftLoaded || committed || uncertain || readOnly}>預覽儲存</button></footer>
    </form>
    {preview && <Modal trapFocus title="確認儲存教學紀錄" onClose={() => { if (!busy) setPreview(null) }}>
      <p>授課日期：{form.date}。{existingGroup ? '此操作會檢查並調整同課堂所有有效紀錄的共用分配。' : '授課時間依來源建立快照。'}</p>
      <p>儲存後班級／科目累計：{stats?.lessons.display} 節。單元狀態不會自動變更。</p>
      <TeachingAllocationPreviewV11 before={data} after={preview.candidate} groupId={preview.candidate.teachingSessions.find((s) => s.id === preview.id)!.timeGroupId} />
      <div className="form-actions"><button disabled={busy} onClick={() => setPreview(null)}>返回編輯</button><button className="primary-button" disabled={busy} onClick={() => { void commit() }}>確認儲存</button></div>
    </Modal>}
    {leaving && <Modal trapFocus title="保留未儲存的變更？" onClose={() => { leaveIntent.current = null; setLeaving(false) }}>
      <p>草稿只保存在本機，不列入正式教學紀錄或授課統計。</p><div className="form-actions">
        <button onClick={discard}>捨棄變更</button><button onClick={() => { try { saveDraft(); finishLeave() } catch (e) { setError(teachingErrorV11(e)); setLeaving(false) } }}>保留草稿並離開</button>
        <button className="primary-button" onClick={() => { leaveIntent.current = null; setLeaving(false) }}>繼續編輯</button></div>
    </Modal>}
  </Modal></div>
}

export function TeachingAllocationPreviewV11({ before, after, groupId }: { before: AppDataV11; after: AppDataV11; groupId: string }) {
  const old = before.teachingTimeGroups.find((g) => g.id === groupId)
  const next = after.teachingTimeGroups.find((g) => g.id === groupId)
  const sessions = after.teachingSessions.filter((s) => s.timeGroupId === groupId)
  const refs = [...new Map([...(old?.unitMinutes ?? []), ...(next?.unitMinutes ?? [])].map((r) => [keyOf(r), r])).values()]
  const duration = (group: typeof old) => group && 'durationMinutes' in group.snapshot ? `${group.snapshot.durationMinutes} 分鐘` : '未確認時間'
  return <div className="teaching-allocation-preview">
    <p>群組授課時間：{duration(old)} → {duration(next)}；標準課堂分鐘：{old?.standardMinutes ?? '未確認'} → {next?.standardMinutes ?? '未確認'}。</p>
    <p>受影響紀錄：{sessions.map((s) => `${s.date} ${s.content || teachingRecordUnitsV11(after, s)}`).join('；') || '無有效紀錄'}</p>
    {refs.map((r) => <p key={keyOf(r)}>{teachingRecordUnitsV11(after, { unitRefs: [r] })}：
      {old?.unitMinutes.find((v) => keyOf(v) === keyOf(r))?.minutes ?? 0} → {next?.unitMinutes.find((v) => keyOf(v) === keyOf(r))?.minutes ?? 0} 分鐘</p>)}
  </div>
}
