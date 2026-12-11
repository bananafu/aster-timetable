import { useEffect, useRef, useState } from 'react'
import { Modal } from './Modal'
import type { OutlineChapterV11, OutlineUnitV11, TeachingScopeV11, TeachingDraftLocalV1 } from '../types/v11'
import type { V11HostSnapshot } from '../data/teachingHostV11'
import { V11_ACTIVATION_KEY, type V11Receipt } from '../data/storageV11'
import { previewOutlineBatchV11 } from '../data/teachingPresentationV11'
import { previewOutlineAssignmentV11 } from '../data/teachingDomainV11'
import { teachingErrorV11, teachingScopeV11, teachingTodayV11, type TeachingOperationV11 } from '../teachingUIV11'
import { fingerprintV7Raw } from '../data/activationV8'
import { readTeachingDraftV11, saveTeachingDraftV11, teachingDraftKeyV11, clearTeachingDraftAfterReceiptV11 } from '../data/teachingLocalV11'
import { groupPendingChaptersV11, parseOutlinePlanningPayloadV11, type OutlinePlanningPayloadV11 } from '../data/outlinePlanningV11'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'

interface Props {
  readOnly?: boolean
  snapshot: V11HostSnapshot; scope: TeachingScopeV11
  write: (base: V11HostSnapshot, operation: TeachingOperationV11) => Promise<V11Receipt>
  store: TeachingStoreV11
  onClose: () => void
}
const newNode = (order: number): OutlineUnitV11 => ({ id: crypto.randomUUID(), name: '', note: '', order })
const ordered = <T extends OutlineUnitV11>(nodes: T[]) => nodes.map((node, order) => ({ ...node, order }))
export function TeachingOutlineModalV11({ snapshot: initialSnapshot, scope, write, onClose, store, readOnly = false }: Props) {
  const [snapshot, setSnapshot] = useState(initialSnapshot)
  const { data } = snapshot
  const outlines = data.courseOutlines.filter((o) => o.projectId === scope.projectId
    && o.timetableId === scope.timetableId && o.subjectId === scope.subjectId)
  const [selected, setSelected] = useState<string | null>(null)
  const [chapters, setChapters] = useState<OutlineChapterV11[]>([])
  const baseline = useRef('[]')
  const [chapterId, setChapterId] = useState<string | null>(null)
  const [layer, setLayer] = useState<'outlines' | 'chapters' | 'units'>('outlines')
  const [batch, setBatch] = useState('')
  const [pending, setPending] = useState<OutlineUnitV11[]>([])
  const [pendingIds, setPendingIds] = useState<string[]>([])
  const [groupName, setGroupName] = useState('')
  const [restorable, setRestorable] = useState<{ payload: OutlinePlanningPayloadV11 | null; stale: boolean } | null>(null)
  const [draftLoaded, setDraftLoaded] = useState(false)
  const draftRaw = useRef<string | null>(null)
  const savedDraft = useRef<TeachingDraftLocalV1 | null>(null)
  const draftId = JSON.stringify(['outline-planning', scope.classId, scope.subjectId])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [leaving, setLeaving] = useState<(() => void) | null>(null)
  const [confirmation, setConfirmation] = useState<{ text: string; operation: TeachingOperationV11; close: boolean } | null>(null)
  const [classIds, setClassIds] = useState([scope.classId])
  const unit = data.teachingUnits.find((u) => u.id === scope.teachingUnitId)!
  const [effectiveStart, setEffectiveStart] = useState(unit.endDate < teachingTodayV11() ? unit.endDate : teachingTodayV11())
  const drag = useRef<{ kind: 'chapter' | 'unit'; id: string } | null>(null)
  const outline = outlines.find((o) => o.id === selected)
  const chapter = chapters.find((c) => c.id === chapterId)
  const dirty = JSON.stringify(chapters) !== baseline.current || !!batch.trim() || pending.length > 0
  const writable = !readOnly && !data.projects.find((p) => p.id === scope.projectId)?.archivedAt
  useEffect(() => {
    let alive = true
    void fingerprintV7Raw(initialSnapshot.expected.raw).then((digest) => {
      if (!alive) return
      const found = readTeachingDraftV11(store, { ...scope, draftId, data: initialSnapshot.data,
        currentRevision: initialSnapshot.expected.revision, currentDigest: digest, lessonSourceDigest: null })
      draftRaw.current = found.raw
      savedDraft.current = found.draft
      const payload = parseOutlinePlanningPayloadV11(found.draft?.payload)
      const validOwner = payload?.selected === null || initialSnapshot.data.courseOutlines.some((o) => o.id === payload?.selected
        && o.projectId === scope.projectId && o.timetableId === scope.timetableId && o.subjectId === scope.subjectId)
      if (found.raw) setRestorable({ payload, stale: found.status !== 'ready' || !validOwner })
      setDraftLoaded(true)
    }).catch((e) => { if (alive) setError(teachingErrorV11(e)) })
    return () => { alive = false }
  }, [initialSnapshot, scope, store, draftId])
  const saveDraft = async (base = snapshot, payload: OutlinePlanningPayloadV11 = { kind: 'outline-planning', selected, chapters, pending, batch }) => {
    if (!draftLoaded || restorable || !writable) throw new Error('草稿尚未安全載入，無法覆寫。')
    const value: TeachingDraftLocalV1 = { version: 1, draftId, ...scope, mode: 'create',
      baseRevision: base.expected.revision, baseDigest: await fingerprintV7Raw(base.expected.raw), lessonSourceDigest: null,
      updatedAt: new Date().toISOString(), payload: { ...payload } }
    draftRaw.current = saveTeachingDraftV11(store, value, draftRaw.current)
    savedDraft.current = value
  }
  const guard = (action: () => void) => { if (busyRef.current) return; if (dirty) setLeaving(() => action); else action() }
  const choose = (id: string | null) => guard(() => {
    const next = data.outlineRevisions.find((r) => r.id === outlines.find((o) => o.id === id)?.currentRevisionId)?.chapters ?? []
    setSelected(id); setChapters(structuredClone(next)); baseline.current = JSON.stringify(next)
    setChapterId(null); setLayer('chapters'); setBatch(''); setPending([]); setPendingIds([]); setError(''); setNotice('')
  })
  const editChapter = (patch: Partial<OutlineChapterV11>) => setChapters((old) => old.map((c) => c.id === chapterId ? { ...c, ...patch } : c))
  const editUnit = (id: string, patch: Partial<OutlineUnitV11>) => chapter && editChapter({ units: chapter.units.map((u) => u.id === id ? { ...u, ...patch } : u) })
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
    const at = new Date().toISOString()
    if (chapters.some((c) => !c.name.trim() || c.units.some((u) => !u.name.trim()))) { setError('單元與章節名稱不可空白。'); return }
    if (batch.trim()) { setError('請先加入批次貼上的內容，再儲存。'); return }
    const affected = outline ? previewOutlineBatchV11(data, outline.id, chapters) : null
    const input = outline ? { outlineId: outline.id, revisionId: crypto.randomUUID(), expectedRevisionId: outline.currentRevisionId,
      chapters, at, confirmed: true as const } : null
    setConfirmation({ text: outline
      ? `發布單元／章節新版本。相關班級：${affected?.affectedClassIds.map((id) => data.classes.find((c) => c.id === id)?.name).join('、') || '尚無'}。原版本與歷史保留；各班需經配置確認後才套用新版。移除的單元／章節：${affected?.removedNodeIds.length ?? 0} 項。`
      : '建立此科目的新課程大綱，單元與章節將一次儲存。',
      operation: input ? (host, base) => host.publishOutline(base, input) : (host, base) => host.createOutline(base,
        { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), ...scope, chapters, at }), close: !!outline && !pending.length })
  }
  const assign = () => {
    if (!outline || !classIds.length) return
    const inputs = classIds.map((classId) => {
      const targetScope = teachingScopeV11(data, scope.projectId, scope.timetableId, classId, scope.subjectId)!
      const impact = previewOutlineAssignmentV11(data, targetScope, effectiveStart)
      return { id: crypto.randomUUID(), scope: targetScope, outlineId: outline.id,
        revisionId: outline.currentRevisionId, effectiveStart, at: new Date().toISOString(),
        expectedAffectedIds: impact.affected.map((a) => a.id), confirmed: true as const }
    })
    const history = inputs.flatMap((input) => previewOutlineAssignmentV11(data, input.scope, effectiveStart).sessions)
    setConfirmation({ text: `自 ${effectiveStart} 起將此大綱套用至 ${classIds.map((id) => data.classes.find((c) => c.id === id)?.name).join('、')}。保留原大綱配置及 ${history.length} 筆歷史紀錄；既有狀態不複製到新配置。`,
      operation: (host, base) => host.assignOutlines(base, inputs), close: true })
  }
  const commit = async () => {
    if (!confirmation || busyRef.current) return
    busyRef.current = true; setBusy(true)
    try {
      const receipt = await write(snapshot, confirmation.operation)
      const next: V11HostSnapshot = { data: JSON.parse(receipt.raw), expected: { raw: receipt.raw,
        metadataRaw: store.getItem(V11_ACTIVATION_KEY)!, revision: receipt.revision } }
      const nextSelected = outline?.id ?? next.data.courseOutlines.find((o) => !data.courseOutlines.some((old) => old.id === o.id))?.id ?? null
      setSnapshot(next)
      // Do not lose the unassigned chapter pool, or recreate already grouped nodes after reload.
      let draftConfirmed = true
      try {
        if (pending.length) await saveDraft(next, { kind: 'outline-planning', selected: nextSelected, chapters, pending, batch: '' })
        else if (savedDraft.current && draftRaw.current) {
          await clearTeachingDraftAfterReceiptV11(store, savedDraft.current, draftRaw.current, receipt)
          draftRaw.current = null; savedDraft.current = null
        }
      } catch (e) { draftConfirmed = false; setError(`正式操作已取得儲存確認，草稿整理失敗，請保留並核對草稿：${teachingErrorV11(e)}`) }
      if (confirmation.close && draftConfirmed) onClose()
      else if (!outline && !pending.length) { baseline.current = '[]'; setChapters([]); setSelected(null); setBatch(''); setNotice('已儲存，可繼續建立大綱。') }
      else { baseline.current = JSON.stringify(chapters); setSelected(nextSelected); setBatch(''); setNotice('已儲存，可繼續配置班級或建立課程計畫。') }
      setConfirmation(null)
    } catch (e) { setError(teachingErrorV11(e)); setConfirmation(null) }
    finally { busyRef.current = false; setBusy(false) }
  }
  const fields = (node: OutlineUnitV11, update: (patch: Partial<OutlineUnitV11>) => void, kind: string) => <>
    <label>{kind}名稱<input value={node.name} onChange={(e) => update({ name: e.target.value })} /></label>
    <label>{kind}預計授課節數<input type="number" min="0" step="any" value={node.plannedLessons ?? ''} onChange={(e) => update({ plannedLessons: e.target.value ? Number(e.target.value) : undefined })} /></label>
    <label>{kind}備註<textarea value={node.note} onChange={(e) => update({ note: e.target.value })} /></label>
  </>
  return <div className="teaching-modal teaching-outline-modal"><Modal trapFocus title="學期課程計畫" onClose={() => guard(onClose)}>
    <div className={`teaching-outline-layout layer-${layer}`}>
      <aside className="teaching-outline-list"><button type="button" disabled={!writable || busy} onClick={() => choose(null)}>建立課程計畫</button>
        {outlines.map((o) => <button type="button" key={o.id} aria-pressed={o.id === selected} onClick={() => choose(o.id)}>
          {data.outlineRevisions.find((r) => r.id === o.currentRevisionId)?.chapters.map((c) => c.name).join('、') || '空白課程大綱'}
        </button>)}
      </aside>
      <div className="teaching-outline-editor">
        <p>先建立課程計畫與單元，再逐步新增章節及配置班級。計畫目前以單元摘要辨識，尚不支援獨立命名。</p>
        {restorable && <section role="status"><p>{restorable.stale ? '規劃草稿的正式資料已變更，保留草稿供核對，不能直接套用。' : '找到尚未完成的課程計畫草稿。'}</p>
          <button disabled={restorable.stale || !restorable.payload} onClick={() => { const p = restorable.payload!;
            setSelected(p.selected); setChapters(p.chapters); setPending(p.pending); setBatch(p.batch); setLayer('chapters');
            baseline.current = JSON.stringify(data.outlineRevisions.find((r) => r.id === outlines.find((o) => o.id === p.selected)?.currentRevisionId)?.chapters ?? []);
            setRestorable(null)
          }}>恢復規劃草稿</button>
          <button disabled={!writable} onClick={() => { const key = teachingDraftKeyV11(scope.projectId, scope.timetableId, draftId);
            if (store.getItem(key) !== draftRaw.current) { setError('其他分頁已修改草稿，不能刪除。'); return }
            try { store.removeItem(key); if (store.getItem(key) !== null) throw new Error('草稿清除失敗。'); draftRaw.current = null; setRestorable(null) } catch (e) { setError(teachingErrorV11(e)) }
          }}>捨棄此規劃草稿</button></section>}
        <button className="teaching-mobile-back" onClick={() => { if (layer === 'units') setLayer('chapters'); else guard(() => setLayer('outlines')) }}>返回{layer === 'units' ? '單元' : '大綱'}</button>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <fieldset disabled={!writable || busy || !draftLoaded || !!restorable} className="teaching-outline-fields">
          <legend>{outline ? '編輯大綱結構' : '新大綱結構'}</legend>
          <div className="teaching-chapter-list">
            {chapters.map((c) => <div key={c.id}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (drag.current?.kind === 'chapter') move('chapter', drag.current.id, c.order); drag.current = null }}>
              <button type="button" draggable aria-label={`拖曳單元 ${c.name || '未命名'}`} onDragStart={(e) => { drag.current = { kind: 'chapter', id: c.id }; e.dataTransfer.setData('text/plain', c.id) }} onDragEnd={() => { drag.current = null }}>↕</button>
              <button type="button" onClick={() => { setChapterId(c.id); setLayer('units') }}>{c.name || '未命名單元'}</button>{sortButtons('chapter', c, chapters.length)}
            </div>)}
            <button type="button" onClick={() => { const c = { ...newNode(chapters.length), units: [] }; setChapters([...chapters, c]); setChapterId(c.id); setLayer('units') }}>新增單元</button>
          </div>
          {chapter && <div className="teaching-node-fields">
            {fields(chapter, editChapter, '單元')}
            <button type="button" className="danger-button" onClick={() => { setChapters(ordered(chapters.filter((c) => c.id !== chapter.id))); setChapterId(null); setLayer('chapters') }}>移除單元</button>
            <p>章節預計節數加總：{chapter.units.reduce((sum, u) => sum + (u.plannedLessons ?? 0), 0)} 節（單元預計節數獨立設定）</p>
            {chapter.units.map((u) => <div key={u.id} className="teaching-unit-editor"
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (drag.current?.kind === 'unit') move('unit', drag.current.id, u.order); drag.current = null }}>
              <button type="button" draggable aria-label={`拖曳章節 ${u.name || '未命名'}`} onDragStart={(e) => { drag.current = { kind: 'unit', id: u.id }; e.dataTransfer.setData('text/plain', u.id); e.stopPropagation() }} onDragEnd={() => { drag.current = null }}>↕</button>
              {fields(u, (patch) => editUnit(u.id, patch), '章節')}{sortButtons('unit', u, chapter.units.length)}
              <button type="button" className="danger-button" onClick={() => editChapter({ units: ordered(chapter.units.filter((x) => x.id !== u.id)) })}>移除章節</button>
            </div>)}
            <button type="button" onClick={() => editChapter({ units: [...chapter.units, newNode(chapter.units.length)] })}>新增章節</button>
          </div>}
          <label>批次貼上（每行一個名稱）<textarea value={batch} onChange={(e) => setBatch(e.target.value)} /></label>
          <div className="form-actions"><button type="button" onClick={() => {
            const nodes = batch.split(/\r?\n/).filter((line) => line.trim()).map((name, i) => ({ ...newNode(chapters.length + i), name: name.trim(), units: [] }))
            setChapters([...chapters, ...nodes]); setBatch('')
          }}>批次新增單元</button><button type="button" disabled={!chapter} onClick={() => {
            if (!chapter) return
            editChapter({ units: [...chapter.units, ...batch.split(/\r?\n/).filter((line) => line.trim())
              .map((name, i) => ({ ...newNode(chapter.units.length + i), name: name.trim() }))] }); setBatch('')
          }}>批次新增章節</button><button type="button" onClick={() => {
            setPending((old) => [...old, ...batch.split(/\r?\n/).filter((n) => n.trim()).map((name, i) => ({ ...newNode(old.length + i), name: name.trim() }))]); setBatch('')
          }}>暫存為未分配章節</button></div>
          <fieldset><legend>先貼上章節，再建立單元</legend>
            <p>未分配章節只保存在規劃草稿；歸入單元後才隨計畫一次正式儲存。</p>
            <button type="button" onClick={() => setPendingIds(pending.map((p) => p.id))}>全選章節</button>
            <button type="button" onClick={() => setPendingIds([])}>取消選取章節</button>
            {pending.map((p) => <label className="checkbox-row" key={p.id}><input type="checkbox" checked={pendingIds.includes(p.id)}
              onChange={() => setPendingIds((ids) => ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id])} />{p.name}</label>)}
            {!pending.length && <p>尚無未分配章節。</p>}
            <label>歸入單元名稱<input value={groupName} onChange={(e) => setGroupName(e.target.value)} /></label>
            <button type="button" disabled={!pendingIds.length || !groupName.trim()} onClick={() => {
              try { const result = groupPendingChaptersV11(chapters, pending, pendingIds, groupName, crypto.randomUUID());
                setChapters(result.chapters); setPending(result.pending); setPendingIds([]); setGroupName('');
                setChapterId(result.chapters.at(-1)!.id); setLayer('units'); setError('')
              } catch (e) { setError(teachingErrorV11(e)) }
            }}>建立單元並歸入所選章節</button>
          </fieldset>
        </fieldset>
        {outline && <fieldset disabled={!writable || busy || dirty}><legend>適用班級／更換大綱</legend>
          {data.classes.filter((c) => teachingScopeV11(data, scope.projectId, scope.timetableId, c.id, scope.subjectId)).map((c) =>
            <label key={c.id} className="checkbox-row"><input type="checkbox" checked={classIds.includes(c.id)} onChange={() => setClassIds((ids) => ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id])} />{c.name}</label>)}
          <label>配置生效日期<input type="date" value={effectiveStart} onChange={(e) => setEffectiveStart(e.target.value)} /></label>
          <button onClick={assign} disabled={!classIds.length}>預覽班級配置</button>
          <button onClick={() => setConfirmation({ text: '複製大綱結構，建立全新單元與章節，不複製班級進度及教學紀錄。',
            operation: (host, base) => host.copyOutline(base, { sourceOutlineId: outline.id, outlineId: crypto.randomUUID(),
              revisionId: crypto.randomUUID(), at: new Date().toISOString(), idForNode: () => crypto.randomUUID() }), close: true })}>複製大綱</button>
        </fieldset>}
      </div>
    </div>
    <footer className={`form-actions teaching-sticky-actions teaching-outline-actions layer-${layer}`}><button onClick={() => guard(onClose)} disabled={busy}>關閉</button>
      <button disabled={!writable || busy || !draftLoaded || !!restorable} onClick={() => { void saveDraft().then(() => setNotice('規劃草稿已安全保存，可於重新整理後恢復。')).catch((e) => setError(teachingErrorV11(e))) }}>保留規劃草稿</button>
      <button className="primary-button" disabled={!writable || busy || !draftLoaded || !!restorable} onClick={save}>預覽儲存大綱</button></footer>
    {confirmation && <Modal trapFocus title="確認大綱操作" onClose={() => { if (!busy) setConfirmation(null) }}><p>{confirmation.text}</p>
      {chapters.map((c) => <p key={c.id}>{c.name}：{c.units.map((u) => u.name).join('、')}</p>)}
      <div className="form-actions"><button disabled={busy} onClick={() => setConfirmation(null)}>返回</button><button className="primary-button" disabled={busy} onClick={() => { void commit() }}>確認執行</button></div></Modal>}
    {leaving && <Modal trapFocus title="放棄未儲存變更？" onClose={() => setLeaving(null)}><div className="form-actions">
      <button onClick={() => { try { const key = teachingDraftKeyV11(scope.projectId, scope.timetableId, draftId); if (store.getItem(key) !== draftRaw.current) throw new Error('其他分頁已修改草稿。'); store.removeItem(key);
        if (store.getItem(key) !== null) throw new Error('草稿清除失敗。'); draftRaw.current = null; savedDraft.current = null;
        setChapters(JSON.parse(baseline.current)); setBatch(''); setPending([]); leaving(); setLeaving(null)
      } catch (e) { setError(teachingErrorV11(e)); setLeaving(null) } }}>放棄變更</button>
      <button onClick={() => { void saveDraft().then(() => { leaving(); setLeaving(null) }).catch((e) => { setError(teachingErrorV11(e)); setLeaving(null) }) }}>保留草稿並離開</button>
      <button className="primary-button" onClick={() => setLeaving(null)}>繼續編輯</button></div></Modal>}
  </Modal></div>
}
