import { createV11PreviewFixture } from '../data/v11PreviewFixture'
import { assignOutlineV11, createOutlineV11, createTeachingSessionV11, publishLinkedOutlineRevisionV11, setUnitProgressV11 } from '../data/teachingDomainV11'

/** Disposable fixture with two teachers sharing a Class but owning separate plans and actual teaching history. */
export function timetableDeletionFixtureV11() {
  let data = createV11PreviewFixture()
  const a = data.classOutlineAssignments[0], at = '2026-03-03T04:00:00.000Z', today = '2026-03-10'
  const unitId = data.outlineRevisions[0].chapters[0].units[0].id
  data = createTeachingSessionV11(data, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope: a,
    date: '2026-03-03', today, at, lesson: null, unitRefs: [{ assignmentId: a.id, unitId }],
    content: '甲老師的歷史教學紀錄', note: '', nextPlan: null, actualMinutes: 40 })
  data = setUnitProgressV11(data, { id: crypto.randomUUID(), scope: a, assignmentId: a.id, unitId,
    status: 'in-progress', expectedStatus: null, at, confirmed: true })
  data = publishLinkedOutlineRevisionV11(data, { outlineId: a.outlineId, expectedRevisionId: a.revisionId,
    revisionId: crypto.randomUUID(), chapters: structuredClone(data.outlineRevisions[0].chapters),
    at: '2026-03-04T04:00:00.000Z', confirmed: true, idForAssignment: () => crypto.randomUUID() })
  const outlineId = crypto.randomUUID(), revisionId = crypto.randomUUID(), bUnit = crypto.randomUUID()
  const scope = { projectId: a.projectId, teachingUnitId: a.teachingUnitId, classId: a.classId, timetableId: 'preview-timetable-b', subjectId: 'preview-subject-b' }
  data = createOutlineV11(data, { id: outlineId, revisionId, ...scope, name: '乙老師計畫', at,
    chapters: [{ id: crypto.randomUUID(), name: '乙單元', note: '', order: 0, units: [{ id: bUnit, name: '乙章節', note: '', order: 0 }] }] })
  const assignmentId = crypto.randomUUID()
  data = assignOutlineV11(data, { id: assignmentId, scope, outlineId, revisionId, effectiveStart: '2026-03-01', at, expectedAffectedIds: [], confirmed: true })
  data = createTeachingSessionV11(data, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope,
    date: '2026-03-03', today, at, lesson: null, unitRefs: [{ assignmentId, unitId: bUnit }],
    content: '乙老師的獨立歷史紀錄', note: '', nextPlan: null, actualMinutes: 35 })
  data = setUnitProgressV11(data, { id: crypto.randomUUID(), scope, assignmentId, unitId: bUnit,
    status: 'completed', expectedStatus: null, at, confirmed: true })
  const event = data.events.find((e) => e.ownershipStatus === 'resolved' && e.type === 'meeting')
  if (!event || event.ownershipStatus !== 'resolved' || event.type !== 'meeting') throw new Error('Missing fixture meeting')
  const { timetableId: _t, ownershipStatus: _o, ...shared } = event
  void _t; void _o
  data = { ...data, events: [...data.events,
    { ...event, id: 'r6-1d-b-meeting', timetableId: scope.timetableId, ownershipStatus: 'resolved', projectId: scope.projectId },
    { ...shared, id: 'r6-1d-unresolved', ownershipStatus: 'unresolved', ownershipIssue: { reason: 'ambiguous-timetable', candidateTimetableIds: ['preview-timetable-a', 'preview-timetable-b'] } }],
    migrationWarnings: [...data.migrationWarnings,
      { id: 'r6-1d-owned-warning', entityId: 'preview-lesson-moved', entityType: 'lesson', message: '甲課堂提示' },
      { id: 'r6-1d-shared-warning', entityId: a.classId, entityType: 'class', message: '共用班級提示' }] }
  return data
}
