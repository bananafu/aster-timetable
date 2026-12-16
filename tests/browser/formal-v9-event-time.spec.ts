import { chromium, firefox, webkit } from '@playwright/test'
import { createFormalV9BrowserFixture, expect, initializeFormalV9ThroughProductionEntry,
  readFormalV9Evidence, reloadFormalV9, test } from './fixtures/formalV9'

for (const [engine, browserType] of [
  ['Chromium', chromium], ['Firefox', firefox], ['WebKit', webkit],
] as const) {
  test(`${engine} Event hour/minute choices preserve exact V9 times and legacy values`,
    async ({ baseURL }) => {
      const browser = await browserType.launch()
      const context = await browser.newContext()
      await context.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//,
        (route) => route.abort('blockedbyclient'))
      const page = await context.newPage()
      try {
        await page.goto(new URL('?runtime=formal', baseURL!).toString(), { waitUntil: 'domcontentloaded' })
        expect(await page.evaluate(() => localStorage.length)).toBe(0)
        await initializeFormalV9ThroughProductionEntry(page)
        await createFormalV9BrowserFixture(page)
        await reloadFormalV9(page)
        const trigger = page.getByRole('button', { name: '會議與活動' })
        const dialog = page.getByRole('dialog', { name: '會議與活動' })

        for (const [kind, label, startMinute, endMinute] of [
          ['meeting', '會議', '00', '05'], ['activity', '活動', '10', '55'],
        ] as const) {
          await trigger.click()
          await dialog.getByRole('button', { name: '新增', exact: true }).click()
          await dialog.getByLabel('類型').selectOption(kind)
          const startHour = dialog.getByLabel('開始小時')
          const startMinuteSelect = dialog.getByLabel('開始分鐘')
          const endHour = dialog.getByLabel('結束小時')
          const endMinuteSelect = dialog.getByLabel('結束分鐘')
          const hourChoices = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'))
          const minuteChoices = Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, '0'))
          expect(await startHour.locator('option').allTextContents()).toEqual(hourChoices)
          expect(await endHour.locator('option').allTextContents()).toEqual(hourChoices)
          expect(await startMinuteSelect.locator('option').allTextContents()).toEqual(minuteChoices)
          expect(await endMinuteSelect.locator('option').allTextContents()).toEqual(minuteChoices)
          await startMinuteSelect.selectOption('00')
          await startMinuteSelect.focus()
          await startMinuteSelect.press('5')
          await expect(startMinuteSelect).toHaveValue('50')
          await dialog.getByLabel('事件名稱').fill(`${label}跨引擎`)
          await startHour.selectOption('08')
          await startMinuteSelect.selectOption(startMinute)
          await endHour.selectOption('08')
          await endMinuteSelect.selectOption(endMinute)
          await dialog.getByRole('button', { name: '儲存' }).click()
          await expect(dialog.getByText(`${label}跨引擎`)).toBeVisible()
          const created = (await readFormalV9Evidence(page)).document?.events
            .find((item) => item.title === `${label}跨引擎`)
          expect(created).toMatchObject({ type: kind, startTime: `08:${startMinute}`, endTime: `08:${endMinute}` })
          await dialog.getByRole('button', { name: '關閉對話框' }).click()
          await reloadFormalV9(page)
          await trigger.click()
          await dialog.locator('.event-row').filter({ hasText: `${label}跨引擎` })
            .getByRole('button', { name: '編輯' }).click()
          await expect(dialog.getByLabel('開始分鐘')).toHaveValue(startMinute)
          await expect(dialog.getByLabel('結束分鐘')).toHaveValue(endMinute)
          await dialog.getByLabel('開始小時').selectOption('09')
          await dialog.getByLabel('結束小時').selectOption('10')
          await expect(dialog.getByLabel('開始分鐘')).toHaveValue(startMinute)
          await expect(dialog.getByLabel('結束分鐘')).toHaveValue(endMinute)
          await dialog.getByRole('button', { name: '儲存' }).click()
          await expect(dialog.getByText(`${label}跨引擎`)).toBeVisible()
          await dialog.getByRole('button', { name: '關閉對話框' }).click()
          await reloadFormalV9(page)
          const updated = (await readFormalV9Evidence(page)).document?.events.find((item) => item.id === created?.id)
          expect(updated).toMatchObject({ startTime: `09:${startMinute}`, endTime: `10:${endMinute}` })
        }

        await page.evaluate(async () => {
          const moduleUrl = (path: string) => `/aster-timetable/src/${path}`
          const [storage, events] = await Promise.all([
            import(moduleUrl('data/storageV9.ts')), import(moduleUrl('data/eventMutationsV9.ts')),
          ])
          const loaded = storage.loadAppDataV9(localStorage)
          if (!loaded.document || !loaded.rawDocument || !loaded.rawMetadata || !loaded.metadata) {
            throw new Error('No isolated V9 fixture')
          }
          const next = events.createEventV9(loaded.document,
            { projectId: 'browser-smoke-project', timetableId: 'browser-smoke-timetable' },
            { teachingUnitId: 'browser-smoke-unit', title: '舊分鐘', type: 'meeting',
              date: new Date().toISOString().slice(0, 10), startTime: '08:07', endTime: '09:13',
              color: '#A66D52', location: '', notes: '' }, 'legacy-time-event')
          await storage.persistAppDataV9(localStorage, loaded.document, next,
            { raw: loaded.rawDocument, metadataRaw: loaded.rawMetadata, revision: loaded.metadata.documentRevision })
        })
        await reloadFormalV9(page)
        await trigger.focus()
        await trigger.click()
        await dialog.locator('.event-row').filter({ hasText: '舊分鐘' }).getByRole('button', { name: '編輯' }).click()
        await expect(dialog.getByLabel('開始分鐘')).toHaveValue('07')
        await expect(dialog.getByLabel('結束分鐘')).toHaveValue('13')
        await expect(dialog.getByLabel('開始分鐘').locator('option[value="07"]')).toHaveText('07（原始值）')
        await expect(dialog.getByLabel('結束分鐘').locator('option[value="13"]')).toHaveText('13（原始值）')
        await dialog.getByLabel('事件名稱').fill('舊分鐘改名')
        await dialog.getByRole('button', { name: '儲存' }).click()
        await expect(dialog.getByText('舊分鐘改名')).toBeVisible()
        await dialog.getByRole('button', { name: '關閉對話框' }).click()
        await reloadFormalV9(page)
        expect((await readFormalV9Evidence(page)).document?.events.find((item) => item.id === 'legacy-time-event'))
          .toMatchObject({ title: '舊分鐘改名', startTime: '08:07', endTime: '09:13' })
        await trigger.focus()
        await trigger.press('Enter')
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(trigger).toBeFocused()
      } finally {
        await context.close()
        await browser.close()
      }
    })
}
