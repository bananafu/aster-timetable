// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { comparisonFixtureV11 } from '../test/comparisonFixtureV11'
import { entries, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { memoryStorage } from '../test/teachingV10Fixture'
import { establishAccountSpace, openAccountSpace } from '../data/accountSpacesV11'
import { createTeachingHostV11 } from '../data/teachingHostV11'
import { createV11PreviewFixture, initializeV11PreviewFixture, scopedV11PreviewStore, type TeachingStoreV11 } from '../data/v11PreviewFixture'
import { projectV11ToV9 } from '../data/validators/v11'
import { renameTeacherSubjectV9 } from '../data/teacherSubjectsV9'
import { resolveV9Week } from '../lib/scheduleV9'
import { toScheduleDisplayDays } from '../lib/scheduleDisplay'
import { colorContrast, subjectColorTokens } from '../lib/subjectColors'
import { SUBJECT_TRADITIONAL_COLORS } from '../data/traditionalColors'
import { MultiSchoolSchedule } from './MultiSchoolSchedule'
import { OverviewCalendar } from './OverviewCalendar'
import type { AppDataV11 } from '../types/v11'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const week = Array.from({ length: 7 }, (_, i) => new Date(2026, 2, 1 + i))
async function importFixture(store: TeachingStoreV11, data: AppDataV11) {
  const host = createTeachingHostV11(store), base = await host.read(), raw = JSON.stringify(data)
  const prepared = await host.prepareImport(base, raw)
  await host.importJson(base, raw, prepared.identity)
  return host
}
function checkRender(data: AppDataV11) {
  const days = toScheduleDisplayDays(resolveV9Week(projectV11ToV9(data), { projectId: data.activeProjectId!, timetableId: 'preview-timetable-a', teachingUnitId: null }, week))
  const schools = data.schools.map(({ id, name }) => ({ id, name }))
  const { container } = render(<><OverviewCalendar mode="resolved" weekStart={week[1]} days={days} events={[]} readStatus="ready" />
    <MultiSchoolSchedule mode="resolved" weekDays={week.slice(1, 6)} days={days} readStatus="ready" schools={schools} teachingUnits={data.teachingUnits} /></>)
  const occurrences = days.flatMap((day) => day.lessons)
  expect(occurrences.some((o) => o.subjectName === '地球科學')).toBe(true)
  expect(occurrences.some((o) => o.subjectName === '地理')).toBe(true)
  for (const card of container.querySelectorAll<HTMLElement>('.overview-course, .multi-lesson-card')) {
    const badge = card.querySelector<HTMLElement>('.subject-color-badge')!
    const subject = data.subjects.find((s) => s.timetableId === 'preview-timetable-a' && s.name === badge.textContent)!
    expect(badge.style.getPropertyValue('--subject-label-text')).toBe(subjectColorTokens(subject.color).foreground)
    expect(card.style.getPropertyValue('--school-color')).toBe(data.schools.find((school) => occurrences.some((o) => o.schoolId === school.id && o.schoolColor === card.style.getPropertyValue('--school-color')))?.color)
  }
  cleanup()
}
describe('R5 existing-account palette evidence and safe display', () => {
  it('uses stable catalog identities only at new synthetic fixture creation, leaving existing initialization guarded', () => {
    const data = createV11PreviewFixture()
    expect(data.subjects.find((s) => s.id === 'preview-subject-a')!.color).toBe('#CB1B45')
    expect(data.subjects.find((s) => s.id === 'preview-subject-b')!.color).toBe('#6A4C9C')
    expect(data.schools.map((s) => s.color)).toEqual(['#005CAF', '#D0104C'])
  })
  it('preserves old account colors through copy, reopen, resolvers and shared rendering; fresh catalog colors remain distinct', async () => {
    const backend = memoryStorage(), source = scopedV11PreviewStore(backend)
    backend.setItem('aster-timetable-data-v11', 'formal-sentinel')
    await initializeV11PreviewFixture(source)
    const legacy = comparisonFixtureV11('legacy')
    await importFixture(source, legacy)
    const owner = { projectId: 'firebase-dev', uid: 'existing-account' }
    const old = await establishAccountSpace(backend, owner, 'copy', () => true)
    const oldBefore = entries(old.store), sourceBefore = entries(source)
    await initializeV11PreviewFixture(source)
    expect(entries(source)).toEqual(sourceBefore)
    checkRender((await createTeachingHostV11(old.store).read()).data)
    old.close()
    const reopened = await openAccountSpace(backend, owner, () => true)
    const data = (await createTeachingHostV11(reopened.store).read()).data
    expect(data.subjects.find((s) => s.name === '地球科學')!.color).toBe('#70877C')
    expect(data.subjects.find((s) => s.name === '地理')!.color).toBe('#75856A')
    expect(data.schools[0].color).toBe('#9FB6C7')
    checkRender(data); expect(entries(reopened.store)).toEqual(oldBefore)
    const fresh = await establishAccountSpace(backend, { ...owner, uid: 'new-account' }, 'empty', () => true)
    const host = await importFixture(fresh.store, comparisonFixtureV11('current'))
    const modern = (await host.read()).data
    checkRender(modern)
    expect(modern.subjects.find((s) => s.name === '地球科學')!.color).toBe('#005CAF')
    expect(modern.subjects.find((s) => s.name === '地理')!.color).toBe('#7BA23F')
    expect(subjectColorTokens('#005CAF').background).not.toBe(subjectColorTokens('#7BA23F').background)
    expect(entries(reopened.store)).toEqual(oldBefore); expect(entries(source)).toEqual(sourceBefore)
    expect(backend.getItem('aster-timetable-data-v11')).toBe('formal-sentinel')
    reopened.close(); fresh.close()
  })
  it('does not treat a historical default HEX, matching name, stable ID or demo origin as permission to replace a custom color', () => {
    const data = comparisonFixtureV11(), subject = data.subjects.find((s) => s.name === '地球科學')!
    subject.origin = 'demo'
    const base = projectV11ToV9(data)
    const changed = renameTeacherSubjectV9(base, subject.projectId, subject.timetableId, subject.id,
      { ...subject, color: '#75856A' })
    const saved = changed.subjects.find((s) => s.id === subject.id)!
    expect(saved.origin).toBe('demo') // This field does not track per-color intent.
    expect('catalogKey' in saved).toBe(false)
    expect(subjectColorTokens(saved.color).main).toBe('#75856A')
    const custom = { ...data, subjects: data.subjects.map((s) => s.id === subject.id ? { ...s, color: '#123456' } : s) }
    const before = JSON.stringify(custom)
    checkRender(custom)
    expect(JSON.stringify(custom)).toBe(before)
  })
  it('keeps all presets and a custom RGB grid readable in both light and dark palettes without changing the main color', () => {
    const colors: string[] = Object.values(SUBJECT_TRADITIONAL_COLORS).map((entry) => entry.main)
    for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) colors.push('#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''))
    colors.forEach((color) => {
      const tokens = subjectColorTokens(color)
      expect(tokens.main).toBe(color.toUpperCase())
      expect(colorContrast(tokens.foreground, tokens.background)).toBeGreaterThanOrEqual(4.5)
      expect(colorContrast(tokens.darkForeground, tokens.darkBackground)).toBeGreaterThanOrEqual(4.5)
    })
  })
})
