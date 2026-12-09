import { vi } from 'vitest'
import { createEmptyAppDataV9, APP_DATA_V9_KEY, V9_ACTIVATION_KEY } from '../data/storageV9'
import { createBlankProjectV9, createTeacherTimetableV9, createTeacherSubjectV9,
  configureTeacherSubjectV9 } from '../data/teacherSubjectsV9'
import { createClassV9 } from '../data/managementV9'
import { createEventV9 } from '../data/eventMutationsV9'
import { createRecurringLessonV9, createOneOffLessonV9 } from '../data/lessonMutationsV9'
import { migrateV9ToV10Candidate } from '../data/migrateV9ToV10'
import { bootstrapEmptyV8 } from '../data/bootstrapV8'
import { APP_DATA_V8_KEY, createEmptyAppDataV8 } from '../data/storageV8'
import { activateTimetableSubjectsV9 } from '../data/activateSubjectV9'
import { fingerprintV7Raw } from '../data/activationV8'
import { activateV10FromV9, checkV10Evidence, importAppDataV10 } from '../data/storageV10'
import type { TeachingMutationV10 } from '../data/teachingMutationsV10'
import type { AppDataV10 } from '../types/v10'
import type { AppDataV9 } from '../types/v9'

export const at = '2026-10-20T01:00:00.000Z'
export const later = '2026-10-20T02:00:00.000Z'
export const last = '2026-10-20T03:00:00.000Z'
export const uid = (n: number) => `123e4567-e89b-42d3-a456-${String(n).padStart(12, '0')}`
export function teachingFixture() {
  let serial = 0
  const id = () => `fixture-${++serial}`
  let source = createBlankProjectV9(createEmptyAppDataV9(), { name: 'Disposable teaching',
    academicYear: 115, semester: 'first', startDate: '2026-08-01', endDate: '2027-01-31' }, id)
  const projectId = source.activeProjectId!
  const unit = source.teachingUnits[0]
  source = createTeacherTimetableV9(source, projectId, { name: 'Teacher A', teacherName: 'A' }, 'teacher-a')
  source = createTeacherTimetableV9(source, projectId, { name: 'Teacher B', teacherName: 'B' }, 'teacher-b')
  source = createTeacherSubjectV9(source, projectId, 'teacher-a', { name: 'Math', shortName: 'M',
    color: '#123456', applicableSchoolLevels: [unit.schoolLevel] }, 'subject-a')
  source = configureTeacherSubjectV9(source, projectId, 'teacher-a', unit.id, 'subject-a', 'relation-a')
  source = createClassV9(source, projectId, { teachingUnitId: unit.id, name: '101' }, 'class-a')
  const scope = { projectId, timetableId: 'teacher-a', teachingUnitId: unit.id, classId: 'class-a', subjectId: 'subject-a' }
  for (let index = 0; index < 2; index++) {
    source = createRecurringLessonV9(source, scope, { ...scope, day: 1, periodId: unit.periods[index].id,
      weekPattern: 'every' }, `lesson-${index}`)
  }
  source = createOneOffLessonV9(source, scope, { ...scope, date: '2026-10-20', purpose: 'make-up',
    relatedRecurringLessonId: 'lesson-0', time: { mode: 'period', periodId: unit.periods[0].id } }, uid(100))
  source = createEventV9(source, scope, { teachingUnitId: unit.id, type: 'activity', title: 'Retained activity',
    date: '2026-10-21', endDate: '2026-10-23', allDay: true, color: '#123456' }, 'activity')
  source = { ...source, teachingProgress: [{ ...scope, id: uid(200),
    content: { chapter: 'Legacy chapter', unit: 'Legacy unit', note: 'Keep this' },
    previousProgress: { content: { chapter: 'Earlier', unit: 'Earlier', note: '' }, updatedAt: '2026-10-01T00:00:00.000Z' },
    createdAt: '2026-10-01T00:00:00.000Z', updatedAt: at }] }
  const data = migrateV9ToV10Candidate(source)
  return { data, scope, unit }
}
export const snap = (data: AppDataV10, revision = 0) => ({ revision, documentRaw: JSON.stringify(data) })
export const createSession = (data: AppDataV10, index = 0, revision = 0): TeachingMutationV10 => ({
  action: 'create-session', ...{ scope: teachingFixture().scope }, snapshot: snap(data, revision),
  id: uid(index + 1), at, lesson: { kind: 'recurring', lessonId: `lesson-${index}`, occurrenceDate: '2026-10-19' },
  content: { date: '2026-10-19', chapter: 'Chapter 1', unit: 'Unit 1', content: `Session ${index}`, note: '' },
})
export function memoryStorage() {
  const values = new Map<string, string>()
  return { values, get length() { return values.size }, key: (index: number) => [...values.keys()][index] ?? null,
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
    removeItem: vi.fn((key: string) => { values.delete(key) }) }
}
export function stubTeachingLock() {
  vi.stubGlobal('navigator', { locks: { request: async (_name: string, _options: unknown,
    operation: (lock: unknown) => Promise<unknown>) => operation({}) } })
}
export async function readyTeachingV10(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>) {
  const boot = await bootstrapEmptyV8(storage, { attemptId: 'v8-source', createdAt: at })
  if (!boot.ok) throw new Error(boot.code)
  const rawV8 = storage.getItem(APP_DATA_V8_KEY)!
  const activated = await activateTimetableSubjectsV9(storage, { attemptId: 'upgrade-a', createdAt: at,
    expectedV8Raw: rawV8, candidate: { ...createEmptyAppDataV8(), schemaVersion: 9 } as AppDataV9, decisions: [],
    confirmedExternalV8Digest: await fingerprintV7Raw(rawV8), userConfirmedExternalBackup: true })
  if (!activated.ok) throw new Error(activated.code)
  await activateV10FromV9(storage)
  const loaded = await checkV10Evidence(storage)
  await importAppDataV10(storage, loaded.document!, JSON.stringify(teachingFixture().data), {
    raw: loaded.raw!, metadataRaw: loaded.metadataRaw!, revision: loaded.metadata!.revision })
  return { sourceRaw: storage.getItem(APP_DATA_V9_KEY)!, sourceMeta: storage.getItem(V9_ACTIVATION_KEY)! }
}
