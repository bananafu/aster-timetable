import { test, expect, type Page } from '@playwright/test'
import { comparisonFixtureV11 } from '../../src/test/comparisonFixtureV11'
import type { AppDataV11 } from '../../src/types/v11'

async function setup(page: Page, longNames = false) {
  await page.clock.setFixedTime(new Date('2026-03-04T12:00:00+08:00'))
  await page.goto('?runtime=v11-preview')
  await expect(page.getByRole('heading', { name: '七年一班・國文', exact: true })).toBeVisible()
  const fixture = comparisonFixtureV11('current')
  if (longNames) {
    fixture.courseOutlines[0].name = '很長的共同課程計畫名稱'.repeat(8)
    fixture.outlineRevisions[0].chapters[0].name = '第五單元的完整長名稱'.repeat(8)
    fixture.outlineRevisions[0].chapters[0].units[0].name = '5-1 的完整長章節名稱'.repeat(8)
    fixture.subjects.find((subject) => subject.name === '地球科學')!.name = '地球科學'.repeat(16)
  }
  await page.evaluate(async (data) => {
    const portUrl = '/aster-timetable/src/data/v11PreviewFixture.ts', hostUrl = '/aster-timetable/src/data/teachingHostV11.ts'
    const { scopedV11PreviewStore } = await import(portUrl), { createTeachingHostV11 } = await import(hostUrl)
    const store = scopedV11PreviewStore(localStorage), host = createTeachingHostV11(store), base = await host.read()
    const raw = JSON.stringify(data), prepared = await host.prepareImport(base, raw)
    await host.importJson(base, raw, prepared.identity)
    window.dispatchEvent(new StorageEvent('storage', { key: 'toki-disposable-v11-preview:aster-timetable-data-v11' }))
  }, fixture)
  await expect(page.getByRole('heading', { name: '七年一班・' + fixture.subjects.find((subject) => subject.id === 'preview-subject-a')!.name, exact: true })).toBeVisible()
  return fixture
}
const workspace = (page: Page) => page.getByRole('region', { name: '教學進度工作區' })
const tree = (page: Page) => page.getByRole('tree', { name: '單元或章節' })
const raw = (page: Page) => page.evaluate(() => localStorage.getItem('toki-disposable-v11-preview:aster-timetable-data-v11')!)

test('R6-1C-R5 desktop four-field alignment, independent tree navigation and safe focus', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 })
  await setup(page)
  await workspace(page).getByRole('button', { name: '依單元查閱', exact: true }).click()
  const compare = workspace(page).getByRole('region', { name: '跨班比較內容' }), grid = compare.locator('.comparison-filter-grid')
  await expect(compare.getByRole('heading', { name: '跨班比較', exact: true })).toHaveCount(0)
  const geometry = await grid.evaluate((element) => [...element.children].map((field) => {
    const label = field.querySelector('label, span') ?? field
    const content = field.querySelector('select, .comparison-subject-value, .comparison-node-trigger')!
    return { labelTop: label.getBoundingClientRect().top, contentTop: content.getBoundingClientRect().top, height: content.getBoundingClientRect().height }
  }))
  expect(geometry).toHaveLength(4)
  expect(new Set(geometry.map((v) => v.contentTop)).size).toBe(1)
  expect(new Set(geometry.map((v) => v.labelTop)).size).toBe(1)
  expect(geometry.map((v) => v.height)).toEqual([40, 40, 40, 40])
  expect(await grid.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(4)
  const trigger = compare.getByRole('button', { name: '單元或章節', exact: true }), before = await raw(page)
  await trigger.click()
  await expect(tree(page).getByRole('treeitem', { name: '全部授課章節', exact: true })).toBeFocused()
  await expect(tree(page).getByRole('treeitem', { name: '5-1', exact: true })).toHaveCount(0)
  await tree(page).getByRole('button', { name: '展開／收合 第五單元', exact: true }).click()
  await tree(page).getByRole('button', { name: '展開／收合 第六單元', exact: true }).click()
  await expect(tree(page).getByRole('treeitem', { name: '5-1', exact: true })).toBeVisible()
  await expect(tree(page).getByRole('treeitem', { name: '6-1', exact: true })).toBeVisible()
  await tree(page).getByRole('treeitem', { name: '5-2', exact: true }).click()
  await expect(tree(page)).toHaveCount(0); await expect(trigger).toBeFocused(); await expect(trigger).toContainText('5-2')
  await trigger.press('ArrowDown')
  await expect(tree(page).getByRole('treeitem', { name: '5-2', exact: true })).toBeFocused()
  await tree(page).press('ArrowLeft')
  await expect(tree(page).getByRole('treeitem', { name: '第五單元', exact: true })).toBeFocused()
  await tree(page).press('Enter'); await expect(trigger).toContainText('第五單元')
  await trigger.click(); await tree(page).press('Escape'); await expect(trigger).toBeFocused()
  await trigger.click(); await tree(page).press('Tab')
  await expect(tree(page)).toHaveCount(0)
  await expect(compare.getByRole('button', { name: '七年一班', exact: true })).toBeFocused()
  await trigger.click(); await compare.getByLabel('查閱方向', { exact: true }).click()
  await expect(tree(page)).toHaveCount(0); await page.keyboard.press('Escape')
  expect(await raw(page)).toBe(before)
})

test('R6-1C-R5 delete in the actual plan Modal updates comparison immediately and preserves history on reload', async ({ page }) => {
  await setup(page)
  const initial = JSON.parse(await raw(page)) as AppDataV11
  await workspace(page).getByRole('button', { name: '依單元查閱', exact: true }).click()
  const trigger = workspace(page).getByRole('button', { name: '單元或章節', exact: true })
  await trigger.click(); await tree(page).getByRole('button', { name: '第五單元', exact: true }).click()
  await workspace(page).getByRole('button', { name: '依班級查閱', exact: true }).click()
  await workspace(page).getByRole('button', { name: '學期課程計畫', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '學期課程計畫', exact: true })
  await modal.getByRole('button', { name: '共同課程計畫', exact: true }).click()
  await modal.getByRole('button', { name: '編輯單元 第五單元', exact: true }).click()
  await modal.getByRole('button', { name: '移除單元', exact: true }).click()
  await modal.getByRole('button', { name: '儲存', exact: true }).click()
  await expect(modal).toBeHidden()
  await workspace(page).getByRole('button', { name: '依單元查閱', exact: true }).click()
  await expect(trigger).toContainText('全部授課章節'); await trigger.click()
  await expect(tree(page).getByRole('treeitem', { name: '第五單元', exact: true })).toHaveCount(0)
  await expect(tree(page).getByRole('treeitem', { name: '第六單元', exact: true })).toBeVisible()
  const saved = JSON.parse(await raw(page)) as AppDataV11
  expect(saved.outlineRevisions[0]).toEqual(initial.outlineRevisions[0])
  expect(saved.teachingSessions).toEqual(initial.teachingSessions)
  expect(saved.teachingTimeGroups).toEqual(initial.teachingTimeGroups)
  await page.reload()
  await workspace(page).getByRole('button', { name: '依單元查閱', exact: true }).click()
  await workspace(page).getByRole('button', { name: '單元或章節', exact: true }).click()
  await expect(tree(page).getByRole('treeitem', { name: '第五單元', exact: true })).toHaveCount(0)
})

test('R6-1C-R5 narrow long-name tree stays inside viewport and dark subject labels remain readable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark' })
  const fixture = await setup(page, true)
  // R6: explicit App dark mode, independent of the operating-system preference.
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
  await workspace(page).getByRole('button', { name: '依單元查閱', exact: true }).click()
  const trigger = workspace(page).getByRole('button', { name: '單元或章節', exact: true })
  await trigger.click()
  const bounds = await tree(page).boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(11)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(379)
  expect(bounds!.y).toBeGreaterThanOrEqual(11)
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(833)
  await tree(page).getByRole('button', { name: '展開／收合 ' + fixture.outlineRevisions[0].chapters[0].name, exact: true }).click()
  await expect(tree(page).getByRole('treeitem', { name: fixture.outlineRevisions[0].chapters[0].units[0].name, exact: true })).toBeVisible()
  expect(await tree(page).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await tree(page).press('Escape')
  const grid = workspace(page).locator('.comparison-filter-grid')
  expect(await grid.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  const badge = workspace(page).getByRole('group', { name: '科目', exact: true }).locator('.subject-color-badge')
  const contrast = await badge.evaluate((element) => {
    const style = getComputedStyle(element)
    const l = (color: string) => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).reduce((sum, v, i) => {
      const c = v / 255
      return sum + (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i]
    }, 0)
    return { ratio: (Math.max(l(style.color), l(style.backgroundColor)) + .05) / (Math.min(l(style.color), l(style.backgroundColor)) + .05), background: l(style.backgroundColor) }
  })
  expect(contrast.ratio).toBeGreaterThanOrEqual(4.5); expect(contrast.background).toBeLessThan(.1)
})
