import { createV11PreviewFixture } from '../data/v11PreviewFixture'
import { SUBJECT_TRADITIONAL_COLORS } from '../data/traditionalColors'

/** Synthetic fixture only; never inferred from or applied to a user's existing account. */
export function comparisonFixtureV11(colors: 'legacy' | 'current' = 'legacy') {
  const data = createV11PreviewFixture(), first = data.classOutlineAssignments[0]
  data.courseOutlines[0].name = '共同課程計畫'
  data.outlineRevisions[0].chapters = [
    { id: crypto.randomUUID(), name: '第五單元', order: 0, note: '', plannedLessons: 6,
      units: ['5-1', '5-2', '5-3'].map((name, order) => ({ id: crypto.randomUUID(), name, order, note: '', plannedLessons: 2 })) },
    { id: crypto.randomUUID(), name: '第六單元', order: 1, note: '', plannedLessons: 2,
      units: [{ id: crypto.randomUUID(), name: '6-1', order: 0, note: '', plannedLessons: 2 }] },
    { id: crypto.randomUUID(), name: '空單元', order: 2, note: '', units: [] },
  ]
  const earth = data.subjects.find((s) => s.id === first.subjectId)!
  earth.name = '地球科學'; earth.shortName = '地科'
  earth.color = colors === 'legacy' ? '#70877C' : SUBJECT_TRADITIONAL_COLORS['core.earth-science'].main
  const geography = { ...earth, id: 'r5-fixture-geography', name: '地理', shortName: '地',
    color: colors === 'legacy' ? '#75856A' : SUBJECT_TRADITIONAL_COLORS['core.geography'].main }
  data.subjects.push(geography)
  data.teachingUnits.forEach((unit) => data.teachingUnitSubjects.push({ id: crypto.randomUUID(), projectId: first.projectId,
    teachingUnitId: unit.id, subjectId: geography.id }))
  data.schools.forEach((school) => { school.color = colors === 'legacy' ? '#9FB6C7' : '#D0104C' })
  const lesson = data.recurringLessons.find((l) => l.timetableId === first.timetableId && l.classId === first.classId)!
  data.recurringLessons.push({ ...lesson, id: crypto.randomUUID(), seriesId: crypto.randomUUID(), subjectId: geography.id,
    periodId: data.teachingUnits.find((u) => u.id === lesson.teachingUnitId)!.periods[2].id })
  return data
}
