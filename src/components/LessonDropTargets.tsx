import type { LessonDropResult, ScheduleDragUnit } from '../lib/lessonDrag'

/** The established drag-only period targets, shared by overview and weekly schedule. */
export function LessonDropTargets({ date, unit, preview, onDrop }: { date: string; unit: ScheduleDragUnit
  preview: (periodId: number) => LessonDropResult; onDrop: (periodId: number) => void }) {
  return <div className="lesson-drop-targets" aria-label={`${date} 可放置節次`}>
    {[...unit.periods].sort((a, b) => a.order - b.order).map((period) => {
      const result = preview(period.id)
      return <div key={period.id} data-period-id={period.id}
        className={`lesson-drop-target ${result.valid ? 'valid' : 'invalid'} ${result.valid && result.intent.conflictLessonIds.length ? 'occupied' : ''}`}
        onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); onDrop(period.id) }}>
        <strong>{period.label}</strong><span>{period.startTime}–{period.endTime}</span>
        <em>{result.valid ? result.intent.conflictLessonIds.length ? '已有課程' : '放置於此' : '不可放置'}</em>
      </div>
    })}
  </div>
}
