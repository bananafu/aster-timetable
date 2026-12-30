import { SubjectColorBadge } from './SubjectColorBadge'
import { useEffect, useMemo, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react'
import type { ScheduleViewPreference } from '../lib/scheduleDisplay'
import { AlertTriangle, MapPin } from 'lucide-react'
import { EventItem } from './OverviewCalendar'
import { ActivityBarSegments } from './ActivityBarSegments'
import { activityBarRows, isActivityBar, weekendOnlyActivities } from '../lib/activityWeek'
import { addDays, dayNames, formatShortDate, toDateKey } from '../lib/date'
import { useLocalTodayKey } from '../hooks/useLocalTodayKey'
import { createLessonDragIntent, createResolvedLessonDragIntent, type LessonDragIntent, type ScheduleDragUnit } from '../lib/lessonDrag'
import { LessonDropTargets } from './LessonDropTargets'
import { isActualTeachingOccurrence, scheduleReadStatusMessage, type ScheduleDisplayDay,
  type ScheduleDisplayOccurrence, type ScheduleDisplaySchool,
  type ScheduleDisplayTeachingUnit, type ScheduleDisplayEvent } from '../lib/scheduleDisplay'
import { resolveProjectWeek, type ResolvedScheduleOccurrence } from '../lib/scheduleV4'
import type { V9ReadStatus } from '../lib/scheduleV9'
import type { AppDataV4, TeachingUnit } from '../types'

type ScheduleScope = 'all' | 'school'
const weekDayLabels = ['週日', ...dayNames, '週六']
type UnitOption = Pick<TeachingUnit, 'id' | 'schoolId' | 'schoolLevel' | 'name'>
const unitLabel = (unit: UnitOption, units: readonly UnitOption[]) => {
  const peers = units.filter((item) => item.schoolId === unit.schoolId && item.schoolLevel === unit.schoolLevel)
  const base = unit.schoolLevel === 'junior-high' ? '國中部' : unit.schoolLevel === 'senior-high' ? '高中部' : '其他'
  return peers.length > 1 ? `${base}（${peers.findIndex((p) => p.id === unit.id) + 1}）` : base
}

interface LegacyProps {
  mode?: 'legacy'
  data: AppDataV4
  weekDays: Date[]
  projectId?: string | null
  timetableId?: string
  onLessonClick?: (lessonId: string, date: string, overrideId?: string) => void
  onLessonDrop?: (intent: LessonDragIntent) => void
  onOneOffClick?: (oneOffId: string) => void
}

interface ResolvedProps {
  dragUnits?: readonly ScheduleDragUnit[]
  viewPreference?: ScheduleViewPreference
  onViewPreferenceChange?: (view: ScheduleViewPreference) => void
  teachingShortcut?: (occurrence: ScheduleDisplayOccurrence) => ReactNode
  mode: 'resolved'
  projectId?: string
  timetableId?: string
  weekDays: Date[]
  readStatus: V9ReadStatus
  days: readonly ScheduleDisplayDay[]
  events?: readonly ScheduleDisplayEvent[]
  onActivityClick?: (eventId: string) => void
  schools: readonly ScheduleDisplaySchool[]
  teachingUnits: readonly ScheduleDisplayTeachingUnit[]
  onHeaderTeachingUnitChange?: (teachingUnitId: string | null, schoolId: string | null) => void
  onLessonClick?: (lessonId: string, date: string, overrideId?: string) => void
  onLessonDrop?: (intent: LessonDragIntent) => void
  onOneOffClick?: (oneOffId: string) => void
}

type Props = LegacyProps | ResolvedProps
type LessonView = { lesson: ScheduleDisplayOccurrence; legacy?: ResolvedScheduleOccurrence }
type DayView = { date: Date; lessons: LessonView[] }

function minutes(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

function isShortBreak(previous: ScheduleDisplayOccurrence | undefined, current: ScheduleDisplayOccurrence) {
  if (!previous || !isActualTeachingOccurrence(previous) || !isActualTeachingOccurrence(current)) return false
  const gap = minutes(current.startTime) - minutes(previous.endTime)
  return gap >= 5 && gap <= 20
}

function LessonCard({ lesson, previous, onClick, draggable, readOnly, onDragStart, onDragEnd, onDragOver, onDrop }: { lesson: ScheduleDisplayOccurrence; previous?: ScheduleDisplayOccurrence; onClick?: () => void; draggable?: boolean; readOnly: boolean; onDragStart?: (event: DragEvent<HTMLButtonElement>) => void; onDragEnd?: () => void; onDragOver?: (event: DragEvent<HTMLButtonElement>) => void; onDrop?: (event: DragEvent<HTMLButtonElement>) => void }) {
  const style = { '--subject-color': lesson.subjectColor, '--school-color': lesson.schoolColor } as CSSProperties
  const hasConflict = isActualTeachingOccurrence(lesson) && lesson.hasConflict
  const statusLabel = lesson.kind === 'one-off' ? lesson.purpose === 'make-up' ? '補課' : lesson.purpose === 'substitute' ? '代課' : '單日新增'
    : lesson.status === 'cancelled' ? '單日取消' : lesson.status === 'replaced' ? '單日替換' : lesson.status === 'moved'
      ? lesson.movementRole === 'source' ? '已調離' : lesson.movementRole === 'target' ? '調入' : '單日移動' : null
  return <button type="button"
    className={`multi-lesson-card ${lesson.kind === 'recurring' ? lesson.status : 'one-off'} ${hasConflict ? 'conflict' : ''} ${isShortBreak(previous, lesson) ? 'short-break' : ''}`}
    style={style}
    onClick={onClick}
    disabled={!onClick}
    aria-label={readOnly ? `課程 ${lesson.subjectName}・${lesson.className}${statusLabel ? `・${statusLabel}` : ''}`
      : `${lesson.kind === 'one-off' ? '編輯單日課程' : '編輯'} ${lesson.subjectName}・${lesson.className}`}
    draggable={draggable}
    onDragStart={onDragStart}
    onDragEnd={onDragEnd}
    onDragOver={onDragOver}
    onDrop={onDrop}
  >
    <div className="multi-lesson-time"><strong>{lesson.kind === 'one-off' && lesson.timeMode === 'custom' ? '自訂時間' : lesson.periodLabel}</strong><span>{lesson.startTime}–{lesson.endTime}</span></div>
    <div className="multi-lesson-body">
      <div className="multi-lesson-title"><SubjectColorBadge color={lesson.subjectColor}>{lesson.subjectName}</SubjectColorBadge>{statusLabel && <em>{statusLabel}</em>}{hasConflict && <em className="conflict-label"><AlertTriangle size={12} />衝堂</em>}</div>
      <span>{lesson.className}</span>
      <small>{lesson.schoolName}</small>
      {lesson.room && <small><MapPin size={11} />{lesson.room}</small>}
    </div>
  </button>
}

function legacyOccurrence(lesson: ResolvedScheduleOccurrence): ScheduleDisplayOccurrence {
  return { key: lesson.occurrenceKey, id: lesson.id, kind: lesson.kind, date: lesson.date,
    startTime: lesson.startTime, endTime: lesson.endTime, teachingUnitId: lesson.teachingUnitId,
    schoolId: lesson.schoolId, schoolName: lesson.schoolName, schoolColor: lesson.schoolColor,
    teachingUnitName: lesson.teachingUnitName, subjectName: lesson.subjectName,
    subjectColor: lesson.subjectColor, className: lesson.className, room: lesson.room,
    hasConflict: lesson.hasConflict, status: lesson.kind === 'recurring' ? lesson.status : undefined,
    overrideId: lesson.kind === 'recurring' ? lesson.overrideId : undefined,
    periodLabel: 'periodLabel' in lesson ? lesson.periodLabel : undefined,
    purpose: lesson.kind === 'one-off' ? lesson.purpose : undefined,
    timeMode: lesson.kind === 'one-off' ? lesson.timeMode : undefined }
}

export function MultiSchoolSchedule(props: Props) {
  const resolved = props.mode === 'resolved'
  const todayKey = useLocalTodayKey(resolved)
  const legacyData = resolved ? null : props.data
  const resolvedDays = resolved ? props.days : null
  const resolvedEvents = resolved ? props.events ?? [] : []
  const resolvedSchools = resolved ? props.schools : null
  const resolvedUnits = resolved ? props.teachingUnits : null
  const weekDays = props.weekDays
  const requestedProjectId = props.projectId
  const timetableId = props.timetableId
  const onLessonClick = props.onLessonClick
  const onLessonDrop = props.onLessonDrop
  const onOneOffClick = props.onOneOffClick
  const onHeaderTeachingUnitChange = resolved ? props.onHeaderTeachingUnitChange : undefined
  const preference = resolved ? props.viewPreference : undefined
  const onViewPreferenceChange = resolved ? props.onViewPreferenceChange : undefined
  // Preserve the established weekly view. Teaching capability never chooses a view.
  const [localView, setLocalView] = useState<ScheduleViewPreference>(() => {
    const today = new Date(`${todayKey ?? toDateKey(new Date())}T12:00:00`)
    return { scope: 'all', showWeekend: false, dayMode: false, selectedDay: today.getDay() }
  })
  const view = preference ?? localView
  const { scope, showWeekend, dayMode, selectedDay } = view
  const changeView = (patch: Partial<ScheduleViewPreference>) => {
    const next = { ...view, ...patch }
    setLocalView(next); onViewPreferenceChange?.(next)
  }
  const setScope = (scope: ScheduleScope) => changeView({ scope })
  const setShowWeekend = (showWeekend: boolean) => changeView({ showWeekend })
  const setDayMode = (dayMode: boolean) => changeView({ dayMode })
  const setSelectedDay = (selectedDay: number) => changeView({ selectedDay })
  const projectId = resolved ? requestedProjectId
    : requestedProjectId === undefined ? legacyData!.activeProjectId : requestedProjectId
  const schools = useMemo<readonly ScheduleDisplaySchool[]>(() => resolved ? resolvedSchools!
    : legacyData!.schools.filter((item) => item.projectId === projectId).map(({ id, name }) => ({ id, name })),
  [legacyData, projectId, resolved, resolvedSchools])
  const units = useMemo<readonly UnitOption[]>(() => resolved ? resolvedUnits!
    : legacyData!.teachingUnits.filter((item) => item.projectId === projectId),
  [legacyData, projectId, resolved, resolvedUnits])
  const [schoolId, setSchoolId] = useState(() => schools[0]?.id ?? '')
  const [unitId, setUnitId] = useState('all')
  const [draggedLesson, setDraggedLesson] = useState<LessonView | null>(null)
  const [dragFeedback, setDragFeedback] = useState('')

  useEffect(() => {
    setSchoolId(schools[0]?.id ?? '')
    setUnitId('all')
  }, [projectId, schools])
  useEffect(() => { setDraggedLesson(null); setDragFeedback('') }, [timetableId])
  useEffect(() => {
    const cancelDrag = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && draggedLesson) { setDraggedLesson(null); setDragFeedback('已取消拖曳，沒有修改任何資料。') }
    }
    window.addEventListener('keydown', cancelDrag)
    return () => window.removeEventListener('keydown', cancelDrag)
  }, [draggedLesson])
  const headerTeachingUnitId = scope === 'school' && unitId !== 'all'
    && units.some((item) => item.id === unitId && item.schoolId === schoolId) ? unitId : null
  const headerSchoolId = scope === 'school' && schools.some((item) => item.id === schoolId) ? schoolId : null
  const visibleEvents = resolvedEvents.filter((event) => scope !== 'school'
    || (event.schoolId === schoolId && (unitId === 'all' || event.teachingUnitId === unitId)))
  useEffect(() => {
    if (resolved) onHeaderTeachingUnitChange?.(headerTeachingUnitId, headerSchoolId)
  }, [headerTeachingUnitId, headerSchoolId, onHeaderTeachingUnitChange, resolved])

  const schoolUnits = units.filter((item) => item.schoolId === schoolId)
  const fullWeekDays = useMemo(() => weekDays[0]
    ? Array.from({ length: 7 }, (_, index) => addDays(weekDays[0], index - 1)) : [], [weekDays])
  const fullSchedule = useMemo<DayView[]>(() => {
    if (resolved) return resolvedDays!.map((day) => ({ date: day.date, lessons: day.lessons
      .filter((lesson) => scope !== 'school' || (lesson.schoolId === schoolId
        && (unitId === 'all' || lesson.teachingUnitId === unitId)))
      .map((lesson) => ({ lesson })) }))
    if (!projectId || !(legacyData!.schemaVersion < 6 || timetableId)) return []
    return resolveProjectWeek(legacyData!, projectId, fullWeekDays, scope === 'school'
      ? { timetableId, schoolId, teachingUnitId: unitId === 'all' ? undefined : unitId }
      : { timetableId }).map((day) => ({ date: day.date,
      lessons: day.lessons.map((lesson) => ({ lesson: legacyOccurrence(lesson), legacy: lesson })) }))
  }, [fullWeekDays, legacyData, projectId, resolved, resolvedDays, schoolId, scope, timetableId, unitId])
  const weekendLessonCount = [fullSchedule[0], fullSchedule[6]].flatMap((day) => day?.lessons ?? [])
    .filter(({ lesson }) => isActualTeachingOccurrence(lesson)).length
  const schedule = dayMode ? fullSchedule.slice(selectedDay, selectedDay + 1)
    : showWeekend ? fullSchedule : fullSchedule.slice(1, 6)
  const weekDateKeys = fullSchedule.map((day) => toDateKey(day.date))
  const barRows = activityBarRows(visibleEvents, schedule.map((day) => toDateKey(day.date)))
  const weekendActivityCount = weekendOnlyActivities(visibleEvents, weekDateKeys)
  const conflictCount = schedule.flatMap((day) => day.lessons)
    .filter(({ lesson }) => isActualTeachingOccurrence(lesson) && lesson.hasConflict).length
  const draggedUnit = resolved ? props.dragUnits?.find((item) => item.id === draggedLesson?.lesson.teachingUnitId)
    : legacyData?.teachingUnits.find((item) => item.id === draggedLesson?.legacy?.teachingUnitId)
  const dropLesson = (date: string, startTime: string, endTime: string,
    target?: ScheduleDisplayOccurrence) => {
    if (!draggedLesson || !onLessonDrop) return
    if (resolved) {
      const source = draggedLesson.lesson
      // Older display ports supplied card targets only. Preserve that contract without inventing empty periods.
      if (!props.dragUnits) {
        if (!projectId || !timetableId || source.kind !== 'recurring' || source.status !== 'regular' || source.overrideId
          || source.movementRole || target?.kind !== 'recurring' || target.status !== 'regular' || target.overrideId
          || target.movementRole || target.teachingUnitId !== source.teachingUnitId || target.id === source.id || target.periodId === undefined) {
          setDraggedLesson(null); return
        }
        setDraggedLesson(null)
        onLessonDrop({ lessonId: source.id, projectId, timetableId, sourceDate: source.sourceDate ?? source.date,
          targetDate: date, targetPeriodId: target.periodId, targetStartTime: startTime, targetEndTime: endTime,
          conflictLessonIds: [target.id] })
        return
      }
      if (target && (target.kind !== 'recurring' || target.status !== 'regular' || target.overrideId || target.movementRole)) { setDraggedLesson(null); return }
      const period = draggedUnit?.periods.find((p) => p.startTime === startTime && p.endTime === endTime)
      const result = createResolvedLessonDragIntent(source, draggedUnit, resolvedDays!, projectId ?? undefined, timetableId, date, period?.id ?? -1)
      setDraggedLesson(null)
      if (!result.valid) { setDragFeedback(result.reason); return }
      setDragFeedback(result.intent.conflictLessonIds.length ? '目標已有課程，請在預覽中選擇交換、保留衝堂或取消。' : '')
      onLessonDrop(result.intent)
      return
    }
    if (!legacyData || !draggedLesson.legacy) return
    const result = createLessonDragIntent(legacyData, draggedLesson.legacy, { date, startTime, endTime, timetableId })
    setDraggedLesson(null)
    if (!result.valid) { setDragFeedback(result.reason); return }
    setDragFeedback(result.intent.conflictLessonIds.length > 0 ? '目標已有課程，請在預覽中選擇交換、保留衝堂或取消。' : '')
    onLessonDrop(result.intent)
  }

  const message = resolved ? scheduleReadStatusMessage(props.readStatus) : null
  if (message) return <div className="cross-school-empty">{message}</div>
  if (!resolved && !projectId) return <div className="cross-school-empty">目前沒有可顯示的課表專案。</div>
  if (!resolved && legacyData!.schemaVersion >= 6 && !timetableId) return <div className="cross-school-empty">請先選擇教師課表。</div>
  return <div className="multi-schedule">
    <div className="multi-schedule-toolbar">
      {resolved && props.teachingShortcut && <div className="view-switch" aria-label="課表檢視">
        <button type="button" className={dayMode ? 'active' : ''} aria-pressed={dayMode} onClick={() => setDayMode(true)}>單日課表</button>
        <button type="button" className={!dayMode ? 'active' : ''} aria-pressed={!dayMode} onClick={() => setDayMode(false)}>週課表</button>
      </div>}
      <div className="view-switch" role="tablist" aria-label="課表範圍">
        <button role="tab" aria-selected={scope === 'all'} className={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>總課表</button>
        <button role="tab" aria-selected={scope === 'school'} className={scope === 'school' ? 'active' : ''} onClick={() => setScope('school')}>各校課表</button>
      </div>
      {!dayMode && <div className="view-switch schedule-days-switch" role="group" aria-label="課表顯示天數">
        <button type="button" className={!showWeekend ? 'active' : ''} aria-pressed={!showWeekend} onClick={() => setShowWeekend(false)}>五天</button>
        <button type="button" className={showWeekend ? 'active' : ''} aria-pressed={showWeekend} onClick={() => setShowWeekend(true)}>七天</button>
      </div>}
      {scope === 'school' && <div className="school-schedule-filters">
        <label>學校<select aria-label="選擇學校" value={schoolId} onChange={(event) => { setSchoolId(event.target.value); setUnitId('all') }}>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label>
        <label>學制<select aria-label="篩選學制" value={unitId} onChange={(event) => setUnitId(event.target.value)}><option value="all">全部學制</option>{schoolUnits.map((unit) => <option key={unit.id} value={unit.id}>{unitLabel(unit, units)}</option>)}</select></label>
      </div>}
      {conflictCount > 0 && <p className="schedule-conflict-summary" role="status"><AlertTriangle size={14} />本週有 {conflictCount} 堂課涉及時間衝突</p>}
    </div>
    {dayMode && <div className="teaching-day-controls" aria-label="單日日期">{fullSchedule.map((day, index) => <button type="button" key={index} aria-pressed={selectedDay === index} onClick={() => setSelectedDay(index)}>{formatShortDate(day.date)}</button>)}</div>}
    {!dayMode && !showWeekend && (weekendLessonCount > 0 || weekendActivityCount > 0) && <div className="weekend-lesson-notice" role="status"><span>{weekendLessonCount > 0 ? `本週週末有 ${weekendLessonCount} 堂課` : ''}{weekendLessonCount > 0 && weekendActivityCount > 0 ? '、' : ''}{weekendActivityCount > 0 ? `${weekendActivityCount} 筆活動` : ''}</span><button type="button" onClick={() => setShowWeekend(true)}>顯示週末</button></div>}
	    {(draggedLesson || dragFeedback) && <div className={`drag-status ${dragFeedback ? 'warning' : ''}`} role="status">{draggedLesson ? `正在拖曳：${draggedLesson.lesson.subjectName}・${draggedLesson.lesson.className}；按 Escape 取消。` : dragFeedback}<button type="button" onClick={() => setDragFeedback('')}>關閉</button></div>}

    <div className="multi-schedule-scroll">
      <div className={`multi-week-grid ${dayMode ? 'teaching-single-day' : showWeekend ? 'seven-days' : ''}`}>
        {schedule.map(({ date, lessons }, dayIndex) => <section className="multi-day-column" key={date.toISOString()}
          aria-label={`${toDateKey(date)} 課表`}
          aria-current={resolved && toDateKey(date) === todayKey ? 'date' : undefined}>
          <header><span>{dayMode ? weekDayLabels[selectedDay] : showWeekend ? weekDayLabels[dayIndex] : dayNames[dayIndex]}</span><strong>{formatShortDate(date)}</strong></header>
          <ActivityBarSegments segments={barRows.map((row) => row[dayIndex])}
            onActivityClick={resolved ? props.onActivityClick : undefined} />
          <div className="multi-day-lessons">
            {resolved && draggedLesson && draggedUnit && <LessonDropTargets date={toDateKey(date)} unit={draggedUnit}
              preview={(id) => createResolvedLessonDragIntent(draggedLesson.lesson, draggedUnit, resolvedDays!, projectId ?? undefined, timetableId, toDateKey(date), id)}
              onDrop={(id) => { const p = draggedUnit.periods.find((p) => p.id === id)!; dropLesson(toDateKey(date), p.startTime, p.endTime) }} />}
            {draggedLesson?.legacy && draggedUnit && legacyData && <div className="lesson-drop-targets" aria-label={`${toDateKey(date)} 可放置節次`}>{[...draggedUnit.periods].sort((left, right) => left.order - right.order).map((period) => { const result = createLessonDragIntent(legacyData, draggedLesson.legacy!, { date: toDateKey(date), startTime: period.startTime, endTime: period.endTime, timetableId }); return <div key={period.id} className={`lesson-drop-target ${result.valid ? 'valid' : 'invalid'} ${result.valid && result.intent.conflictLessonIds.length ? 'occupied' : ''}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); dropLesson(toDateKey(date), period.startTime, period.endTime) }}><strong>{period.label}</strong><span>{period.startTime}–{period.endTime}</span><em>{result.valid ? result.intent.conflictLessonIds.length ? '已有課程' : '放置於此' : '不可放置'}</em></div> })}</div>}
            {lessons.length === 0 && !visibleEvents.some((event) => !isActivityBar(event) && event.date === toDateKey(date))
              && !barRows.some((row) => row[dayIndex])
              ? <p className="cross-school-empty">無有效課程</p>
              : lessons.map(({ lesson, legacy }, index) => { const card = <LessonCard key={lesson.key} lesson={lesson}
                previous={lessons[index - 1]?.lesson} readOnly={resolved && !onLessonClick}
                onClick={lesson.kind === 'one-off' ? onOneOffClick ? () => onOneOffClick(lesson.id) : undefined
                  : onLessonClick ? () => onLessonClick(lesson.id, lesson.date, lesson.overrideId) : undefined}
                draggable={lesson.kind === 'recurring' && Boolean(onLessonDrop)
                  && (!resolved || (lesson.status === 'regular' && !lesson.overrideId && !lesson.movementRole))}
                onDragStart={lesson.kind === 'recurring' && (resolved || legacy?.kind === 'recurring') ? (event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', lesson.id); setDraggedLesson({ lesson, legacy }); setDragFeedback('') } : undefined}
                onDragEnd={lesson.kind === 'recurring' ? () => setDraggedLesson(null) : undefined}
                onDragOver={lesson.kind === 'recurring' && draggedLesson ? (event) => event.preventDefault() : undefined}
                onDrop={lesson.kind === 'recurring' ? (event) => { event.preventDefault(); dropLesson(lesson.date,
                  lesson.startTime, lesson.endTime, lesson) } : undefined} />
                return dayMode ? <div key={lesson.key} className="teaching-day-course">{card}{resolved && props.teachingShortcut?.(lesson)}</div> : card })}
            {visibleEvents.filter((event) => !isActivityBar(event) && event.date === toDateKey(date))
              .sort((left, right) => (left.startTime ?? '').localeCompare(right.startTime ?? ''))
              .map((event) => <EventItem key={event.id} event={event} />)}
          </div>
        </section>)}
      </div>
    </div>
    <div className="multi-schedule-legend"><span><i className="subject-swatch" />科目色</span><span><i className="school-swatch" />學校識別色</span><span><AlertTriangle size={12} />實際時間重疊</span><span>5–20 分鐘休息以緊湊間距呈現，時間資料不變</span></div>
  </div>
}
