import { describe, expect, it } from 'vitest'
import { comparisonFixtureV11 } from '../test/comparisonFixtureV11'
import { comparisonChaptersV11, comparisonOutlinesV11, comparisonNodeValueV11, compareClassesV11 } from './teachingPresentationV11'
import { createOutlineV11, publishLinkedOutlineRevisionV11 } from './teachingDomainV11'
import { isCompatibleAppDataV11 } from './validators/v11'
import type { AppDataV11, OutlineChapterV11 } from '../types/v11'

const id = () => crypto.randomUUID(), at = '2026-12-29T04:00:00.000Z'
function context(data: AppDataV11, classIds = data.classOutlineAssignments.map((a) => a.classId)) {
  return { ...data.classOutlineAssignments[0], classIds, outlineId: data.courseOutlines[0].id, date: '2026-12-29' }
}
function publish(data: AppDataV11, chapters: OutlineChapterV11[]) {
  const outline = data.courseOutlines[0]
  return publishLinkedOutlineRevisionV11(data, { outlineId: outline.id, expectedRevisionId: outline.currentRevisionId,
    revisionId: id(), chapters, at, confirmed: true, idForAssignment: id })
}
describe('current comparison identity and revision selection', () => {
  it('excludes deleted parents/children and inactive historical revisions while preserving canonical history', () => {
    const source = comparisonFixtureV11(), old = source.outlineRevisions[0].chapters, before = JSON.stringify(source)
    const next = publish(source, [{ ...old[1], order: 0, units: [] }])
    expect(comparisonChaptersV11(next, context(next)).map((c) => c.id)).toEqual([old[1].id])
    expect(comparisonChaptersV11(next, context(next))[0].units).toEqual([])
    expect(next.outlineRevisions[0]).toEqual(source.outlineRevisions[0])
    expect(JSON.stringify(source)).toBe(before); expect(isCompatibleAppDataV11(next)).toBe(true)
  })
  it('updates names, additions and ordering by stable identity, retaining legitimate duplicate names', () => {
    const data = comparisonFixtureV11(), chapters = structuredClone(data.outlineRevisions[0].chapters)
    chapters[0].name = '重新命名'; chapters[0].units[0].name = '新章節名'
    chapters[0].units.push({ id: id(), name: '新章節名', note: '', order: 3 })
    chapters.push({ id: id(), name: '重新命名', note: '', order: 3, units: [] })
    const next = publish(data, chapters), choices = comparisonChaptersV11(next, context(next))
    expect(choices).toEqual(chapters)
    expect(new Set(choices[0].units.map((u) => u.id)).size).toBe(4)
    expect(choices.filter((c) => c.name === '重新命名')).toHaveLength(2)
  })
  it('retains an older revision only when another compared class still legitimately uses it at the relevant date', () => {
    const source = comparisonFixtureV11(), old = source.outlineRevisions[0].chapters
    source.classOutlineAssignments[1].effectiveEnd = '2026-03-31'
    const next = publish(source, [{ ...old[1], order: 0 }])
    const scope = { ...context(next), date: '2026-03-15' }
    expect(comparisonChaptersV11(next, scope).some((c) => c.id === old[0].id)).toBe(true)
    expect(comparisonChaptersV11(next, { ...scope, classIds: [source.classOutlineAssignments[0].classId] }).some((c) => c.id === old[0].id)).toBe(false)
    expect(comparisonChaptersV11(next, context(next)).some((c) => c.id === old[0].id)).toBe(false)
  })
  it('uses the newest actively referenced names consistently in both choices and comparison rows regardless of class order', () => {
    const source = comparisonFixtureV11(), chapters = structuredClone(source.outlineRevisions[0].chapters)
    source.classOutlineAssignments[1].effectiveEnd = '2026-03-31'
    chapters[0].units[0].name = '最新名稱'
    const next = publish(source, chapters), scope = { ...context(next), date: '2026-03-15' }
    for (const classIds of [scope.classIds, [...scope.classIds].reverse()]) {
      expect(comparisonChaptersV11(next, { ...scope, classIds })[0].units[0].name).toBe('最新名稱')
      expect(compareClassesV11(next, { ...scope, classIds }).rows[0].name).toBe('最新名稱')
    }
  })
  it('excludes unassigned plans from current options without deleting them or merging same-name plan identities', () => {
    const source = comparisonFixtureV11(), scope = context(source)
    const next = createOutlineV11(source, { ...scope, id: id(), revisionId: id(), name: '共同課程計畫', chapters: [], at })
    expect(next.courseOutlines).toHaveLength(2)
    expect(comparisonOutlinesV11(next, scope).map((o) => o.id)).toEqual([source.courseOutlines[0].id])
    expect(comparisonOutlinesV11(next, { ...scope, subjectId: 'r5-fixture-geography' })).toEqual([])
    expect(comparisonOutlinesV11(next, { ...scope, timetableId: 'preview-timetable-b' })).toEqual([])
  })
  it('uses separate class term boundaries, rejects mixed plans and scopes node keys to outline and entity kind', () => {
    const data = comparisonFixtureV11(), scope = context(data)
    const compared = compareClassesV11(data, scope)
    expect(compared.comparable).toBe(true)
    expect(compared.rows).toHaveLength(4)
    expect(comparisonNodeValueV11('a', 'chapter', 'same')).not.toBe(comparisonNodeValueV11('a', 'unit', 'same'))
    expect(comparisonNodeValueV11('a', 'unit', 'same')).not.toBe(comparisonNodeValueV11('b', 'unit', 'same'))
    expect(compareClassesV11(data, { ...scope, classIds: [scope.classId, 'missing'] }).comparable).toBe(false)
  })
})
