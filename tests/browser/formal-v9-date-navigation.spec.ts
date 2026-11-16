import { createFormalV9BrowserFixture, expect, initializeFormalV9ThroughProductionEntry,
  reloadFormalV9, test } from './fixtures/formalV9'
import type { Locator } from '@playwright/test'

const appearance = (column: Locator) => column.evaluate((element) => {
  const style = getComputedStyle(element)
  return { background: style.backgroundColor, shadow: style.boxShadow,
    width: element.getBoundingClientRect().width }
})

test('Formal V9 Today returns to the Taipei Sunday-first week in both views after navigation and reload',
  async ({ browser, baseURL }) => {
    const context = await browser.newContext({ timezoneId: 'Asia/Taipei' })
    await context.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//,
      (route) => route.abort('blockedbyclient'))
    const page = await context.newPage()
    try {
      await page.clock.setFixedTime(new Date('2026-11-14T16:30:00Z'))
      await page.goto(new URL('?runtime=formal', baseURL!).toString(), { waitUntil: 'domcontentloaded' })
      expect(await page.evaluate(() => localStorage.length)).toBe(0)
      await initializeFormalV9ThroughProductionEntry(page)
      await createFormalV9BrowserFixture(page, { anchorDate: '2026-11-16', anchorPattern: 'A' })
      await reloadFormalV9(page)
      expect(await page.evaluate(() => new Date().getDate())).toBe(15)
      const range = page.locator('.week-controls strong')
      await expect(range).toHaveText('2026年 11月15日－11月21日')
      await page.getByRole('button', { name: '上一週' }).click()
      await expect(range).toHaveText('2026年 11月8日－11月14日')
      await page.getByRole('button', { name: '今天' }).click()
      await expect(range).toHaveText('2026年 11月15日－11月21日')
      const calendarDays = page.locator('.overview-day')
      await expect(calendarDays).toHaveCount(7)
      await expect(calendarDays.first()).toHaveAttribute('aria-label', '2026-11-15 週日')
      await expect(calendarDays.last()).toHaveAttribute('aria-label', '2026-11-21 週六')
      await expect(calendarDays.first()).toHaveAttribute('aria-current', 'date')
      const lightCalendar = await appearance(calendarDays.first())
      expect(lightCalendar.background).not.toBe((await appearance(calendarDays.nth(1))).background)
      expect(lightCalendar.shadow).not.toBe('none')
      await page.getByRole('button', { name: '我的課表' }).click()
      await expect(page.locator('.multi-day-column[aria-current="date"]')).toHaveCount(0)
      await page.getByRole('button', { name: '七天' }).click()
      const scheduleDays = page.locator('.multi-day-column')
      await expect(scheduleDays).toHaveCount(7)
      await expect(scheduleDays.first()).toHaveAttribute('aria-label', '2026-11-15 課表')
      await expect(scheduleDays.last()).toHaveAttribute('aria-label', '2026-11-21 課表')
      await expect(scheduleDays.first()).toHaveAttribute('aria-current', 'date')
      const lightSchedule = await appearance(scheduleDays.first())
      expect(lightSchedule.background).not.toBe((await appearance(scheduleDays.nth(1))).background)
      expect(lightSchedule.shadow).not.toBe('none')
      expect(Math.abs(lightSchedule.width - (await appearance(scheduleDays.nth(1))).width)).toBeLessThan(1)
      await expect(scheduleDays.first().locator('header')).toContainText('週日')
      const originalScrollWidth = await page.locator('.multi-week-grid').evaluate((element) => element.scrollWidth)
      await page.evaluate(() => {
        const root = document.documentElement.style
        root.setProperty('--color-background', '#171a16')
        root.setProperty('--color-surface', '#22271f')
        root.setProperty('--color-surface-strong', '#2a3026')
        root.setProperty('--color-primary-soft', '#394330')
        root.setProperty('--color-primary', '#aebc80')
        root.setProperty('--color-text', '#eff1e8')
      })
      const darkSchedule = await appearance(scheduleDays.first())
      expect(darkSchedule.background).not.toBe(lightSchedule.background)
      expect(darkSchedule.background).not.toBe((await appearance(scheduleDays.nth(1))).background)
      expect(darkSchedule.shadow).not.toBe('none')
      expect(darkSchedule.width).toBe(lightSchedule.width)
      expect(await page.locator('.multi-week-grid').evaluate((element) => element.scrollWidth))
        .toBe(originalScrollWidth)
      await expect(page.locator('.week-pill strong')).toHaveText(['A 週'])
      await expect(page.getByRole('button', { name: /編輯 Browser Smoke 數學・Browser Smoke 101/ })).toHaveCount(1)
      await page.getByRole('button', { name: '下一週' }).click()
      await expect(range).toHaveText('2026年 11月22日－11月28日')
      await expect(page.locator('.multi-day-column[aria-current="date"]')).toHaveCount(0)
      await page.getByRole('button', { name: '今天' }).click()
      await expect(range).toHaveText('2026年 11月15日－11月21日')
      await page.getByRole('button', { name: '總覽' }).click()
      await expect(calendarDays.first()).toHaveAttribute('aria-label', '2026-11-15 週日')
      const darkCalendar = await appearance(calendarDays.first())
      expect(darkCalendar.background).not.toBe(lightCalendar.background)
      expect(darkCalendar.background).not.toBe((await appearance(calendarDays.nth(1))).background)
      expect(darkCalendar.shadow).not.toBe('none')
      await reloadFormalV9(page)
      await expect(range).toHaveText('2026年 11月15日－11月21日')
      await page.clock.setFixedTime(new Date('2026-11-21T16:30:00Z'))
      await page.getByRole('button', { name: '今天' }).click()
      await expect(range).toHaveText('2026年 11月22日－11月28日')
      await expect(calendarDays.first()).toHaveAttribute('aria-label', '2026-11-22 週日')
      await expect(calendarDays.first()).toHaveAttribute('aria-current', 'date')
    } finally {
      await context.close()
    }
  })

test('Formal V9 repaints the today column when a visible page crosses local midnight',
  async ({ browser, baseURL }) => {
    const context = await browser.newContext({ timezoneId: 'Asia/Taipei' })
    await context.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//,
      (route) => route.abort('blockedbyclient'))
    const page = await context.newPage()
    try {
      await page.clock.install({ time: new Date('2026-11-15T15:59:30Z') })
      await page.goto(new URL('?runtime=formal', baseURL!).toString(), { waitUntil: 'domcontentloaded' })
      expect(await page.evaluate(() => localStorage.length)).toBe(0)
      await initializeFormalV9ThroughProductionEntry(page)
      await createFormalV9BrowserFixture(page, { anchorDate: '2026-11-16', anchorPattern: 'A' })
      await reloadFormalV9(page)
      const markedDate = () => page.locator('.overview-day[aria-current="date"]')
      await expect(markedDate()).toHaveAttribute('aria-label', '2026-11-15 週日')
      await page.clock.runFor(35_000)
      await expect(markedDate()).toHaveAttribute('aria-label', '2026-11-16 週一')
      await page.getByRole('button', { name: '我的課表' }).click()
      await expect(page.locator('.multi-day-column[aria-current="date"]'))
        .toHaveAttribute('aria-label', '2026-11-16 課表')
    } finally {
      await context.close()
    }
  })
