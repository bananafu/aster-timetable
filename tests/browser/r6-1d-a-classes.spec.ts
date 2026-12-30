import { test, expect, type Page } from '@playwright/test'
const mainKey = 'toki-disposable-v12-preview:aster-timetable-data-v12'
const raw = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), mainKey)
async function setup(page: Page) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('r6-v12-seeded')) {
      localStorage.setItem('toki-disposable-v11-preview:aster-timetable-data-v11', 'existing-user-preview')
      localStorage.setItem('aster-timetable-data-v11', 'formal-sentinel'); sessionStorage.setItem('r6-v12-seeded', '1')
    }
  })
  await page.clock.setFixedTime(new Date('2026-03-10T12:00:00+08:00'))
  await page.goto('?runtime=v11-preview&account-preview=1&class-preview=1')
  await expect(page.getByRole('button', { name: '編輯課表資訊', exact: true })).toBeVisible()
  expect((await raw(page)).schemaVersion).toBe(12)
}
const manager = (page: Page) => page.getByRole('dialog', { name: '管理班級', exact: true })
const manage = (page: Page) => page.locator('.sidebar').getByRole('button', { name: /^管理班級，/ }).click()
const closeManager = (page: Page) => manager(page).getByRole('button', { name: '建立', exact: true }).click()
async function switchTeacher(page: Page, teacher: string) {
  await page.getByRole('button', { name: '切換課表', exact: true }).click()
  await page.getByRole('menuitemradio', { name: new RegExp(teacher) }).click()
}
async function addClass(page: Page, number: string) {
  await manager(page).getByRole('button', { name: '＋ 新增班級', exact: true }).click()
  await manager(page).getByLabel('新班級班號', { exact: true }).fill(number)
  await manager(page).getByRole('button', { name: '新增班級', exact: true }).click()
  await expect(manager(page).getByRole('button', { name: '編輯班級 1' + number.padStart(2, '0'), exact: true })).toBeVisible()
}
async function sentinels(page: Page) {
  expect(await page.evaluate(() => localStorage.getItem('aster-timetable-data-v11'))).toBe('formal-sentinel')
  expect(await page.evaluate(() => localStorage.getItem('toki-disposable-v11-preview:aster-timetable-data-v11'))).toBe('existing-user-preview')
}

test('R6-1D-A actual new Timetable starts with an empty Class list and preserves existing teacher IDs/data', async ({ page }) => {
  await setup(page); const before = await raw(page)
  await page.getByRole('button', { name: '新增', exact: true }).click()
  await page.getByRole('menuitem', { name: '新增空白課表', exact: true }).click()
  await page.getByLabel('課表名稱', { exact: true }).fill('獨立新教師課表')
  await page.getByLabel('授課教師姓名', { exact: true }).fill('新老師')
  await page.getByRole('button', { name: '建立並切換', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '建立空白課表', exact: true })).toBeHidden()
  await manage(page)
  await expect(manager(page)).toContainText('班級屬於目前教師課表')
  await expect(manager(page).getByRole('button', { name: /^編輯班級 / })).toHaveCount(0)
  const after = await raw(page)
  expect(after.classes).toEqual(before.classes); expect(after.subjects).toEqual(before.subjects)
  await closeManager(page); await switchTeacher(page, '林老師'); await manage(page)
  await expect(manager(page).getByRole('button', { name: '編輯班級 七年一班', exact: true })).toBeVisible()
  await sentinels(page)
})

test('R6-1D-A same-name A/B classes stay independent through edit, delete, teacher changes and reload', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept())
  await setup(page)
  await manage(page); await addClass(page, '11'); await closeManager(page)
  await switchTeacher(page, '陳老師'); await manage(page)
  await expect(manager(page).getByRole('button', { name: '編輯班級 111', exact: true })).toHaveCount(0)
  await addClass(page, '11'); await closeManager(page)
  const created = await raw(page), peer = created.classes.find((c: { timetableId: string; name: string }) => c.timetableId === 'preview-timetable-b' && c.name === '111')
  expect(created.classes.filter((c: { name: string }) => c.name === '111')).toHaveLength(2)
  await switchTeacher(page, '林老師'); await manage(page)
  await manager(page).getByRole('button', { name: '編輯班級 111', exact: true }).click()
  await manager(page).getByLabel('班級班號', { exact: true }).fill('12')
  await manager(page).getByRole('button', { name: '儲存班級', exact: true }).click()
  await expect.poll(async () => (await raw(page)).classes.some((c: { name: string }) => c.name === '112')).toBe(true)
  expect((await raw(page)).classes.find((c: { id: string }) => c.id === peer.id)).toEqual(peer)
  await manager(page).getByRole('button', { name: '刪除班級', exact: true }).click()
  await expect.poll(async () => (await raw(page)).classes.some((c: { name: string }) => c.name === '112')).toBe(false)
  await closeManager(page); await switchTeacher(page, '陳老師'); await manage(page)
  await expect(manager(page).getByRole('button', { name: '編輯班級 111', exact: true })).toBeVisible()
  await closeManager(page); await page.reload()
  await switchTeacher(page, '陳老師'); await manage(page)
  await expect(manager(page).getByRole('button', { name: '編輯班級 111', exact: true })).toBeVisible()
  expect((await raw(page)).classes.find((c: { id: string }) => c.id === peer.id)).toEqual(peer)
  await sentinels(page)
})

test('R6-1D-A fixed and OneOff editors offer only current teacher Class IDs and preserve the source history', async ({ page }) => {
  await setup(page)
  const before = await raw(page)
  await page.locator('.sidebar').getByRole('button', { name: '我的課表', exact: true }).click()
  for (const title of ['新增固定課程', '新增單日課程']) {
    await page.getByRole('button', { name: '新增課程', exact: true }).click()
    await page.getByRole('dialog', { name: '新增課程', exact: true }).getByRole('button', { name: new RegExp(title) }).click()
    const editor = page.getByRole('dialog', { name: title, exact: true })
    if (title === '新增固定課程') {
      await editor.getByLabel('課程學校', { exact: true }).selectOption(before.schools[0].id)
      await editor.getByLabel('課程學制', { exact: true }).selectOption(before.teachingUnits[0].id)
    } else {
      await editor.getByRole('combobox', { name: '學校', exact: true }).selectOption(before.schools[0].id)
      await editor.getByRole('combobox', { name: '學制', exact: true }).selectOption(before.teachingUnits[0].id)
    }
    const values = await editor.getByRole('combobox', { name: title === '新增固定課程' ? '課程班級' : '班級', exact: true }).locator('option').evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value).filter(Boolean))
    const expected = before.classes.filter((c: { timetableId: string; teachingUnitId: string }) => c.timetableId === 'preview-timetable-a' && c.teachingUnitId === before.teachingUnits[0].id).map((c: { id: string }) => c.id)
    expect(values).toEqual(expected)
    expect(values.some((id: string) => before.classes.find((c: { id: string }) => c.id === id).timetableId !== 'preview-timetable-a')).toBe(false)
    await editor.getByRole('button', { name: '關閉對話框', exact: true }).click()
  }
  const after = await raw(page)
  expect(after.teachingSessions).toEqual(before.teachingSessions); expect(after.outlineRevisions).toEqual(before.outlineRevisions)
  await sentinels(page)
})

test('R6-1D-A V12 deletion reports and removes only owned classes, retains the source, and handles the last teacher', async ({ page }) => {
  await setup(page)
  const before = await raw(page), own = before.classes.filter((c: { timetableId: string }) => c.timetableId === 'preview-timetable-a')
  const source = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('toki-v12-fixture-source:')).sort().map((k) => [k, localStorage.getItem(k)]))
  for (const teacher of ['preview-timetable-a', 'preview-timetable-b']) {
    await page.getByRole('button', { name: '編輯課表資訊', exact: true }).click()
    await page.getByRole('dialog', { name: '編輯課表資訊', exact: true }).getByRole('button', { name: '刪除課表', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '刪除課表', exact: true })
    const count = teacher === 'preview-timetable-a' ? own.length : before.classes.length - own.length
    await expect(dialog).toContainText(`班級：${count} 筆刪除`)
    await dialog.getByRole('button', { name: '確認刪除課表', exact: true }).click()
    await expect(dialog).toBeHidden()
    if (teacher === 'preview-timetable-a') await expect(page.getByText('已刪除並儲存課表。', { exact: true })).toBeVisible()
    else await expect(page.getByRole('button', { name: '編輯課表資訊', exact: true })).toHaveCount(0)
    const after = await raw(page)
    expect(after.classes).toEqual(teacher === 'preview-timetable-a' ? before.classes.filter((c: { timetableId: string }) => c.timetableId === 'preview-timetable-b') : [])
    expect(after.schools).toEqual(before.schools); expect(after.teachingUnits).toEqual(before.teachingUnits)
    await page.reload(); expect(await raw(page)).toEqual(after)
  }
  expect((await raw(page)).timetables).toEqual([])
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('toki-v12-fixture-source:')).sort().map((k) => [k, localStorage.getItem(k)]))).toEqual(source)
  await sentinels(page)
})
