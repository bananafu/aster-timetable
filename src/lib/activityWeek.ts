import type { ScheduleDisplayEvent } from './scheduleDisplay'

export function isActivityBar(event: ScheduleDisplayEvent): boolean {
  return event.type === 'activity' && (event.allDay === true || (event.endDate ?? event.date) > event.date)
}

export type ActivityBarSegment = {
  event: ScheduleDisplayEvent
  continuesBefore: boolean
  continuesAfter: boolean
}

/** One row per Event ID, with aligned cells across the visible week. */
export function activityBarRows(events: readonly ScheduleDisplayEvent[], dates: readonly string[]):
  readonly (readonly (ActivityBarSegment | null)[])[] {
  if (!dates.length) return []
  const visible = events.filter((event) => isActivityBar(event)
    && event.date <= dates[dates.length - 1] && (event.endDate ?? event.date) >= dates[0])
    .sort((left, right) => left.date.localeCompare(right.date)
      || (left.endDate ?? left.date).localeCompare(right.endDate ?? right.date)
      || left.id.localeCompare(right.id))
  return visible.map((event) => dates.map((date) => date < event.date || date > (event.endDate ?? event.date)
    ? null : { event, continuesBefore: date > event.date, continuesAfter: date < (event.endDate ?? event.date) }))
}

export function weekendOnlyActivities(events: readonly ScheduleDisplayEvent[], weekDates: readonly string[]): number {
  if (weekDates.length !== 7) return 0
  return events.filter((event) => event.type === 'activity'
    && [weekDates[0], weekDates[6]].some((date) => event.date <= date && (event.endDate ?? event.date) >= date)
    && !weekDates.slice(1, 6).some((date) => event.date <= date && (event.endDate ?? event.date) >= date)).length
}
