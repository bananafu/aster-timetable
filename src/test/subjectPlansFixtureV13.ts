import { subjectPlansFixtureV12, EARTH, UNUSED } from './subjectPlansFixtureV12'
import { assignOutlineV11, createTeachingSessionV11 } from '../data/teachingDomainV11'
import { migrateV12ToV13 } from '../data/migrateV12ToV13'
import { teachingScopeV11 } from '../teachingUIV11'
export async function subjectPlansSourceV12() {
  let data = await subjectPlansFixtureV12()
  data.teachingUnitSubjects.push({ id: crypto.randomUUID(), projectId: data.activeProjectId!, teachingUnitId: data.teachingUnits[0].id, subjectId: UNUSED })
  const outline = data.courseOutlines.find((o) => o.name === '待修正計畫')!, schoolClass = data.classes.find((c) => c.name === '803')!
  const scope = teachingScopeV11(data, outline.projectId, outline.timetableId, schoolClass.id, EARTH)!, id = crypto.randomUUID(), at = '2026-03-03T04:00:00.000Z'
  data = assignOutlineV11(data, { id, scope, outlineId: outline.id, revisionId: outline.currentRevisionId, effectiveStart: '2026-03-01', at, expectedAffectedIds: [], confirmed: true }) as typeof data
  data = createTeachingSessionV11(data, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope, date: '2026-03-03', today: '2026-03-17', at, lesson: null,
    unitRefs: [{ assignmentId: id, unitId: data.outlineRevisions.find((r) => r.id === outline.currentRevisionId)!.chapters[0].units[0].id }],
    content: '803 原始科目歷史紀錄', note: '不可自動改科目', nextPlan: '原始下次進度', actualMinutes: 35 }) as typeof data
  return data
}
export async function subjectPlansFixtureV13() { return migrateV12ToV13(await subjectPlansSourceV12()) }
