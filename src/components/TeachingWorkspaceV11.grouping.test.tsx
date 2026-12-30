// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TeachingWorkspaceV11 } from './TeachingWorkspaceV11'
import { createV11PreviewFixture } from '../data/v11PreviewFixture'
import { assignOutlineV11, createOutlineV11, createTeachingSessionV11 } from '../data/teachingDomainV11'
import { selectTeachingClassPairsV11, projectClassWorkspaceV11, compareClassesV11 } from '../data/teachingPresentationV11'
import { isCompatibleAppDataV11 } from '../data/validators/v11'
import { memoryStorage } from '../test/teachingV10Fixture'
import type { AppDataV11 } from '../types/v11'
import type { DayOfWeek } from '../types'

function fixture() {
  const base = createV11PreviewFixture()
  const projectId = base.activeProjectId!, timetableId = 'preview-timetable-a'
  const unit = base.teachingUnits.find((u) => u.id === base.classes[0].teachingUnitId)!
  const earth = { ...base.subjects[0], id: 'group-earth', name: '地球科學', shortName: '地科' }
  const geography = { ...earth, id: 'group-geography', name: '地理', shortName: '地理' }
  const other = base.subjects.find((s) => s.timetableId !== timetableId)!
  const classes = ['911', '912', '913', '802', '803', '777'].map((name, index) => ({
    id: `group-class-${index}`, projectId, teachingUnitId: unit.id, name,
  }))
  const lesson = (index: number, subjectId: string, day: DayOfWeek, periodId = unit.periods[0].id) => ({
    id: `group-lesson-${index}-${subjectId}-${day}-${periodId}`, seriesId: `group-series-${index}-${subjectId}-${day}-${periodId}`,
    projectId, timetableId, teachingUnitId: unit.id, subjectId, classId: classes[index].id,
    day, periodId, weekPattern: 'every' as const, effectiveStart: unit.startDate,
  })
  const data: AppDataV11 = { ...base, subjects: [earth, geography, other], classes,
    teachingUnitSubjects: [earth, geography, other].map((s) => ({ id: `${s.id}-unit`, projectId,
      teachingUnitId: unit.id, subjectId: s.id })),
    recurringLessons: [lesson(0, earth.id, 1), lesson(1, earth.id, 2), lesson(2, earth.id, 3),
      lesson(3, geography.id, 4), lesson(4, geography.id, 5), lesson(0, earth.id, 2, unit.periods[1].id),
      { ...lesson(3, other.id, 1, unit.periods[1].id), timetableId: other.timetableId }],
    oneOffLessons: [], overrides: [], events: [], teachingProgress: [], migrationWarnings: [],
    courseOutlines: [], outlineRevisions: [], classOutlineAssignments: [], teachingSessions: [],
    teachingTimeGroups: [], unitProgressStates: [],
  }
  expect(isCompatibleAppDataV11(data)).toBe(true)
  return { data, projectId, timetableId, unit, earth, geography, other, classes, lesson }
}
function nextSemester(f: ReturnType<typeof fixture>) {
  const projectId = 'group-next-project', timetableId = 'group-next-timetable'
  const original = f.data.projects.find((p) => p.id === f.projectId)!
  const school = { ...f.data.schools.find((s) => s.id === f.unit.schoolId)!, id: 'group-next-school', projectId }
  const unit = { ...f.unit, id: 'group-next-unit', projectId, schoolId: school.id,
    startDate: '2026-09-01', endDate: '2027-01-31' }
  const subject = { ...f.geography, id: 'group-next-subject', projectId, timetableId }
  const schoolClass = { ...f.classes[3], id: 'group-next-class', projectId, teachingUnitId: unit.id, name: '1001' }
  const data: AppDataV11 = { ...f.data,
    projects: [...f.data.projects, { ...original, id: projectId, name: 'Next semester', term: { academicYear: 115, semester: 'second' } }],
    schools: [...f.data.schools, school], teachingUnits: [...f.data.teachingUnits, unit],
    timetables: [...f.data.timetables, { ...f.data.timetables[0], id: timetableId, projectId }],
    subjects: [...f.data.subjects, subject], classes: [...f.data.classes, schoolClass],
    teachingUnitSubjects: [...f.data.teachingUnitSubjects, { id: 'group-next-config', projectId, teachingUnitId: unit.id, subjectId: subject.id }],
    recurringLessons: [...f.data.recurringLessons, { ...f.lesson(3, f.geography.id, 4),
      id: 'group-next-lesson', seriesId: 'group-next-series', projectId, timetableId, teachingUnitId: unit.id,
      subjectId: subject.id, classId: schoolClass.id, effectiveStart: unit.startDate }],
  }
  expect(isCompatibleAppDataV11(data)).toBe(true)
  return { data, projectId, timetableId }
}
function withTeaching(f: ReturnType<typeof fixture>) {
  let data = f.data
  const at = '2026-03-10T12:00:00.000Z', id = () => crypto.randomUUID()
  const plan = (subjectId: string, classIndices: number[], name: string, recordContent: string, multiplier: number) => {
    const outlineId = id(), revisionId = id(), chapterId = id(), unitId = id()
    data = createOutlineV11(data, { id: outlineId, revisionId, projectId: f.projectId, timetableId: f.timetableId,
      subjectId, name, at, chapters: [{ id: chapterId, name: `${name} unit`, note: '', order: 0,
        units: [{ id: unitId, name: `${name} chapter`, note: '', order: 0, plannedLessons: 3 }] }] })
    const assignments = classIndices.map((index) => {
      const scope = { projectId: f.projectId, timetableId: f.timetableId, teachingUnitId: f.unit.id,
        classId: f.classes[index].id, subjectId }
      const assignmentId = id()
      data = assignOutlineV11(data, { id: assignmentId, scope, outlineId, revisionId, at,
        effectiveStart: f.unit.startDate, confirmed: true, expectedAffectedIds: [] })
      return { scope, assignmentId }
    })
    const firstPeriod = f.unit.periods[0], minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
    const basis = minutes(firstPeriod.endTime) - minutes(firstPeriod.startTime)
    data = createTeachingSessionV11(data, { id: id(), groupId: id(), scope: assignments[0].scope,
      date: '2026-03-10', today: '2026-03-11', at, lesson: null, content: recordContent, note: '', nextPlan: `${name} next`,
      unitRefs: [{ assignmentId: assignments[0].assignmentId, unitId }], actualMinutes: basis * multiplier, selectedStandardMinutes: basis })
    return { outlineId, unitId, scope: assignments[0].scope }
  }
  const earthPlan = plan(f.earth.id, [0, 1], 'Earth plan', 'Earth record only', 1)
  const geographyPlan = plan(f.geography.id, [3], 'Geography plan', 'Geography record only', 2)
  expect(isCompatibleAppDataV11(data)).toBe(true)
  return { data, earthPlan, geographyPlan }
}
function clickCard(subjectName: string, className: string) {
  const list = screen.getByLabelText('依科目選擇班級')
  const section = within(list).getByRole('heading', { name: subjectName }).closest('section')!
  const button = within(section).getAllByRole('button').find((b) => b.querySelector('strong')?.textContent === className)!
  fireEvent.click(button)
}
function mount(data: AppDataV11, projectId = data.activeProjectId!, timetableId = 'preview-timetable-a') {
  const store = memoryStorage(), run = vi.fn(async () => { throw new Error('unexpected-canonical-write') })
  const ui = (next: AppDataV11, project = projectId, table = timetableId) => <TeachingWorkspaceV11
    snapshot={{ data: next, expected: { raw: JSON.stringify(next), metadataRaw: 'fixture', revision: 0 } }}
    store={store} projectId={project} timetableId={table} run={run} refresh={vi.fn(async () => undefined)}>
    {({ workspace, overlays }) => <>{workspace}{overlays}</>}
  </TeachingWorkspaceV11>
  const mounted = render(ui(data))
  return { ...mounted, store, run, rerenderData: (next: AppDataV11, project?: string, table?: string) => mounted.rerender(ui(next, project, table)) }
}
function cards(subjectName: string) {
  const list = screen.getByLabelText('依科目選擇班級')
  const section = within(list).getByRole('heading', { name: subjectName }).closest('section')!
  return within(section).getAllByRole('button').map((button) => button.querySelector('strong')!.textContent)
}
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('R6-1C-R1 teaching subject/class relations', () => {
  it('groups actual teaching pairs rather than multiplying every class by each configured subject', () => {
    const f = fixture(), before = JSON.stringify(f.data), mounted = mount(f.data)
    expect(cards('地球科學')).toEqual(['911', '912', '913'])
    expect(cards('地理')).toEqual(['802', '803'])
    expect(within(screen.getByLabelText('依科目選擇班級')).queryByText('777')).toBeNull()
    expect(JSON.stringify(f.data)).toBe(before)
    expect(mounted.run).not.toHaveBeenCalled()
  })

  it('deduplicates repeated lessons while listing a genuinely shared class under both subjects', () => {
    const f = fixture()
    const data = { ...f.data, recurringLessons: [...f.data.recurringLessons, f.lesson(0, f.geography.id, 5, f.unit.periods[1].id)] }
    expect(isCompatibleAppDataV11(data)).toBe(true)
    mount(data)
    expect(cards('地球科學')).toEqual(['911', '912', '913'])
    expect(cards('地理')).toEqual(['911', '802', '803'])
    const pairs = selectTeachingClassPairsV11(data, f)
    expect(pairs.filter((p) => p.scope.classId === f.classes[0].id && p.scope.subjectId === f.earth.id)).toHaveLength(1)
    expect(pairs.filter((p) => p.scope.classId === f.classes[0].id)).toHaveLength(2)
  })

  it('uses IDs and explicit scopes, independent of labels, and rejects another teacher/project', () => {
    const f = fixture()
    const relabeled = { ...f.data,
      subjects: f.data.subjects.map((s) => ({ ...s, name: s.id === f.earth.id ? 'Unrelated display label' : s.name })),
      classes: f.data.classes.map((c) => ({ ...c, name: `Label ${c.id}` })),
    }
    expect(isCompatibleAppDataV11(relabeled)).toBe(true)
    const pairs = selectTeachingClassPairsV11(relabeled, f)
    expect(pairs.filter((p) => p.scope.subjectId === f.earth.id).map((p) => p.scope.classId))
      .toEqual(f.classes.slice(0, 3).map((c) => c.id))
    expect(pairs.some((p) => p.scope.subjectId === f.other.id)).toBe(false)
    expect(selectTeachingClassPairsV11(relabeled, { projectId: 'preview-empty-project', timetableId: f.timetableId })).toEqual([])
  })

  it('updates subject/class cards when switching teacher timetables and semesters', async () => {
    const f = fixture(), next = nextSemester(f), mounted = mount(next.data)
    expect(cards('地球科學')).toEqual(['911', '912', '913'])
    mounted.rerenderData(next.data, f.projectId, f.other.timetableId)
    await waitFor(() => expect(cards(f.other.name)).toEqual(['802']))
    expect(within(screen.getByLabelText('依科目選擇班級')).queryByText('地球科學')).toBeNull()
    mounted.rerenderData(next.data, next.projectId, next.timetableId)
    await waitFor(() => expect(cards('地理')).toEqual(['1001']))
    expect(within(screen.getByLabelText('依科目選擇班級')).queryByText('911')).toBeNull()
    mounted.rerenderData(next.data, f.projectId, f.timetableId)
    await waitFor(() => expect(cards('地理')).toEqual(['802', '803']))
    expect(cards('地球科學')).toEqual(['911', '912', '913'])
    expect(mounted.run).not.toHaveBeenCalled()
  })

  it('shows actual teaching classes before any outline or record exists', () => {
    const f = fixture(), mounted = mount(f.data)
    clickCard('地理', '803')
    expect(screen.getByRole('heading', { name: '803・地理' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: '尚未建立課程大綱' })).toBeTruthy()
    expect(screen.getByText('仍可新增自由文字教學紀錄。')).toBeTruthy()
    expect(screen.getByRole('button', { name: '新增教學紀錄' }).hasAttribute('disabled')).toBe(false)
    expect(screen.getByRole('button', { name: '學期課程計畫' }).hasAttribute('disabled')).toBe(false)
    expect(mounted.run).not.toHaveBeenCalled()
  })

  it('binds card detail, records, statistics, and the outline Modal to the selected subject/class', async () => {
    const f = fixture(), teaching = withTeaching(f), before = JSON.stringify(teaching.data), mounted = mount(teaching.data)
    expect(screen.getByRole('heading', { name: '911・地球科學' })).toBeTruthy()
    expect(screen.getByText('Earth record only')).toBeTruthy()
    expect(screen.queryByText('Geography record only')).toBeNull()
    expect(within(screen.getByLabelText('教學摘要')).getByText('實際授課').nextElementSibling?.textContent).toBe('1.00 節')
    expect(within(screen.getByLabelText('教學摘要')).getByText('未分配時間').nextElementSibling?.textContent).toBe('0 分鐘')
    clickCard('地理', '802')
    expect(screen.getByRole('heading', { name: '802・地理' })).toBeTruthy()
    expect(screen.getByText('Geography record only')).toBeTruthy()
    expect(screen.queryByText('Earth record only')).toBeNull()
    expect(within(screen.getByLabelText('教學摘要')).getByText('實際授課').nextElementSibling?.textContent).toBe('2.00 節')
    expect(within(screen.getByLabelText('教學摘要')).getByText('未分配時間').nextElementSibling?.textContent).toBe('0 分鐘')
    fireEvent.click(screen.getByRole('button', { name: '學期課程計畫' }))
    const dialog = await screen.findByRole('dialog', { name: '學期課程計畫' })
    expect(within(dialog).getByRole('button', { name: 'Geography plan' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Earth plan' })).toBeTruthy()
    expect(within(dialog).getByRole('region', { name: '科目 地理' })).toBeTruthy()
    expect(JSON.stringify(teaching.data)).toBe(before)
    expect(mounted.run).not.toHaveBeenCalled()
  })

  it('limits cross-class comparison to the selected subject and resets stale unit lookup on subject change', () => {
    const f = fixture(), teaching = withTeaching(f)
    mount(teaching.data)
    fireEvent.click(screen.getByRole('button', { name: '跨班比較' }))
    expect(screen.getAllByRole('checkbox').map((c) => c.parentElement!.textContent)).toEqual(['911', '912', '913'])
    expect(compareClassesV11(teaching.data, { ...teaching.earthPlan.scope,
      classIds: [f.classes[0].id, f.classes[1].id], date: '2026-03-11' }).comparable).toBe(true)
    expect(compareClassesV11(teaching.data, { ...teaching.earthPlan.scope,
      classIds: [f.classes[0].id, f.classes[3].id], date: '2026-03-11' }).comparable).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '依單元查閱' }))
    fireEvent.click(screen.getByRole('button', { name: '單元或章節' }))
    fireEvent.click(screen.getByRole('button', { name: /展開／收合/ }))
    fireEvent.click(screen.getByRole('treeitem', { name: 'Earth plan chapter' }))
    clickCard('地理', '802')
    expect(screen.getByRole('button', { name: '單元或章節' }).textContent).toContain('全部授課章節')
    expect((screen.getByRole('combobox', { name: '可比較的大綱' }) as HTMLSelectElement).value).toBe(teaching.geographyPlan.outlineId)
    expect(screen.getByRole('table').textContent).toContain('Geography plan chapter')
    expect(screen.getByRole('table').textContent).not.toContain('Earth plan chapter')
  })

  it('retains original teaching history after a schedule changes subjects without relinking records', () => {
    const f = fixture(), teaching = withTeaching(f)
    const data = { ...teaching.data, recurringLessons: teaching.data.recurringLessons.map((l) =>
      l.classId === f.classes[0].id && l.subjectId === f.earth.id ? { ...l, subjectId: f.geography.id } : l) }
    expect(isCompatibleAppDataV11(data)).toBe(true)
    const before = JSON.stringify(data), mounted = mount(data)
    expect(cards('地球科學')).toContain('911')
    expect(cards('地理')).toContain('911')
    clickCard('地球科學', '911')
    expect(screen.getByText('Earth record only')).toBeTruthy()
    clickCard('地理', '911')
    expect(screen.getByRole('heading', { name: '911・地理' })).toBeTruthy()
    expect(screen.queryByText('Earth record only')).toBeNull()
    expect(within(screen.getByLabelText('教學摘要')).getByText('實際授課').nextElementSibling?.textContent).toBe('0.00 節')
    expect(within(screen.getByLabelText('教學摘要')).getByText('未分配時間').nextElementSibling?.textContent).toBe('0 分鐘')
    const oldView = projectClassWorkspaceV11(data, { ...f, classId: f.classes[0].id, date: '2026-03-11' })!
      .subjects.find((s) => s.subjectId === f.earth.id)!
    expect(oldView.recentSessions[0].content).toBe('Earth record only')
    expect(data.teachingSessions).toEqual(teaching.data.teachingSessions)
    expect(data.teachingTimeGroups).toEqual(teaching.data.teachingTimeGroups)
    expect(data.classOutlineAssignments).toEqual(teaching.data.classOutlineAssignments)
    expect(JSON.stringify(data)).toBe(before)
    expect(mounted.run).not.toHaveBeenCalled()
  })

  it('includes dated one-off and valid replacement relationships but rejects unresolved replacements', () => {
    const f = fixture()
    const data: AppDataV11 = { ...f.data,
      oneOffLessons: [{ id: 'group-one-off', projectId: f.projectId, timetableId: f.timetableId,
        teachingUnitId: f.unit.id, classId: f.classes[5].id, subjectId: f.geography.id,
        date: '2026-03-06', purpose: 'extra', time: { mode: 'period', periodId: f.unit.periods[1].id } }],
      overrides: [{ id: 'group-replacement', projectId: f.projectId, timetableId: f.timetableId,
        teachingUnitId: f.unit.id, date: '2026-03-03', periodId: f.unit.periods[0].id, action: 'replace',
        originalLessonId: f.data.recurringLessons[1].id, replacement: { classId: f.classes[2].id, subjectId: f.geography.id } }],
    }
    expect(isCompatibleAppDataV11(data)).toBe(true)
    mount(data)
    expect(cards('地理')).toEqual(['913', '802', '803', '777'])
    const unresolved = { ...f.data, overrides: [{ ...data.overrides[0], projectId: null, timetableId: null, teachingUnitId: null }] }
    expect(selectTeachingClassPairsV11(unresolved, f).filter((p) => p.subject.id === f.geography.id).map((p) => p.schoolClass.name)).toEqual(['802', '803'])
  })

  it('uses the semester date window and A/B cycle instead of today or an empty effective-date interval', () => {
    const f = fixture()
    const noOccurrence = { ...f.lesson(5, f.geography.id, 1), effectiveStart: '2026-03-03', effectiveEnd: '2026-03-03' }
    const alternating = { ...f.lesson(5, f.geography.id, 1), weekPattern: 'B' as const,
      effectiveStart: '2026-03-02', effectiveEnd: '2026-03-09' }
    const absent = { ...f.data, recurringLessons: [...f.data.recurringLessons, noOccurrence] }
    const present = { ...f.data, recurringLessons: [...f.data.recurringLessons, alternating] }
    expect(isCompatibleAppDataV11(absent)).toBe(true)
    expect(isCompatibleAppDataV11(present)).toBe(true)
    expect(selectTeachingClassPairsV11(absent, f).some((p) => p.schoolClass.name === '777')).toBe(false)
    expect(selectTeachingClassPairsV11(present, f).some((p) => p.schoolClass.name === '777')).toBe(true)
  })
})
