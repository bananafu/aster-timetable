import { SubjectColorBadge } from './SubjectColorBadge'
import { useEffect, useState, type CSSProperties, type DragEvent } from 'react'
import { canDragScheduleLesson, createResolvedLessonDragIntent, type LessonDragIntent, type ScheduleDragUnit } from '../lib/lessonDrag'
import { LessonDropTargets } from './LessonDropTargets'
import { CalendarDays, CheckCircle2, ListTodo, Sparkles } from 'lucide-react'
import { addDays, formatShortDate, toDateKey } from '../lib/date'
import { useLocalTodayKey } from '../hooks/useLocalTodayKey'
import { activityBarRows, isActivityBar } from '../lib/activityWeek'
import { ActivityBarSegments } from './ActivityBarSegments'
import { resolveProjectWeek, type ResolvedScheduleOccurrence } from '../lib/scheduleV4'
import { scheduleReadStatusMessage, type ScheduleDisplayDay, type ScheduleDisplayEvent,
  type ScheduleDisplayOccurrence } from '../lib/scheduleDisplay'
import type { V9ReadStatus } from '../lib/scheduleV9'
import type { AppDataV4, CalendarEventV4 } from '../types'

interface LegacyProps {
  mode?: 'legacy'
  data: AppDataV4
  weekStart: Date
  projectId: string
  timetableId?: string
  onLessonClick?: (lessonId: string, date: string, overrideId?: string) => void
  onOneOffClick?: (oneOffId: string) => void
}

interface ResolvedProps {
  projectId?: string
  timetableId?: string
  dragUnits?: readonly ScheduleDragUnit[]
  onLessonDrop?: (intent: LessonDragIntent) => void
  mode: 'resolved'
  weekStart: Date
  readStatus: V9ReadStatus
  days: readonly ScheduleDisplayDay[]
  events: readonly ScheduleDisplayEvent[]
  onActivityClick?: (eventId: string) => void
  onLessonClick?: (lessonId: string, date: string, overrideId?: string) => void
  onOneOffClick?: (oneOffId: string) => void
}

type Props = LegacyProps | ResolvedProps

type CalendarItem = { kind: 'course'; lesson: ScheduleDisplayOccurrence; startTime: string; endTime: string }
  | { kind: 'event'; event: ScheduleDisplayEvent; startTime: string; endTime: string }

const weekLabels = ['週日', '週一', '週二', '週三', '週四', '週五', '週六']

function eventLabel(event: ScheduleDisplayEvent) {
  return event.type === 'meeting' ? '會議' : event.type === 'activity' ? '活動' : '待辦'
}

function CourseItem({ lesson, onLessonClick, onOneOffClick, readOnly, onDragStart, onDragEnd, onDrop }: { lesson: ScheduleDisplayOccurrence;
  onDragStart?: (event: DragEvent<HTMLButtonElement>) => void; onDragEnd?: () => void; onDrop?: () => void
  onLessonClick?: LegacyProps['onLessonClick']; onOneOffClick?: LegacyProps['onOneOffClick']; readOnly: boolean }) {
  const cancelled = lesson.kind === 'recurring' && lesson.status === 'cancelled'
  const status = cancelled ? '已取消' : lesson.kind === 'one-off'
    ? { extra: '單日新增', 'make-up': '補課', substitute: '代課' }[lesson.purpose!]
    : lesson.status === 'replaced' ? '已替換' : lesson.status === 'moved'
      ? lesson.movementRole === 'source' ? '已調離' : lesson.movementRole === 'target' ? '調入' : '已移動' : null
  const onClick = lesson.kind === 'one-off'
    ? onOneOffClick && (() => onOneOffClick(lesson.id))
    : onLessonClick && (() => onLessonClick(lesson.id, lesson.date, lesson.overrideId))
  const label = readOnly
    ? `課程 ${lesson.subjectName}・${lesson.className}${status ? `・${status}` : ''}`
    : `${lesson.kind === 'one-off' ? '編輯單日課程' : '編輯'} ${lesson.subjectName}・${lesson.className}${cancelled ? '・已取消' : ''}`
  return <button type="button" className={`overview-course ${cancelled ? 'is-cancelled' : ''}`} style={{ '--school-color': lesson.schoolColor } as CSSProperties} aria-label={label} onClick={onClick} disabled={!onClick}
    draggable={Boolean(onDragStart)} onDragStart={onDragStart} onDragEnd={onDragEnd}
    onDragOver={onDrop ? (event) => event.preventDefault() : undefined}
    onDrop={onDrop ? (event) => { event.preventDefault(); event.stopPropagation(); onDrop() } : undefined}>
    <span className="overview-time">{lesson.startTime}–{lesson.endTime}</span>
    <SubjectColorBadge color={lesson.subjectColor}>{lesson.subjectName}</SubjectColorBadge>
    <span>{lesson.className}</span>
    {status && <em>{cancelled && <CheckCircle2 size={12} aria-hidden="true" />}{status}</em>}
  </button>
}

export function EventItem({ event }: { event: ScheduleDisplayEvent }) {
  const label = eventLabel(event)
  const Icon = event.type === 'meeting' ? CalendarDays : event.type === 'activity' ? Sparkles : ListTodo
  const time = event.allDay ? '全天' : `${event.startTime} 至 ${event.endTime}`
  return <article className={`overview-event overview-event-${event.type}`} role="group" aria-label={`${label} ${time} ${event.title}`}>
    <Icon size={15} aria-hidden="true" />
    <div><span className="overview-time">{event.allDay ? '全天' : `${event.startTime}–${event.endTime}`}</span><strong>{event.title}</strong><span className="overview-event-kind">{label}</span></div>
  </article>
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

function legacyEvent(event: CalendarEventV4): ScheduleDisplayEvent | null {
  return { id: event.id, type: event.type, date: event.date, startTime: event.startTime,
    endTime: event.endTime, title: event.title }
}

export function OverviewCalendar(props: Props) {
  const { weekStart } = props
  const dates = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index - 1))
  const resolved = props.mode === 'resolved'
  const [dragged, setDragged] = useState<ScheduleDisplayOccurrence | null>(null)
  const [dragFeedback, setDragFeedback] = useState('')
  const dragScope = resolved ? `${props.projectId}:${props.timetableId}` : ''
  useEffect(() => { setDragged(null); setDragFeedback('') }, [dragScope])
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') setDragged(null) }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [])
  const todayKey = useLocalTodayKey(resolved)
  const message = resolved ? scheduleReadStatusMessage(props.readStatus) : null
  if (message) return <div className="cross-school-empty">{message}</div>
  const resolvedDays: readonly ScheduleDisplayDay[] = resolved ? props.days : (() => {
    // v6+ requires an explicit timetable when a project has none or several.
    const canResolveLessons = props.data.schemaVersion < 6 || Boolean(props.timetableId)
    const days = canResolveLessons ? resolveProjectWeek(props.data, props.projectId, dates,
      { timetableId: props.timetableId }) : dates.map((date) => ({ date, lessons: [] as ResolvedScheduleOccurrence[] }))
    return days.map((day) => ({ date: day.date, lessons: day.lessons.map(legacyOccurrence) }))
  })()
  const events = resolved ? props.events : props.data.events
    .filter((event) => event.projectId === props.projectId || event.projectId === null)
    .map(legacyEvent).filter((event): event is ScheduleDisplayEvent => event !== null)
  const bars = resolved ? activityBarRows(events, resolvedDays.map((day) => toDateKey(day.date))) : []
  const dragUnit = resolved ? props.dragUnits?.find((u) => u.id === dragged?.teachingUnitId) : undefined
  const previewDrop = (date: string, period: number) => createResolvedLessonDragIntent(dragged!, dragUnit,
    resolvedDays, resolved ? props.projectId : undefined, resolved ? props.timetableId : undefined, date, period)
  const drop = (date: string, period: number) => {
    if (!dragged || !resolved || !props.onLessonDrop) return
    const result = previewDrop(date, period)
    setDragged(null)
    if (!result.valid) { setDragFeedback(result.reason); return }
    setDragFeedback(''); props.onLessonDrop(result.intent)
  }
  return <>{dragFeedback && <p className="drag-status warning" role="status">{dragFeedback}</p>}<div className="overview-calendar-scroll"><div className="overview-calendar" aria-label="本週行事曆">
    {resolvedDays.map(({ date, lessons }, index) => {
      const dateKey = toDateKey(date)
      const barSegments = bars.map((row) => row[index])
      const items: CalendarItem[] = [
        ...lessons.map((lesson) => ({ kind: 'course' as const, lesson, startTime: lesson.startTime, endTime: lesson.endTime })),
        ...events.filter((event) => !isActivityBar(event) && event.date === dateKey)
          .map((event) => ({ kind: 'event' as const, event, startTime: event.startTime ?? '', endTime: event.endTime ?? '' })),
      ].sort((left, right) => left.startTime.localeCompare(right.startTime) || left.endTime.localeCompare(right.endTime))
      return <section key={dateKey} className="overview-day" aria-label={`${dateKey} ${weekLabels[date.getDay()]}`}
        aria-current={resolved && dateKey === todayKey ? 'date' : undefined}>
        <h3><span>{weekLabels[date.getDay()]}</span><strong>{formatShortDate(date)}</strong></h3>
        <ActivityBarSegments segments={barSegments} onActivityClick={resolved ? props.onActivityClick : undefined} />
        <div className="overview-day-items">{items.length ? items.map((item) => item.kind === 'course'
          ? <CourseItem key={item.lesson.key} lesson={item.lesson}
            onDragStart={resolved && props.onLessonDrop && canDragScheduleLesson(item.lesson) ? (event) => {
              event.dataTransfer.setData('text/plain', item.lesson.id); event.dataTransfer.effectAllowed = 'move'; setDragged(item.lesson)
            } : undefined} onDragEnd={() => setDragged(null)}
            onDrop={dragged && canDragScheduleLesson(item.lesson) ? () => {
              const period = dragUnit?.periods.find((p) => p.startTime === item.lesson.startTime && p.endTime === item.lesson.endTime)
              drop(dateKey, period?.id ?? -1)
            } : undefined}
            onLessonClick={props.onLessonClick}
            onOneOffClick={props.onOneOffClick}
            readOnly={resolved && !props.onLessonClick && !props.onOneOffClick} />
          : <EventItem key={item.event.id} event={item.event} />) : barSegments.some(Boolean) ? null
            : <p className="overview-day-empty">無行程</p>}</div>
        {dragged && dragUnit && <LessonDropTargets date={dateKey} unit={dragUnit}
          preview={(id) => previewDrop(dateKey, id)} onDrop={(id) => drop(dateKey, id)} />}
      </section>
    })}
  </div></div></>
}
