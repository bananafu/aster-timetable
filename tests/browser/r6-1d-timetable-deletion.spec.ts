import { test, expect, type Page } from '@playwright/test'
import { timetableDeletionFixtureV11 } from '../../src/test/timetableDeletionFixtureV11'

const mainKey = 'toki-disposable-v11-preview:aster-timetable-data-v11'
const info = (page: Page) => page.getByRole('dialog', { name: '編輯課表資訊', exact: true })
const confirmation = (page: Page) => page.getByRole('dialog', { name: '刪除課表', exact: true })
async function setup(page: Page, protectedLegacy = false) {
  await page.clock.setFixedTime(new Date('2026-03-10T12:00:00+08:00'))
  await page.goto('?runtime=v11-preview')
  await expect(page.getByRole('heading', { name: '七年一班・國文', exact: true })).toBeVisible()
  const fixture = timetableDeletionFixtureV11()
  if (protectedLegacy) fixture.overrides.push({ id: 'r6-1d-unassigned-change', projectId: null, timetableId: null, teachingUnitId: null, date: '2026-03-03', periodId: 1, action: 'cancel', originalLessonId: 'preview-lesson-moved' })
  await page.evaluate(async (data) => {
    const a = '/aster-timetable/src/data/v11PreviewFixture.ts', b = '/aster-timetable/src/data/teachingHostV11.ts'
    const { scopedV11PreviewStore } = await import(a), { createTeachingHostV11 } = await import(b)
    const host = createTeachingHostV11(scopedV11PreviewStore(localStorage)), base = await host.read()
    const raw = JSON.stringify(data), prepared = await host.prepareImport(base, raw)
    await host.importJson(base, raw, prepared.identity)
    localStorage.setItem('aster-timetable-data-v11', 'formal-sentinel')
    window.dispatchEvent(new StorageEvent('storage', { key: 'toki-disposable-v11-preview:aster-timetable-data-v11' }))
  }, fixture)
  await expect(page.locator('.teaching-record-summary').filter({ hasText: '甲老師的歷史教學紀錄' })).toBeVisible()
}
const document = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), mainKey)
async function open(page: Page) {
  await page.getByRole('button', { name: '編輯課表資訊', exact: true }).click()
  await info(page).getByRole('button', { name: '刪除課表', exact: true }).click()
  await expect(confirmation(page).getByRole('button', { name: '取消', exact: true })).toBeFocused()
}

test('R6-1D independent delete Dialog keeps actual scope, Cancel/Escape, safe focus, and unsaved fields', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 1000 }); await setup(page)
  const before = await document(page)
  await page.getByRole('button', { name: '編輯課表資訊', exact: true }).click()
  await info(page).getByLabel('課表名稱', { exact: true }).fill('未儲存的課表名稱')
  await info(page).getByRole('button', { name: '刪除課表', exact: true }).click()
  const dialog = confirmation(page)
  await expect(dialog.getByRole('button', { name: '取消', exact: true })).toBeFocused()
  await expect(dialog).toContainText('確定要永久刪除「林老師課表」嗎？')
  await expect(dialog).toContainText('教學紀錄：1 筆')
  await expect(dialog).toContainText('班級：0 筆刪除')
  await expect(dialog.getByRole('textbox')).toHaveCount(0)
  await page.mouse.move(0, 0)
  await expect(dialog.getByRole('button', { name: '確認刪除課表', exact: true })).toHaveCSS('background-color', 'rgb(154, 79, 64)')
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  expect(await document(page)).toEqual(before)
  await expect(info(page).getByLabel('課表名稱', { exact: true })).toHaveValue('未儲存的課表名稱')
  await info(page).getByRole('button', { name: '刪除課表', exact: true }).click()
  await dialog.press('Escape')
  await expect(dialog).toBeHidden(); expect(await document(page)).toEqual(before)
})

test('R6-1D one confirmed transaction removes A, preserves B/shared history, reloads, then handles the last timetable', async ({ page }) => {
  await setup(page); const before = await document(page)
  await open(page)
  await confirmation(page).getByRole('button', { name: '確認刪除課表', exact: true }).click()
  await expect(info(page)).toBeHidden()
  await expect(page.getByText('已刪除並儲存課表。', { exact: true })).toBeVisible()
  const after = await document(page)
  for (const key of ['projects', 'schools', 'teachingUnits', 'classes']) expect(after[key]).toEqual(before[key])
  expect(after.teachingSessions).toEqual(before.teachingSessions.filter((s: { timetableId: string }) => s.timetableId === 'preview-timetable-b'))
  expect(after.teachingTimeGroups).toEqual(before.teachingTimeGroups.filter((s: { timetableId: string }) => s.timetableId === 'preview-timetable-b'))
  await page.getByRole('button', { name: '切換課表', exact: true }).click()
  await expect(page.getByRole('menuitemradio', { name: /林老師/ })).toHaveCount(0)
  await expect(page.getByRole('menuitemradio', { name: /陳老師/ })).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape'); await page.reload()
  expect(await document(page)).toEqual(after)
  await expect(page.locator('.teaching-record-summary').filter({ hasText: '乙老師的獨立歷史紀錄' })).toBeVisible()
  await open(page)
  await confirmation(page).getByRole('button', { name: '確認刪除課表', exact: true }).click()
  await expect(info(page)).toBeHidden()
  expect((await document(page)).timetables).toEqual([])
  await expect(page.getByRole('button', { name: '編輯課表資訊', exact: true })).toHaveCount(0)
  await page.reload()
  expect((await document(page)).timetables).toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('aster-timetable-data-v11'))).toBe('formal-sentinel')
})

test('R6-1D stale confirmation is rejected after a real cross-tab receipt with no partial deletion', async ({ page }) => {
  await setup(page); await open(page)
  await page.evaluate(async () => {
    const a = '/aster-timetable/src/data/v11PreviewFixture.ts', b = '/aster-timetable/src/data/teachingHostV11.ts', c = '/aster-timetable/src/data/teacherSubjectsV9.ts'
    const { scopedV11PreviewStore } = await import(a), { createTeachingHostV11 } = await import(b), { updateTeacherTimetableV9 } = await import(c)
    const host = createTeachingHostV11(scopedV11PreviewStore(localStorage)), base = await host.read()
    await host.manage(base, (d: typeof base.data) => updateTeacherTimetableV9(d, base.data.activeProjectId, 'preview-timetable-a', { name: '其他分頁已修改', teacherName: '林老師' }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'toki-disposable-v11-preview:aster-timetable-data-v11' }))
  })
  const newer = await document(page)
  await confirmation(page).getByRole('button', { name: '確認刪除課表', exact: true }).click()
  await expect(confirmation(page).getByRole('alert')).toContainText('重新開啟視窗核對最新影響')
  expect(await document(page)).toEqual(newer)
  await expect(page.getByText('已刪除並儲存課表。', { exact: true })).toHaveCount(0)
})

test('R6-1D backup failure keeps the narrow Dialog and edit values without reporting deletion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await setup(page)
  await page.getByRole('button', { name: '編輯課表資訊', exact: true }).click()
  await info(page).getByLabel('課表名稱', { exact: true }).fill('保留輸入')
  await info(page).getByRole('button', { name: '刪除課表', exact: true }).click()
  const before = await document(page)
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) { if (key.includes('toki-v11-evidence:')) throw new Error('simulated-quota'); original.call(this, key, value) }
  })
  await confirmation(page).getByRole('button', { name: '確認刪除課表', exact: true }).click()
  await expect(confirmation(page).getByRole('alert')).toContainText('課表刪除尚未確認')
  const box = await confirmation(page).boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(390)
  await expect(confirmation(page).getByRole('button', { name: '取消', exact: true })).toBeVisible()
  expect(await document(page)).toEqual(before)
  await confirmation(page).getByRole('button', { name: '取消', exact: true }).click()
  await expect(info(page).getByLabel('課表名稱', { exact: true })).toHaveValue('保留輸入')
})

test('R6-1D unassigned historical references are reported and protected without partial deletion', async ({ page }) => {
  await setup(page, true); const before = await document(page)
  await open(page)
  await expect(confirmation(page).getByRole('alert')).toContainText('1 筆非本課表專屬')
  await expect(confirmation(page).getByRole('button', { name: '確認刪除課表', exact: true })).toBeDisabled()
  await confirmation(page).getByRole('button', { name: '取消', exact: true }).click()
  expect(await document(page)).toEqual(before)
})
