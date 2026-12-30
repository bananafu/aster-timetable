import { sumPlannedLessonsV11 } from './outlineLessonPlanningV11'
import type { OutlineChapterV11, OutlineUnitV11 } from '../types/v11'

/** Presentation: canonical Chapter is the upper unit, canonical Unit is its detailed chapter. */
export function groupPendingChaptersV11(chapters: OutlineChapterV11[], pending: OutlineUnitV11[],
  selectedIds: string[], name: string, id: string) {
  const ids = new Set(selectedIds)
  const selected = pending.filter((p) => ids.has(p.id))
  const occupied = new Set(chapters.flatMap((c) => [c.id, ...c.units.map((u) => u.id)]))
  if (!name.trim() || !selected.length || selected.length !== ids.size || occupied.has(id)
    || selected.some((p) => occupied.has(p.id)) || new Set(pending.map((p) => p.id)).size !== pending.length) {
    throw new Error('請填寫單元名稱並選取尚未分配的章節。')
  }
  return { chapters: [...chapters, { id, name: name.trim(), note: '', order: chapters.length, plannedLessons: sumPlannedLessonsV11(selected),
    units: selected.map((p, order) => ({ ...p, order })) }], pending: pending.filter((p) => !ids.has(p.id)) }
}

export interface OutlinePlanningPayloadV11 {
  kind: 'outline-planning'; selected: string | null; chapters: OutlineChapterV11[]
  pending: OutlineUnitV11[]; batch: string; name?: string
}
export function parseOutlinePlanningPayloadV11(value: unknown): OutlinePlanningPayloadV11 | null {
  if (!value || typeof value !== 'object') return null
  const p = value as OutlinePlanningPayloadV11
  if (p.kind !== 'outline-planning' || p.selected !== null && typeof p.selected !== 'string'
    || p.name !== undefined && typeof p.name !== 'string'
    || typeof p.batch !== 'string' || !Array.isArray(p.chapters) || !Array.isArray(p.pending)) return null
  const ids = new Set<string>()
  const node = (n: OutlineUnitV11) => {
    if (!n || typeof n.id !== 'string' || ids.has(n.id) || typeof n.name !== 'string' || typeof n.note !== 'string'
      || !Number.isInteger(n.order) || n.plannedLessons !== undefined && (!Number.isFinite(n.plannedLessons) || n.plannedLessons < 0)) return false
    ids.add(n.id); return true
  }
  if (!p.chapters.every((c) => node(c) && Array.isArray(c.units) && c.units.every(node)) || !p.pending.every(node)) return null
  return p
}
