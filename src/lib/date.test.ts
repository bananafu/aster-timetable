import { describe, expect, it } from 'vitest'
import { initialData } from '../data/seed'
import { addDays, fromDateKey, getTermWeekNumber, getWeekInfo, startOfWeek, toDateKey } from './date'

describe('Sunday-first local calendar navigation', () => {
  it.each([
    ['2026-11-14', '2026-11-08', '2026-11-14'],
    ['2026-11-15', '2026-11-15', '2026-11-21'],
    ['2026-11-16', '2026-11-15', '2026-11-21'],
    ['2026-11-21', '2026-11-15', '2026-11-21'],
    ['2027-01-01', '2026-12-27', '2027-01-02'],
  ])('%s belongs to Sunday %s through Saturday %s', (date, sunday, saturday) => {
    const start = startOfWeek(fromDateKey(date), 0)
    expect(toDateKey(start)).toBe(sunday)
    expect(toDateKey(addDays(start, 6))).toBe(saturday)
    expect(toDateKey(addDays(start, 7))).toBe(toDateKey(startOfWeek(addDays(fromDateKey(date), 7), 0)))
    expect(toDateKey(addDays(start, -7))).toBe(toDateKey(startOfWeek(addDays(fromDateKey(date), -7), 0)))
  })

  it('keeps the existing Monday identity for A/B teaching weeks', () => {
    const term = { ...initialData.academicTerms[0], weekCycle: {
      enabled: true as const, anchorDate: '2026-11-09', anchorPattern: 'A' as const,
    } }
    expect(toDateKey(startOfWeek(fromDateKey('2026-11-15')))).toBe('2026-11-09')
    expect(toDateKey(startOfWeek(fromDateKey('2026-11-15'), 0))).toBe('2026-11-15')
    expect(getWeekInfo(fromDateKey('2026-11-15'), term).pattern).toBe('A')
    expect(getWeekInfo(fromDateKey('2026-11-16'), term).pattern).toBe('B')
  })

  it('uses calendar-day arithmetic across daylight saving transitions', () => {
    const spring = startOfWeek(new Date(2026, 2, 8, 12), 0)
    const fall = startOfWeek(new Date(2026, 10, 1, 12), 0)
    expect(toDateKey(addDays(spring, 7))).toBe('2026-03-15')
    expect(toDateKey(addDays(fall, 7))).toBe('2026-11-08')
    if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/New_York') {
      expect(addDays(spring, 7).getTime() - spring.getTime()).toBe(167 * 60 * 60 * 1000)
      expect(addDays(fall, 7).getTime() - fall.getTime()).toBe(169 * 60 * 60 * 1000)
    }
  })

  it('keeps Taipei local Sunday when UTC is still Saturday', () => {
    if (Intl.DateTimeFormat().resolvedOptions().timeZone !== 'Asia/Taipei') return
    const now = new Date('2026-11-14T16:30:00Z')
    expect(toDateKey(now)).toBe('2026-11-15')
    expect(toDateKey(startOfWeek(now, 0))).toBe('2026-11-15')
  })
})

describe('semester weeks from teaching unit dates', () => {
  it.each([
    ['2026-11-15', '2026-11-15', '2026-12-31', 1],
    ['2026-11-15', '2026-11-16', '2026-12-31', 1],
    ['2026-11-15', '2026-11-17', '2026-12-31', 1],
    ['2026-11-15', '2026-11-21', '2026-12-31', 1],
    ['2026-11-22', '2026-11-17', '2026-12-31', 2],
    ['2026-03-08', '2026-01-06', '2026-12-31', 10],
    ['2026-05-17', '2026-01-06', '2026-12-31', 20],
    ['2027-01-01', '2026-12-29', '2027-01-31', 1],
    ['2027-01-03', '2026-12-29', '2027-01-31', 2],
    ['2026-11-15', '2026-11-22', '2026-12-31', null],
    ['2026-11-22', '2026-11-15', '2026-11-22', 2],
    ['2026-11-29', '2026-11-15', '2026-11-22', null],
  ])('week containing %s within %s–%s is %s', (viewed, opening, closing, expected) => {
    expect(getTermWeekNumber(fromDateKey(viewed), opening, closing)).toBe(expected)
  })

  it.each([undefined, null, '', '2026-02-30', '2026-13-01', 'not-a-date'])(
    'rejects missing or invalid dates: %s', (invalid) => {
      expect(getTermWeekNumber(fromDateKey('2026-11-15'), invalid, '2026-12-31')).toBeNull()
      expect(getTermWeekNumber(fromDateKey('2026-11-15'), '2026-11-15', invalid)).toBeNull()
    })

  it('rejects an inverted term and an invalid viewed date', () => {
    expect(getTermWeekNumber(fromDateKey('2026-11-15'), '2026-12-01', '2026-11-15')).toBeNull()
    expect(getTermWeekNumber(new Date(NaN), '2026-11-15', '2026-12-31')).toBeNull()
  })

  it('counts local Sundays across daylight saving changes', () => {
    expect(getTermWeekNumber(fromDateKey('2026-03-08'), '2026-03-07', '2026-03-31')).toBe(2)
    expect(getTermWeekNumber(fromDateKey('2026-11-01'), '2026-10-31', '2026-11-30')).toBe(2)
  })
})
