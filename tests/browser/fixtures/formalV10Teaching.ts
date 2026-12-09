import type { Page } from '@playwright/test'
import { FORMAL_V9_FIXTURE_IDS } from './formalV9'

/** Disposable setup uses the native command boundary, including explicit unit confirmation. */
export async function seedFormalV10Teaching(page: Page, date: string) {
  await page.evaluate(async ({ ids, date }) => {
    const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
    const storage = await import(moduleUrl)
    const scope = { projectId: ids.project, timetableId: ids.timetable,
      teachingUnitId: ids.teachingUnit, classId: ids.schoolClass, subjectId: ids.subject }
    const at = '2026-10-20T01:00:00.000Z'
    const loaded = await storage.checkV10Evidence(localStorage)
    if (!loaded.document || !loaded.raw || !loaded.metadataRaw || !loaded.metadata) throw new Error('v10-not-ready')
    await storage.persistTeachingMutationV10(localStorage, loaded.document, {
      action: 'set-unit-status', scope, snapshot: { revision: loaded.metadata.revision, documentRaw: JSON.stringify(loaded.document) },
      id: '123e4567-e89b-42d3-a456-426614174121', chapter: '第一章', unit: '一',
      status: 'in-progress', confirmed: true, at,
    }, { raw: loaded.raw, metadataRaw: loaded.metadataRaw, revision: loaded.metadata.revision })
    const current = await storage.checkV10Evidence(localStorage)
    if (!current.document || !current.raw || !current.metadataRaw || !current.metadata) throw new Error('v10-not-ready')
    await storage.persistTeachingMutationV10(localStorage, current.document, {
      action: 'create-session', scope, snapshot: { revision: current.metadata.revision, documentRaw: JSON.stringify(current.document) },
      id: '123e4567-e89b-42d3-a456-426614174122', at,
      lesson: { kind: 'recurring', lessonId: ids.recurringLesson, occurrenceDate: date },
      content: { date, chapter: '第一章', unit: '一', content: '第一堂', note: '' },
    }, { raw: current.raw, metadataRaw: current.metadataRaw, revision: current.metadata.revision })
  }, { ids: FORMAL_V9_FIXTURE_IDS, date })
}
