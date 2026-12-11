import type { AppDataV11, TeachingDraftLocalV1, TeachingPreferencesLocalV1 } from '../types/v11'
import type { ScheduleViewPreference } from '../lib/scheduleDisplay'
import { checkV11Evidence, type V11Receipt } from './storageV11'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
/** Optional local view fields; these never enter the canonical V11 document. */
export interface TeachingViewPreferencesV11 extends TeachingPreferencesLocalV1 {
  lookupDirection?: 'class' | 'unit'
  schedule?: ScheduleViewPreference
  filters?: { from: string; through: string; search: string; chapterId: string; unitId: string
    recordStatus: 'active' | 'cancelled' | 'all'; association: 'all' | 'linked' | 'unlinked' }
}
const prefix = 'toki-v11-teaching-local:'
const part = (value: string) => encodeURIComponent(value)
const base = (projectId: string, timetableId: string) => `${prefix}${part(projectId)}:${part(timetableId)}`
export const teachingPreferencesKeyV11 = (projectId: string, timetableId: string) =>
  `${base(projectId, timetableId)}:preferences`
export const teachingDraftKeyV11 = (projectId: string, timetableId: string, draftId: string) =>
  `${base(projectId, timetableId)}:draft:${part(draftId)}`
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object'
  && !Array.isArray(value)
const parse = (raw: string | null): unknown => { try { return raw === null ? null : JSON.parse(raw) } catch { return null } }
const iso = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v))
  && new Date(v).toISOString() === v

export function readTeachingPreferencesV11(store: Store, data: AppDataV11,
  projectId: string, timetableId: string) {
  let raw: string | null
  try { raw = store.getItem(teachingPreferencesKeyV11(projectId, timetableId)) }
  catch { return { preferences: null, staleFields: ['read-error'] } }
  const value = parse(raw)
  if (!object(value) || value.version !== 1 || value.projectId !== projectId
    || value.timetableId !== timetableId || !['class', 'compare', 'timeline'].includes(String(value.view))
    || !['newest', 'oldest'].includes(String(value.sort))
    || typeof value.includeCancelled !== 'boolean' || !iso(value.updatedAt)
    || value.classId !== null && typeof value.classId !== 'string'
    || value.subjectId !== null && typeof value.subjectId !== 'string') {
    return { preferences: null, staleFields: [] as string[] }
  }
  const prefs = value as unknown as TeachingViewPreferencesV11
  const staleFields: string[] = []
  const clean = { ...prefs }
  if (clean.lookupDirection !== undefined && !['class', 'unit'].includes(clean.lookupDirection)) {
    delete clean.lookupDirection; staleFields.push('lookupDirection')
  }
  if (clean.schedule && (typeof clean.schedule.dayMode !== 'boolean' || typeof clean.schedule.showWeekend !== 'boolean'
    || !Number.isInteger(clean.schedule.selectedDay) || clean.schedule.selectedDay < 0 || clean.schedule.selectedDay > 6
    || !['all', 'school'].includes(clean.schedule.scope))) { delete clean.schedule; staleFields.push('schedule') }
  if (clean.filters && (!object(clean.filters)
    || !['from', 'through', 'search', 'chapterId', 'unitId'].every((key) => typeof clean.filters?.[key as 'from'] === 'string')
    || !['active', 'cancelled', 'all'].includes(clean.filters.recordStatus)
    || !['all', 'linked', 'unlinked'].includes(clean.filters.association))) {
    delete clean.filters; staleFields.push('filters')
  }
  if (clean.classId && !data.classes.some((x) => x.id === clean.classId && x.projectId === projectId)) {
    clean.classId = null; staleFields.push('classId')
  }
  if (clean.subjectId && !data.subjects.some((x) => x.id === clean.subjectId
    && x.projectId === projectId && x.timetableId === timetableId)) {
    clean.subjectId = null; staleFields.push('subjectId')
  }
  if (clean.filters) {
    const revisions = data.outlineRevisions.filter((r) => data.courseOutlines.some((o) => o.id === r.outlineId
      && o.projectId === projectId && o.timetableId === timetableId))
    if (clean.filters.chapterId && !revisions.some((r) => r.chapters.some((c) => c.id === clean.filters!.chapterId))) {
      clean.filters = { ...clean.filters, chapterId: '' }; staleFields.push('chapterId')
    }
    if (clean.filters.unitId && !revisions.some((r) => r.chapters.some((c) => c.units.some((u) => u.id === clean.filters!.unitId)))) {
      clean.filters = { ...clean.filters, unitId: '' }; staleFields.push('unitId')
    }
  }
  return { preferences: clean, staleFields }
}

export function saveTeachingPreferencesV11(store: Store, value: TeachingPreferencesLocalV1) {
  if (value.version !== 1 || !iso(value.updatedAt)) throw new Error('invalid-preferences')
  const key = teachingPreferencesKeyV11(value.projectId, value.timetableId)
  const raw = JSON.stringify(value)
  store.setItem(key, raw)
  if (store.getItem(key) !== raw) throw new Error('preferences-readback-failure')
}

export function readTeachingDraftV11(store: Store, input: {
  projectId: string; timetableId: string; draftId: string
  currentRevision: number; currentDigest: string; lessonSourceDigest: string | null
  data: AppDataV11
}) {
  const key = teachingDraftKeyV11(input.projectId, input.timetableId, input.draftId)
  const raw = store.getItem(key)
  const value = parse(raw)
  if (!object(value) || value.version !== 1 || value.projectId !== input.projectId
    || value.timetableId !== input.timetableId || value.draftId !== input.draftId
    || !['create', 'edit'].includes(String(value.mode)) || !iso(value.updatedAt)
    || !Number.isSafeInteger(value.baseRevision) || typeof value.baseDigest !== 'string'
    || value.lessonSourceDigest !== null && typeof value.lessonSourceDigest !== 'string'
    || typeof value.classId !== 'string' || typeof value.subjectId !== 'string'
    || value.mode === 'edit' && typeof value.recordId !== 'string'
    || !object(value.payload)) return { status: 'invalid' as const, draft: null, raw }
  const draft = value as unknown as TeachingDraftLocalV1
  const stale = draft.baseRevision !== input.currentRevision || draft.baseDigest !== input.currentDigest
    || draft.lessonSourceDigest !== input.lessonSourceDigest
    || !!input.data.projects.find((x) => x.id === input.projectId)?.archivedAt
    || !input.data.classes.some((x) => x.id === draft.classId && x.projectId === input.projectId)
    || !input.data.subjects.some((x) => x.id === draft.subjectId && x.projectId === input.projectId
      && x.timetableId === input.timetableId)
  return { status: stale ? 'stale' as const : 'ready' as const, draft, raw }
}

/** Caller supplies the raw value it last saw; another tab's draft cannot be overwritten silently. */
export function saveTeachingDraftV11(store: Store, draft: TeachingDraftLocalV1,
  expectedRaw: string | null) {
  if (draft.version !== 1 || !iso(draft.updatedAt)
    || draft.mode === 'edit' && !draft.recordId) throw new Error('invalid-draft')
  const key = teachingDraftKeyV11(draft.projectId, draft.timetableId, draft.draftId)
  if (store.getItem(key) !== expectedRaw) throw new Error('stale-draft')
  const raw = JSON.stringify(draft)
  store.setItem(key, raw)
  if (store.getItem(key) !== raw) throw new Error('draft-readback-failure')
  return raw
}

/** A current, read-back-verified formal receipt is required; failure leaves the draft intact. */
export async function clearTeachingDraftAfterReceiptV11(
  store: Store & Pick<Storage, 'key' | 'length'>, draft: TeachingDraftLocalV1,
  expectedRaw: string, receipt: V11Receipt) {
  const checked = await checkV11Evidence(store)
  if (checked.status !== 'active' || checked.raw !== receipt.raw
    || checked.metadata?.documentDigest !== receipt.digest
    || checked.metadata?.revision !== receipt.revision
    || checked.metadata?.attemptId !== receipt.attemptId) throw new Error('receipt-stale-or-unverified')
  const key = teachingDraftKeyV11(draft.projectId, draft.timetableId, draft.draftId)
  if (store.getItem(key) !== expectedRaw) throw new Error('stale-draft')
  store.removeItem(key)
  if (store.getItem(key) !== null) throw new Error('draft-clear-failure')
}
