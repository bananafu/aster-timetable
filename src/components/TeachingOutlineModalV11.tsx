import { useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Modal } from './Modal'
import type { OutlineChapterV11, OutlineUnitV11, TeachingScopeV11, TeachingDraftLocalV1 } from '../types/v11'
import type { V11HostSnapshot } from '../data/teachingHostV11'
import { V11_ACTIVATION_KEY, type V11Receipt } from '../data/storageV11'
import { previewOutlineBatchV11 } from '../data/teachingPresentationV11'
import { previewOutlineAssignmentV11 } from '../data/teachingDomainV11'
import { teachingErrorV11, teachingOutlineNameV11, teachingScopeV11, type TeachingOperationV11 } from '../teachingUIV11'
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
  const [name, setName] = useState('')
  const baselineName = useRef('')
  const baseline = useRef('[]')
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
  const [effectiveStart, setEffectiveStart] = useState(unit.startDate)
  const drag = useRef<{ kind: 'chapter' | 'unit'; id: string } | null>(null)
  const outline = outlines.find((o) => o.id === selected)
  const chapter = chapters.find((c) => c.id === chapterId)
  const section = chapter?.units.find((u) => u.id === sectionId)
  const dirty = name !== baselineName.current || JSON.stringify(chapters) !== baseline.current || !!batch.trim() || pending.length > 0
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
  const saveDraft = async (base = snapshot, payload: OutlinePlanningPayloadV11 = { kind: 'outline-planning', selected, name, chapters, pending, batch }) => {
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
    const nextName = outlines.find((o) => o.id === id)?.name ?? ''
    setName(nextName); baselineName.current = nextName
    setCreating(id === null); setChapterId(null); setSectionId(null); setPanel('plan'); setBatchMode(null)
    setBatch(''); setPending([]); setPendingIds([]); setError(''); setNotice('')
  })
  const navigate = (next: 'list' | 'plan' | 'unit' | 'section') => {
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
  const addSection = () => {
    if (!chapter) return
    const next = newNode(chapter.units.length)
    editChapter({ units: [...chapter.units, next] }); setSectionId(next.id); setBatchMode(null); setPanel('section')
  }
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
    if ((creating || outline?.name !== undefined || name !== '') && !name.trim()) { setError('請填寫課程計畫名稱。'); return }
    if (chapters.some((c) => !c.name.trim() || c.units.some((u) => !u.name.trim()))) { setError('單元與章節名稱不可空白。'); return }
    if (batch.trim()) { setError('請先加入批次貼上的內容，再儲存。'); return }
    const affected = outline ? previewOutlineBatchV11(data, outline.id, chapters) : null
    const contentChanged = JSON.stringify(chapters) !== baseline.current
    const input = outline && contentChanged ? { outlineId: outline.id, revisionId: crypto.randomUUID(), expectedRevisionId: outline.currentRevisionId,
      chapters, at, confirmed: true as const } : null
    if (outline && !contentChanged && name === baselineName.current) { setNotice('沒有未儲存的計畫變更。'); return }
    setConfirmation({ text: outline
      ? `${name.trim() ? `儲存計畫名稱「${name.trim()}」。` : ''}${contentChanged ? `發布單元／章節新版本。相關班級：${affected?.affectedClassIds.map((id) => data.classes.find((c) => c.id === id)?.name).join('、') || '尚無'}。原版本與歷史保留；各班需經配置確認後才套用新版。移除的單元／章節：${affected?.removedNodeIds.length ?? 0} 項。` : '原班級配置、內容版本與教學歷史保持不變。'}`
      : `建立課程計畫「${name.trim()}」，單元與章節將一次儲存。`,
      operation: outline ? name.trim()
        ? (host, base) => host.saveOutline(base, { outlineId: outline.id, name, expectedRaw: JSON.stringify(outline), confirmed: true,
          revision: input ?? undefined })
        : (host, base) => host.publishOutline(base, input!)
        : (host, base) => host.createOutline(base,
          { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), ...scope, name, chapters, at }), close: !!outline && !pending.length })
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
    setConfirmation({ text: `自 ${effectiveStart} 起將此計畫套用至 ${classIds.map((id) => data.classes.find((c) => c.id === id)?.name).join('、')}。保留原計畫配置及 ${history.length} 筆歷史紀錄；既有狀態不複製到新配置。`,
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
        if (pending.length) await saveDraft(next, { kind: 'outline-planning', selected: nextSelected, name, chapters, pending, batch: '' })
        else if (savedDraft.current && draftRaw.current) {
          await clearTeachingDraftAfterReceiptV11(store, savedDraft.current, draftRaw.current, receipt)
          draftRaw.current = null; savedDraft.current = null
        }
      } catch (e) { draftConfirmed = false; setError(`正式操作已取得儲存確認，草稿整理失敗，請保留並核對草稿：${teachingErrorV11(e)}`) }
      if (confirmation.close && draftConfirmed) onClose()
      else if (!outline && !pending.length) { baseline.current = JSON.stringify(chapters); setSelected(nextSelected); setCreating(false); setBatch(''); setBatchMode(null); setPanel('plan'); setNotice('已儲存，可繼續配置班級。') }
      else { baseline.current = JSON.stringify(chapters); setSelected(nextSelected); setCreating(false); setBatch(''); setBatchMode(null); setPanel('plan'); setNotice('已儲存，可繼續配置班級或建立課程計畫。') }
      setConfirmation(null)
      const committedName = next.data.courseOutlines.find((o) => o.id === nextSelected)?.name ?? ''
      setName(committedName); baselineName.current = committedName
    } catch (e) { setError(teachingErrorV11(e)); setConfirmation(null) }
    finally { busyRef.current = false; setBusy(false) }
  }
  const fields = (node: OutlineUnitV11, update: (patch: Partial<OutlineUnitV11>) => void, kind: string) => <div className="outline-field-grid">
    <label className="outline-field-wide">{kind}名稱<input value={node.name} onChange={(e) => update({ name: e.target.value })} /></label>
    <label>{kind}預計授課節數<input type="number" min="0" step="any" value={node.plannedLessons ?? ''} onChange={(e) => update({ plannedLessons: e.target.value ? Number(e.target.value) : undefined })} /></label>
    <label className="outline-field-wide">{kind}備註<textarea value={node.note} onChange={(e) => update({ note: e.target.value })} /></label>
  </div>
  const names = batch.split(/\r?\n/).map((name) => name.trim()).filter(Boolean)
  const batchInput = (label: string) => <label className="outline-batch-input">{label}<textarea value={batch} onChange={(e) => setBatch(e.target.value)} placeholder="每行一個名稱" /></label>
  const outlineSummary = (id: string) => data.outlineRevisions.find((r) => r.id === outlines.find((o) => o.id === id)?.currentRevisionId)?.chapters.map((c) => c.name).join('、') || '空白課程計畫'
  const tree = () => <div className="outline-tree" aria-label="單元與章節">{chapters.map((c) => <div className="outline-tree-unit" key={c.id}>
    <button type="button" aria-label={'編輯單元 ' + (c.name || '未命名')} aria-pressed={chapterId === c.id && panel === 'unit'} onClick={() => { if (batch.trim()) { setError('請先加入或清除目前輸入的批次名稱。'); return }; setChapterId(c.id); setSectionId(null); navigate('unit') }}>{c.name || '未命名單元'}</button>
    {c.units.map((u) => <button type="button" className="outline-tree-section" key={u.id} aria-label={'編輯章節 ' + (u.name || '未命名')} aria-pressed={sectionId === u.id && panel === 'section'} onClick={() => { if (batch.trim()) { setError('請先加入或清除目前輸入的批次名稱。'); return }; setChapterId(c.id); setSectionId(u.id); navigate('section') }}>{u.name || '未命名章節'}</button>)}
  </div>)}</div>
  return <div className="teaching-modal teaching-outline-modal"><Modal trapFocus title="學期課程計畫" onClose={() => guard(onClose)}>
    <div className={'teaching-outline-layout panel-' + panel}>
      <aside className="teaching-outline-list" aria-label="課程計畫清單">
        <div className="outline-list-heading"><h3>課程計畫</h3><button type="button" className="outline-create-button" aria-pressed={creating} disabled={!writable || busy} onClick={() => choose(null)}>建立課程計畫</button></div>
        {restorable && <section className="outline-message" role="status"><p>{restorable.stale ? '計畫草稿的資料已變更，請核對後再繼續。' : '找到尚未完成的課程計畫草稿。'}</p>
          <div className="outline-inline-actions"><button disabled={restorable.stale || !restorable.payload} onClick={() => { const p = restorable.payload!;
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
        {creating && <div className="outline-plan-item"><button type="button" className="outline-plan-choice" aria-label="尚未儲存的課程計畫" aria-pressed={true} onClick={() => navigate('plan')}><strong>{name || '新課程計畫'}</strong><small>尚未儲存</small></button>{tree()}</div>}
        {outlines.map((o) => <div className="outline-plan-item" key={o.id}>
          <button type="button" className="outline-plan-choice" aria-label={teachingOutlineNameV11(o)} aria-pressed={o.id === selected} onClick={() => choose(o.id)}>
            <strong>{teachingOutlineNameV11(o)}</strong><small>{outlineSummary(o.id)}</small>
          </button>
          {o.id === selected && tree()}
        </div>)}
      </aside>
      <div className="teaching-outline-editor">
        {panel !== 'list' && <button type="button" className="teaching-mobile-back" disabled={busy} onClick={() => panel === 'plan' ? guard(() => setPanel('list')) : navigate(panel === 'section' ? 'unit' : 'plan')}><ArrowLeft size={18} aria-hidden="true" />返回{panel === 'section' ? '單元' : panel === 'unit' ? '課程計畫' : '課程計畫清單'}</button>}
        {notice && <p className="outline-message" role="status">{notice}</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        {panel === 'list' && <section className="outline-empty-workspace"><h3>選擇課程計畫</h3><p>從左側選擇計畫，或建立一份新計畫。</p></section>}
        {panel !== 'list' && <fieldset disabled={!writable || busy || !draftLoaded || !!restorable} className="teaching-outline-fields">
          {panel === 'plan' && <>
            <div className="outline-workspace-heading"><span>{creating ? '課程計畫' : teachingOutlineNameV11(outline ?? {})}</span><h3>{creating ? '建立課程計畫' : '計畫設定'}</h3><p>管理單元、章節與適用班級。</p></div>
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
                  <button type="button" disabled={!pendingIds.length || !groupName.trim()} onClick={() => { try { const result = groupPendingChaptersV11(chapters, pending, pendingIds, groupName, crypto.randomUUID()); setChapters(result.chapters); setPending(result.pending); setPendingIds([]); setGroupName(''); setChapterId(result.chapters.at(-1)!.id); setError('') } catch (e) { setError(teachingErrorV11(e)) } }}>建立單元並歸入所選章節</button></>}
              </div>}
            </section>
            {outline && <section className="outline-section outline-assignment"><div className="outline-section-heading"><div><h4>適用班級</h4><p>儲存計畫後可配置或更換。</p></div></div>
              <fieldset disabled={dirty}><div className="outline-class-grid">{data.classes.filter((c) => teachingScopeV11(data, scope.projectId, scope.timetableId, c.id, scope.subjectId)).map((c) => <label key={c.id} className="checkbox-row"><input type="checkbox" checked={classIds.includes(c.id)} onChange={() => setClassIds((ids) => ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id])} />{c.name}</label>)}</div>
                <label>配置生效日期<input type="date" value={effectiveStart} onChange={(e) => setEffectiveStart(e.target.value)} /></label>
                <div className="outline-inline-actions"><button type="button" disabled={!classIds.length} onClick={assign}>預覽班級配置</button><button type="button" onClick={() => { if (!name.trim()) { setError('請填寫課程計畫名稱，再複製計畫。'); return }; setConfirmation({ text: `複製計畫「${name.trim()}」的單元與章節，建立新計畫；班級進度及紀錄不會複製。`, operation: (host, base) => host.copyOutline(base, { sourceOutlineId: outline.id, name, outlineId: crypto.randomUUID(), revisionId: crypto.randomUUID(), at: new Date().toISOString(), idForNode: () => crypto.randomUUID() }), close: true }) }}>複製計畫</button></div>
              </fieldset>
            </section>}
          </>}
          {panel === 'unit' && chapter && <><div className="outline-workspace-heading"><span>單元設定</span><h3>{chapter.name || '新增單元'}</h3><p>編輯單元後，加入所屬章節。</p></div>
            {fields(chapter, editChapter, '單元')}
            <div className="outline-inline-actions"><button type="button" className="outline-danger" onClick={() => { setChapters(ordered(chapters.filter((c) => c.id !== chapter.id))); setChapterId(null); setPanel('plan') }}>移除單元</button></div>
            <section className="outline-section"><div className="outline-section-heading"><div><h4>章節</h4><p>預計授課節數合計 {chapter.units.reduce((sum, u) => sum + (u.plannedLessons ?? 0), 0)} 節</p></div><button type="button" onClick={addSection}>新增章節</button></div>
              {!chapter.units.length && <p className="outline-muted">尚無章節，可逐筆或批次新增。</p>}
              <div className="outline-node-list">{chapter.units.map((u) => <div className="outline-node-row" key={u.id} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (drag.current?.kind === 'unit') move('unit', drag.current.id, u.order); drag.current = null }}>
                <button type="button" className="outline-drag" draggable aria-label={'拖曳章節 ' + (u.name || '未命名')} onDragStart={(e) => { drag.current = { kind: 'unit', id: u.id }; e.dataTransfer.setData('text/plain', u.id) }} onDragEnd={() => { drag.current = null }}>↕</button>
                <button type="button" className="outline-node-choice" aria-label={u.name || '未命名章節'} onClick={() => { setSectionId(u.id); navigate('section') }}>{u.name || '未命名章節'}</button>{sortButtons('unit', u, chapter.units.length)}
              </div>)}</div>
              <div className="outline-tool-choices"><button type="button" aria-expanded={batchMode === 'sections'} onClick={() => openBatch('sections')}>批次新增章節</button></div>
              {batchMode === 'sections' && <div className="outline-tool-panel"><h5>批次新增章節</h5>{batchInput('批次章節名稱（每行一個）')}<button type="button" disabled={!names.length} onClick={() => { editChapter({ units: [...chapter.units, ...names.map((name, i) => ({ ...newNode(chapter.units.length + i), name }))] }); setBatch(''); setBatchMode(null) }}>加入章節</button></div>}
            </section>
          </>}
          {panel === 'section' && chapter && section && <><div className="outline-workspace-heading"><span>{chapter.name || '單元'} / 章節設定</span><h3>{section.name || '新增章節'}</h3></div>{fields(section, (patch) => editUnit(section.id, patch), '章節')}
            <div className="outline-inline-actions"><button type="button" className="outline-danger" onClick={() => { editChapter({ units: ordered(chapter.units.filter((u) => u.id !== section.id)) }); setSectionId(null); setPanel('unit') }}>移除章節</button></div>
          </>}
        </fieldset>}
      </div>
    </div>
    <footer className={'form-actions teaching-sticky-actions teaching-outline-actions panel-' + panel}><button onClick={() => guard(onClose)} disabled={busy}>關閉</button>
      {panel !== 'list' && <><button disabled={!writable || busy || !draftLoaded || !!restorable} onClick={() => { void saveDraft().then(() => setNotice('規劃草稿已安全保存，可於重新整理後恢復。')).catch((e) => setError(teachingErrorV11(e))) }}>保留規劃草稿</button>
      <button className="primary-button" disabled={!writable || busy || !draftLoaded || !!restorable || (!creating && !outline)} onClick={save}>預覽儲存計畫</button></>}</footer>
    {confirmation && <Modal trapFocus title="確認計畫操作" onClose={() => { if (!busy) setConfirmation(null) }}><p>{confirmation.text}</p>
      {chapters.map((c) => <p key={c.id}>{c.name}：{c.units.map((u) => u.name).join('、')}</p>)}
      <div className="form-actions"><button disabled={busy} onClick={() => setConfirmation(null)}>返回</button><button className="primary-button" disabled={busy} onClick={() => { void commit() }}>確認執行</button></div></Modal>}
    {leaving && <Modal trapFocus title="放棄未儲存變更？" onClose={() => setLeaving(null)}><div className="form-actions">
      <button onClick={() => { try { const key = teachingDraftKeyV11(scope.projectId, scope.timetableId, draftId); if (store.getItem(key) !== draftRaw.current) throw new Error('其他分頁已修改草稿。'); store.removeItem(key);
        if (store.getItem(key) !== null) throw new Error('草稿清除失敗。'); draftRaw.current = null; savedDraft.current = null;
        setChapters(JSON.parse(baseline.current)); setName(baselineName.current); setBatch(''); setPending([]); leaving(); setLeaving(null)
      } catch (e) { setError(teachingErrorV11(e)); setLeaving(null) } }}>放棄變更</button>
      <button onClick={() => { void saveDraft().then(() => { leaving(); setLeaving(null) }).catch((e) => { setError(teachingErrorV11(e)); setLeaving(null) }) }}>保留草稿並離開</button>
      <button className="primary-button" onClick={() => setLeaving(null)}>繼續編輯</button></div></Modal>}
  </Modal></div>
}
