import { describe, expect, it } from 'vitest'
import type { OutlineChapterV11 } from '../types/v11'
import { distributeOutlineLessonsV11 as distribute, planLessonDistributionV11 as plan,
  recalculateOutlineLessonsV11 as recalculate, sumPlannedLessonsV11 as sum } from './outlineLessonPlanningV11'
import { projectClassWorkspaceV11 } from './teachingPresentationV11'
import { createV11PreviewFixture } from './v11PreviewFixture'
import { groupPendingChaptersV11 } from './outlinePlanningV11'

const chapter = (values: (number | undefined)[], total?: number): OutlineChapterV11 => ({
  id: 'parent', name: 'Unit', note: 'Preserved', order: 0, plannedLessons: total,
  units: values.map((plannedLessons, index) => ({ id: `child-${index}`, name: `Chapter ${index}`, note: '', order: index, plannedLessons })),
})
describe('R6-1C-R2 planned lesson arithmetic', () => {
  it('divides integer and decimal totals without a remainder', () => {
    expect(distribute(chapter([undefined, undefined, undefined]), 6).units.map((n) => n.plannedLessons)).toEqual([2, 2, 2])
    expect(distribute(chapter([undefined, undefined, undefined]), 7.5).units.map((n) => n.plannedLessons)).toEqual([2.5, 2.5, 2.5])
    expect(plan(6, 3).remainder).toBe(0)
  })
  it('requires exact teacher-selected IDs, never a partial, duplicate, or foreign choice', () => {
    const source = chapter([1, 3, 5], 9), raw = JSON.stringify(source)
    for (const ids of [[], ['child-0', 'child-1'], ['foreign'], ['child-1', 'child-1']]) {
      expect(() => distribute(source, 7, ids)).toThrow('全部剩餘')
    }
    expect(distribute(source, 7, ['child-1']).units.map((n) => n.plannedLessons)).toEqual([2, 3, 2])
    expect(JSON.stringify(source)).toBe(raw)
  })
  it('supports a total smaller than the chapter count and explicit zero', () => {
    const result = distribute(chapter([undefined, undefined, undefined]), 1, ['child-2'])
    expect(result.units.map((n) => n.plannedLessons)).toEqual([0, 0, 1])
    expect(distribute(result, 0).units.map((n) => n.plannedLessons)).toEqual([0, 0, 0])
  })
  it('retains a deferred total before any chapters exist', () => {
    expect(distribute(chapter([]), 7)).toMatchObject({ plannedLessons: 7, units: [] })
    expect(distribute(chapter([]), undefined).plannedLessons).toBeUndefined()
  })
  it('retains decimal precision and uses the existing precision for remainder increments', () => {
    expect(sum(chapter([0.1, 0.2]).units)).toBe(0.3)
    expect(plan(7.1, 3)).toEqual({ base: 2.3, extra: 2.4, increment: 0.1, remainder: 2 })
    const result = distribute(chapter([undefined, undefined, undefined]), 7.1, ['child-0', 'child-2'])
    expect(result.units.map((n) => n.plannedLessons)).toEqual([2.4, 2.3, 2.4])
    expect(sum(result.units)).toBe(7.1)
    expect(distribute(chapter([undefined, undefined]), 2e-7).units.map((n) => n.plannedLessons)).toEqual([1e-7, 1e-7])
    expect(sum(chapter([1e20, 1e20]).units)).toBe(2e20)
  })
  it('projects a precise decimal sum through the existing presentation without changing its records', () => {
    const data = createV11PreviewFixture()
    data.outlineRevisions[0].chapters[0].units[0].plannedLessons = 0.1
    data.outlineRevisions[0].chapters[0].units[1].plannedLessons = 0.2
    const before = JSON.stringify(data)
    const view = projectClassWorkspaceV11(data, { projectId: data.activeProjectId!, timetableId: 'preview-timetable-a',
      classId: 'preview-class-a', date: '2026-03-03' })!
    expect(view.subjects[0].chapters[0].unitPlannedSum).toBe(0.3)
    expect(JSON.stringify(data)).toBe(before)
  })
  it('fails closed on invalid or unrepresentable numbers without rounding', () => {
    for (const total of [-1, Infinity, NaN]) expect(() => plan(total, 3)).toThrow()
    expect(() => sum(chapter([1, 1e-20]).units)).toThrow('精度')
    expect(() => sum(chapter([Number.MAX_VALUE, Number.MAX_VALUE]).units)).toThrow()
    expect(() => plan(1, -1)).toThrow()
  })
  it('distinguishes unset counts, mixed counts, zero, and removing the last configured chapter', () => {
    expect(sum(chapter([undefined, undefined]).units)).toBeUndefined()
    expect(sum(chapter([undefined, 0]).units)).toBe(0)
    expect(sum(chapter([undefined, 2]).units)).toBe(2)
    expect(recalculate(chapter([2], 8), []).plannedLessons).toBe(0)
    expect(recalculate(chapter([undefined]), []).plannedLessons).toBeUndefined()
    const result = distribute(chapter([0, 2], 2), undefined)
    expect(result.plannedLessons).toBeUndefined()
    expect(result.units.every((n) => n.plannedLessons === undefined)).toBe(true)
  })
  it('recalculates only the explicitly edited legacy parent and never mutates its input', () => {
    const source = chapter([4, 6], 12), before = JSON.stringify(source)
    const edited = source.units.map((n, i) => i === 0 ? { ...n, plannedLessons: 5 } : n)
    expect(recalculate(source, edited).plannedLessons).toBe(11)
    expect(distribute(source, 12).units.map((n) => n.plannedLessons)).toEqual([6, 6])
    expect(JSON.stringify(source)).toBe(before)
  })
  it('sums after additions and deletions, and leaves values attached to IDs on reorder', () => {
    const source = chapter([0.1, 0.2], 0.3)
    expect(recalculate(source, [...source.units, { ...source.units[0], id: 'new', order: 2, plannedLessons: 0.4 }]).plannedLessons).toBe(0.7)
    expect(recalculate(source, source.units.slice(1)).plannedLessons).toBe(0.2)
    expect(recalculate(source, [...source.units].reverse()).units.map((n) => [n.id, n.plannedLessons]))
      .toEqual([['child-1', 0.2], ['child-0', 0.1]])
  })
  it('groups previously detached configured chapters with their own sum', () => {
    const pending = chapter([0.1, 0.2]).units
    expect(groupPendingChaptersV11([], pending, pending.map((n) => n.id), 'Unit', 'new').chapters[0].plannedLessons).toBe(0.3)
  })
})
