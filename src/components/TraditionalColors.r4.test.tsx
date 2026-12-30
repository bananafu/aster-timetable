// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SUBJECT_CATALOG, OPTIONAL_SUBJECT_CATALOG } from '../data/defaultSubjects'
import { SCHOOL_TRADITIONAL_COLORS, SUBJECT_TRADITIONAL_COLORS } from '../data/traditionalColors'
import { colorContrast, subjectColorTokens } from '../lib/subjectColors'
import { OverviewCalendar } from './OverviewCalendar'
import { MultiSchoolSchedule } from './MultiSchoolSchedule'
import { AcademicSchoolEditor } from './AcademicSettingsEditors'
import { SchoolColorInput, SubjectColorInput } from './TraditionalColorInput'
import type { ScheduleDisplayOccurrence } from '../lib/scheduleDisplay'

const week = Array.from({ length: 5 }, (_, i) => new Date(2026, 8, 7 + i))
const lessons: ScheduleDisplayOccurrence[] = [
  { key: 'earth', id: 'earth', kind: 'recurring', date: '2026-09-07', startTime: '08:00', endTime: '08:50',
    teachingUnitId: 'unit-a', schoolId: 'school-a', schoolName: 'Fixture school', schoolColor: '#D0104C',
    teachingUnitName: '高中部', subjectName: 'Renamed subject', subjectColor: '#005CAF', className: '911', status: 'regular', hasConflict: false },
  { key: 'custom', id: 'custom', kind: 'recurring', date: '2026-09-07', startTime: '09:00', endTime: '09:50',
    teachingUnitId: 'unit-a', schoolId: 'school-a', schoolName: 'Fixture school', schoolColor: '#D0104C',
    teachingUnitName: '高中部', subjectName: 'Custom subject', subjectColor: '#F0DF12', className: '802', status: 'cancelled', hasConflict: false },
]
const days = Array.from({ length: 7 }, (_, i) => ({ date: new Date(2026, 8, 6 + i), lessons: i === 1 ? lessons : [] }))
afterEach(() => { cleanup(); vi.restoreAllMocks() })
function assertColors(selector: string) {
  const cards = [...document.querySelectorAll<HTMLElement>(selector)]
  expect(cards).toHaveLength(2)
  cards.forEach((card, index) => {
    expect(card.style.getPropertyValue('--school-color')).toBe('#D0104C')
    const badge = card.querySelector<HTMLElement>('.subject-color-badge')!, tokens = subjectColorTokens(lessons[index].subjectColor)
    expect(badge.textContent).toBe(lessons[index].subjectName)
    expect(badge.style.getPropertyValue('--subject-label-text')).toBe(tokens.foreground)
    expect(badge.style.getPropertyValue('--subject-label-background')).toBe(tokens.background)
    expect(card.textContent).toContain(lessons[index].className)
    expect(card.textContent).toContain(lessons[index].startTime)
  })
  return cards.map((c) => c.querySelector('.subject-color-badge')!.getAttribute('style'))
}
describe('R6-1C-R4 traditional palette and shared cards', () => {
  it('covers all 34 stable catalog identities without duplicate subjects or replacing IDs', () => {
    const catalog = [...DEFAULT_SUBJECT_CATALOG, ...OPTIONAL_SUBJECT_CATALOG]
    expect(Object.keys(SUBJECT_TRADITIONAL_COLORS).sort()).toEqual(catalog.map((e) => e.catalogKey).sort())
    expect(new Set(catalog.map((e) => e.color)).size).toBe(34)
    expect(DEFAULT_SUBJECT_CATALOG.find((e) => e.catalogKey === 'core.chinese-language')!.color).toBe('#CB1B45')
    expect(DEFAULT_SUBJECT_CATALOG.find((e) => e.catalogKey === 'core.geography')!.color).toBe('#7BA23F')
  })
  it('keeps every preset and a custom RGB grid at readable contrast, with hue-related light backgrounds', () => {
    const colors: string[] = [...Object.values(SUBJECT_TRADITIONAL_COLORS).map((e) => e.main)]
    for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) {
      colors.push('#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''))
    }
    colors.forEach((color) => {
      const tokens = subjectColorTokens(color)
      expect(tokens.main).toBe(color.toUpperCase())
      expect(colorContrast(tokens.foreground, tokens.background), color).toBeGreaterThanOrEqual(4.5)
    })
    expect(subjectColorTokens('#FFB11B').background).toBe('#FFE8B6')
    expect(subjectColorTokens('#7BA23F').background).toBe('#DEEACB')
    expect(subjectColorTokens('#A66D52').main).toBe('#A66D52') // Ambiguous historical defaults stay intact.
  })
  it('uses identical badges and raw school stripes in overview, week, day and school views without mutating input', () => {
    const before = JSON.stringify(days), onLessonClick = vi.fn()
    render(<OverviewCalendar mode="resolved" weekStart={week[0]} days={days} events={[]} readStatus="ready" onLessonClick={onLessonClick} />)
    const overview = assertColors('.overview-course')
    fireEvent.click(screen.getByRole('button', { name: '編輯 Renamed subject・911' }))
    expect(onLessonClick).toHaveBeenCalledWith('earth', '2026-09-07', undefined)
    cleanup()
    const scheduleView = (dayMode = false, scope: 'all' | 'school' = 'all') => <MultiSchoolSchedule mode="resolved" weekDays={week} days={days} events={[]} readStatus="ready"
      schools={[{ id: 'school-a', name: 'Fixture school' }]} teachingUnits={[{ id: 'unit-a', schoolId: 'school-a', name: '高中部', schoolLevel: 'senior-high' }]}
      onLessonClick={onLessonClick} viewPreference={{ scope, dayMode, selectedDay: 1, showWeekend: false }} teachingShortcut={() => null} />
    const schedule = render(scheduleView())
    expect(assertColors('.multi-lesson-card')).toEqual(overview)
    schedule.rerender(scheduleView(true))
    expect(assertColors('.multi-lesson-card')).toEqual(overview)
    schedule.rerender(scheduleView(true, 'school'))
    expect(assertColors('.multi-lesson-card')).toEqual(overview)
    expect(JSON.stringify(days)).toBe(before)
  })
  it('offers exactly five school presets and all subject presets while retaining native custom color input', () => {
    const onChange = vi.fn()
    render(<><SchoolColorInput aria-label="School" value="#123456" onChange={onChange} />
      <SubjectColorInput aria-label="Subject" value="#654321" onChange={onChange} /></>)
    const school = screen.getByLabelText('School') as HTMLInputElement, subject = screen.getByLabelText('Subject') as HTMLInputElement
    expect(school.value).toBe('#123456'); expect(subject.value).toBe('#654321')
    expect([...document.getElementById(school.getAttribute('list')!)!.querySelectorAll('option')].map((o) => o.value))
      .toEqual(SCHOOL_TRADITIONAL_COLORS.map((c) => c.main))
    expect(document.getElementById(subject.getAttribute('list')!)!.children).toHaveLength(34)
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.change(school, { target: { value: '#abcdef' } })
    expect(onChange).toHaveBeenCalledTimes(1)
  })
  it('preserves an existing custom school color, saves only on submission and visibly marks save and disabled actions', async () => {
    const onUpdate = vi.fn(), school = { id: 'school-a', projectId: 'project-a', name: 'School', color: '#123456' }
    const props = { school, units: [], readOnly: false, unitCreation: null, onUpdate, onUpdateUnit: vi.fn(), onError: vi.fn() }
    const view = render(<AcademicSchoolEditor {...props} />)
    expect((screen.getByLabelText('School學校識別色') as HTMLInputElement).value).toBe('#123456')
    expect(onUpdate).not.toHaveBeenCalled()
    const save = screen.getByRole('button', { name: '儲存學校' })
    expect(save.classList.contains('primary-button')).toBe(true)
    fireEvent.click(save)
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith({ name: 'School', color: '#123456' }))
    await waitFor(() => expect(save.matches(':disabled')).toBe(false))
    view.rerender(<AcademicSchoolEditor {...props} readOnly />)
    expect(save.matches(':disabled')).toBe(true)
    expect(screen.getByRole('button', { name: '刪除' }).classList.contains('danger-outline')).toBe(true)
  })
  it('keeps neutral card borders, raw school stripes and readable shared button variants even under scoped styles', () => {
    const css = readFileSync('src/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    const body = (selector: string) => rules.filter((m) => m[1].trim() === selector).map((m) => m[2]).join('')
    for (const selector of ['.overview-course', '.multi-lesson-card']) {
      expect(body(selector)).toContain('background: var(--color-surface-strong)')
      expect(body(selector)).toContain('border: var(--border)')
      expect(body(selector)).toContain('border-left: 5px solid var(--school-color)')
      expect(body(selector)).not.toContain('color-mix')
    }
    expect(body('.multi-lesson-card.cancelled')).not.toContain('opacity')
    expect(body('button.primary-button:not(.account-welcome-card button)')).toContain('color: #FFFFFF !important')
    expect(body('button.primary-button:not(.account-welcome-card button)')).toContain('background: var(--color-accent) !important')
    expect(css).toContain('border: 1px solid #85837A !important')
    expect(colorContrast('#65645D', '#EAE7DF')).toBeGreaterThanOrEqual(4.5)
    expect(colorContrast('#FFFFFF', '#563F2E')).toBeGreaterThanOrEqual(4.5)
  })
})
