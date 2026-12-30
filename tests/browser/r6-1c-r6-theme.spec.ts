import { test, expect, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { comparisonFixtureV11 } from '../../src/test/comparisonFixtureV11'

const evidence = 'test-results/r6-1c-r6'
async function setup(page: Page, mode: 'legacy' | 'current' = 'current') {
  await page.clock.setFixedTime(new Date('2026-03-04T12:00:00+08:00'))
  await page.goto('?runtime=v11-preview')
  await expect(page.getByRole('heading', { name: '七年一班・國文', exact: true })).toBeVisible()
  await page.evaluate(async (data) => {
    const a = '/aster-timetable/src/data/v11PreviewFixture.ts', b = '/aster-timetable/src/data/teachingHostV11.ts'
    const { scopedV11PreviewStore } = await import(a), { createTeachingHostV11 } = await import(b)
    const store = scopedV11PreviewStore(localStorage), host = createTeachingHostV11(store), base = await host.read()
    const raw = JSON.stringify(data), prepared = await host.prepareImport(base, raw)
    await host.importJson(base, raw, prepared.identity)
    window.dispatchEvent(new StorageEvent('storage', { key: 'toki-disposable-v11-preview:aster-timetable-data-v11' }))
  }, comparisonFixtureV11(mode))
  await expect(page.getByRole('heading', { name: '七年一班・地球科學', exact: true })).toBeVisible()
}
async function styles(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((element) => {
    const get = (style: CSSStyleDeclaration) => Object.fromEntries(['background-color', 'background-image', 'color', 'border-color', 'opacity', 'filter', 'mix-blend-mode', 'color-scheme', '--color-surface', '--color-surface-strong', '--color-text', '--color-accent'].map((key) => [key, style.getPropertyValue(key)]))
    const rules: { selector: string; style: string; media: string[] }[] = []
    const walk = (list: CSSRuleList, media: string[] = []) => {
      for (const rule of [...list]) {
        if (rule instanceof CSSMediaRule) { if (matchMedia(rule.conditionText).matches) walk(rule.cssRules, [...media, rule.conditionText]) }
        else if (rule instanceof CSSStyleRule) { try { if (element.matches(rule.selectorText)) rules.push({ selector: rule.selectorText, style: rule.style.cssText, media }) } catch { /* Unsupported selectors cannot match. */ } }
        else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules, media)
      }
    }
    for (const sheet of [...document.styleSheets]) { try { walk(sheet.cssRules) } catch { /* Cross-origin styles are not inspected. */ } }
    return { rootTheme: document.documentElement.getAttribute('data-theme'), rootClass: document.documentElement.className,
      systemDark: matchMedia('(prefers-color-scheme: dark)').matches, root: get(getComputedStyle(document.documentElement)),
      body: get(getComputedStyle(document.body)), element: get(getComputedStyle(element)), inline: element.getAttribute('style'),
      before: get(getComputedStyle(element, '::before')), after: get(getComputedStyle(element, '::after')), rules }
  })
}

test('R6-1C-R6 default light app stays light with a dark operating system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await setup(page)
  await page.getByRole('button', { name: '跨班比較', exact: true }).click()
  const report = await styles(page, '.comparison-node-trigger')
  mkdirSync(evidence, { recursive: true })
  writeFileSync(`${evidence}/${process.env.TOKI_R6_THEME_PHASE ?? 'current'}-computed.json`, JSON.stringify(report, null, 2))
  expect(report.rootTheme).toBeNull()
  expect(report.element['background-color']).toBe('rgb(252, 251, 247)')
  expect(report.element.color).toBe('rgb(101, 100, 93)')
  await readable(page, '.comparison-node-trigger')
})

const workspace = (page: Page) => page.getByRole('region', { name: '教學進度工作區' })
const navigate = (page: Page, name: string) => page.locator('.sidebar').getByRole('button', { name, exact: true }).click()
async function readData(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('toki-disposable-v11-preview:aster-timetable-data-v11')!))
}
async function readable(page: Page, selector: string, backgroundSelector?: string) {
  const ratio = await page.locator(selector).first().evaluate((element, backgroundSelector) => {
    const style = getComputedStyle(element), background = getComputedStyle(backgroundSelector ? element.closest(backgroundSelector)! : element)
    const l = (color: string) => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).reduce((sum, v, i) => {
      const c = v / 255
      return sum + (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i]
    }, 0)
    return (Math.max(l(style.color), l(background.backgroundColor)) + .05) / (Math.min(l(style.color), l(background.backgroundColor)) + .05)
  }, backgroundSelector)
  expect(ratio, selector).toBeGreaterThanOrEqual(4.5)
}
for (const appTheme of ['light', 'dark'] as const) for (const system of ['light', 'dark'] as const) {
  test(`R6-1C-R6 explicit App ${appTheme} overrides system ${system} consistently across cards and body portals`, async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 1000 })
    await page.emulateMedia({ colorScheme: system }); await setup(page)
    await page.evaluate((theme) => { document.documentElement.dataset.theme = theme }, appTheme)
    await workspace(page).getByRole('button', { name: '依單元查閱', exact: true }).click()
    const expected = appTheme === 'light' ? 'rgb(252, 251, 247)' : 'rgb(37, 40, 36)'
    await expect(workspace(page).locator('.comparison-node-trigger')).toHaveCSS('background-color', expected)
    await expect(workspace(page).getByLabel('查閱方向', { exact: true })).toHaveCSS('background-color', expected)
    await expect(workspace(page).getByLabel('可比較的大綱', { exact: true })).toHaveCSS('background-color', expected)
    await workspace(page).getByRole('button', { name: '單元或章節', exact: true }).click()
    const tree = page.getByRole('tree', { name: '單元或章節' })
    await expect(tree).toHaveCSS('background-color', expected)
    await expect(tree).toHaveCSS('color-scheme', appTheme)
    await tree.getByRole('button', { name: '展開／收合 第五單元', exact: true }).click()
    const child = tree.getByRole('treeitem', { name: '5-1', exact: true })
    await child.hover(); await child.focus()
    await expect(child).toHaveCSS('background-color', appTheme === 'light' ? 'rgb(238, 236, 216)' : 'rgb(64, 69, 44)')
    await expect(child).toHaveCSS('outline-style', 'solid')
    await expect(tree.locator('.comparison-tree-toggle').first()).toHaveCSS('color', appTheme === 'light' ? 'rgb(51, 51, 47)' : 'rgb(236, 236, 228)')
    await readable(page, '.comparison-node-popover [role=group] > [role=treeitem]:first-child')
    await readable(page, '.comparison-node-popover > [aria-selected=true]:first-child')
    await readable(page, '.comparison-subject-value .subject-color-badge')
    const report = { trigger: await styles(page, '.comparison-node-trigger'), popover: await styles(page, '.comparison-node-popover'),
      label: await styles(page, '.comparison-subject-value .subject-color-badge') }
    mkdirSync(evidence, { recursive: true })
    writeFileSync(`${evidence}/${appTheme}-app-${system}-system.json`, JSON.stringify(report, null, 2))
    if (appTheme !== system) await page.screenshot({ path: `${evidence}/${appTheme}-comparison.png`, fullPage: true })
    await tree.press('Escape')
    await navigate(page, '總覽')
    await expect(page.locator('.overview-course:not(.is-cancelled)').first()).toHaveCSS('background-color', appTheme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(32, 35, 31)')
    await readable(page, '.overview-course:not(.is-cancelled) .subject-color-badge')
    await navigate(page, '我的課表')
    await expect(page.locator('.multi-lesson-card.regular').first()).toHaveCSS('background-color', appTheme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(32, 35, 31)')
    await readable(page, '.multi-lesson-card.regular .multi-lesson-time strong', '.multi-lesson-card')
    await readable(page, '.multi-lesson-card.regular .multi-lesson-time span', '.multi-lesson-card')
    await readable(page, '.multi-lesson-card.regular .multi-lesson-body > span', '.multi-lesson-card')
    const card = await styles(page, '.multi-lesson-card.regular')
    expect(card.element.opacity).toBe('1'); expect(card.element.filter).toBe('none'); expect(card.element['background-image']).toBe('none')
    writeFileSync(`${evidence}/${appTheme}-app-${system}-system-card.json`, JSON.stringify(card, null, 2))
    if (appTheme !== system) await page.screenshot({ path: `${evidence}/${appTheme}-timetable.png`, fullPage: true })
  })
}
async function changeColor(page: Page, kind: 'subject' | 'school', color: string) {
  return page.evaluate(async ({ kind, color }) => {
    const a = '/aster-timetable/src/data/v11PreviewFixture.ts', b = '/aster-timetable/src/data/teachingHostV11.ts'
    const { scopedV11PreviewStore } = await import(a), { createTeachingHostV11 } = await import(b)
    const store = scopedV11PreviewStore(localStorage), host = createTeachingHostV11(store), snapshot = await host.read()
    const subjectsUrl = '/aster-timetable/src/data/teacherSubjectsV9.ts', schoolsUrl = '/aster-timetable/src/data/managementV9.ts'
    const { renameTeacherSubjectV9 } = await import(subjectsUrl), { updateSchoolV9 } = await import(schoolsUrl)
    const subject = snapshot.data.subjects.find((s: { id: string }) => s.id === 'preview-subject-a'), school = snapshot.data.schools[0]
    const receipt = await host.manage(snapshot, (data: unknown) => kind === 'subject'
      ? renameTeacherSubjectV9(data, subject.projectId, subject.timetableId, subject.id, { ...subject, color })
      : updateSchoolV9(data, school.projectId, school.id, { name: school.name, color }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'toki-disposable-v11-preview:aster-timetable-data-v11' }))
    return { raw: receipt.raw, revision: receipt.revision }
  }, { kind, color })
}
async function assertCurrentBadge(page: Page, selector: string, color: string) {
  const badge = page.locator(selector).filter({ hasText: '地球科學' }).first().locator('.subject-color-badge')
  await expect(badge).toBeVisible()
  await expect.poll(() => badge.evaluate(async (element, color) => {
    const url = '/aster-timetable/src/lib/subjectColors.ts', { subjectColorTokens } = await import(url), expected = subjectColorTokens(color)
    const style = (element as HTMLElement).style
    return style.getPropertyValue('--subject-label-text') === expected.foreground
      && style.getPropertyValue('--subject-label-background') === expected.background
      && style.getPropertyValue('--subject-label-dark-text') === expected.darkForeground
      && style.getPropertyValue('--subject-label-dark-background') === expected.darkBackground
      && style.length === 4
  }, color)).toBe(true)
}
test('R6-1C-R6 sequential Subject and School A/B/C/A receipts replace inline colors across views and survive reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' }); await setup(page, 'legacy')
  const original = await readData(page), subject = original.subjects.find((s: { id: string }) => s.id === 'preview-subject-a'), school = original.schools[0]
  for (const color of [subject.color, '#ED784A', '#7BA23F', subject.color]) {
    const receipt = await changeColor(page, 'subject', color)
    expect(JSON.parse(receipt.raw).subjects.find((s: { id: string }) => s.id === subject.id).color).toBe(color)
    await workspace(page).getByRole('button', { name: '跨班比較', exact: true }).click()
    await assertCurrentBadge(page, '.comparison-subject-value', color)
    await navigate(page, '總覽'); await assertCurrentBadge(page, '.overview-course', color)
    await navigate(page, '我的課表'); await assertCurrentBadge(page, '.multi-lesson-card', color)
    await navigate(page, '教學進度')
  }
  for (const color of [school.color, '#005CAF', '#FFB11B', school.color]) {
    await changeColor(page, 'school', color)
    await navigate(page, '總覽')
    await expect.poll(() => page.locator('.overview-course').filter({ hasText: '地球科學' }).first().evaluate((element) => (element as HTMLElement).style.getPropertyValue('--school-color'))).toBe(color)
    await navigate(page, '我的課表')
    await expect.poll(() => page.locator('.multi-lesson-card').filter({ hasText: '地球科學' }).first().evaluate((element) => (element as HTMLElement).style.getPropertyValue('--school-color'))).toBe(color)
    await page.getByRole('tab', { name: '各校課表', exact: true }).click()
    await expect.poll(() => page.locator('.multi-lesson-card').filter({ hasText: '地球科學' }).first().evaluate((element) => (element as HTMLElement).style.getPropertyValue('--school-color'))).toBe(color)
    await page.getByRole('tab', { name: '總課表', exact: true }).click()
    await navigate(page, '教學進度')
  }
  await page.reload()
  const final = await readData(page)
  expect(final.subjects).toEqual(original.subjects); expect(final.schools).toEqual(original.schools)
  expect(final.outlineRevisions).toEqual(original.outlineRevisions); expect(final.classOutlineAssignments).toEqual(original.classOutlineAssignments)
  expect(final.teachingSessions).toEqual(original.teachingSessions); expect(final.teachingTimeGroups).toEqual(original.teachingTimeGroups)
})

test('R6-1C-R6 unused-plan confirmation cancels safely then deletes through receipt and refreshes the Sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 }); await setup(page)
  await page.evaluate(async () => {
    const a = '/aster-timetable/src/data/v11PreviewFixture.ts', b = '/aster-timetable/src/data/teachingHostV11.ts'
    const { scopedV11PreviewStore } = await import(a), { createTeachingHostV11 } = await import(b)
    const host = createTeachingHostV11(scopedV11PreviewStore(localStorage)), snapshot = await host.read(), owner = snapshot.data.courseOutlines[0]
    await host.createOutline(snapshot, { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), projectId: owner.projectId,
      timetableId: owner.timetableId, subjectId: owner.subjectId, name: '可刪除的計畫', chapters: [], at: new Date().toISOString() })
    window.dispatchEvent(new StorageEvent('storage', { key: 'toki-disposable-v11-preview:aster-timetable-data-v11' }))
  })
  await workspace(page).getByRole('button', { name: '學期課程計畫', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '學期課程計畫', exact: true })
  await modal.getByRole('button', { name: '可刪除的計畫', exact: true }).click()
  const deleteBounds = await modal.getByRole('button', { name: '刪除此計畫', exact: true }).boundingBox()
  const saveBounds = await modal.getByRole('button', { name: '儲存', exact: true }).boundingBox()
  expect(deleteBounds!.x + deleteBounds!.width).toBeLessThan(saveBounds!.x)
  expect(Math.abs(deleteBounds!.y - saveBounds!.y)).toBeLessThan(1)
  await modal.getByLabel('計畫名稱', { exact: true }).fill('未儲存的內容')
  const before = await readData(page)
  const open = () => modal.getByRole('button', { name: '刪除此計畫', exact: true }).click()
  await open()
  const dialog = page.getByRole('dialog', { name: '刪除課程計畫？', exact: true })
  await expect(dialog.getByRole('button', { name: '取消', exact: true })).toBeFocused()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  expect(await readData(page)).toEqual(before)
  await expect(modal.getByLabel('計畫名稱', { exact: true })).toHaveValue('未儲存的內容')
  await open(); await dialog.press('Escape'); expect(await readData(page)).toEqual(before)
  await open()
  await expect(dialog.getByRole('button', { name: '刪除計畫', exact: true })).toHaveCSS('background-color', 'rgb(154, 79, 64)')
  await expect(dialog.getByRole('button', { name: '刪除計畫', exact: true })).toHaveCSS('color', 'rgb(255, 255, 255)')
  await page.screenshot({ path: `${evidence}/light-delete-confirmation.png`, fullPage: true })
  await dialog.getByRole('button', { name: '刪除計畫', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(modal.getByRole('button', { name: '可刪除的計畫', exact: true })).toHaveCount(0)
  await expect(modal.getByText('已刪除此課程計畫。', { exact: true })).toBeVisible()
  const after = await readData(page)
  expect(after.teachingSessions).toEqual(before.teachingSessions); expect(after.teachingTimeGroups).toEqual(before.teachingTimeGroups)
  expect(after.classOutlineAssignments).toEqual(before.classOutlineAssignments)
})
test('R6-1C-R6 assigned-plan confirmation explains real restrictions without an executable deletion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await setup(page)
  await workspace(page).getByRole('button', { name: '學期課程計畫', exact: true }).click()
  const modal = page.getByRole('dialog', { name: '學期課程計畫', exact: true })
  await modal.getByRole('button', { name: '共同課程計畫', exact: true }).click()
  await modal.getByRole('button', { name: '刪除此計畫', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '刪除課程計畫？', exact: true }), before = await readData(page)
  await expect(dialog.getByRole('status')).toContainText('引用保護')
  await expect(dialog.getByRole('button', { name: '刪除計畫', exact: true })).toBeDisabled()
  const box = await dialog.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(390)
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  expect(await readData(page)).toEqual(before)
})
