import { timetableDeletionFixtureV11 } from './timetableDeletionFixtureV11'
import { prepareClassMigrationV12 } from '../data/classMigrationV12'
import { createOutlineV11, createTeachingSessionV11 } from '../data/teachingDomainV11'
import type { AppDataV12 } from '../types/v11'

export const GEO = 'r2-geography', EARTH = 'preview-subject-a', UNUSED = 'r2-unused-subject'
export async function subjectPlansFixtureV12(): Promise<AppDataV12> {
  let data = timetableDeletionFixtureV11()
  const subject = data.subjects.find((s) => s.id === EARTH)!, projectId = subject.projectId, timetableId = subject.timetableId
  const template = { ...subject, origin: 'user' as const }
  data = { ...data, subjects: data.subjects.map((s) => s.id === EARTH ? { ...s, name: '地球科學' } : s).concat([
    { ...template, id: GEO, name: '地理', shortName: '地' }, { ...template, id: UNUSED, name: '刪除測試科目', shortName: '刪' }]),
    classes: data.classes.map((c) => c.id === 'preview-class-a' ? { ...c, name: '911' } : c.id === 'preview-class-b' ? { ...c, name: '803' } : c),
    teachingUnitSubjects: [...data.teachingUnitSubjects, ...data.teachingUnits.filter((u) => u.projectId === projectId).map((u) => ({ id: crypto.randomUUID(), projectId, teachingUnitId: u.id, subjectId: GEO }))],
    recurringLessons: data.recurringLessons.map((l) => l.id === 'preview-lesson-b' ? { ...l, subjectId: GEO } : l),
    oneOffLessons: data.oneOffLessons.map((l) => ({ ...l, subjectId: GEO })) }
  const earthLesson = data.recurringLessons.find((l) => l.id === 'preview-lesson-moved')!
  data.recurringLessons.push({ ...earthLesson, id: 'r2-geo-same-class', seriesId: 'r2-geo-series', subjectId: GEO, day: 5 })
  // This new fixture deliberately has no prior Earth assignment for the Geography-only class.
  data = { ...data, classOutlineAssignments: data.classOutlineAssignments.filter((a) => a.classId !== 'preview-class-b') }
  const at = '2026-03-03T04:00:00.000Z'
  data = createTeachingSessionV11(data, { id: crypto.randomUUID(), groupId: crypto.randomUUID(), scope: { projectId, timetableId,
    teachingUnitId: 'preview-unit-b', classId: 'preview-class-b', subjectId: GEO }, date: '2026-03-03', today: '2026-03-17', at,
    lesson: null, unitRefs: [], content: '只有地理的紀錄', note: '', nextPlan: '地理下次進度', actualMinutes: 50 })
  for (const [name, subjectId] of [['待修正計畫', EARTH], ['保留計畫甲', UNUSED], ['保留計畫乙', UNUSED]]) data = createOutlineV11(data, {
    id: crypto.randomUUID(), revisionId: crypto.randomUUID(), projectId, timetableId, subjectId, name, at,
    chapters: [{ id: crypto.randomUUID(), name: '原單元', note: '', order: 0, units: [{ id: crypto.randomUUID(), name: '原章節', note: '', order: 0 }] }] })
  const raw = JSON.stringify(data), migrated = await prepareClassMigrationV12({ data, expected: { raw, metadataRaw: '', revision: 0 } }, { 'preview-class-empty': [timetableId] })
  return JSON.parse(migrated.candidateRaw)
}
