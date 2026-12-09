import type { Page } from '@playwright/test'
import { APP_DATA_V9_KEY, FORMAL_V9_FIXTURE_IDS, createFormalV9BrowserFixture,
  dateKeyAtStartOfBrowserWeek, expect, initializeFormalV9ThroughProductionEntry,
  openOneOffDraft, proveBrowserContextIsolation, seedFormalV9BoundaryMatrix,
  seedFormalV9SwapPartner, test } from './fixtures/formalV9'

function addDays(key: string, days: number) {
  const date = new Date(`${key}T12:00:00`)
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

async function activate(page: Page) {
  await page.evaluate(async () => {
    await (await import('/aster-timetable/src/data/storageV10.ts')).activateV10FromV9(localStorage)
  })
  const source = await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
  return source
}

async function state(page: Page, source: string | null) {
  const result = await page.evaluate(async () => {
    const storage = await import('/aster-timetable/src/data/storageV10.ts')
    const checked = await storage.checkV10Evidence(localStorage)
    const meta = JSON.parse(localStorage.getItem('aster-timetable-data-v10-activation-v1')!)
    return { raw: localStorage.getItem('aster-timetable-data-v10'),
      source: localStorage.getItem('aster-timetable-data-v9'),
      document: checked.document, status: checked.status, revision: meta.revision,
      operation: JSON.parse(localStorage.getItem(meta.evidenceKey)!).operation }
  })
  expect(result.source).toBe(source)
  expect(result.status).toBe('active')
  expect(result.raw).toBeTruthy()
  return result
}

async function lessonEditor(page: Page) {
  await page.getByRole('button', { name: /編輯 Browser Smoke 數學・Browser Smoke 101/ }).first().click()
  return page.getByRole('dialog', { name: '編輯課程' })
}

test('V10 cancel and revoke use verified receipts; a make-up lesson survives reload',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const monday = dateKeyAtStartOfBrowserWeek(0)
    const fixture = await createFormalV9BrowserFixture(page, { anchorDate: monday, anchorPattern: 'A' })
    const source = await activate(page)
    await page.evaluate(async ({ ids, date }) => {
      const storage = await import('/aster-timetable/src/data/storageV10.ts')
      const current = await storage.checkV10Evidence(localStorage)
      if (!current.document || !current.raw || !current.metadataRaw || !current.metadata) throw new Error('v10-not-ready')
      const scope = { projectId: ids.project, timetableId: ids.timetable,
        teachingUnitId: ids.teachingUnit, classId: ids.schoolClass, subjectId: ids.subject }
      const lesson = { kind: 'recurring', lessonId: ids.recurringLesson, occurrenceDate: date }
      const at = '2026-12-01T01:00:00.000Z'
      const next = { ...current.document,
        unitProgressStates: [{ id: '123e4567-e89b-42d3-a456-426614174121', ...scope,
          chapter: '第一章', unit: '一', status: 'in-progress', createdAt: at, updatedAt: at }],
        teachingSessions: [{ id: '123e4567-e89b-42d3-a456-426614174122', ...scope,
          date, lesson, originalLesson: lesson, chapter: '第一章', unit: '一',
          content: '第一堂', note: '', status: 'active', createdAt: at, updatedAt: at, history: [] }],
      }
      await storage.persistAppDataV10(localStorage, current.document, next, {
        raw: current.raw, metadataRaw: current.metadataRaw, revision: current.metadata.revision,
      })
    }, { ids: FORMAL_V9_FIXTURE_IDS, date: monday })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '會議與活動' }).click()
    const events = page.getByRole('dialog', { name: '會議與活動' })
    await events.getByRole('button', { name: '新增活動' }).click()
    await events.getByLabel('事件名稱').fill('V10 全天保留')
    await events.getByLabel('起日').fill(monday)
    await events.getByLabel('迄日').fill(addDays(monday, 1))
    await events.getByLabel('全天活動').check()
    await events.getByRole('button', { name: '儲存' }).click()
    await expect(events.getByText('V10 全天保留')).toBeVisible()
    await events.getByRole('button', { name: '關閉對話框' }).click()
    const initial = await state(page, source)
    const editor = await lessonEditor(page)
    await editor.getByRole('button', { name: /僅此日期/ }).click()
    await editor.getByLabel('課程異動類型').selectOption('cancel')
    await editor.getByRole('button', { name: '預覽異動' }).click()
    await editor.getByRole('button', { name: '確認套用' }).click()
    await expect(editor).toBeHidden()
    const cancelled = await state(page, source)
    expect(cancelled.revision).toBe(initial.revision + 1)
    expect(cancelled.document?.overrides).toMatchObject([{ action: 'cancel', date: monday }])
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByText('已取消', { exact: true }).first().click()
    const revoke = page.getByRole('dialog', { name: '編輯課程' })
    await revoke.getByRole('button', { name: '撤銷異動' }).click()
    await revoke.getByRole('button', { name: '確認套用' }).click()
    await expect(revoke).toBeHidden()
    const restored = await state(page, source)
    expect(restored.revision).toBe(cancelled.revision + 1)
    expect(restored.document?.overrides).toEqual([])
    const makeUp = await openOneOffDraft(page, { date: dateKeyAtStartOfBrowserWeek(2),
      purpose: 'make-up', mode: 'period', periodId: fixture.periodIds[1], room: 'V10-MakeUp' })
    await makeUp.getByRole('button', { name: '送出新增' }).click()
    await expect(makeUp).toBeHidden()
    const created = await state(page, source)
    expect(created.revision).toBe(restored.revision + 1)
    expect(created.document?.oneOffLessons).toMatchObject([{ room: 'V10-MakeUp', purpose: 'make-up' }])
    expect(created.document?.unitProgressStates).toHaveLength(1)
    expect(created.document?.teachingSessions).toHaveLength(1)
    expect(created.document?.events.find((item) => item.title === 'V10 全天保留'))
      .toMatchObject({ allDay: true, endDate: addDays(monday, 1) })
    expect(created.document?.events.find((item) => item.title === 'V10 全天保留'))
      .not.toHaveProperty('startTime')
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect((await state(page, source)).document?.oneOffLessons).toHaveLength(1)
  })

test('V10 cross A/B week move and same-day swap retain exact V9 source',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const monday = dateKeyAtStartOfBrowserWeek(0)
    await createFormalV9BrowserFixture(page, { anchorDate: monday, anchorPattern: 'A' })
    await seedFormalV9SwapPartner(page, 1, 'every')
    const source = await activate(page)
    const editor = await lessonEditor(page)
    await editor.getByRole('button', { name: /僅此日期/ }).click()
    await editor.getByLabel('課程異動類型').selectOption('move')
    await editor.getByLabel('移至日期').fill(dateKeyAtStartOfBrowserWeek(7))
    await editor.getByRole('button', { name: '預覽異動' }).click()
    await editor.getByRole('button', { name: '確認套用' }).click()
    await expect(editor).toBeHidden()
    const moved = await state(page, source)
    expect(moved.document?.overrides).toMatchObject([{ action: 'move', date: monday,
      target: { date: dateKeyAtStartOfBrowserWeek(7) } }])
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '下一週' }).click()
    await page.getByText('調入', { exact: true }).first().click()
    const revoke = page.getByRole('dialog', { name: '編輯課程' })
    await revoke.getByRole('button', { name: '撤銷異動' }).click()
    await revoke.getByRole('button', { name: '確認套用' }).click()
    await expect(revoke).toBeHidden()
    expect((await state(page, source)).document?.overrides).toEqual([])
    await page.reload({ waitUntil: 'domcontentloaded' })
    const swap = await lessonEditor(page)
    await swap.getByRole('button', { name: /僅此日期/ }).click()
    await swap.getByLabel('課程異動類型').selectOption('swap')
    await swap.getByLabel('交換課程').selectOption(FORMAL_V9_FIXTURE_IDS.swapPartner)
    await swap.getByRole('button', { name: '預覽異動' }).click()
    await swap.getByRole('button', { name: '確認套用' }).click()
    await expect(swap).toBeHidden()
    const swapped = await state(page, source)
    expect(swapped.document?.overrides).toHaveLength(2)
    expect(new Set(swapped.document?.overrides.map((item) => item.groupId)).size).toBe(1)
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect((await state(page, source)).document?.overrides).toHaveLength(2)
  })

test('V10 single occurrence moves within the week and reloads without changing V9',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const monday = dateKeyAtStartOfBrowserWeek(0)
    const tuesday = dateKeyAtStartOfBrowserWeek(1)
    await createFormalV9BrowserFixture(page, { anchorDate: monday, anchorPattern: 'A' })
    const source = await activate(page)
    const before = await state(page, source)
    const editor = await lessonEditor(page)
    await editor.getByRole('button', { name: /僅此日期/ }).click()
    await editor.getByLabel('課程異動類型').selectOption('move')
    await editor.getByLabel('移至日期').fill(tuesday)
    await editor.getByRole('button', { name: '預覽異動' }).click()
    await editor.getByRole('button', { name: '確認套用' }).click()
    await expect(editor).toBeHidden()
    const after = await state(page, source)
    expect(after.revision).toBe(before.revision + 1)
    expect(after.document?.overrides).toMatchObject([{ action: 'move', date: monday,
      target: { date: tuesday } }])
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect((await state(page, source)).document?.overrides).toHaveLength(1)
  })

test('V10 permanent end preserves history',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const monday = dateKeyAtStartOfBrowserWeek(0)
    await createFormalV9BrowserFixture(page, { anchorDate: monday, anchorPattern: 'A' })
    const source = await activate(page)
    const end = await lessonEditor(page)
    await end.getByRole('button', { name: /從指定日期起/ }).click()
    await end.getByLabel('課程異動類型').selectOption('end')
    await end.getByRole('button', { name: '預覽異動' }).click()
    await end.getByRole('button', { name: '確認套用' }).click()
    await expect(end).toBeHidden()
    const ended = await state(page, source)
    expect(ended.operation).toBe('permanently-end-lesson')
    expect(ended.document?.recurringLessons.find((item) => item.id === FORMAL_V9_FIXTURE_IDS.recurringLesson))
      .toMatchObject({ effectiveEnd: addDays(monday, -1) })
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect((await state(page, source)).document?.recurringLessons).toHaveLength(1)
  })

test('V10 permanent A/B swap commits one receipt and preserves source',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const monday = dateKeyAtStartOfBrowserWeek(0)
    await createFormalV9BrowserFixture(page, { anchorDate: monday, anchorPattern: 'A' })
    await seedFormalV9SwapPartner(page, 2, 'B')
    const source = await activate(page)
    const before = await state(page, source)
    const editor = await lessonEditor(page)
    await editor.getByRole('button', { name: /從指定日期起/ }).click()
    await editor.getByLabel('課程異動類型').selectOption('permanent-swap')
    await editor.getByLabel('異動日期').fill(addDays(monday, 2))
    await editor.getByLabel('交換課程').selectOption(FORMAL_V9_FIXTURE_IDS.swapPartner)
    await editor.getByRole('button', { name: '預覽異動' }).click()
    await editor.getByRole('button', { name: '確認套用' }).click()
    await expect(editor).toBeHidden()
    const after = await state(page, source)
    expect(after.revision).toBe(before.revision + 1)
    expect(after.operation).toBe('permanently-swap-lessons')
    expect(after.document?.recurringLessons).toHaveLength(4)
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect((await state(page, source)).document?.recurringLessons).toHaveLength(4)
  })

test('V10 rejects an outside-semester OneOff and a schedule collision without writing',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const monday = dateKeyAtStartOfBrowserWeek(0)
    const fixture = await createFormalV9BrowserFixture(page, { anchorDate: monday,
      anchorPattern: 'A', startDate: monday, endDate: addDays(monday, 14) })
    await seedFormalV9BoundaryMatrix(page, { bDate: addDays(monday, 7), boundaryStart: monday })
    const source = await activate(page)
    const before = await state(page, source)
    const outside = await openOneOffDraft(page, { date: addDays(monday, 21), purpose: 'extra',
      mode: 'period', periodId: fixture.periodIds[1], room: 'Outside-V10' })
    await expect(outside.getByRole('alert')).toContainText('日期須位於此學制的學期範圍')
    await expect(outside.getByRole('button', { name: '送出新增' })).toBeDisabled()
    await outside.getByRole('button', { name: '關閉', exact: true }).click()
    const collision = await openOneOffDraft(page, { date: monday, purpose: 'extra',
      mode: 'period', periodId: fixture.periodIds[0], room: 'Collision-V10' })
    await expect(collision.getByRole('status').filter({ hasText: /此時段已有/ })).toBeVisible()
    await expect(collision.getByRole('button', { name: '送出新增' })).toBeDisabled()
    await collision.getByRole('button', { name: '關閉', exact: true }).click()
    const editor = await lessonEditor(page)
    await editor.getByRole('button', { name: /僅此日期/ }).click()
    await editor.getByLabel('課程異動類型').selectOption('move')
    await editor.getByLabel('移至日期').fill(addDays(monday, 21))
    await editor.getByRole('button', { name: '預覽異動' }).click()
    await expect(editor.getByRole('alert')).toBeVisible()
    await expect(editor.getByRole('button', { name: '確認套用' })).toHaveCount(0)
    await editor.getByLabel('課程異動類型').selectOption('swap')
    await editor.getByLabel('移至日期').fill(addDays(monday, 3))
    await expect(editor.getByLabel('交換課程').locator('option[value="browser-other-recurring"]'))
      .toHaveCount(0)
    await editor.getByRole('button', { name: '關閉對話框' }).click()
    const after = await state(page, source)
    expect(after.revision).toBe(before.revision)
    expect(after.raw).toBe(before.raw)
  })
