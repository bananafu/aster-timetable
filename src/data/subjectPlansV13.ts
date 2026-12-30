import type { AppDataV11, ClassOutlineAssignmentV11 } from '../types/v11'
import { isCompatibleTeachingData, isSafeAppDataV11Update } from './validators/v11'
import { inspectPlanSubjectChangeV12 } from './planSubjectChangePreflightV12'
import { outlineBindingV13, outlineSubjectIdV13 } from './subjectBindingsV13'
import { publishLinkedOutlineRevisionV11, renameOutlineV11 } from './teachingDomainV11'
const localDate = (at: string) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(at))
  return ['year', 'month', 'day'].map((key) => parts.find((p) => p.type === key)!.value).join('-')
}
const exact = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export interface RelinkPlanV13 {
  projectId: string; timetableId: string; outlineId: string; targetSubjectId: string; date: string; at: string
  bindingId: string; assignmentIds: Record<string, string>; expectedRaw: string; confirmed: true
}
function source(data: AppDataV11, raw: string, confirmed: true, projectId: string) {
  if (data.schemaVersion !== 13 || !isCompatibleTeachingData(data) || confirmed !== true || JSON.stringify(data) !== raw) throw new Error('stale-v13-structural-preview')
  if (data.projects.find((p) => p.id === projectId)?.archivedAt) throw new Error('archived-project')
}
export function relinkPlanSubjectV13(data: AppDataV11, input: RelinkPlanV13): AppDataV11 {
  source(data, input.expectedRaw, input.confirmed, input.projectId)
  const impact = inspectPlanSubjectChangeV12(data, input), outline = data.courseOutlines.find((o) => o.id === input.outlineId)!
  if (outlineSubjectIdV13(data, outline) === input.targetSubjectId) throw new Error('subject-unchanged')
  if (impact.hasConfigurationConflict) throw new Error('目標科目已有其他有效計畫配置，請先確認衝突；原關聯未變更。')
  const previous = outlineBindingV13(data, outline)!
  if (previous.effectiveFrom && input.date < previous.effectiveFrom || input.at < previous.createdAt) throw new Error('invalid-binding-order')
  const binding = { id: input.bindingId, outlineId: outline.id, subjectId: input.targetSubjectId,
    previousBindingId: previous.id, effectiveFrom: input.date, createdAt: input.at }
  const assignments: ClassOutlineAssignmentV11[] = impact.changes.filter((c) => c.action === 'reassign').map((change) => {
    const old = data.classOutlineAssignments.find((a) => a.id === change.assignmentId)!
    return { ...old, id: input.assignmentIds[old.id], subjectId: input.targetSubjectId, subjectBindingId: binding.id,
      revisionId: outline.currentRevisionId, effectiveStart: change.proposedStart, effectiveEnd: change.proposedEnd, createdAt: input.at }
  })
  const next = { ...data, courseOutlines: data.courseOutlines.map((o) => o.id === outline.id ? { ...o, currentSubjectBindingId: binding.id } : o),
    outlineSubjectBindings: [...data.outlineSubjectBindings!, binding], classOutlineAssignments: [...data.classOutlineAssignments, ...assignments] }
  if (!isCompatibleTeachingData(next)) throw new Error('invalid-v13-relink-result')
  return next
}
export interface ArchiveSubjectV13 { projectId: string; timetableId: string; subjectId: string; date: string; at: string;
  bindingIds: Record<string, string>; expectedRaw: string; confirmed: true }
export function archiveSubjectV13(data: AppDataV11, input: ArchiveSubjectV13): AppDataV11 {
  source(data, input.expectedRaw, input.confirmed, input.projectId)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(input.date + 'T00:00:00Z')) || new Date(input.date + 'T00:00:00Z').toISOString().slice(0, 10) !== input.date) throw new Error('invalid-archive-date')
  if (localDate(input.at) !== input.date) throw new Error('archive-date-must-match-timestamp')
  const subject = data.subjects.find((s) => s.id === input.subjectId && s.projectId === input.projectId && s.timetableId === input.timetableId && !s.archivedAt)
  if (!subject) throw new Error('invalid-archive-subject')
  const active = data.recurringLessons.some((l) => l.subjectId === subject.id && (l.effectiveEnd ?? data.teachingUnits.find((u) => u.id === l.teachingUnitId)!.endDate) >= input.date)
    || data.oneOffLessons.some((l) => l.subjectId === subject.id && l.date >= input.date)
    || data.overrides.some((o) => o.date >= input.date && (o.replacement?.subjectId === subject.id || data.recurringLessons.some((l) => l.id === o.originalLessonId && l.subjectId === subject.id)))
  if (active) throw new Error('此科目仍有有效課程或異動引用，不能封存；不會連帶刪除課程。')
  const plans = data.courseOutlines.filter((o) => outlineSubjectIdV13(data, o) === subject.id)
  const bindings = plans.map((o) => { const previous = outlineBindingV13(data, o)!;
    if (previous.effectiveFrom && input.date < previous.effectiveFrom || input.at < previous.createdAt) throw new Error('invalid-binding-order')
    return { id: input.bindingIds[o.id], outlineId: o.id, subjectId: null, previousBindingId: previous.id, effectiveFrom: input.date, createdAt: input.at } })
  const next = { ...data, subjects: data.subjects.map((s) => s.id === subject.id ? { ...s, archivedAt: input.at } : s),
    courseOutlines: data.courseOutlines.map((o) => plans.some((p) => p.id === o.id) ? { ...o, currentSubjectBindingId: input.bindingIds[o.id] } : o),
    outlineSubjectBindings: [...data.outlineSubjectBindings!, ...bindings] }
  if (!isCompatibleTeachingData(next)) throw new Error('invalid-v13-archive-result')
  return next
}
/** No generic update may alter immutable bindings/pointers or write a new archived-Subject reference. */
export function safeV13Ordinary(current: AppDataV11, next: AppDataV11) {
  if (current.schemaVersion !== 13) return true
  if (!current.outlineSubjectBindings!.every((b, i) => exact(b, next.outlineSubjectBindings?.[i]))) return false
  if (current.courseOutlines.some((o) => next.courseOutlines.some((n) => n.id === o.id && n.currentSubjectBindingId !== o.currentSubjectBindingId))) return false
  if (next.outlineSubjectBindings!.slice(current.outlineSubjectBindings!.length).some((b) => current.courseOutlines.some((o) => o.id === b.outlineId))) return false
  return noArchivedWritesV13(current, next)
}
export function noArchivedWritesV13(current: AppDataV11, next: AppDataV11) {
  if (next.schemaVersion !== 13) return true
  if (current.subjects.some((s) => s.archivedAt && !exact(s, next.subjects.find((n) => n.id === s.id)))) return false
  if (current.subjects.some((s) => !s.archivedAt && next.subjects.find((n) => n.id === s.id)?.archivedAt)) return false
  const archived = new Set(next.subjects.filter((s) => s.archivedAt).map((s) => s.id))
  for (const key of ['teachingUnitSubjects','recurringLessons','oneOffLessons','teachingProgress','classOutlineAssignments','teachingSessions','unitProgressStates','teachingTimeGroups'] as const) {
    if (next[key].some((row) => archived.has(row.subjectId) && !current[key].some((old) => old.id === row.id && old.subjectId === row.subjectId))) return false
  }
  for (const key of ['teachingUnitSubjects', 'recurringLessons', 'oneOffLessons'] as const) {
    if (next[key].some((row) => archived.has(row.subjectId) && !current[key].some((old) => exact(old, row)))) return false
  }
  if (next.overrides.some((o) => o.replacement && archived.has(o.replacement.subjectId) && !current.overrides.some((old) => old.id === o.id && exact(old.replacement, o.replacement)))) return false
  return true
}
function withContentEdits(base: AppDataV11, next: AppDataV11, outlineId: string) {
  let data = base
  const target = next.courseOutlines.find((o) => o.id === outlineId)!, outline = data.courseOutlines.find((o) => o.id === outlineId)!
  if (target.name !== outline.name) data = renameOutlineV11(data, { outlineId, name: target.name!, expectedRaw: JSON.stringify(outline), confirmed: true })
  if (target.currentRevisionId !== outline.currentRevisionId) {
    const revision = next.outlineRevisions.find((r) => r.id === target.currentRevisionId)!
    const available = next.classOutlineAssignments.filter((a) => !base.classOutlineAssignments.some((old) => old.id === a.id))
    data = publishLinkedOutlineRevisionV11(data, { outlineId, revisionId: revision.id, expectedRevisionId: outline.currentRevisionId,
      chapters: revision.chapters, at: revision.createdAt, confirmed: true, idForAssignment: () => available.shift()?.id ?? '' })
  }
  return data
}
export function isSafeRelinkV13(current: AppDataV11, next: AppDataV11) {
  try {
    const added = next.outlineSubjectBindings!.slice(current.outlineSubjectBindings!.length)
    if (added.length !== 1 || !added[0].subjectId || !added[0].effectiveFrom) return false
    const b = added[0], outline = current.courseOutlines.find((o) => o.id === b.outlineId)!
    const addedAssignments = next.classOutlineAssignments.filter((a) => !current.classOutlineAssignments.some((old) => old.id === a.id))
    const impact = inspectPlanSubjectChangeV12(current, { projectId: outline.projectId, timetableId: outline.timetableId, outlineId: outline.id, targetSubjectId: b.subjectId!, date: b.effectiveFrom! })
    const assignmentIds = Object.fromEntries(impact.changes.filter((c) => c.action === 'reassign').map((c) => [c.assignmentId,
      addedAssignments.find((a) => a.classId === c.classId && a.effectiveStart === c.proposedStart && a.revisionId === outline.currentRevisionId)?.id ?? '']))
    const base = relinkPlanSubjectV13(current, { projectId: outline.projectId, timetableId: outline.timetableId, outlineId: outline.id, targetSubjectId: b.subjectId!, date: b.effectiveFrom!, at: b.createdAt,
      bindingId: b.id, assignmentIds, expectedRaw: JSON.stringify(current), confirmed: true })
    return exact(withContentEdits(base, next, outline.id), next)
  } catch { return false }
}
export function isSafeArchiveV13(current: AppDataV11, next: AppDataV11) {
  try {
    const archived = next.subjects.filter((s) => s.archivedAt && !current.subjects.find((o) => o.id === s.id)?.archivedAt)
    if (archived.length !== 1) return false
    const s = archived[0], added = next.outlineSubjectBindings!.slice(current.outlineSubjectBindings!.length)
    const date = added[0]?.effectiveFrom ?? localDate(s.archivedAt!)
    return exact(archiveSubjectV13(current, { projectId: s.projectId, timetableId: s.timetableId, subjectId: s.id, at: s.archivedAt!, date: date!,
      bindingIds: Object.fromEntries(added.map((b) => [b.outlineId, b.id])), expectedRaw: JSON.stringify(current), confirmed: true }), next)
  } catch { return false }
}
export function v13SafeUpdate(current: AppDataV11, next: AppDataV11) { return isSafeAppDataV11Update(current, next) && safeV13Ordinary(current, next) }
