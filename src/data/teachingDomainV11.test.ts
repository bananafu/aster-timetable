import { describe, expect, it } from 'vitest'
import { teachingFixture, at, later, uid } from '../test/teachingV10Fixture'
import { migrateV10ToV11Candidate } from './migrateV10ToV11'
import { compareClassesV11 } from './teachingPresentationV11'
import { assignOutlineV11, copyOutlineV11, createOutlineV11, createTeachingSessionV11,
  correctTeachingTimeV11, editTeachingSessionV11, previewGroupImpactV11,
  previewOutlineAssignmentV11, publishOutlineRevisionV11,
  projectTeachingStatisticsV11, relinkTeachingSessionV11, setManualAllocationV11,
  setTeachingSessionStatusV11, setUnitProgressV11 } from './teachingDomainV11'

function outlined(duration = 50, count = 2) {
  const { data: v10, scope, unit } = teachingFixture()
  const source = duration === 50 ? v10 : { ...v10, teachingUnits: v10.teachingUnits.map((x) => x.id !== unit.id
    ? x : { ...x, periods: x.periods.map((p) => {
      const [h, m] = p.startTime.split(':').map(Number)
      const end = h * 60 + m + duration
      return { ...p, endTime: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}` }
    }) }) }
  const base = migrateV10ToV11Candidate(source)
  const refs = Array.from({ length: count }, (_, i) => ({ assignmentId: uid(313), unitId: uid(301 + i) }))
  const outline = createOutlineV11(base, { name: 'Test plan', id: uid(311), revisionId: uid(310),
    projectId: scope.projectId, timetableId: scope.timetableId, subjectId: scope.subjectId,
    chapters: [{ id: uid(312), name: 'Chapter', note: '', plannedLessons: 12, order: 0,
      units: refs.map((ref, i) => ({ id: ref.unitId, name: `Unit ${i}`, note: '',
        plannedLessons: i < 2 ? 5 : 0, order: i })) }], at })
  const assigned = assignOutlineV11(outline, { id: uid(313), scope, outlineId: uid(311),
    revisionId: uid(310), effectiveStart: '2026-08-01', at, expectedAffectedIds: [], confirmed: true })
  return { data: assigned, scope, unit: source.teachingUnits.find((x) => x.id === unit.id)!, refs }
}

describe('V11 teaching Domain', () => {
  it('keeps outline planned values separate and makes a lesson group once', () => {
    const { data, scope, refs } = outlined()
    const one = createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-19', today: '2026-10-20', at,
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
      unitRefs: refs, content: '', note: '', nextPlan: 'Next' })
    const group = one.teachingTimeGroups[0]
    const measured = group.snapshot.kind === 'scheduled' ? group.snapshot.durationMinutes : 0
    expect(group.unitMinutes.map((x) => x.minutes)).toEqual([Math.ceil(measured / 2), Math.floor(measured / 2)])
    const stats = projectTeachingStatisticsV11(one, { projectId: scope.projectId, timetableId: scope.timetableId })
    expect(stats.totalMinutes).toBe(measured)
    expect(stats.lessons.display).toBe('1.00')
    expect(stats.chapters).toMatchObject([{ chapterId: uid(312), minutes: measured,
      lessons: { display: '1.00' } }])
    expect(one.outlineRevisions[0].chapters[0].plannedLessons).toBe(12)
    expect(one.outlineRevisions[0].chapters[0].units.reduce((sum, x) => sum + (x.plannedLessons ?? 0), 0)).toBe(10)
  })

  it('preserves manual allocation and moves orphaned minutes to unallocated', () => {
    const { data, scope, refs } = outlined()
    const one = createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-19', today: '2026-10-20', at,
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
      unitRefs: refs, content: '', note: '', nextPlan: null })
    const group = one.teachingTimeGroups[0]
    const total = group.snapshot.kind === 'scheduled' ? group.snapshot.durationMinutes : 0
    const manual = setManualAllocationV11(one, { groupId: group.id, expectedGroupRaw: JSON.stringify(group),
      allocations: [{ ...refs[0], minutes: total - 15 }, { ...refs[1], minutes: 15 }], at: later, confirmed: true })
    const session = manual.teachingSessions[0]
    // Status change of the only record makes both allocations unassigned until restore.
    const preview = previewGroupImpactV11(manual, group.id)
    const cancelled = setTeachingSessionStatusV11(manual, { id: session.id,
      expectedRaw: JSON.stringify(session), status: 'cancelled', at: '2026-10-20T03:00:00.000Z',
      confirmation: { before: preview.before, approved: true } })
    expect(projectTeachingStatisticsV11(cancelled, { projectId: scope.projectId,
      timetableId: scope.timetableId }).totalMinutes).toBe(0)
    expect(cancelled.teachingTimeGroups[0].allocationHistory.length).toBeGreaterThan(0)
  })

  it('counts unlinked minutes without units but requires a valid basis', () => {
    const { data, scope, unit } = outlined()
    const configured = unit.periods.map((p) => {
      const [h1, m1] = p.startTime.split(':').map(Number)
      const [h2, m2] = p.endTime.split(':').map(Number)
      return h2 * 60 + m2 - h1 * 60 - m1
    })
    const basis = configured[0]
    const one = createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-20', today: '2026-10-20', at, lesson: null,
      unitRefs: [], content: 'Free text', note: '', nextPlan: null,
      actualMinutes: 30, selectedStandardMinutes: basis })
    const stats = projectTeachingStatisticsV11(one, { projectId: scope.projectId, timetableId: scope.timetableId })
    expect(stats.totalMinutes).toBe(30)
    expect(stats.unallocatedMinutes).toBe(30)
    expect(stats.lessons.display).toBe('0.60')
    expect(stats.units).toEqual([])
  })

  it('uses 45-minute configuration, stable 45/4 allocation and exact 30/45 conversion', () => {
    const { data, scope, refs } = outlined(45, 4)
    const linked = createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-19', today: '2026-10-20', at,
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
      unitRefs: refs, content: '', note: '', nextPlan: null })
    expect(linked.teachingTimeGroups[0].unitMinutes.map((x) => x.minutes)).toEqual([12, 11, 11, 11])
    expect(projectTeachingStatisticsV11(linked, { projectId: scope.projectId,
      timetableId: scope.timetableId }).lessons.display).toBe('1.00')
    const unlinked = createTeachingSessionV11(linked, { id: uid(309), groupId: uid(314), scope,
      date: '2026-10-20', today: '2026-10-20', at: later, lesson: null,
      unitRefs: [], content: 'Extra teaching', note: '', nextPlan: null, actualMinutes: 30 })
    const stats = projectTeachingStatisticsV11(unlinked, { projectId: scope.projectId,
      timetableId: scope.timetableId })
    expect(stats.totalMinutes).toBe(75)
    expect(stats.lessons).toMatchObject({ numerator: '5', denominator: '3', display: '1.67' })
    expect(stats.unallocatedMinutes).toBe(30)
  })

  it('requires an explicit choice for mixed configured periods and keeps the historical basis', () => {
    const { data: uniform, scope } = outlined()
    const mixed = structuredClone(uniform)
    mixed.teachingUnits[0].periods[0].endTime = '08:55'
    const input = { id: uid(307), groupId: uid(308), scope, date: '2026-10-20',
      today: '2026-10-20', at, lesson: null, unitRefs: [],
      content: 'Thirty minutes', note: '', nextPlan: null, actualMinutes: 30 }
    expect(() => createTeachingSessionV11(mixed, input)).toThrow('basis-selection-required')
    const recorded = createTeachingSessionV11(mixed, { ...input, selectedStandardMinutes: 45 })
    expect(recorded.teachingTimeGroups[0]).toMatchObject({ standardMinutes: 45, standardSource: 'teacher' })
    const reconfigured = structuredClone(recorded)
    reconfigured.teachingUnits[0].periods[0].endTime = '09:00'
    expect(projectTeachingStatisticsV11(reconfigured, { projectId: scope.projectId,
      timetableId: scope.timetableId }).lessons.display).toBe('0.67')
  })

  it('shares one group across two records and converts orphaned manual minutes without reallocating', () => {
    const { data, scope, refs } = outlined(45)
    const lesson = { kind: 'recurring' as const, lessonId: 'lesson-0', occurrenceDate: '2026-10-19' }
    const first = createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-19', today: '2026-10-20', at, lesson,
      unitRefs: [refs[0]], content: '', note: '', nextPlan: null })
    const second = createTeachingSessionV11(first, { id: uid(309), groupId: uid(314), scope,
      date: '2026-10-19', today: '2026-10-20', at: later, lesson,
      unitRefs: [refs[1]], content: '', note: '', nextPlan: null,
      confirmation: { before: JSON.stringify(first.teachingTimeGroups[0]), approved: true } })
    expect(second.teachingTimeGroups).toHaveLength(1)
    expect(second.teachingTimeGroups[0].unitMinutes.map((x) => x.minutes)).toEqual([23, 22])
    const manual = setManualAllocationV11(second, { groupId: uid(308),
      expectedGroupRaw: JSON.stringify(second.teachingTimeGroups[0]),
      allocations: [{ ...refs[0], minutes: 30 }, { ...refs[1], minutes: 15 }],
      at: '2026-10-20T03:00:00.000Z', confirmed: true })
    const victim = manual.teachingSessions.find((x) => x.id === uid(309))!
    const cancelled = setTeachingSessionStatusV11(manual, { id: victim.id,
      expectedRaw: JSON.stringify(victim), status: 'cancelled', at: '2026-10-20T04:00:00.000Z',
      confirmation: { before: JSON.stringify(manual.teachingTimeGroups[0]), approved: true } })
    expect(cancelled.teachingTimeGroups[0].unitMinutes.map((x) => x.minutes)).toEqual([30])
    const totals = projectTeachingStatisticsV11(cancelled, { projectId: scope.projectId,
      timetableId: scope.timetableId })
    expect(totals.totalMinutes).toBe(45)
    expect(totals.unallocatedMinutes).toBe(15)
    const inactive = cancelled.teachingSessions.find((x) => x.id === victim.id)!
    expect(() => setTeachingSessionStatusV11(cancelled, { id: victim.id,
      expectedRaw: JSON.stringify(inactive), status: 'active', at: '2026-10-20T05:00:00.000Z' }))
      .toThrow('manual-allocation-confirmation-required')
  })

  it('deduplicates the same unit referenced by two records of one lesson', () => {
    const { data, scope, refs } = outlined(45)
    const lesson = { kind: 'recurring' as const, lessonId: 'lesson-0', occurrenceDate: '2026-10-19' }
    const first = createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-19', today: '2026-10-20', at, lesson,
      unitRefs: [refs[0]], content: '', note: '', nextPlan: null })
    const second = createTeachingSessionV11(first, { id: uid(309), groupId: uid(314), scope,
      date: '2026-10-19', today: '2026-10-20', at: later, lesson,
      unitRefs: [refs[0]], content: '', note: '', nextPlan: null })
    const stats = projectTeachingStatisticsV11(second, { projectId: scope.projectId,
      timetableId: scope.timetableId })
    expect(second.teachingTimeGroups).toHaveLength(1)
    expect(stats.totalMinutes).toBe(45)
    expect(stats.units).toMatchObject([{ unitId: refs[0].unitId, minutes: 45 }])
  })

  it('rejects future records and relinking into an occupied target group', () => {
    const { data, scope, refs } = outlined()
    const lesson0 = { kind: 'recurring' as const, lessonId: 'lesson-0', occurrenceDate: '2026-10-19' }
    expect(() => createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-21', today: '2026-10-20', at, lesson: null, unitRefs: [],
      content: 'Future', note: '', nextPlan: null })).toThrow('future-or-invalid-session-date')
    const first = createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-19', today: '2026-10-20', at, lesson: lesson0,
      unitRefs: [refs[0]], content: '', note: '', nextPlan: null })
    const lesson1 = { kind: 'recurring' as const, lessonId: 'lesson-1', occurrenceDate: '2026-10-19' }
    const second = createTeachingSessionV11(first, { id: uid(309), groupId: uid(314), scope,
      date: '2026-10-19', today: '2026-10-20', at: later, lesson: lesson1,
      unitRefs: [refs[1]], content: '', note: '', nextPlan: null })
    expect(() => relinkTeachingSessionV11(second, { id: uid(307),
      expectedRaw: JSON.stringify(second.teachingSessions[0]), newLesson: lesson1,
      newGroupId: uid(315), at: '2026-10-20T03:00:00.000Z', confirmed: true }))
      .toThrow('target-time-group-conflict')
  })

  it('edits, cancels, restores and relinks while keeping the original measurement', () => {
    const { data, scope, refs } = outlined()
    const lesson = { kind: 'recurring' as const, lessonId: 'lesson-0', occurrenceDate: '2026-10-19' }
    const first = createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-19', today: '2026-10-20', at, lesson,
      unitRefs: [refs[0]], content: '', note: '', nextPlan: 'Next chapter' })
    const edited = editTeachingSessionV11(first, { id: uid(307),
      expectedRaw: JSON.stringify(first.teachingSessions[0]), at: later, today: '2026-10-20',
      content: 'Added teaching detail', note: 'Teacher note', nextPlan: 'New plan', unitRefs: [refs[0]] })
    expect(edited.teachingSessions[0].nextPlan).toBe('New plan')
    const cancelled = setTeachingSessionStatusV11(edited, { id: uid(307),
      expectedRaw: JSON.stringify(edited.teachingSessions[0]), status: 'cancelled',
      at: '2026-10-20T03:00:00.000Z',
      confirmation: { before: JSON.stringify(edited.teachingTimeGroups[0]), approved: true } })
    expect(projectTeachingStatisticsV11(cancelled, { projectId: scope.projectId,
      timetableId: scope.timetableId }).totalMinutes).toBe(0)
    const restored = setTeachingSessionStatusV11(cancelled, { id: uid(307),
      expectedRaw: JSON.stringify(cancelled.teachingSessions[0]), status: 'active',
      at: '2026-10-20T04:00:00.000Z',
      confirmation: { before: JSON.stringify(cancelled.teachingTimeGroups[0]), approved: true } })
    const relinked = relinkTeachingSessionV11(restored, { id: uid(307),
      expectedRaw: JSON.stringify(restored.teachingSessions[0]),
      newLesson: { kind: 'recurring', lessonId: 'lesson-1', occurrenceDate: '2026-10-19' },
      newGroupId: uid(314), at: '2026-10-20T05:00:00.000Z', confirmed: true,
      sourceConfirmation: { before: JSON.stringify(restored.teachingTimeGroups[0]), approved: true } })
    expect(relinked.teachingSessions[0].date).toBe('2026-10-19')
    expect(relinked.teachingSessions[0].originalLesson).toEqual(lesson)
    expect(relinked.teachingTimeGroups.find((x) => x.id === uid(314))?.snapshot)
      .toEqual(restored.teachingTimeGroups[0].snapshot)
    expect(relinked.teachingTimeGroups.find((x) => x.id === uid(308))?.retiredAt).toBeTruthy()
    const stats = projectTeachingStatisticsV11(relinked, { projectId: scope.projectId,
      timetableId: scope.timetableId })
    expect(stats.totalMinutes).toBe(50)
  })

  it('requires a separate confirmed time correction and preserves the previous snapshot', () => {
    const { data, scope, refs } = outlined()
    const first = createTeachingSessionV11(data, { id: uid(307), groupId: uid(308), scope,
      date: '2026-10-19', today: '2026-10-20', at,
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
      unitRefs: [refs[0]], content: '', note: '', nextPlan: null })
    const group = first.teachingTimeGroups[0]
    expect(() => correctTeachingTimeV11(first, { groupId: group.id,
      expectedGroupRaw: JSON.stringify(group), snapshot: { kind: 'scheduled', startTime: '08:10',
        endTime: '08:55', timezone: 'Asia/Taipei', durationMinutes: 45,
        capturedAt: '2026-10-20T02:00:00.000Z' }, standardMinutes: 50,
      standardSource: 'configuration', at: later, confirmed: true })).toThrow('allocation-preview-required')
    const corrected = correctTeachingTimeV11(first, { groupId: group.id,
      expectedGroupRaw: JSON.stringify(group), snapshot: { kind: 'scheduled', startTime: '08:10',
        endTime: '08:55', timezone: 'Asia/Taipei', durationMinutes: 45,
        capturedAt: '2026-10-20T02:00:00.000Z' }, standardMinutes: 50,
      standardSource: 'configuration', at: later, confirmed: true,
      allocationConfirmation: { before: JSON.stringify(group), approved: true } })
    expect(corrected.teachingTimeGroups[0].timeHistory[0].previousSnapshot).toEqual(group.snapshot)
    expect(projectTeachingStatisticsV11(corrected, { projectId: scope.projectId,
      timetableId: scope.timetableId }).lessons.display).toBe('0.90')
  })

  it('keeps unit progress independent from teaching sessions', () => {
    const { data, scope, refs } = outlined()
    const progressed = setUnitProgressV11(data, { id: uid(307), scope, assignmentId: refs[0].assignmentId,
      unitId: refs[0].unitId, status: 'in-progress', at, expectedStatus: null, confirmed: true })
    const recorded = createTeachingSessionV11(progressed, { id: uid(308), groupId: uid(309), scope,
      date: '2026-10-19', today: '2026-10-20', at: later,
      lesson: { kind: 'recurring', lessonId: 'lesson-0', occurrenceDate: '2026-10-19' },
      unitRefs: [refs[0]], content: '', note: '', nextPlan: null })
    expect(recorded.unitProgressStates).toEqual(progressed.unitProgressStates)
  })

  it('copies an outline without progress and switches a class while preserving old revisions', () => {
    const { data, scope, refs } = outlined()
    const progressed = setUnitProgressV11(data, { id: uid(307), scope, assignmentId: refs[0].assignmentId,
      unitId: refs[0].unitId, status: 'completed', at, expectedStatus: null, confirmed: true })
    const oldRevision = structuredClone(progressed.outlineRevisions[0])
    const renamed = structuredClone(oldRevision.chapters)
    renamed[0].units[0].name = 'Renamed unit'
    const published = publishOutlineRevisionV11(progressed, { outlineId: uid(311),
      revisionId: uid(314), expectedRevisionId: uid(310), chapters: renamed, at: later, confirmed: true })
    expect(published.outlineRevisions[0]).toEqual(oldRevision)
    expect(published.classOutlineAssignments[0].revisionId).toBe(uid(310))
    let n = 900
    const copied = copyOutlineV11(published, { name: 'Test plan', sourceOutlineId: uid(311), outlineId: uid(315),
      revisionId: uid(316), at: '2026-10-20T03:00:00.000Z', idForNode: () => uid(++n) })
    expect(copied.unitProgressStates).toEqual(progressed.unitProgressStates)
    expect(copied.classOutlineAssignments).toHaveLength(1)
    expect(copied.outlineRevisions[2].chapters[0].units[0].id).not.toBe(refs[0].unitId)
    const impact = previewOutlineAssignmentV11(copied, scope, '2026-10-21')
    expect(impact.affected.map((x) => x.id)).toEqual([uid(313)])
    const switched = assignOutlineV11(copied, { id: uid(317), scope, outlineId: uid(315),
      revisionId: uid(316), effectiveStart: '2026-10-21', at: '2026-10-20T04:00:00.000Z',
      expectedAffectedIds: [uid(313)], confirmed: true })
    expect(switched.classOutlineAssignments[0].effectiveEnd).toBe('2026-10-20')
    expect(switched.classOutlineAssignments[1].outlineId).toBe(uid(315))
    expect(switched.unitProgressStates[0].id).toBe(uid(307))
  })

  it('shares one outline across classes without sharing their unit status', () => {
    const { data, scope, refs } = outlined()
    const other = structuredClone(data)
    other.classes.push({ ...other.classes[0], id: 'class-b', name: '102' })
    const otherScope = { ...scope, classId: 'class-b' }
    const shared = assignOutlineV11(other, { id: uid(318), scope: otherScope,
      outlineId: uid(311), revisionId: uid(310), effectiveStart: '2026-08-01',
      at, expectedAffectedIds: [], confirmed: true })
    const progressed = setUnitProgressV11(shared, { id: uid(319), scope: otherScope,
      assignmentId: uid(318), unitId: refs[0].unitId, status: 'completed',
      at: later, expectedStatus: null, confirmed: true })
    expect(progressed.classOutlineAssignments).toHaveLength(2)
    expect(progressed.unitProgressStates.filter((x) => x.classId === scope.classId)).toHaveLength(0)
    expect(progressed.unitProgressStates.filter((x) => x.classId === otherScope.classId))
      .toMatchObject([{ status: 'completed' }])
    const comparison = compareClassesV11(progressed, { projectId: scope.projectId,
      timetableId: scope.timetableId, subjectId: scope.subjectId,
      classIds: [scope.classId, otherScope.classId], date: '2026-10-20' })
    expect(comparison.comparable).toBe(true)
    expect(comparison.rows[0].unitId).toBe(refs[0].unitId)
    expect(comparison.rows[0].classes.map((x) => x.status)).toEqual(['unknown', 'completed'])
  })

  it('rejects an invalid batch revision without changing the published outline', () => {
    const { data } = outlined()
    const original = JSON.stringify(data)
    const chapters = structuredClone(data.outlineRevisions[0].chapters)
    chapters[0].units[1].order = 0
    expect(() => publishOutlineRevisionV11(data, { outlineId: uid(311),
      revisionId: uid(320), expectedRevisionId: uid(310), chapters,
      at: later, confirmed: true })).toThrow('invalid-v11-result')
    expect(JSON.stringify(data)).toBe(original)
  })

  it('excludes unlinked records without minutes and sums thirds before display rounding', () => {
    const { data, scope } = outlined(45)
    const noTime = createTeachingSessionV11(data, { id: uid(320), groupId: uid(321), scope,
      date: '2026-10-17', today: '2026-10-20', at, lesson: null,
      unitRefs: [], content: 'No confirmed duration', note: '', nextPlan: null })
    expect(projectTeachingStatisticsV11(noTime, { projectId: scope.projectId,
      timetableId: scope.timetableId }).lessons.display).toBe('0.00')
    let current = noTime
    for (let i = 0; i < 3; i++) {
      current = createTeachingSessionV11(current, { id: uid(322 + i * 2),
        groupId: uid(323 + i * 2), scope, date: `2026-10-${18 + i}`,
        today: '2026-10-20', at: `2026-10-20T0${i + 2}:00:00.000Z`,
        lesson: null, unitRefs: [], content: 'Quarter hour', note: '', nextPlan: null,
        actualMinutes: 15 })
    }
    const stats = projectTeachingStatisticsV11(current, { projectId: scope.projectId,
      timetableId: scope.timetableId })
    expect(stats).toMatchObject({ totalMinutes: 45, unallocatedMinutes: 45,
      lessons: { numerator: '1', denominator: '1', display: '1.00' } })
  })
})
