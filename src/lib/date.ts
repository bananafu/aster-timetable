import type { AcademicTerm, AlternatingWeekPattern } from '../types'

export const dayNames = ['週一', '週二', '週三', '週四', '週五']

export function toDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function fromDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** Teaching cycles keep Monday by default; calendar navigation can request Sunday. */
export function startOfWeek(date: Date, weekStartsOn: 0 | 1 = 1): Date {
  const result = new Date(date)
  const day = result.getDay()
  result.setHours(0, 0, 0, 0)
  result.setDate(result.getDate() - ((day - weekStartsOn + 7) % 7))
  return result
}

export function addDays(date: Date, count: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + count)
  return result
}

const daysBeforeMonth = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
const localCalendarDay = (date: Date): number => {
  const year = date.getFullYear()
  const priorYear = year - 1
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  return priorYear * 365 + Math.floor(priorYear / 4) - Math.floor(priorYear / 100)
    + Math.floor(priorYear / 400) + daysBeforeMonth[date.getMonth()]
    + (leap && date.getMonth() > 1 ? 1 : 0) + date.getDate()
}
const validLocalDateKey = (key: string | null | undefined): key is string => {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  const parsed = fromDateKey(key)
  return !Number.isNaN(parsed.getTime()) && toDateKey(parsed) === key
}

/** The opening date's Sunday-to-Saturday week is week one; A/B anchors remain separate. */
export function getTermWeekNumber(viewedDate: Date, startDate: string | null | undefined,
  endDate: string | null | undefined): number | null {
  if (Number.isNaN(viewedDate.getTime()) || !validLocalDateKey(startDate)
    || !validLocalDateKey(endDate) || startDate > endDate) return null
  const viewedSunday = startOfWeek(viewedDate, 0)
  const firstDay = toDateKey(viewedSunday)
  const lastDay = toDateKey(addDays(viewedSunday, 6))
  if (lastDay < startDate || firstDay > endDate) return null
  const openingSunday = startOfWeek(fromDateKey(startDate), 0)
  return Math.floor((localCalendarDay(viewedSunday) - localCalendarDay(openingSunday)) / 7) + 1
}

export function getWeekInfo(date: Date, term: AcademicTerm): { number: number; pattern: AlternatingWeekPattern | null } {
  const semesterStart = startOfWeek(fromDateKey(term.startDate))
  const target = startOfWeek(date)
  const number = Math.floor((target.getTime() - semesterStart.getTime()) / 604_800_000) + 1
  if (!term.weekCycle.enabled) return { number, pattern: null }
  const anchor = startOfWeek(fromDateKey(term.weekCycle.anchorDate))
  const offset = Math.round((target.getTime() - anchor.getTime()) / 604_800_000)
  const sameAsAnchor = Math.abs(offset) % 2 === 0
  const pattern = sameAsAnchor ? term.weekCycle.anchorPattern : term.weekCycle.anchorPattern === 'A' ? 'B' : 'A'
  return { number, pattern }
}

export function formatWeekRange(start: Date, endOffset = 4): string {
  const end = addDays(start, endOffset)
  const fmt = (date: Date) => `${date.getMonth() + 1}月${date.getDate()}日`
  return `${start.getFullYear()}年 ${fmt(start)}－${fmt(end)}`
}

export function formatShortDate(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`
}
