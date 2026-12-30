import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { comparisonFixtureV11 } from '../test/comparisonFixtureV11'
import { memoryStorage } from '../test/teachingV10Fixture'
import { entries, queuedSpaceLocks } from '../test/accountSpaceFixture'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from './v11PreviewFixture'
import { establishAccountSpace, openAccountSpace } from './accountSpacesV11'
import { createTeachingHostV11 } from './teachingHostV11'
import { renameTeacherSubjectV9 } from './teacherSubjectsV9'
import { updateSchoolV9 } from './managementV9'
import { resolveV9Week } from '../lib/scheduleV9'
import { projectV11ToV9 } from './validators/v11'
import { sameTeachingV11 } from './managementV11'

beforeEach(() => { vi.stubGlobal('crypto', webcrypto); queuedSpaceLocks() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
describe('current Subject/School colors across real V11 account receipts', () => {
  for (const mode of ['legacy', 'current'] as const) it(`${mode} account replaces A/B/C/A colors without duplicates, stale snapshots or historical edits`, async () => {
    const backend = memoryStorage(), source = scopedV11PreviewStore(backend)
    await initializeV11PreviewFixture(source)
    const sourceHost = createTeachingHostV11(source), base = await sourceHost.read(), raw = JSON.stringify(comparisonFixtureV11(mode))
    const prepared = await sourceHost.prepareImport(base, raw)
    await sourceHost.importJson(base, raw, prepared.identity)
    const owner = { projectId: 'firebase-dev', uid: 'color-' + mode }
    const account = await establishAccountSpace(backend, owner, 'copy', () => true), sourceBefore = entries(source)
    const host = createTeachingHostV11(account.store), before = await host.read()
    const subject = before.data.subjects.find((s) => s.id === 'preview-subject-a')!, school = before.data.schools[0]
    const schoolBefore = school.color, subjectBefore = subject.color
    for (const color of [subjectBefore, '#ED784A', '#7BA23F', subjectBefore]) {
      const snapshot = await host.read(), receipt = await host.manage(snapshot, (data) => renameTeacherSubjectV9(data,
        subject.projectId, subject.timetableId, subject.id, { ...subject, color }))
      const current = await host.read()
      expect(receipt.raw).toBe(current.expected.raw)
      expect(current.data.subjects.find((s) => s.id === subject.id)!.color).toBe(color)
      const occurrences = resolveV9Week(projectV11ToV9(current.data), { projectId: subject.projectId,
        timetableId: subject.timetableId, teachingUnitId: null }, Array.from({ length: 7 }, (_, i) => new Date(2026, 2, 1 + i)))
        .flatMap((day) => day.lessons).filter((o) => o.subjectId === subject.id)
      expect(occurrences.length).toBeGreaterThan(0)
      expect(occurrences.every((o) => o.subjectColor === color)).toBe(true)
      expect(current.data.subjects.map((s) => s.id)).toEqual(before.data.subjects.map((s) => s.id))
      expect(sameTeachingV11(before.data, current.data)).toBe(true)
    }
    for (const color of [schoolBefore, '#005CAF', '#FFB11B', schoolBefore]) {
      const snapshot = await host.read(), receipt = await host.manage(snapshot, (data) => updateSchoolV9(data, school.projectId, school.id, { name: school.name, color }))
      const current = await host.read()
      expect(receipt.raw).toBe(current.expected.raw)
      expect(current.data.schools.find((s) => s.id === school.id)!.color).toBe(color)
      const occurrences = resolveV9Week(projectV11ToV9(current.data), { projectId: subject.projectId,
        timetableId: subject.timetableId, teachingUnitId: null }, Array.from({ length: 7 }, (_, i) => new Date(2026, 2, 1 + i)))
        .flatMap((day) => day.lessons).filter((o) => o.schoolId === school.id)
      expect(occurrences.length).toBeGreaterThan(0)
      expect(occurrences.every((o) => o.schoolColor === color)).toBe(true)
      expect(current.data.schools.map((s) => s.id)).toEqual(before.data.schools.map((s) => s.id))
      expect(sameTeachingV11(before.data, current.data)).toBe(true)
    }
    expect((await host.read()).data).toEqual(before.data)
    account.close()
    const reopened = await openAccountSpace(backend, owner, () => true)
    expect((await createTeachingHostV11(reopened.store).read()).data).toEqual(before.data)
    expect(entries(source)).toEqual(sourceBefore)
    reopened.close()
  })
})
