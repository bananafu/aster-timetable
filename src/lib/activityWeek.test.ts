import { describe, expect, it } from 'vitest'
import { activityBarRows, weekendOnlyActivities } from './activityWeek'
import type { ScheduleDisplayEvent } from './scheduleDisplay'

const dates = ['2026-09-06', '2026-09-07', '2026-09-08', '2026-09-09',
  '2026-09-10', '2026-09-11', '2026-09-12']
const activity = (id: string, date: string, endDate?: string, allDay = true): ScheduleDisplayEvent =>
  ({ id, date, endDate, allDay, type: 'activity', title: id })

describe('Activity week clipping', () => {
  it('clips one Event ID across both week edges and aligns every visible day', () => {
    const rows = activityBarRows([activity('before', '2026-09-04', '2026-09-08'),
      activity('after', '2026-09-11', '2026-09-15')], dates)
    expect(rows).toHaveLength(2)
    expect(rows[0].map((item) => item?.event.id ?? null))
      .toEqual(['before', 'before', 'before', null, null, null, null])
    expect(rows[0][0]).toMatchObject({ continuesBefore: true, continuesAfter: true })
    expect(rows[1][6]).toMatchObject({ continuesBefore: true, continuesAfter: true })
  })

  it('shows a low-key notice only when Activity occurs solely on hidden weekend days', () => {
    const events = [activity('sunday', dates[0]), activity('saturday', dates[6], undefined, false),
      activity('through', dates[0], dates[1])]
    expect(weekendOnlyActivities(events, dates)).toBe(2)
    expect(activityBarRows(events, dates.slice(1, 6)).map((row) => row.find(Boolean)?.event.id))
      .toEqual(['through'])
    expect(activityBarRows(events, dates).flat().filter((item) => item?.event.id === 'sunday'))
      .toHaveLength(1)
  })
})
