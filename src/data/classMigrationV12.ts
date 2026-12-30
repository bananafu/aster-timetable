import type { AppDataV11, AppDataV12 } from '../types/v11'
import type { V11HostSnapshot } from './teachingHostV11'
import { createTeachingHostV11 } from './teachingHostV11'
import { isCompatibleAppDataV11, isCompatibleTeachingData } from './validators/v11'
import { fingerprintV7Raw } from './activationV8'
import { initializeFreshV11, checkV11Evidence, type V11Receipt } from './storageV11'
import { withV11StorageLock } from './v11StorageScope'
import type { TeachingStoreV11 } from './v11PreviewFixture'
import { scopedV12PreviewStore, V12_PREVIEW_PREFIX } from './v12PreviewStore'

const referenceKeys = ['recurringLessons', 'oneOffLessons', 'teachingProgress', 'classOutlineAssignments',
  'unitProgressStates', 'teachingSessions', 'teachingTimeGroups'] as const
export interface ClassMappingV12 { sourceId: string; timetableId: string; targetId: string }
export interface ClassMigrationPreviewV12 {
  source: V11HostSnapshot; candidateRaw: string; mappings: ClassMappingV12[]; identity: string
}
const key = (classId: string, timetableId: string) => JSON.stringify([classId, timetableId])
function mapReferences(data: AppDataV11, lookup: (classId: string, timetableId: string) => string): AppDataV11 {
  const map = <T extends { classId: string; timetableId: string }>(rows: T[]) => rows.map((r) => ({ ...r, classId: lookup(r.classId, r.timetableId) }))
  return { ...data, recurringLessons: map(data.recurringLessons), oneOffLessons: map(data.oneOffLessons), teachingProgress: map(data.teachingProgress),
    classOutlineAssignments: map(data.classOutlineAssignments), unitProgressStates: map(data.unitProgressStates),
    teachingSessions: map(data.teachingSessions), teachingTimeGroups: map(data.teachingTimeGroups),
    overrides: data.overrides.map((r) => r.replacement ? { ...r, replacement: { ...r.replacement, classId: lookup(r.replacement.classId, r.timetableId!) } } : r) }
}
function lookupMap(mappings: ClassMappingV12[], reverse = false) {
  const index = new Map(mappings.map((m) => [key(reverse ? m.targetId : m.sourceId, m.timetableId), reverse ? m.sourceId : m.targetId]))
  return (classId: string, timetableId: string) => {
    const found = index.get(key(classId, timetableId))
    if (!found) throw new Error('班級引用缺少明確的教師映射。')
    return found
  }
}
function referencedClassOwnersV12(data: AppDataV11) {
  const owners = new Map(data.classes.map((c) => [c.id, new Set<string>()]))
  for (const collection of referenceKeys) for (const row of data[collection]) owners.get(row.classId)?.add(row.timetableId)
  for (const row of data.overrides) if (row.replacement) {
    if (!row.timetableId) throw new Error('未確認歸屬的班級異動不可自動遷移。')
    owners.get(row.replacement.classId)?.add(row.timetableId)
  }
  return owners
}
export function verifyClassMigrationV12(source: AppDataV11, candidate: AppDataV11, mappings: ClassMappingV12[]): boolean {
  try {
    if (!isCompatibleAppDataV11(source) || candidate.schemaVersion !== 12 || !isCompatibleTeachingData(candidate)
      || candidate.classes.length !== mappings.length || new Set(mappings.map((m) => m.targetId)).size !== mappings.length
      || new Set(mappings.map((m) => key(m.sourceId, m.timetableId))).size !== mappings.length) return false
    const owners = referencedClassOwnersV12(source), oldClassIds = new Set(source.classes.map((c) => c.id))
    for (const c of source.classes) {
      const selected = mappings.filter((m) => m.sourceId === c.id), referenced = owners.get(c.id)!
      if (referenced.size && (selected.length !== referenced.size || selected.some((m) => !referenced.has(m.timetableId)))
        || selected.length === 1 && selected[0].targetId !== c.id
        || selected.length > 1 && selected.some((m) => oldClassIds.has(m.targetId))) return false
    }
    for (const [index, m] of mappings.entries()) {
      const old = source.classes.find((c) => c.id === m.sourceId), current = candidate.classes[index]
      if (!old || JSON.stringify(current) !== JSON.stringify({ ...old, id: m.targetId, timetableId: m.timetableId })) return false
    }
    if (source.classes.some((c) => !mappings.some((m) => m.sourceId === c.id))) return false
    const reversed = { ...mapReferences(candidate, lookupMap(mappings, true)), schemaVersion: 11, classes: source.classes }
    return JSON.stringify(reversed) === JSON.stringify(source)
  } catch { return false }
}
export function unreferencedClassesV12(data: AppDataV11) {
  const referenced = new Set<string>()
  for (const collection of referenceKeys) for (const row of data[collection]) referenced.add(row.classId)
  for (const row of data.overrides) if (row.replacement) referenced.add(row.replacement.classId)
  return data.classes.filter((row) => !referenced.has(row.id))
}
/** No names or grades infer ownership. Unreferenced classes require an explicit teacher list. */
export async function prepareClassMigrationV12(source: V11HostSnapshot, unreferencedOwners: Record<string, string[]>, createId: () => string = () => crypto.randomUUID()): Promise<ClassMigrationPreviewV12> {
  if (!isCompatibleAppDataV11(source.data) || JSON.stringify(source.data) !== source.expected.raw) throw new Error('來源必須是已驗證的 V11 快照。')
  const data = source.data, owners = referencedClassOwnersV12(data)
  if (Object.keys(unreferencedOwners).some((id) => !owners.has(id) || owners.get(id)!.size)) throw new Error('對照只可指定尚無引用的班級。')
  const occupied = new Set([...data.projects, ...data.timetables, ...data.classes, ...data.subjects, ...data.schools,
    ...data.teachingUnits, ...data.recurringLessons, ...data.events, ...data.overrides, ...data.oneOffLessons,
    ...data.courseOutlines, ...data.outlineRevisions, ...data.classOutlineAssignments, ...data.unitProgressStates,
    ...data.teachingSessions, ...data.teachingTimeGroups, ...data.teachingUnitSubjects, ...data.teachingProgress,
    ...data.migrationWarnings].map((r) => r.id))
  const mappings: ClassMappingV12[] = [], classes: AppDataV12['classes'] = []
  for (const c of data.classes) {
    const referred = owners.get(c.id)!, selected = referred.size ? [...referred] : unreferencedOwners[c.id]
    if (!selected?.length || new Set(selected).size !== selected.length
      || selected.some((t) => !data.timetables.some((row) => row.id === t && row.projectId === c.projectId))) throw new Error('未排課班級必須先確認有效教師歸屬；來源資料未變更。')
    for (const timetableId of selected) {
      const targetId = selected.length === 1 ? c.id : createId()
      if (selected.length > 1 && (!targetId.trim() || occupied.has(targetId))) throw new Error('新班級 ID 重複或無效。')
      occupied.add(targetId); mappings.push({ sourceId: c.id, timetableId, targetId }); classes.push({ ...c, id: targetId, timetableId })
    }
  }
  const candidate = { ...mapReferences(data, lookupMap(mappings)), schemaVersion: 12 as const, classes }
  if (!verifyClassMigrationV12(data, candidate, mappings)) throw new Error('遷移無法完整保留來源、引用或歷史快照。')
  const candidateRaw = JSON.stringify(candidate)
  return { source, candidateRaw, mappings, identity: await fingerprintV7Raw(JSON.stringify([source.expected, candidateRaw, mappings])) }
}
const JOURNAL_KEY = V12_PREVIEW_PREFIX + '@class-migration'
const entries = (store: TeachingStoreV11) => {
  const rows: Array<readonly [string, string]> = []
  for (let i = 0, count = store.length; i < count; i++) {
    const k = store.key(i), value = k === null ? null : store.getItem(k)
    if (k === null || value === null || rows.some(([old]) => old === k)) throw new Error('儲存來源在證據擷取期間已變更。')
    rows.push([k, value])
  }
  return rows.sort(([a], [b]) => a.localeCompare(b))
}
function writeJournal(backend: TeachingStoreV11, value: object) {
  const raw = JSON.stringify(value); backend.setItem(JOURNAL_KEY, raw)
  if (backend.getItem(JOURNAL_KEY) !== raw) throw new Error('遷移保護證據讀回失敗。')
}
/** Explicit fixture-only migration, using the same Host and journalled replacement transaction. */
export async function confirmClassMigrationV12(backend: TeachingStoreV11, sourceStore: TeachingStoreV11, preview: ClassMigrationPreviewV12, acknowledged: true): Promise<V11Receipt> {
  if (acknowledged !== true || preview.identity !== await fingerprintV7Raw(JSON.stringify([preview.source.expected, preview.candidateRaw, preview.mappings]))
    || !verifyClassMigrationV12(preview.source.data, JSON.parse(preview.candidateRaw), preview.mappings)) throw new Error('遷移確認或完整性驗證失敗。')
  const target = scopedV12PreviewStore(backend)
  return withV11StorageLock(sourceStore, async () => navigator.locks.request(V12_PREVIEW_PREFIX + 'migration', { mode: 'exclusive' }, async () => {
    const source = await createTeachingHostV11(sourceStore).read()
    if (JSON.stringify(source.expected) !== JSON.stringify(preview.source.expected)) throw new Error('來源已變更，請重新預覽遷移。')
    const previousRaw = backend.getItem(JOURNAL_KEY), previous = previousRaw ? JSON.parse(previousRaw) : null
    if (previous && (previous.identity !== preview.identity || previous.kind !== 'toki-v12-class-migration'
      || JSON.stringify(previous.sourceExpected) !== JSON.stringify(source.expected) || previous.candidateRaw !== preview.candidateRaw
      || JSON.stringify(previous.mappings) !== JSON.stringify(preview.mappings)) || previous?.status === 'rolled-back') throw new Error('既有遷移證據不符或已回復。')
    if (!previous && target.length) throw new Error('目標已有資料，不會覆寫。')
    const evidence = previous ?? { kind: 'toki-v12-class-migration', status: 'preparing', identity: preview.identity,
      sourceExpected: source.expected, sourceEntries: entries(sourceStore), candidateRaw: preview.candidateRaw, mappings: preview.mappings }
    if (!previous) writeJournal(backend, evidence)
    else if (JSON.stringify(evidence.sourceEntries) !== JSON.stringify(entries(sourceStore))) throw new Error('來源或補救證據已變更。')
    if (!target.length) await initializeFreshV11(target)
    const host = createTeachingHostV11(target), base = await host.read()
    let receipt: V11Receipt
    if (base.expected.raw === preview.candidateRaw) {
      const checked = await checkV11Evidence(target), meta = checked.metadata!
      receipt = { raw: checked.raw!, revision: meta.revision, attemptId: meta.attemptId, evidenceKey: meta.evidenceKey,
        digest: meta.documentDigest, operation: JSON.parse(target.getItem(meta.evidenceKey)!).operation }
    } else {
      if (base.data.classes.length || base.data.projects.length || base.expected.revision !== 0) throw new Error('目標已有變更，不會覆寫。')
      const ready = await host.prepareImport(base, preview.candidateRaw)
      receipt = await host.importJson(base, preview.candidateRaw, ready.identity)
    }
    if ((await host.read()).expected.raw !== preview.candidateRaw || JSON.stringify(entries(sourceStore)) !== JSON.stringify(evidence.sourceEntries)) throw new Error('遷移讀回或來源完整性驗證失敗。')
    writeJournal(backend, { ...evidence, status: 'ready' }); return receipt
  }))
}
/** No key is deleted or overwritten. Rollback selects the verified retained source and archives target evidence. */
export async function rollbackClassMigrationV12(backend: TeachingStoreV11, sourceStore: TeachingStoreV11, expectedTargetRaw: string, acknowledged: true) {
  if (acknowledged !== true) throw new Error('回復需要明確確認。')
  return withV11StorageLock(sourceStore, async () => {
    const journalRaw = backend.getItem(JOURNAL_KEY)
    if (!journalRaw) throw new Error('缺少遷移證據。')
    const journal = JSON.parse(journalRaw), source = await createTeachingHostV11(sourceStore).read(), target = scopedV12PreviewStore(backend)
    if (!await verifyMigrationEvidenceV12(backend, sourceStore) || journal.kind !== 'toki-v12-class-migration' || journal.status !== 'ready'
      || JSON.stringify(source.expected) !== JSON.stringify(journal.sourceExpected)
      || JSON.stringify(entries(sourceStore)) !== JSON.stringify(journal.sourceEntries)) throw new Error('來源與原始保護證據不一致，回復已停止。')
    return withV11StorageLock(target, async () => {
      const current = await createTeachingHostV11(target).read()
      if (current.expected.raw !== expectedTargetRaw || backend.getItem(JOURNAL_KEY) !== journalRaw) throw new Error('回復確認已過期。')
      writeJournal(backend, { ...journal, status: 'rolled-back', retainedTargetEntries: entries(target) }); return source
    })
  })
}
export function classMigrationStatusV12(backend: TeachingStoreV11) {
  const raw = backend.getItem(JOURNAL_KEY)
  return raw ? (JSON.parse(raw) as { status: string }).status : null
}

export async function verifyMigrationEvidenceV12(backend: TeachingStoreV11, sourceStore: TeachingStoreV11) {
  try {
    const journal = JSON.parse(backend.getItem(JOURNAL_KEY) ?? 'null')
    const source = await createTeachingHostV11(sourceStore).read()
    return journal?.kind === 'toki-v12-class-migration' && journal.status === 'ready'
      && JSON.stringify(journal.sourceExpected) === JSON.stringify(source.expected)
      && JSON.stringify(journal.sourceEntries) === JSON.stringify(entries(sourceStore))
      && journal.identity === await fingerprintV7Raw(JSON.stringify([source.expected, journal.candidateRaw, journal.mappings]))
      && verifyClassMigrationV12(source.data, JSON.parse(journal.candidateRaw), journal.mappings)
  } catch { return false }
}
