import { useRef, useState, type FormEvent } from 'react'
import type { AppDataV9, ResolvedCalendarEventV9 } from '../types/v9'
import type { EventV9Draft, EventV9Scope } from '../data/eventMutationsV9'
import type { useFormalEventManagementV9Adapter } from '../hooks/useFormalEventManagementV9Adapter'
import { toDateKey } from '../lib/date'
import { FiveMinuteTimeField } from './FiveMinuteTimeField'
import { Modal } from './Modal'
const unitDisplay = (unit?: AppDataV9['teachingUnits'][number]) => !unit ? '無效'
  : unit.schoolLevel === 'junior-high' ? '國中部' : unit.schoolLevel === 'senior-high' ? '高中部' : '其他'

type Port = ReturnType<typeof useFormalEventManagementV9Adapter>
type Kind = 'meeting' | 'activity'
type Draft = Omit<EventV9Draft, 'type'> & {
  endDate: string; allDay: boolean; startTime: string; endTime: string
}
type Stage = 'list' | 'create' | 'edit' | 'delete'
const initialDraft = (date: string): Draft => ({ teachingUnitId: '', title: '', date,
  endDate: date, allDay: false, startTime: '12:20', endTime: '13:00',
  location: '', notes: '', color: '#A66D52' })
const fromEvent = (item: Readonly<ResolvedCalendarEventV9>): Draft => ({
  teachingUnitId: item.teachingUnitId, title: item.title, date: item.date,
  endDate: item.endDate ?? item.date, allDay: item.allDay === true,
  startTime: item.startTime ?? '', endTime: item.endTime ?? '',
  location: item.location ?? '', notes: item.notes ?? '', color: item.color,
})
const label = (kind: Kind) => kind === 'meeting' ? '會議' : '活動'

export function FormalEventManagerV9({ data, selection, revision, events, port, onClose, initialEventId = null }: {
  data: AppDataV9
  selection: EventV9Scope
  revision: number
  events: readonly Readonly<ResolvedCalendarEventV9>[]
  port: Port | null
  onClose: () => void
  initialEventId?: string | null
}) {
  const origin = useRef({ ...selection })
  const scopeCurrent = origin.current.projectId === selection.projectId
    && origin.current.timetableId === selection.timetableId
  const initialEvent = events.find((item) => item.id === initialEventId)
  const [stage, setStage] = useState<Stage>(initialEvent ? 'edit' : 'list')
  const [kind, setKind] = useState<Kind>(initialEvent?.type === 'activity' ? 'activity' : 'meeting')
  const [baseKind, setBaseKind] = useState<Kind>(initialEvent?.type === 'activity' ? 'activity' : 'meeting')
  const [eventId, setEventId] = useState<string | null>(initialEvent?.id ?? null)
  const [draft, setDraft] = useState<Draft>(() => initialEvent ? fromEvent(initialEvent) : initialDraft(toDateKey(new Date())))
  const [baseDraft, setBaseDraft] = useState<Draft>(() => initialEvent ? fromEvent(initialEvent) : initialDraft(toDateKey(new Date())))
  const [baseRevision, setBaseRevision] = useState(revision)
  const [selectedUnitId, setSelectedUnitId] = useState('')
  const [minuteTouched, setMinuteTouched] = useState({ startTime: false, endTime: false })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const submitting = useRef(false)
  const selected = events.find((item) => item.id === eventId)
  const project = data.projects.find((item) => item.id === origin.current.projectId && !item.archivedAt)
  const scopeValid = Boolean(project?.term && data.timetables.some((item) => item.id === origin.current.timetableId
    && item.projectId === project.id))
  const units = data.teachingUnits.filter((unit) => unit.projectId === origin.current.projectId
    && data.schools.some((school) => school.id === unit.schoolId && school.projectId === origin.current.projectId))
  const eligibleUnits = units.filter((unit) => draft.date >= unit.startDate
    && (kind === 'meeting' ? draft.date : draft.endDate) <= unit.endDate)
  const chosenUnitId = stage === 'edit' ? draft.teachingUnitId
    : eligibleUnits.some((unit) => unit.id === selectedUnitId) ? selectedUnitId
      : eligibleUnits.length === 1 ? eligibleUnits[0].id : ''
  const writable = Boolean(port?.writable && scopeCurrent && scopeValid)
  const busy = Boolean(port?.pending || submitting.current)
  const dirty = stage === 'create' || stage === 'edit'
    ? JSON.stringify(draft) !== JSON.stringify(baseDraft) || kind !== baseKind : false
  const close = () => {
    if (busy) return
    if (stage === 'delete') { setStage('edit'); return }
    if (stage === 'create' || stage === 'edit') {
      if (dirty && !window.confirm('尚未儲存的事件內容會遺失，確定關閉？')) return
      setStage('list'); setError(''); return
    }
    onClose()
  }
  const openCreate = (nextKind: Kind) => {
    const next = initialDraft(toDateKey(new Date()))
    setDraft(next); setBaseDraft(next); setBaseRevision(revision); setKind(nextKind); setBaseKind(nextKind)
    setSelectedUnitId('')
    setMinuteTouched({ startTime: false, endTime: false })
    setEventId(null); setError(''); setNotice(''); setStage('create')
  }
  const openEdit = (item: Readonly<ResolvedCalendarEventV9>) => {
    const next = fromEvent(item)
    setDraft(next); setBaseDraft(next); setBaseRevision(revision)
    setSelectedUnitId('')
    setMinuteTouched({ startTime: false, endTime: false })
    setEventId(item.id); setKind(item.type as Kind); setBaseKind(item.type as Kind); setError(''); setNotice(''); setStage('edit')
  }
  const submit = async (operation: () => Promise<{ selectionCurrent: boolean }>, success: string) => {
    if (busy || !writable || revision !== baseRevision) {
      setError('資料已更新或目前無法寫入；請關閉後重新開啟。'); return
    }
    submitting.current = true
    setError('')
    try {
      const result = await operation()
      if (!result.selectionCurrent) { onClose(); return }
      setStage('list'); setNotice(success)
    } catch (cause) {
      const code = cause !== null && typeof cause === 'object' && 'code' in cause ? cause.code : null
      setError(code === 'rollback-failure' || code === 'post-write-state-unknown'
        ? '儲存狀態無法確認，已暫停寫入。請依資料復原畫面檢查。'
        : '事件尚未確認儲存；請檢查資料與儲存狀態後再操作。')
    } finally { submitting.current = false }
  }
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const validMinute = (field: 'startTime' | 'endTime') => Number(draft[field].slice(3)) % 5 === 0
      || (stage === 'edit' && !minuteTouched[field]
        && draft[field].slice(3) === baseDraft[field].slice(3))
    const endDate = kind === 'activity' ? draft.endDate : draft.date
    if (!port || !chosenUnitId || !draft.title.trim() || endDate < draft.date
      || ((kind === 'meeting' || !draft.allDay) && (!draft.startTime || !draft.endTime
        || `${endDate}T${draft.endTime}` <= `${draft.date}T${draft.startTime}`
        || !validMinute('startTime') || !validMinute('endTime')))) {
      setError('請確認名稱、日期、時間與合法的學制歸屬。'); return
    }
    const next: Omit<EventV9Draft, 'type'> = {
      teachingUnitId: chosenUnitId, title: draft.title.trim(), date: draft.date,
      ...(kind === 'activity' && endDate !== draft.date && { endDate }),
      ...(kind === 'activity' && draft.allDay ? { allDay: true }
        : { startTime: draft.startTime, endTime: draft.endTime }),
      location: draft.location, notes: draft.notes, color: draft.color,
    }
    void submit(() => stage === 'create'
      ? kind === 'meeting' ? port.createMeeting(next) : port.createActivity(next)
      : kind === 'meeting' ? port.updateMeeting(eventId!, next) : port.updateActivity(eventId!, next),
    '事件已儲存至此裝置。')
  }
  const confirmDelete = () => {
    if (!port || !selected || selected.date !== draft.date || selected.title !== baseDraft.title) {
      setError('事件資料已變更；請關閉後重新開啟。'); return
    }
    void submit(() => kind === 'meeting' ? port.deleteMeeting(selected.id) : port.deleteActivity(selected.id),
      '事件已刪除並儲存至此裝置。')
  }
  const changeTime = (field: 'startTime' | 'endTime', part: 'hour' | 'minute', value: string) => {
    if (part === 'minute') setMinuteTouched((current) => ({ ...current, [field]: true }))
    setDraft((current) => ({ ...current, [field]: part === 'hour'
      ? `${value}:${current[field].slice(3)}` : `${current[field].slice(0, 2)}:${value}` }))
  }
  const sorted = [...events].sort((left, right) => `${left.date}${left.startTime ?? ''}`.localeCompare(`${right.date}${right.startTime ?? ''}`))
  return <Modal title="會議與活動" subtitle="目前教師課表的一次性行程" onClose={close}>
    {stage === 'list' && <div className="formal-event-manager">
      {!scopeCurrent || !scopeValid
        ? <p className="settings-empty">請先選擇有效的專案與教師課表。</p>
        : sorted.length === 0 ? <p className="settings-empty">目前沒有會議或活動。</p>
          : sorted.map((item) => <div className="event-row" key={item.id}>
            <div className="event-date"><strong>{item.date.slice(5).replace('-', '/')}</strong><span>{item.allDay ? '全天' : item.startTime}</span></div>
            <i style={{ background: item.color }} />
            <div><strong>{item.title}</strong><span>{label(item.type as Kind)}・{item.date !== (item.endDate ?? item.date) ? `${item.date}–${item.endDate}・` : ''}{item.allDay ? '全天' : `${item.startTime}–${item.endTime}`}</span></div>
            <button type="button" disabled={!scopeCurrent || busy} onClick={() => openEdit(item)}>
              {writable ? '編輯' : '查看'}</button>
          </div>)}
      {notice && <p role="status" className="settings-empty">{notice}</p>}
      <div className="form-actions formal-event-actions"><button type="button" onClick={onClose}>關閉</button>
        <button type="button" className="primary-button" disabled={!writable || busy || units.length === 0}
          onClick={() => openCreate('meeting')}>新增</button></div>
    </div>}
    {(stage === 'create' || stage === 'edit') && <form className="form-grid" onSubmit={save}>
      <p className="full">{stage === 'create' ? `新增${label(kind)}` : `編輯${label(kind)}`}</p>
      <label className="full">事件名稱<input value={draft.title} required disabled={!writable || busy}
        onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
      <label>{kind === 'activity' ? '起日' : '日期'}<input type="date" value={draft.date} required disabled={!writable || busy}
        onChange={(event) => { setDraft({ ...draft, date: event.target.value,
          endDate: draft.endDate === draft.date ? event.target.value : draft.endDate }); setSelectedUnitId('') }} /></label>
      {kind === 'activity' && <label>迄日<input type="date" value={draft.endDate} required disabled={!writable || busy}
        onChange={(event) => { setDraft({ ...draft, endDate: event.target.value }); setSelectedUnitId('') }} /></label>}
      <label>類型<select value={kind} disabled={stage === 'edit' || !writable || busy}
        onChange={(event) => { setKind(event.target.value as Kind); setError('') }}>
        <option value="meeting">會議</option><option value="activity">活動</option></select></label>
      {kind === 'activity' && <label className="full checkbox-row formal-event-all-day"><input type="checkbox" checked={draft.allDay}
        disabled={!writable || busy} onChange={(event) => setDraft({ ...draft,
          allDay: event.target.checked,
          startTime: event.target.checked ? draft.startTime : draft.startTime || '12:20',
          endTime: event.target.checked ? draft.endTime : draft.endTime || '13:00' })} /> 全天活動</label>}
      {!(kind === 'activity' && draft.allDay) && <div className="full one-off-time-grid formal-event-time-grid">
        {(['startTime', 'endTime'] as const).map((field) => <FiveMinuteTimeField key={field}
          label={field === 'startTime' ? '開始' : '結束'} hour={draft[field].slice(0, 2)}
          minute={draft[field].slice(3)} disabled={!writable || busy}
          legacyMinute={stage === 'edit' && !minuteTouched[field] ? baseDraft[field].slice(3) : undefined}
          onHourChange={(value) => changeTime(field, 'hour', value)}
          onMinuteChange={(value) => changeTime(field, 'minute', value)} />)}
      </div>}
      <label className="full">地點<input value={draft.location ?? ''} disabled={!writable || busy}
        onChange={(event) => setDraft({ ...draft, location: event.target.value })} /></label>
      <label className="full">備註<input value={draft.notes ?? ''} disabled={!writable || busy}
        onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
      {stage === 'create' && eligibleUnits.length > 1 && <label className="full">學制
        <select aria-label="選擇學制" value={selectedUnitId} required disabled={!writable || busy}
          onChange={(event) => setSelectedUnitId(event.target.value)}>
          <option value="">請選擇學制</option>
          {eligibleUnits.map((unit) => <option key={unit.id} value={unit.id}>
            {data.schools.find((school) => school.id === unit.schoolId)?.name}・{unitDisplay(unit)}</option>)}
        </select></label>}
      {stage === 'create' && eligibleUnits.length === 0
        && <p className="form-error full" role="alert">此日期沒有可用的學制。</p>}
      {stage === 'create' && eligibleUnits.length > 1 && !chosenUnitId
        && <p className="form-error full" role="alert">請明確選擇此事件所屬的學制。</p>}
      {stage === 'create' && eligibleUnits.length === 1
        && <p className="full">所屬學制：{unitDisplay(eligibleUnits[0])}</p>}
      {stage === 'edit' && <p className="full">所屬學制：{unitDisplay(units.find((unit) => unit.id === draft.teachingUnitId))}</p>}
      {!scopeCurrent && <p className="form-error full" role="alert">已切換課表；請關閉後重新開啟事件。</p>}
      {revision !== baseRevision && <p className="form-error full" role="alert">事件資料已更新；請關閉後重新開啟。</p>}
      {error && <p className="form-error full" role="alert">{error}</p>}
      <div className="form-actions full">
        {stage === 'edit' && <button type="button" className="danger-button" disabled={!writable || busy}
          onClick={() => { if (dirty && !window.confirm('尚未儲存的變更會遺失，確定繼續刪除？')) return
            setError(''); setStage('delete') }}>刪除事件</button>}
        <button type="button" onClick={close} disabled={busy}>返回</button>
        <button type="submit" className="primary-button" disabled={!writable || busy || !chosenUnitId
          || revision !== baseRevision}>{busy ? '正在儲存…' : '儲存'}</button></div>
    </form>}
    {stage === 'delete' && <div className="form-grid">
      <p className="full">永久刪除「{baseDraft.title}」？</p>
      <p className="full">日期：{baseDraft.date}</p>
      {revision !== baseRevision && <p className="form-error full" role="alert">事件資料已更新；請關閉後重新開啟。</p>}
      {error && <p className="form-error full" role="alert">{error}</p>}
      <div className="form-actions full"><button type="button" disabled={busy} onClick={() => setStage('edit')}>取消</button>
        <button type="button" className="danger-outline" disabled={!writable || busy || revision !== baseRevision}
          onClick={confirmDelete}>{busy ? '正在確認…' : '確認刪除事件'}</button></div>
    </div>}
  </Modal>
}
