import type { AppDataV11 } from '../types/v11'
import { isCompatibleTeachingData } from './validators/v11'

type OutlineScopeV11 = { outlineId: string; projectId: string; timetableId: string; subjectId: string }
export type OutlineDeletionAuthorizationV11 = OutlineScopeV11 & {
  expectedOutlineRaw: string; expectedRevisionsRaw: string; confirmed: true
}

/** All assignments, including ended periods and historical snapshots, protect their plan. */
export function inspectOutlineDeletionV11(data: AppDataV11, outlineId: string) {
  const outline = data.courseOutlines.find((o) => o.id === outlineId)
  const revisions = data.outlineRevisions.filter((r) => r.outlineId === outlineId)
  const assignments = data.classOutlineAssignments.filter((a) => a.outlineId === outlineId)
  const assignmentIds = new Set(assignments.map((a) => a.id))
  const nodes = new Set([outlineId, ...(data.outlineSubjectBindings?.filter((b) => b.outlineId === outlineId).map((b) => b.id) ?? []), ...revisions.flatMap((r) => [r.id, ...r.chapters.flatMap((c) => [c.id, ...c.units.map((u) => u.id)])])])
  const sessions = data.teachingSessions.filter((s) => s.unitRefs.some((ref) => assignmentIds.has(ref.assignmentId)))
  const states = data.unitProgressStates.filter((s) => s.kind === 'outline-unit' && assignmentIds.has(s.assignmentId))
  const groups = data.teachingTimeGroups.filter((g) => g.unitMinutes.some((ref) => assignmentIds.has(ref.assignmentId)))
  const warnings = data.migrationWarnings.filter((w) => nodes.has(w.entityId))
  const archived = !!data.projects.find((p) => p.id === outline?.projectId)?.archivedAt
  const reason = !outline ? '找不到此課程計畫。' : archived ? '此學期已封存，不能刪除計畫。'
    : assignments.length ? '此計畫已有班級配置（包含歷史配置），受到引用保護，不能刪除；不會解除關聯或刪除歷史。'
      : sessions.length || states.length || groups.length || warnings.length ? '此計畫有教學或修復證據引用，不能刪除。' : ''
  return { outline, revisions, assignments, sessions, states, groups, warnings, reason, canDelete: !reason,
    chapterCount: revisions.reduce((count, r) => count + r.chapters.length, 0),
    unitCount: revisions.reduce((count, r) => count + r.chapters.reduce((sum, c) => sum + c.units.length, 0), 0) }
}

/** Removes only an unused plan's own content bundle. No assignments or teaching history are removed. */
export function deleteUnusedOutlineV11(data: AppDataV11, authorization: OutlineDeletionAuthorizationV11): AppDataV11 {
  if (!isCompatibleTeachingData(data)) throw new Error('invalid-outline-deletion-source')
  const impact = inspectOutlineDeletionV11(data, authorization.outlineId), outline = impact.outline
  if (!outline || authorization.confirmed !== true || outline.projectId !== authorization.projectId
    || outline.timetableId !== authorization.timetableId || outline.subjectId !== authorization.subjectId
    || JSON.stringify(outline) !== authorization.expectedOutlineRaw
    || JSON.stringify(impact.revisions) !== authorization.expectedRevisionsRaw) throw new Error('stale-or-unconfirmed-outline-delete')
  if (!impact.canDelete) throw new Error(impact.reason)
  const next = { ...data, ...(data.schemaVersion === 13 ? { outlineSubjectBindings: data.outlineSubjectBindings!.filter((b) => b.outlineId !== outline.id) } : {}), courseOutlines: data.courseOutlines.filter((o) => o.id !== outline.id),
    outlineRevisions: data.outlineRevisions.filter((r) => r.outlineId !== outline.id) }
  if (!isCompatibleTeachingData(next)) throw new Error('invalid-outline-deletion-result')
  return next
}

/** Dedicated storage gate: exactly one unreferenced plan bundle, every other byte-level value retained. */
export function isSafeOutlineDeletionV11(current: AppDataV11, next: AppDataV11) {
  try {
    const removed = current.courseOutlines.filter((o) => !next.courseOutlines.some((n) => n.id === o.id))
    if (removed.length !== 1) return false
    const outline = removed[0]
    const expected = deleteUnusedOutlineV11(current, { outlineId: outline.id, projectId: outline.projectId,
      timetableId: outline.timetableId, subjectId: outline.subjectId, expectedOutlineRaw: JSON.stringify(outline),
      expectedRevisionsRaw: JSON.stringify(current.outlineRevisions.filter((r) => r.outlineId === outline.id)), confirmed: true })
    return JSON.stringify(expected) === JSON.stringify(next)
  } catch { return false }
}
