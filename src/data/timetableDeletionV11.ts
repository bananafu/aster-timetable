import type { AppDataV11 } from '../types/v11'
import { isCompatibleTeachingData } from './validators/v11'
import { deriveLegacyEventOwnershipV8 } from './eventOwnershipV8'

export interface TimetableDeletionPreviewV11 {
  counts: Array<{ label: string; count: number }>
  deletedClasses: number
  retainedClasses: number
  retainedUnresolvedEvents: number
  blockedReason: string | null
}
export interface TimetableDeletionAuthorizationV11 {
  projectId: string; timetableId: string; expectedRaw: string; confirmed: true
}
const ownedKeys = ['subjects', 'recurringLessons', 'oneOffLessons', 'overrides', 'teachingProgress',
  'courseOutlines', 'classOutlineAssignments', 'unitProgressStates', 'teachingSessions', 'teachingTimeGroups'] as const

/** The canonical Class is Project/TeachingUnit shared in V11. References do not confer exclusive ownership. */
export function prepareTimetableDeletionV11(data: AppDataV11, projectId: string, timetableId: string) {
  if (!isCompatibleTeachingData(data)) throw new Error('目前資料無法通過驗證，不能刪除課表。')
  const target = data.timetables.find((t) => t.id === timetableId && t.projectId === projectId)
  if (!target) throw new Error('找不到此專案中的教師課表。')
  const owns = (row: { projectId: string | null; timetableId?: string | null }) => row.projectId === projectId && row.timetableId === timetableId
  const subjectIds = new Set(data.subjects.filter(owns).map((s) => s.id))
  const outlineIds = new Set(data.courseOutlines.filter(owns).map((o) => o.id))
  const lessonIds = new Set(data.recurringLessons.filter(owns).map((l) => l.id))
  const externalChanges = data.overrides.filter((row) => !owns(row) && row.originalLessonId && lessonIds.has(row.originalLessonId))
  const next: AppDataV11 = { ...data, timetables: data.timetables.filter((t) => t.id !== timetableId),
    classes: data.schemaVersion >= 12 ? data.classes.filter((row) => !owns(row)) : data.classes,
    subjects: data.subjects.filter((row) => !owns(row)),
    recurringLessons: data.recurringLessons.filter((row) => !owns(row)),
    oneOffLessons: data.oneOffLessons.filter((row) => !owns(row)),
    overrides: data.overrides.filter((row) => !owns(row)),
    teachingProgress: data.teachingProgress.filter((row) => !owns(row)),
    courseOutlines: data.courseOutlines.filter((row) => !owns(row)),
    classOutlineAssignments: data.classOutlineAssignments.filter((row) => !owns(row)),
    unitProgressStates: data.unitProgressStates.filter((row) => !owns(row)),
    teachingSessions: data.teachingSessions.filter((row) => !owns(row)),
    teachingTimeGroups: data.teachingTimeGroups.filter((row) => !owns(row)) }
  next.teachingUnitSubjects = data.teachingUnitSubjects.filter((row) => !subjectIds.has(row.subjectId))
  if (data.schemaVersion === 13) next.outlineSubjectBindings = data.outlineSubjectBindings!.filter((b) => !outlineIds.has(b.outlineId))
  next.outlineRevisions = data.outlineRevisions.filter((row) => !outlineIds.has(row.outlineId))
  next.events = data.events.filter((e) => e.ownershipStatus !== 'resolved' || !owns(e)).map((e) => {
    if (e.ownershipStatus !== 'unresolved' || e.projectId !== projectId) return e
    // Retain the event and its content; remove only obsolete candidate ownership, never auto-assign it.
    const derived = deriveLegacyEventOwnershipV8(next, e)
    return { ...e, ownershipIssue: derived.ownershipStatus === 'resolved'
      ? { reason: 'requires-confirmation' as const, candidateTimetableIds: [derived.timetableId] }
      : derived.ownershipIssue }
  })
  const removedIds = new Set<string>()
  for (const key of [...ownedKeys, 'classes', 'teachingUnitSubjects', 'outlineRevisions', 'events'] as const) {
    const retained = new Set(next[key].map((row) => row.id))
    for (const row of data[key]) if (!retained.has(row.id)) removedIds.add(row.id)
  }
  if (data.schemaVersion === 13) for (const binding of data.outlineSubjectBindings!) if (outlineIds.has(binding.outlineId)) removedIds.add(binding.id)
  next.migrationWarnings = data.migrationWarnings.filter((row) => !removedIds.has(row.entityId))
  const labels = { subjects: '科目', recurringLessons: '固定課程版本', oneOffLessons: '單日課程', overrides: '課程異動',
    teachingProgress: '原有教學進度', courseOutlines: '課程計畫', classOutlineAssignments: '班級計畫配置',
    unitProgressStates: '章節進度', teachingSessions: '教學紀錄', teachingTimeGroups: '授課時間群組',
    teachingUnitSubjects: '科目學制關聯', outlineRevisions: '計畫內容版本', migrationWarnings: '專屬修復提示' }
  const counts = (Object.keys(labels) as Array<keyof typeof labels>).map((key) => ({ label: labels[key], count: data[key].length - next[key].length }))
  if (data.schemaVersion === 13) counts.push({ label: '計畫科目歷史關聯', count: data.outlineSubjectBindings!.length - next.outlineSubjectBindings!.length })
  counts.push({ label: '會議', count: data.events.filter((e) => e.ownershipStatus === 'resolved' && owns(e) && e.type === 'meeting').length },
    { label: '活動', count: data.events.filter((e) => e.ownershipStatus === 'resolved' && owns(e) && e.type === 'activity').length },
    { label: '其他專屬事件', count: data.events.filter((e) => e.ownershipStatus === 'resolved' && owns(e) && e.type === 'task').length })
  const classIds = new Set([...data.recurringLessons.filter(owns), ...data.oneOffLessons.filter(owns),
    ...data.classOutlineAssignments.filter(owns), ...data.teachingSessions.filter(owns), ...data.unitProgressStates.filter(owns),
    ...data.teachingProgress.filter(owns), ...data.teachingTimeGroups.filter(owns)].map((row) => row.classId))
  for (const row of data.overrides.filter(owns)) if (row.replacement) classIds.add(row.replacement.classId)
  const preview: TimetableDeletionPreviewV11 = { counts, deletedClasses: data.classes.length - next.classes.length, retainedClasses: data.schemaVersion >= 12 ? 0 : classIds.size,
    retainedUnresolvedEvents: data.events.filter((e) => e.ownershipStatus === 'unresolved' && e.projectId === projectId).length,
    blockedReason: data.projects.find((p) => p.id === projectId)?.archivedAt ? '此專案已封存，不能刪除課表。'
      : externalChanges.length ? `另有 ${externalChanges.length} 筆非本課表專屬的異動仍引用此課表的課程；無法安全決定其歸屬，原資料全部保留。`
      : !isCompatibleTeachingData(next) ? '發現無法安全解除的跨課表或未確認引用；資料已保留，不能刪除。' : null }
  return { target, next, preview }
}

export function deleteTimetableBundleV11(data: AppDataV11, input: TimetableDeletionAuthorizationV11): AppDataV11 {
  if (input.confirmed !== true || JSON.stringify(data) !== input.expectedRaw) throw new Error('資料已變更或尚未確認，請重新開啟刪除視窗核對影響。')
  const prepared = prepareTimetableDeletionV11(data, input.projectId, input.timetableId)
  if (prepared.preview.blockedReason) throw new Error(prepared.preview.blockedReason)
  return prepared.next
}

/** Only the exact complete ownership bundle is allowed; unrelated changes and partial removals fail closed. */
export function isSafeTimetableDeletionV11(current: AppDataV11, next: AppDataV11) {
  try {
    const removed = current.timetables.filter((t) => !next.timetables.some((n) => n.id === t.id))
    if (removed.length !== 1) return false
    const prepared = prepareTimetableDeletionV11(current, removed[0].projectId, removed[0].id)
    return !prepared.preview.blockedReason && JSON.stringify(prepared.next) === JSON.stringify(next)
  } catch { return false }
}
