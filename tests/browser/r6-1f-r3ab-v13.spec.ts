import { test, expect, type Page } from '@playwright/test'
import { GEO, UNUSED } from '../../src/test/subjectPlansFixtureV12'
import type { AppDataV13 } from '../../src/types/v11'
test.setTimeout(60_000)
const workspace = (page: Page) => page.getByRole('region', { name: '教學進度工作區' })
const modal = (page: Page) => page.getByRole('dialog', { name: '學期課程計畫', exact: true })
const data = (page: Page, mode = 'subject') => page.evaluate((mode) => JSON.parse(localStorage.getItem(`toki-r6-1f-r3ab:${mode}:aster-timetable-data-v13`)!) as AppDataV13, mode)
async function setup(page: Page, mode = 'subject') {
 await page.clock.setFixedTime(new Date('2026-03-17T12:00:00+08:00'))
 await page.goto(`?runtime=v13-${mode}-preview`)
 if (mode === 'upgrade') return
 await expect(page.getByRole('button', { name: '編輯課表資訊', exact: true })).toBeVisible()
 await page.locator('.sidebar').getByRole('button', { name: '教學進度', exact: true }).click()
 await expect(workspace(page)).toBeVisible()
}
async function select(page: Page, subject: string, className: string) {
 await workspace(page).locator('.teaching-class-list section').filter({ has: page.getByRole('heading', { name: subject, exact: true }) }).getByRole('button', { name: new RegExp('^' + className) }).click()
 await expect(workspace(page).getByRole('heading', { name: className + '・' + subject, exact: true })).toBeVisible()
}
async function openPlan(page: Page) { await workspace(page).getByRole('button', { name: '學期課程計畫', exact: true }).click(); await expect(modal(page)).toBeVisible() }

test('V12 upgrade requires explicit confirmation, preserves source bytes and reloads V13', async ({ page }) => {
 await setup(page, 'upgrade')
 const upgrade = page.getByRole('dialog', { name: '升級至 V13 資料結構', exact: true })
 await expect(upgrade).toBeVisible()
 const source = await page.evaluate(() => localStorage.getItem('toki-r6-1f-r3ab:upgrade:aster-timetable-data-v12'))
 expect(await data(page, 'upgrade')).toBeNull()
 await upgrade.getByRole('button', { name: '取消', exact: true }).click()
 expect(await data(page, 'upgrade')).toBeNull()
 await expect(page.getByRole('button', { name: '編輯課表資訊', exact: true })).toBeVisible()
 await page.reload(); await expect(upgrade).toBeVisible()
 await upgrade.getByRole('button', { name: '檢查升級資料', exact: true }).click()
 await upgrade.getByRole('checkbox').check(); await upgrade.getByRole('button', { name: '確認升級並啟用', exact: true }).click()
 await expect(upgrade).toBeHidden(); expect((await data(page, 'upgrade')).schemaVersion).toBe(13)
 expect(await page.evaluate(() => localStorage.getItem('toki-r6-1f-r3ab:upgrade:aster-timetable-data-v12'))).toBe(source)
 await page.reload(); await expect(page.getByRole('button', { name: '編輯課表資訊', exact: true })).toBeVisible()
 await expect(upgrade).toBeHidden()
})

test('803 relink preserves history, repairs current Sidebar and keeps geography statistics independent', async ({ page }) => {
 await setup(page); const before = await data(page), plan = before.courseOutlines.find((o) => o.name === '待修正計畫')!
 await select(page, '地球科學', '803'); await openPlan(page)
 await modal(page).getByRole('button', { name: '待修正計畫', exact: true }).click()
 await modal(page).getByLabel('課程計畫科目', { exact: true }).selectOption(GEO)
 await modal(page).getByRole('button', { name: '儲存', exact: true }).click()
 const confirm = page.getByRole('dialog', { name: '確認變更科目', exact: true })
 await expect(confirm).toContainText('地球科學 → 地理'); await expect(confirm).toContainText('803')
 await confirm.getByRole('button', { name: '取消', exact: true }).click(); expect(await data(page)).toEqual(before)
 await modal(page).getByRole('button', { name: '儲存', exact: true }).click()
 await confirm.getByRole('button', { name: '確認變更科目', exact: true }).click(); await expect(modal(page)).toBeHidden()
 const after = await data(page)
 expect(after.teachingSessions).toEqual(before.teachingSessions); expect(after.teachingTimeGroups).toEqual(before.teachingTimeGroups)
 expect(after.outlineRevisions).toEqual(before.outlineRevisions)
 const updated = after.courseOutlines.find((o) => o.id === plan.id)!
 expect(updated.subjectId).toBe(plan.subjectId)
 expect(after.outlineSubjectBindings.find((b) => b.id === updated.currentSubjectBindingId)?.subjectId).toBe(GEO)
 await expect(workspace(page).locator('.teaching-class-list section').filter({ has: page.getByRole('heading', { name: '地球科學', exact: true }) }).getByRole('button', { name: /^803/ })).toHaveCount(0)
 await select(page, '地理', '803'); await expect(workspace(page).getByRole('region', { name: '最近教學紀錄' })).toContainText('只有地理的紀錄')
 await expect(workspace(page).getByRole('region', { name: '最近教學紀錄' })).not.toContainText('803 原始科目歷史紀錄')
 await workspace(page).getByRole('button', { name: '跨班比較', exact: true }).click()
 await expect(workspace(page).getByRole('group', { name: '科目', exact: true })).toContainText('地理')
 await workspace(page).getByRole('button', { name: '時間軸', exact: true }).click()
 await workspace(page).getByRole('combobox', { name: '科目篩選', exact: true }).selectOption(plan.subjectId)
 await expect(workspace(page)).toContainText('803 原始科目歷史紀錄')
 await page.reload(); await page.locator('.sidebar').getByRole('button', { name: '教學進度', exact: true }).click()
 expect((await data(page)).teachingSessions).toEqual(before.teachingSessions)
})

test('Subject archive keeps plans editable and supports their later explicit relink', async ({ page }) => {
 await setup(page); const before = await data(page)
 await page.locator('.sidebar').getByRole('button', { name: /^管理科目/ }).click()
 const manager = page.getByRole('dialog', { name: '管理科目', exact: true })
 await manager.getByRole('button', { name: '編輯科目 刪除測試科目', exact: true }).click()
 await manager.getByRole('button', { name: '刪除科目', exact: true }).click()
 const confirm = page.getByRole('dialog', { name: '刪除科目與課程計畫', exact: true })
 await expect(confirm.getByRole('radio', { name: '保留課程計畫', exact: true })).toBeChecked()
 await expect(confirm).toContainText('保留計畫甲'); await expect(confirm).toContainText('保留計畫乙')
 await confirm.press('Escape'); expect(await data(page)).toEqual(before)
 await manager.getByRole('button', { name: '刪除科目', exact: true }).click()
 await confirm.getByRole('button', { name: '確認刪除科目', exact: true }).click(); await expect(confirm).toBeHidden()
 const archived = await data(page); expect(archived.subjects.find((s) => s.id === UNUSED)?.archivedAt).toBeTruthy()
 expect(archived.outlineRevisions).toEqual(before.outlineRevisions); expect(archived.teachingSessions).toEqual(before.teachingSessions)
 await manager.getByRole('button', { name: '建立', exact: true }).click()
 await openPlan(page); await modal(page).getByRole('button', { name: '保留計畫甲', exact: true }).click()
 await expect(modal(page).getByLabel('課程計畫科目', { exact: true })).toHaveValue('')
 await modal(page).getByLabel('計畫名稱', { exact: true }).fill('封存後仍可編輯')
 await modal(page).getByRole('button', { name: '儲存', exact: true }).click(); await expect(modal(page)).toBeHidden()
 await openPlan(page); await modal(page).getByRole('button', { name: '封存後仍可編輯', exact: true }).click()
 await modal(page).getByLabel('課程計畫科目', { exact: true }).selectOption(GEO)
 await modal(page).getByRole('button', { name: '儲存', exact: true }).click(); await expect(modal(page)).toBeHidden()
 const after = await data(page), kept = after.courseOutlines.find((o) => o.name === '封存後仍可編輯')!
 expect(after.outlineSubjectBindings.find((b) => b.id === kept.currentSubjectBindingId)?.subjectId).toBe(GEO)
 expect(after.teachingSessions).toEqual(before.teachingSessions)
})

test('ready V13 namespace is separate and native export/import remains receipt protected', async ({ page }) => {
 await setup(page, 'ready'); expect((await data(page, 'ready')).schemaVersion).toBe(13)
 expect(await data(page)).toBeNull()
 const result = await page.evaluate(async () => {
  const a = '/aster-timetable/src/data/v13UpgradePreview.ts', b = '/aster-timetable/src/data/v13Store.ts', c = '/aster-timetable/src/data/teachingHostV11.ts'
  const { v13UpgradePreviewStore } = await import(a), { createV13Store } = await import(b), { createTeachingHostV11 } = await import(c)
  const host = createTeachingHostV11(createV13Store(v13UpgradePreviewStore(localStorage, 'ready'))), base = await host.read(), exported = await host.exportVerified()
  const p = await host.prepareImport(base, exported.raw), receipt = await host.importJson(base, exported.raw, p.identity)
  return { version: JSON.parse(receipt.raw).schemaVersion, operation: receipt.operation, same: receipt.raw === exported.raw }
 })
 expect(result).toEqual({ version: 13, operation: 'import-json', same: true })
})

test('another tab revision preserves unsaved plan input and rejects a stale save', async ({ page, context }) => {
 await setup(page); await openPlan(page)
 await modal(page).getByRole('button', { name: '保留計畫甲', exact: true }).click()
 await modal(page).getByLabel('計畫名稱', { exact: true }).fill('分頁 A 未儲存內容')
 const other = await context.newPage(); await other.goto('?runtime=v13-subject-preview')
 await expect(other.getByRole('button', { name: '編輯課表資訊', exact: true })).toBeVisible()
 await other.evaluate(async () => {
  const a = '/aster-timetable/src/data/v13UpgradePreview.ts', b = '/aster-timetable/src/data/v13Store.ts', c = '/aster-timetable/src/data/teachingHostV11.ts'
  const { v13UpgradePreviewStore } = await import(a), { createV13Store } = await import(b), { createTeachingHostV11 } = await import(c)
  const host = createTeachingHostV11(createV13Store(v13UpgradePreviewStore(localStorage, 'subject'))), base = await host.read(), plan = base.data.courseOutlines.find((o: { name: string }) => o.name === '保留計畫乙')
  await host.renameOutline(base, { outlineId: plan.id, name: '分頁 B 已儲存', expectedRaw: JSON.stringify(plan), confirmed: true })
 })
 await expect(modal(page).getByLabel('計畫名稱', { exact: true })).toHaveValue('分頁 A 未儲存內容')
 await modal(page).getByRole('button', { name: '儲存', exact: true }).click()
 await expect(modal(page).getByRole('alert')).toContainText('資料或課堂來源已在其他分頁變更')
 await expect(modal(page).getByLabel('計畫名稱', { exact: true })).toHaveValue('分頁 A 未儲存內容')
 expect((await data(page)).courseOutlines.some((o) => o.name === '分頁 A 未儲存內容')).toBe(false)
 await other.close()
})
