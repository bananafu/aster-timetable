import { expect, test } from './fixtures/formalV9'
import type { Page } from '@playwright/test'

const key = 'toki-disposable-v11-preview:aster-timetable-data-v11'
const read = (p: Page) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key)
async function open(page: Page) {
  await page.clock.setFixedTime(new Date('2026-03-04T12:00:00+08:00'))
  await page.goto('?runtime=v11-preview')
  await expect(page.getByRole('heading', { name: '七年一班・國文', exact: true })).toBeVisible()
}
async function settings(page: Page, section: string) {
  await page.getByRole('button', { name: '管理學校與學制', exact: true }).click()
  const m = page.getByRole('dialog', { name: '管理學校與學制', exact: true })
  await m.getByRole('button', { name: new RegExp(`^${section}`) }).click()
  return m
}
async function savePlan(page: Page) {
  await page.getByRole('dialog', { name: '學期課程計畫', exact: true }).getByRole('button', { name: '預覽儲存計畫', exact: true }).click()
  await page.getByRole('dialog', { name: '確認計畫操作', exact: true }).getByRole('button', { name: '確認執行', exact: true }).click()
}

test('R3 integration referenced school levels edit time independently and retain actual historical snapshots', async ({ formalPage: page }, info) => {
  test.setTimeout(60_000)
  await open(page)
  await page.evaluate(async () => {
    const { createTeachingHostV11 } = await import('/aster-timetable/src/data/teachingHostV11.ts')
    const { scopedV11PreviewStore } = await import('/aster-timetable/src/data/v11PreviewFixture.ts')
    const { teachingScopeV11, teachingCandidatesV11 } = await import('/aster-timetable/src/teachingUIV11.ts')
    const host = createTeachingHostV11(scopedV11PreviewStore(localStorage)), base = await host.read()
    // Verified disposable import creates two referenced levels under one school, without migrating real data.
    const fixture = { ...base.data, teachingUnits: base.data.teachingUnits.map((u, i) => i === 0
      ? { ...u, schoolLevel: 'junior-high', periods: u.periods.map((p) => {
        const end = Number(p.startTime.slice(0, 2)) * 60 + Number(p.startTime.slice(3)) + 45
        return { ...p, endTime: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}` }
      }) } : { ...u, schoolId: base.data.schools[0].id, schoolLevel: 'senior-high' }),
      subjects: base.data.subjects.map((s) => s.id === 'preview-subject-b' ? { ...s, applicableSchoolLevels: ['junior-high'] } : s) }
    const raw = JSON.stringify(fixture), preview = await host.prepareImport(base, raw)
    await host.importJson(base, raw, preview.identity)
    for (const classId of ['preview-class-a', 'preview-class-b']) {
      const b = await host.read(), scope = teachingScopeV11(b.data, b.data.activeProjectId!, 'preview-timetable-a', classId, 'preview-subject-a')!
      const lesson = teachingCandidatesV11(b.data, scope, '2026-03-03')[0].lesson
      await host.createSession(b, { scope, lesson, id: crypto.randomUUID(), groupId: crypto.randomUUID(), date: '2026-03-03',
        at: '2026-03-04T00:00:00.000Z', content: `historical ${classId}`, note: '', nextPlan: null, unitRefs: [] })
    }
  })
  await page.reload()
  const before = await read(page), units = before.teachingUnits
  expect(units.map((u: { schoolLevel: string }) => u.schoolLevel)).toEqual(['junior-high', 'senior-high'])
  expect(units[0].schoolId).toBe(units[1].schoolId)
  expect(units[0].periods[0].endTime).not.toBe(units[1].periods[0].endTime)
  for (const u of units) {
    expect(before.classes.some((c: { teachingUnitId: string }) => c.teachingUnitId === u.id)).toBe(true)
    expect(before.teachingUnitSubjects.some((c: { teachingUnitId: string }) => c.teachingUnitId === u.id)).toBe(true)
    expect(before.recurringLessons.some((c: { teachingUnitId: string }) => c.teachingUnitId === u.id)).toBe(true)
  }
  const m = await settings(page, '課堂時間表')
  for (let i = 0; i < 2; i++) {
    await m.getByLabel('目前學制', { exact: true }).selectOption(units[i].id)
    const row = m.locator('.period-editor').first()
    await row.locator('input').fill(i === 0 ? '國中早課' : '高中早課')
    await row.locator('select').first().selectOption(i === 0 ? '08:00' : '08:05')
    await row.locator('select').nth(1).selectOption(i === 0 ? '08:50' : '08:55')
    await m.getByRole('button', { name: '儲存課堂時間', exact: true }).click()
    await expect(m.getByRole('status')).toContainText('已更新學制設定')
    const current = await read(page)
    expect(current.teachingUnits[i].periods.map((p: { id: number }) => p.id)).toEqual(units[i].periods.map((p: { id: number }) => p.id))
    expect(current.teachingUnits[1 - i].periods[0].startTime).toBe(i === 0 ? units[1].periods[0].startTime : '08:00')
    expect(current.teachingTimeGroups).toEqual(before.teachingTimeGroups)
    expect(current.teachingSessions).toEqual(before.teachingSessions)
  }
  await expect(m).not.toContainText('TeachingUnit ID')
  await expect(m).not.toContainText(units[0].id)
  await m.locator('.period-editor').first().getByRole('button', { name: '移除', exact: true }).click()
  await m.getByRole('button', { name: '儲存課堂時間', exact: true }).click()
  await expect(m.getByRole('alert')).toContainText('引用')
  await page.screenshot({ path: info.outputPath('referenced-period-protection.png') })
  await m.getByRole('button', { name: '關閉對話框', exact: true }).click(); await page.reload()
  const after = await read(page)
  expect(after.teachingUnits.map((u: { periods: { startTime: string }[] }) => u.periods[0].startTime)).toEqual(['08:00', '08:05'])
  expect(after.teachingTimeGroups).toEqual(before.teachingTimeGroups)
  const table = await settings(page, '課堂時間表')
  await table.getByLabel('目前學制', { exact: true }).selectOption(units[0].id)
  await expect(table.locator('.period-editor').first().locator('select').first()).toHaveValue('08:00')
  await page.screenshot({ path: info.outputPath('referenced-two-levels.png') })
  await table.getByRole('button', { name: '關閉對話框', exact: true }).click()
  await page.getByRole('button', { name: '總覽', exact: true }).click()
  await expect(page.locator('.overview-day[aria-label^="2026-03-03"] .overview-course').filter({ hasText: '高一甲班' })).toContainText('08:05–08:55')
})

test('R3 integration school deletion backup failure leaves school and every owned level intact', async ({ formalPage: page }) => {
  await open(page)
  await page.evaluate(async () => {
    const { createTeachingHostV11 } = await import('/aster-timetable/src/data/teachingHostV11.ts')
    const { scopedV11PreviewStore } = await import('/aster-timetable/src/data/v11PreviewFixture.ts')
    const { createSchoolV9, createTeachingUnitV9 } = await import('/aster-timetable/src/data/managementV9.ts')
    const host = createTeachingHostV11(scopedV11PreviewStore(localStorage)), b = await host.read(), u = b.data.teachingUnits[0]
    await host.manage(b, (d) => createTeachingUnitV9(createSchoolV9(d, d.activeProjectId!, { name: '備份故障校', color: '#123456' }, 'backup-school'), d.activeProjectId!,
      { schoolId: 'backup-school', name: '國中部', schoolLevel: 'junior-high', startDate: u.startDate, endDate: u.endDate, periods: u.periods, weekCycle: u.weekCycle }, 'backup-unit'))
  })
  await page.reload()
  const before = await read(page), m = await settings(page, '學校與學制')
  await m.getByTestId('school-card-backup-school').getByRole('button', { name: '刪除', exact: true }).click()
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) { if (key.startsWith('toki-disposable-v11-preview:toki-v11-evidence:')) throw new Error('injected quota'); original.call(this, key, value) }
  })
  const confirmation = page.getByRole('dialog', { name: '確認刪除學校', exact: true })
  await confirmation.getByRole('button', { name: '確認刪除學校', exact: true }).click()
  await expect(confirmation.getByRole('alert')).toContainText('backup-failure')
  expect(await read(page)).toEqual(before)
  await confirmation.getByRole('button', { name: '取消', exact: true }).click()
  await expect(m.getByTestId('teaching-unit-backup-unit')).toBeVisible()
})

for (const count of [0, 1, 2]) test(`R3 integration deletes school with ${count} owned levels in one protected transaction`, async ({ formalPage: page }, info) => {
  test.setTimeout(60_000)
  await open(page)
  await page.evaluate(async (n) => {
    const { createTeachingHostV11 } = await import('/aster-timetable/src/data/teachingHostV11.ts')
    const { scopedV11PreviewStore } = await import('/aster-timetable/src/data/v11PreviewFixture.ts')
    const { createSchoolV9, createTeachingUnitV9 } = await import('/aster-timetable/src/data/managementV9.ts')
    const host = createTeachingHostV11(scopedV11PreviewStore(localStorage)), base = await host.read()
    await host.manage(base, (d) => {
      let next = createSchoolV9(d, d.activeProjectId!, { name: '整校刪除測試', color: '#123456' }, 'school-whole')
      for (let i = 0; i < n; i++) {
        const u = d.teachingUnits[0]
        next = createTeachingUnitV9(next, d.activeProjectId!, { schoolId: 'school-whole', name: i ? '高中部' : '國中部',
          schoolLevel: i ? 'senior-high' : 'junior-high', startDate: u.startDate, endDate: u.endDate, periods: u.periods, weekCycle: u.weekCycle }, `whole-unit-${i}`)
      }
      return next
    })
  }, count)
  await page.reload()
  const before = await read(page), m = await settings(page, '學校與學制')
  const card = m.getByTestId('school-card-school-whole')
  await card.getByRole('button', { name: '刪除', exact: true }).click()
  const confirmation = page.getByRole('dialog', { name: '確認刪除學校', exact: true })
  await expect(confirmation.locator('li')).toHaveCount(count)
  await confirmation.getByRole('button', { name: '取消', exact: true }).click()
  expect(await read(page)).toEqual(before)
  await card.getByRole('button', { name: '刪除', exact: true }).click()
  await page.screenshot({ path: info.outputPath('school-delete-impact.png') })
  await confirmation.getByRole('button', { name: '確認刪除學校', exact: true }).click()
  await expect(card).toHaveCount(0)
  await m.getByRole('button', { name: '關閉對話框', exact: true }).click(); await page.reload()
  expect(await read(page)).toEqual({ ...before, schools: before.schools.filter((s: { id: string }) => s.id !== 'school-whole'),
    teachingUnits: before.teachingUnits.filter((u: { schoolId: string }) => u.schoolId !== 'school-whole') })
  const backup = await page.evaluate(async () => {
    const { V11_ACTIVATION_KEY } = await import('/aster-timetable/src/data/storageV11.ts')
    const evidence = Object.keys(localStorage).filter((k) => k.startsWith('toki-disposable-v11-preview:toki-v11-evidence:'))
      .map((k) => JSON.parse(localStorage.getItem(k)!)).find((v) => v.operation === 'delete-school')
    return { ...evidence, committedRevision: JSON.parse(localStorage.getItem(`toki-disposable-v11-preview:${V11_ACTIVATION_KEY}`)!).revision }
  })
  expect(backup.previousRaw).toBe(JSON.stringify(before))
  expect(backup.committedRevision).toBe(JSON.parse(backup.previousMetadataRaw).revision + 1)
  const protectedSettings = await settings(page, '學校與學制')
  await protectedSettings.getByTestId(`school-card-${before.schools[0].id}`).getByRole('button', { name: '刪除', exact: true }).click()
  await expect(confirmation.getByRole('alert')).toContainText('引用')
  await expect(confirmation.getByRole('button', { name: '確認刪除學校', exact: true })).toBeDisabled()
})

test('R3 integration plan method A saves empty upper units then publishes their chapters by stable identity', async ({ formalPage: page }, info) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await open(page)
  const subjectIcon = page.getByRole('button', { name: /^管理科目，/ }).locator('svg')
  const progressIcon = page.getByRole('button', { name: '教學進度', exact: true }).locator('svg')
  await expect(subjectIcon).toHaveClass(/lucide-library-big/)
  await expect(progressIcon).toHaveClass(/lucide-list-checks/)
  await page.screenshot({ path: info.outputPath('icons-after.png') })
  await page.getByRole('button', { name: '學期課程計畫', exact: true }).click()
  let plan = page.getByRole('dialog', { name: '學期課程計畫', exact: true })
  await plan.getByRole('button', { name: '建立課程計畫', exact: true }).click()
  await plan.getByLabel('計畫名稱', { exact: true }).fill('測試計畫 1')
  await plan.getByRole('button', { name: '批次新增單元', exact: true }).click()
  await plan.getByLabel('批次單元名稱（每行一個）', { exact: true }).fill('上層單元甲\n上層單元乙')
  await plan.getByRole('button', { name: '加入單元', exact: true }).click()
  await savePlan(page)
  await expect(plan.getByRole('status')).toContainText('已儲存')
  const first = await read(page), outline = first.courseOutlines.at(-1), revision = first.outlineRevisions.find((r: { id: string }) => r.id === outline.currentRevisionId)
  expect(revision.chapters.map((c: { units: unknown[] }) => c.units.length)).toEqual([0, 0])
  await plan.locator('.teaching-outline-list').getByRole('button', { name: '測試計畫 1', exact: true }).click()
  await plan.getByRole('button', { name: '上層單元甲', exact: true }).click()
  await plan.getByLabel('單元預計授課節數', { exact: true }).fill('12')
  await plan.getByRole('button', { name: '批次新增章節', exact: true }).click()
  await plan.getByLabel('批次章節名稱（每行一個）', { exact: true }).fill('下層章節一\n下層章節二')
  await plan.getByRole('button', { name: '加入章節', exact: true }).click()
  await plan.getByRole('button', { name: '下層章節一', exact: true }).click()
  await plan.getByLabel('章節預計授課節數', { exact: true }).fill('4')
  await plan.getByRole('button', { name: '返回單元', exact: true }).click()
  await plan.getByRole('button', { name: '下層章節二', exact: true }).click()
  await plan.getByLabel('章節預計授課節數', { exact: true }).fill('6')
  await plan.getByRole('button', { name: '返回單元', exact: true }).click()
  await expect(plan).toContainText('預計授課節數合計 10 節')
  await page.screenshot({ path: info.outputPath('plan-method-a.png') })
  await savePlan(page); await expect(plan).toBeHidden()
  await page.getByRole('button', { name: '學期課程計畫', exact: true }).click()
  plan = page.getByRole('dialog', { name: '學期課程計畫', exact: true })
  await plan.locator('.teaching-outline-list').getByRole('button', { name: '測試計畫 1', exact: true }).click()
  await plan.getByLabel('高一甲班', { exact: true }).check()
  await plan.getByLabel('配置生效日期', { exact: true }).fill('2026-03-04')
  await plan.getByRole('button', { name: '預覽班級配置', exact: true }).click()
  await page.getByRole('dialog', { name: '確認計畫操作', exact: true }).getByRole('button', { name: '確認執行', exact: true }).click()
  await expect(plan).toBeHidden()
  await page.getByRole('button', { name: '依單元查閱', exact: true }).click()
  await page.getByLabel('可比較的大綱', { exact: true }).selectOption(outline.id)
  await page.getByLabel('單元或章節', { exact: true }).selectOption(`chapter:${revision.chapters[0].id}`)
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(2)
  expect((await read(page)).teachingSessions).toHaveLength(0)
  await page.screenshot({ path: info.outputPath('upper-unit-class-lookup.png') })
  await page.getByRole('button', { name: '依班級查閱', exact: true }).click()
  await page.getByRole('button', { name: '新增教學紀錄', exact: true }).click()
  const record = page.getByRole('dialog', { name: '新增教學紀錄', exact: true })
  await record.getByLabel('上層單元甲', { exact: true }).check()
  await record.getByLabel('上層單元甲／下層章節一', { exact: true }).check()
  await record.getByLabel('上層單元甲／下層章節二', { exact: true }).check()
  await page.screenshot({ path: info.outputPath('plan-record-selection.png') })
  await record.getByLabel('本堂教學內容', { exact: true }).fill('從課程計畫取得授課項目')
  await record.getByLabel('下次預計進度', { exact: true }).fill('接續閱讀')
  await record.getByText('教學備註', { exact: true }).click()
  await record.getByLabel('備註', { exact: true }).fill('計畫流程備註')
  await record.getByRole('button', { name: '預覽儲存', exact: true }).click()
  await page.getByRole('dialog', { name: '確認儲存教學紀錄', exact: true }).getByRole('button', { name: '確認儲存', exact: true }).click()
  await page.getByRole('button', { name: '略過', exact: true }).click()
  await record.getByRole('button', { name: '取消', exact: true }).click(); await page.reload()
  const after = await read(page), session = after.teachingSessions[0]
  expect(session.unitRefs).toHaveLength(2)
  expect(session).toMatchObject({ content: '從課程計畫取得授課項目', nextPlan: '接續閱讀', note: '計畫流程備註' })
  expect(after.outlineRevisions.find((r: { id: string }) => r.id === outline.currentRevisionId)).toEqual(revision)
  const latest = after.outlineRevisions.find((r: { id: string }) => r.id === after.courseOutlines.at(-1).currentRevisionId)
  expect(latest.chapters.map((c: { id: string }) => c.id)).toEqual(revision.chapters.map((c: { id: string }) => c.id))
})

test('R3 integration plan method B restores unassigned drafts and groups chapter IDs without duplication', async ({ formalPage: page }, info) => {
  test.setTimeout(60_000)
  await open(page)
  const before = await read(page)
  await page.getByRole('button', { name: '學期課程計畫', exact: true }).click()
  let plan = page.getByRole('dialog', { name: '學期課程計畫', exact: true })
  await plan.getByRole('button', { name: '建立課程計畫', exact: true }).click()
  await plan.getByLabel('計畫名稱', { exact: true }).fill('測試計畫 2')
  await plan.getByRole('button', { name: '整理尚未分配章節', exact: true }).click()
  await plan.getByLabel('待整理章節（每行一個）', { exact: true }).fill('待整理章節\n待整理章節\n另一章節')
  await plan.getByRole('button', { name: '加入待整理章節', exact: true }).click()
  await plan.getByRole('button', { name: '保留規劃草稿', exact: true }).click()
  await expect(plan.getByRole('status')).toContainText('安全保存')
  expect(await read(page)).toEqual(before)
  await page.reload(); await page.getByRole('button', { name: '學期課程計畫', exact: true }).click()
  plan = page.getByRole('dialog', { name: '學期課程計畫', exact: true })
  await plan.getByRole('button', { name: '恢復規劃草稿', exact: true }).click()
  await expect(plan.getByLabel('待整理章節', { exact: true })).toHaveCount(2)
  await plan.getByRole('button', { name: '全選章節', exact: true }).click()
  await plan.getByRole('button', { name: '取消選取章節', exact: true }).click()
  await expect(plan.getByLabel('待整理章節', { exact: true }).first()).not.toBeChecked()
  await plan.getByLabel('待整理章節', { exact: true }).first().check()
  await plan.getByLabel('歸入單元名稱', { exact: true }).fill('整理單元甲')
  await page.screenshot({ path: info.outputPath('unassigned-chapter-pool.png') })
  await plan.getByRole('button', { name: '建立單元並歸入所選章節', exact: true }).click()
  await expect(plan.getByLabel('待整理章節', { exact: true })).toHaveCount(1)
  await savePlan(page)
  await expect(plan.getByRole('status')).toContainText('已儲存')
  const first = await read(page), firstRevision = first.outlineRevisions.at(-1)
  expect(firstRevision.chapters).toHaveLength(1)
  expect(firstRevision.chapters[0].units).toHaveLength(1)
  await page.reload(); await page.getByRole('button', { name: '學期課程計畫', exact: true }).click()
  plan = page.getByRole('dialog', { name: '學期課程計畫', exact: true })
  await plan.getByRole('button', { name: '恢復規劃草稿', exact: true }).click()
  await plan.getByRole('button', { name: '全選章節', exact: true }).click()
  await plan.getByLabel('歸入單元名稱', { exact: true }).fill('整理單元乙')
  await plan.getByRole('button', { name: '建立單元並歸入所選章節', exact: true }).click()
  await expect(plan).toContainText('尚無未分配章節')
  await page.screenshot({ path: info.outputPath('plan-method-b.png') })
  await savePlan(page); await expect(plan).toBeHidden(); await page.reload()
  const after = await read(page), nodes = after.outlineRevisions.at(-1).chapters.flatMap((c: { units: { id: string }[] }) => c.units)
  expect(after.courseOutlines).toHaveLength(before.courseOutlines.length + 1)
  expect(nodes).toHaveLength(3)
  expect(new Set(nodes.map((u: { id: string }) => u.id)).size).toBe(3)
  expect(nodes[0].id).toBe(firstRevision.chapters[0].units[0].id)
})
