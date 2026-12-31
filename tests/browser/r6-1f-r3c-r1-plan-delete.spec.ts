import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Locator } from '@playwright/test'

const shots = 'test-results/r6-1f-r3c-r1/screenshots'
mkdirSync(shots, { recursive: true })
const planModal = (page: Page) => page.getByRole('dialog', { name: '學期課程計畫', exact: true })
const deleteDialog = (page: Page) => page.getByRole('dialog', { name: '刪除課程計畫？', exact: true })
const planData = (page: Page) => page.evaluate(() => localStorage.getItem('toki-r6-1f-r3ab:subject:aster-timetable-data-v13'))

async function openPlan(page: Page, name: string) {
  await page.clock.setFixedTime(new Date('2026-03-17T12:00:00+08:00'))
  await page.goto('?runtime=v13-subject-preview')
  await expect(page.getByRole('button', { name: '編輯課表資訊', exact: true })).toBeVisible()
  const workspace = page.getByRole('region', { name: '教學進度工作區' })
  const navigation = page.locator('.sidebar').getByRole('button', { name: '教學進度', exact: true })
  if (!(await workspace.isVisible())) await navigation.click()
  await expect(workspace).toBeVisible()
  await workspace.getByRole('button', { name: '學期課程計畫', exact: true }).click()
  await planModal(page).getByRole('button', { name, exact: true }).click()
  await expect(planModal(page).getByLabel('計畫名稱', { exact: true })).toHaveValue(name)
}

async function withinViewport(page: Page, locator: Locator) {
  const box = await locator.boundingBox(), viewport = page.viewportSize()!
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
}

for (const mode of ['light', 'dark'] as const) test(`R3C-R1 ${mode} plan footer and deletion confirmation`, async ({ page }) => {
  await page.setViewportSize({ width: mode === 'light' ? 1200 : 390, height: 844 })
  await openPlan(page, '保留計畫甲')
  await page.evaluate((theme) => { document.documentElement.dataset.theme = theme }, mode)
  const footer = planModal(page).locator('.teaching-outline-actions')
  const remove = footer.getByRole('button', { name: '刪除此計畫', exact: true })
  const save = footer.getByRole('button', { name: '儲存', exact: true })
  await expect(remove).toHaveClass(/danger-outline/)
  await expect(save).toHaveClass(/primary-button/)
  const a = await remove.boundingBox(), b = await save.boundingBox()
  expect(a!.x + a!.width).toBeLessThan(b!.x)
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(1)
  expect(a!.height).toBe(b!.height)
  await withinViewport(page, footer)
  await footer.screenshot({ path: `${shots}/plan-footer-${mode}.png` })

  const before = await planData(page)
  await remove.click()
  const dialog = deleteDialog(page)
  await expect(dialog.getByText('確定要刪除「保留計畫甲」嗎？')).toBeVisible()
  await expect(dialog.locator('dt')).toHaveText(['單元數量', '章節數量'])
  await expect(dialog.getByText(/刪除前將自動建立備份/)).toBeVisible()
  await expect(dialog).not.toContainText(/班級配置 0 筆|修復證據|binding|revision identity|授課時間引用/)
  await expect(dialog.getByRole('button', { name: '取消', exact: true })).toBeFocused()
  await withinViewport(page, dialog)
  await dialog.screenshot({ path: `${shots}/plan-delete-${mode}.png` })
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  expect(await planData(page)).toBe(before)
  await remove.click(); await dialog.press('Escape')
  await expect(dialog).toBeHidden()
  expect(await planData(page)).toBe(before)
  await remove.click()
  await dialog.getByRole('button', { name: '刪除計畫', exact: true }).click()
  await expect(dialog).toBeHidden()
  expect(JSON.parse((await planData(page))!).courseOutlines.some((outline: { name: string }) => outline.name === '保留計畫甲')).toBe(false)
})

test('R3C-R1 referenced plan stays protected', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPlan(page, '待修正計畫')
  const before = await planData(page)
  await planModal(page).getByRole('button', { name: '刪除此計畫', exact: true }).click()
  const dialog = deleteDialog(page)
  await expect(dialog.getByRole('status')).toContainText('班級配置（含歷史）')
  await expect(dialog.getByRole('button', { name: '刪除計畫', exact: true })).toBeDisabled()
  await withinViewport(page, dialog)
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  expect(await planData(page)).toBe(before)
})

test('R3C-R1 V13 previews remain isolated from formal account entry', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('aster-timetable-data-v13', 'formal-sentinel'))
  for (const mode of ['ready', 'subject', 'upgrade']) {
    await page.goto(`?runtime=v13-${mode}-preview`)
    await expect(page.getByRole('button', { name: '使用 Google 帳戶登入' })).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('aster-timetable-data-v13'))).toBe('formal-sentinel')
  }
  await page.goto('?runtime=formal&account-runtime=1')
  await expect(page.getByRole('button', { name: '使用 Google 帳戶登入' })).toBeDisabled()
  await expect(page.getByRole('status')).toContainText('尚未設定 Firebase')
  expect(await page.evaluate(() => localStorage.getItem('aster-timetable-data-v13'))).toBe('formal-sentinel')
})
