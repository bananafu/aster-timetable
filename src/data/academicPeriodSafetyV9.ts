import type { AppDataV9 } from '../types/v9'
import { resolveV9Day, type V9ReadOccurrence } from '../lib/scheduleV9'
import { fromDateKey, toDateKey, addDays } from '../lib/date'
import { timeIntervalsOverlap } from '../lib/scheduleV4'

/** A narrow exception for one configuration's periods, never its ownership, term or history. */
export function isSafeAcademicPeriodUpdateV9(before: AppDataV9, after: AppDataV9): boolean {
  const changed = before.teachingUnits.filter((u) => JSON.stringify(u) !== JSON.stringify(after.teachingUnits.find((n) => n.id === u.id)))
  if (changed.length !== 1) return false
  const unit = changed[0], next = after.teachingUnits.find((u) => u.id === unit.id)
  if (!next || before.projects.find((p) => p.id === unit.projectId)?.archivedAt
    || JSON.stringify({ ...unit, periods: next.periods }) !== JSON.stringify(next)
    || JSON.stringify({ ...before, teachingUnits: before.teachingUnits.map((u) => u.id === unit.id ? next : u) }) !== JSON.stringify(after)) return false
  const time = /^([01]\d|2[0-3]):(00|05|10|15|20|25|30|35|40|45|50|55)$/
  const chronological = [...next.periods].sort((a, b) => a.startTime.localeCompare(b.startTime))
  if (!next.periods.length || new Set(next.periods.map((p) => p.id)).size !== next.periods.length
    || new Set(next.periods.map((p) => p.order)).size !== next.periods.length
    || chronological.some((p, i) => !Number.isInteger(p.id) || !Number.isInteger(p.order) || !p.label.trim()
      || !time.test(p.startTime) || !time.test(p.endTime) || p.startTime >= p.endTime
      || i > 0 && chronological[i - 1].endTime > p.startTime)) return false
  // Deletion checks original references, including cancelled/moved sources and targets.
  const removed = new Set(unit.periods.filter((p) => !next.periods.some((n) => n.id === p.id)).map((p) => p.id))
  if (before.recurringLessons.some((r) => r.teachingUnitId === unit.id && removed.has(r.periodId))
    || before.oneOffLessons.some((r) => r.teachingUnitId === unit.id && r.time.mode === 'period' && removed.has(r.time.periodId))
    || before.overrides.some((r) => r.teachingUnitId === unit.id && (removed.has(r.periodId) || r.target && removed.has(r.target.periodId)))) return false
  if (!unit.periods.some((p) => {
    const n = next.periods.find((x) => x.id === p.id)
    return n && (n.startTime !== p.startTime || n.endTime !== p.endTime)
  })) return true
  const active = (r: V9ReadOccurrence) => r.kind === 'one-off' || r.status !== 'cancelled' && !(r.status === 'moved' && r.movementRole === 'source')
  const pairs = (rows: readonly V9ReadOccurrence[]) => {
    const live = rows.filter(active), conflicts = new Set<string>()
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      if (timeIntervalsOverlap(live[i], live[j])) {
        conflicts.add([live[i].occurrenceId, live[j].occurrenceId].sort().join('|'))
      }
    }
    return conflicts
  }
  // Keep existing exceptions, but do not create a new teacher conflict across schools or A/B weeks.
  for (const table of before.timetables.filter((t) => t.projectId === unit.projectId)) {
    const scope = { projectId: unit.projectId, timetableId: table.id, teachingUnitId: null }
    for (let day = fromDateKey(unit.startDate); toDateKey(day) <= unit.endDate; day = addDays(day, 1)) {
      const oldPairs = pairs(resolveV9Day(before, scope, day))
      if ([...pairs(resolveV9Day(after, scope, day))].some((p) => !oldPairs.has(p))) return false
    }
  }
  return true
}
