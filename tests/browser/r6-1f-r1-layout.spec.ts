import { mkdirSync } from 'node:fs'
import { test, expect, type Locator, type Page } from '@playwright/test'
import { timetableDeletionFixtureV11 } from '../../src/test/timetableDeletionFixtureV11'

const prefix = 'toki-r6-1e-fixture:ready:'
const shots = 'test-results/r6-1f-r1/screenshots'
const content = '上一堂教學紀錄內容，應完整呈現而不截斷。'.repeat(8)
const nextPlan = '下一堂預計進度與補充說明。'.repeat(7)
mkdirSync(shots, { recursive: true })
const info = (page: Page) => page.getByRole('dialog', { name: '編輯課表資訊', exact: true })
const deletion = (page: Page) => page.getByRole('dialog', { name: '刪除課表', exact: true })
const workspace = (page: Page) => page.getByRole('region', { name: '教學進度工作區' })
const canonical = (page: Page) => page.evaluate((p) => ({ raw: localStorage.getItem(p + 'aster-timetable-data-v12'), source: localStorage.getItem(p + 'aster-timetable-data-v11') }), prefix)
async function setup(page: Page, empty = false) {
  await page.clock.setFixedTime(new Date('2026-03-17T12:00:00+08:00'))
  await page.addInitScript(() => {
    localStorage.setItem('aster-timetable-data-v11', 'formal-untouched')
    localStorage.setItem('toki-disposable-r6-account:v1:dev:real-user:aster-timetable-data-v11', 'account-untouched')
  })
  await page.goto('?runtime=v12-ready-preview')
  await expect(page.getByRole('button', { name: '編輯課表資訊', exact: true })).toBeVisible()
  let fixture = timetableDeletionFixtureV11()
  fixture = empty ? { ...fixture, courseOutlines: [], outlineRevisions: [], classOutlineAssignments: [], unitProgressStates: [], teachingSessions: [], teachingTimeGroups: [] }
    : { ...fixture, teachingSessions: fixture.teachingSessions.map((s) => s.timetableId === 'preview-timetable-a' ? { ...s, content, nextPlan } : s) }
  await page.evaluate(async (data) => {
    const a = '/aster-timetable/src/data/v12UpgradePreview.ts', b = '/aster-timetable/src/data/v12Store.ts'
    const c = '/aster-timetable/src/data/teachingHostV11.ts', d = '/aster-timetable/src/data/classMigrationV12.ts'
    const { v12UpgradePreviewStore } = await import(a), { createV12Store } = await import(b)
    const { createTeachingHostV11 } = await import(c), { prepareClassMigrationV12 } = await import(d)
    const raw = JSON.stringify(data), plan = await prepareClassMigrationV12({ data, expected: { raw, metadataRaw: '', revision: 0 } }, { 'preview-class-empty': ['preview-timetable-a'] })
    const host = createTeachingHostV11(createV12Store(v12UpgradePreviewStore(localStorage, true))), base = await host.read()
    const prepared = await host.prepareImport(base, plan.candidateRaw)
    await host.importJson(base, plan.candidateRaw, prepared.identity)
    window.dispatchEvent(new StorageEvent('storage', { key: 'toki-r6-1e-fixture:ready:aster-timetable-data-v12' }))
  }, fixture)
  await expect.poll(async () => JSON.parse((await canonical(page)).raw!).schemaVersion).toBe(12)
  await expect(page.getByRole('button', { name: '編輯課表資訊', exact: true })).toBeVisible()
}
async function theme(page: Page, value: 'light' | 'dark', os: 'light' | 'dark' = value) {
  await page.emulateMedia({ colorScheme: os })
  await page.evaluate((value) => { document.documentElement.dataset.theme = value }, value)
}
async function inside(locator: Locator, page: Page) {
  const box = await locator.boundingBox(), viewport = page.viewportSize()!
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.y).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height)
}
async function contrast(locator: Locator) {
  const result = await locator.evaluate((el) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d')!
    const rgba = (color: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data] }
    const luminance = (a: number[]) => a.slice(0, 3).reduce((v, n, i) => { const s = n / 255; return v + (s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i] }, 0)
    const layers: number[][] = []; let node: Element | null = el
    while (node) { layers.push(rgba(getComputedStyle(node).backgroundColor)); node = node.parentElement }
    const background = layers.reverse().reduce((back, front) => front.slice(0, 3).map((n, i) => n * front[3] / 255 + back[i] * (1 - front[3] / 255)), [255, 255, 255])
    const a = luminance(rgba(getComputedStyle(el).color)), b = luminance(background)
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
  })
  expect(result).toBeGreaterThanOrEqual(4.5)
}
async function sentinels(page: Page) {
  expect(await page.evaluate(() => localStorage.getItem('aster-timetable-data-v11'))).toBe('formal-untouched')
  expect(await page.evaluate(() => localStorage.getItem('toki-disposable-r6-account:v1:dev:real-user:aster-timetable-data-v11'))).toBe('account-untouched')
}

for (const mode of ['light', 'dark'] as const) test(`R6-1F-R1 ${mode} desktop settings and deletion Dialog retain real counts, padding and safe cancellation`, async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1050 }); await setup(page); await theme(page, mode, mode === 'light' ? 'dark' : 'light')
  const before = await canonical(page)
  await page.getByRole('button', { name: '編輯課表資訊', exact: true }).click()
  const section = info(page).locator('.timetable-delete-section')
  await section.scrollIntoViewIfNeeded()
  const heading = await section.getByRole('heading', { name: '刪除課表', exact: true }).boundingBox()
  const button = await section.getByRole('button', { name: '刪除課表', exact: true }).boundingBox()
  expect(button!.x).toBeGreaterThan(heading!.x + heading!.width)
  await expect(section.getByRole('button')).toHaveClass(/danger-outline/)
  await info(page).screenshot({ path: `${shots}/01-timetable-settings-${mode}.png` })
  await section.getByRole('button', { name: '刪除課表', exact: true }).click()
  const dialog = deletion(page), body = dialog.locator('.timetable-delete-body')
  await expect(dialog.getByRole('button', { name: '取消', exact: true })).toBeFocused()
  await expect(body).toHaveCSS('padding-left', '24px'); await expect(body).toHaveCSS('padding-right', '24px')
  const columns = await dialog.locator('.timetable-delete-counts').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
  expect(columns).toBe(2)
  const rows = dialog.locator('.timetable-delete-counts > div')
  expect(await rows.count()).toBeGreaterThan(5)
  for (const row of await rows.all()) {
    const label = await row.locator('dt').boundingBox(), value = await row.locator('dd').boundingBox()
    expect(value!.x).toBeGreaterThan(label!.x); expect(Math.abs(value!.y - label!.y)).toBeLessThan(2)
  }
  await expect(dialog).toContainText('共用學校、學制與專案保留。')
  await expect(dialog).toContainText('將先建立完整保護備份；此操作無法直接復原。')
  await inside(dialog.getByRole('button', { name: '確認刪除課表', exact: true }), page)
  await inside(dialog.getByRole('button', { name: '取消', exact: true }), page)
  await contrast(dialog.locator('.timetable-delete-retained')); await contrast(dialog.locator('dt').first())
  await dialog.screenshot({ path: `${shots}/02-delete-dialog-${mode}.png` })
  await dialog.getByRole('button', { name: '取消', exact: true }).click(); expect(await canonical(page)).toEqual(before)
  await section.getByRole('button', { name: '刪除課表', exact: true }).click(); await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden(); expect(await canonical(page)).toEqual(before); await sentinels(page)
})

for (const mode of ['light', 'dark'] as const) test(`R6-1F-R1 ${mode} narrow long deletion body scrolls while both footer actions remain in the viewport`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 560 }); await setup(page); await theme(page, mode)
  const before = await canonical(page)
  await page.getByRole('button', { name: '編輯課表資訊', exact: true }).click()
  const section = info(page).locator('.timetable-delete-section')
  await section.scrollIntoViewIfNeeded(); await inside(section.getByRole('button', { name: '刪除課表', exact: true }), page)
  expect(await section.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1)
  await section.getByRole('button', { name: '刪除課表', exact: true }).click()
  const dialog = deletion(page), body = dialog.locator('.timetable-delete-body')
  expect(await dialog.locator('.timetable-delete-counts').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1)
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  await inside(dialog, page)
  for (const name of ['取消', '確認刪除課表']) await inside(dialog.getByRole('button', { name, exact: true }), page)
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await dialog.screenshot({ path: `${shots}/02-delete-dialog-narrow-${mode}.png` })
  await body.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await expect(dialog.getByText('將先建立完整保護備份；此操作無法直接復原。')).toBeInViewport()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  expect(await canonical(page)).toEqual(before); await sentinels(page)
})

for (const mode of ['light', 'dark'] as const) test(`R6-1F-R1 ${mode} full lesson information wraps, toggles and preserves the record/progress entries`, async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1100 }); await setup(page); await theme(page, mode)
  const before = await canonical(page)
  await page.locator('.sidebar').getByRole('button', { name: '我的課表', exact: true }).click()
  await page.getByRole('button', { name: '單日課表', exact: true }).click()
  await page.getByRole('button', { name: '3/16', exact: true }).click()
  await page.getByRole('button', { name: '編輯 國文・七年一班', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '編輯課程', exact: true }), details = editor.locator('.teaching-lesson-info')
  await expect(details).toHaveAttribute('open', '')
  await details.locator('summary').click(); await expect(details.locator('dl')).toBeHidden()
  await details.locator('summary').click(); await expect(details.locator('dl')).toBeVisible()
  expect(await details.locator('dt').allTextContents()).toEqual(['進行中章節', '上次教學紀錄', '下次預計進度'])
  await expect(details.locator('dd').nth(1)).toHaveText(content); await expect(details.locator('dd').nth(2)).toHaveText(nextPlan)
  for (const name of ['本堂教學紀錄', '查看班級教學進度']) await expect(details.getByRole('button', { name, exact: true })).toHaveClass(/secondary-button/)
  for (const row of await details.locator('dd').all()) {
    expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await contrast(row)
  }
  await details.scrollIntoViewIfNeeded(); await details.screenshot({ path: `${shots}/03-lesson-teaching-${mode}.png` })
  await details.getByRole('button', { name: '本堂教學紀錄', exact: true }).click()
  const record = page.getByRole('dialog', { name: '本堂教學紀錄', exact: true })
  await expect(record).toBeVisible(); await record.press('Escape'); await expect(record).toBeHidden(); await expect(editor).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  for (const row of await details.locator('dd').all()) expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await details.getByRole('button', { name: '查看班級教學進度', exact: true }).click()
  await expect(editor).toBeHidden(); await expect(workspace(page).getByRole('heading', { name: '七年一班・國文', exact: true })).toBeVisible()
  await expect(workspace(page).getByRole('heading', { name: '尚未建立課程大綱', exact: true })).toHaveCount(0)
  await expect(workspace(page).getByRole('region', { name: '最近教學紀錄' })).toContainText(content)
  await expect(workspace(page).getByLabel('下次預計進度')).toContainText(nextPlan)
  expect(await canonical(page)).toEqual(before); await sentinels(page)
})

for (const mode of ['light', 'dark'] as const) test(`R6-1F-R1 ${mode} class empty state preserves the existing summary, outline/record entries and narrow theme`, async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1050 }); await setup(page, true); await theme(page, mode, mode === 'light' ? 'dark' : 'light')
  await page.locator('.sidebar').getByRole('button', { name: '教學進度', exact: true }).click()
  const region = workspace(page), before = await canonical(page), summary = region.getByLabel('教學摘要')
  await expect(region.getByRole('heading', { name: '尚未建立課程大綱', exact: true })).toBeVisible()
  expect(await summary.locator('dd').allTextContents()).toEqual(['尚無', '0.00 節', '0 分鐘'])
  const cells = await summary.locator('dt').all(); const boxes = await Promise.all(cells.map((el) => el.boundingBox()))
  expect(Math.max(...boxes.map((b) => b!.y)) - Math.min(...boxes.map((b) => b!.y))).toBeLessThan(2)
  await expect(region.getByRole('region', { name: '最近教學紀錄' })).toContainText('尚無教學紀錄')
  await expect(region.getByLabel('下次預計進度')).toContainText('尚未填寫')
  await contrast(summary.locator('dt').first()); await contrast(region.locator('.teaching-empty-copy'))
  await region.screenshot({ path: `${shots}/04-progress-empty-${mode}.png` })
  await region.getByRole('button', { name: '選擇既有大綱或建立新大綱', exact: true }).click()
  const outline = page.getByRole('dialog', { name: '學期課程計畫', exact: true })
  await expect(outline).toBeVisible(); await outline.getByRole('button', { name: '關閉對話框', exact: true }).click()
  await region.getByRole('button', { name: '新增教學紀錄', exact: true }).click()
  const record = page.getByRole('dialog', { name: '新增教學紀錄', exact: true })
  await expect(record).toBeVisible(); await record.press('Escape'); await expect(record).toBeHidden(); await expect(region).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await region.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await region.screenshot({ path: `${shots}/04-progress-empty-narrow-${mode}.png` })
  expect(await canonical(page)).toEqual(before); await sentinels(page)
})
