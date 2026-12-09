import type { Page } from '@playwright/test'
import { APP_DATA_V9_KEY, createFormalV9BrowserFixture, expect,
  initializeFormalV9ThroughProductionEntry, proveBrowserContextIsolation, test } from './fixtures/formalV9'

const V10_KEY = 'aster-timetable-data-v10'
const V10_META_KEY = 'aster-timetable-data-v10-activation-v1'

async function prepareInterruptedV10(page: Page) {
  await initializeFormalV9ThroughProductionEntry(page)
  await createFormalV9BrowserFixture(page)
  const before = await page.evaluate(async () => {
    const storage = await import('/aster-timetable/src/data/storageV10.ts')
    const management = await import('/aster-timetable/src/data/managementV9.ts')
    const projection = await import('/aster-timetable/src/data/v10Projection.ts')
    await storage.activateV10FromV9(localStorage)
    const current = await storage.checkV10Evidence(localStorage)
    if (!current.document || !current.raw || !current.metadataRaw || !current.metadata) throw new Error('no-v10')
    const next = projection.mergeV9ResultIntoV10(current.document, management.createEmptyProjectV9(
      projection.projectV10ToV9(current.document), { name: 'V10 復原候選專案' }, 'browser-recovery-project'))
    const originalSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'aster-timetable-data-v10') throw new Error('browser-interruption')
      return originalSetItem.call(this, key, value)
    }
    try {
      await storage.persistAppDataV10(localStorage, current.document, next, {
        raw: current.raw!, metadataRaw: current.metadataRaw!, revision: current.metadata!.revision,
      })
      throw new Error('interruption-was-not-applied')
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('write-failure')) throw error
    } finally { Storage.prototype.setItem = originalSetItem }
    return { v9Raw: localStorage.getItem('aster-timetable-data-v9'),
      v10Raw: localStorage.getItem('aster-timetable-data-v10'),
      revision: current.metadata.revision }
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: '資料需要檢查' })).toBeVisible()
  return before
}

test('V10 Formal Recovery confirms an exact transaction, remounts Runtime and survives reload',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    const before = await prepareInterruptedV10(page)
    await expect(page.getByText(/阻擋原因：交易停在寫入候選資料之前/)).toBeVisible()
    await expect(page.getByText(/受影響資料鍵：.*projects/)).toBeVisible()
    await expect(page.getByText(/候選版本 revision：1/)).toBeVisible()
    await page.getByRole('button', { name: '完成 V10 交易' }).click()
    const dialog = page.getByRole('dialog', { name: '確認 V10 資料恢復' })
    await expect(dialog.getByRole('button', { name: '確認完成 V10 交易' })).toBeDisabled()
    await expect(dialog).toContainText('原始交易證據會保留')
    await dialog.getByRole('checkbox', { name: '我已檢視影響範圍並確認執行' }).check()
    await dialog.getByRole('button', { name: '確認完成 V10 交易' }).click()
    await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
    const after = await page.evaluate(async () => {
      const storage = await import('/aster-timetable/src/data/storageV10.ts')
      const runtime = await import('/aster-timetable/src/formalRuntime.ts')
      const checked = await storage.checkV10Evidence(localStorage)
      const meta = JSON.parse(localStorage.getItem('aster-timetable-data-v10-activation-v1')!)
      return { status: checked.status, runtime: (await runtime.inspectFormalRuntime(localStorage)).runtime,
        revision: checked.metadata?.revision, projects: checked.document?.projects,
        evidence: localStorage.getItem(meta.evidenceKey),
        v9Raw: localStorage.getItem('aster-timetable-data-v9') }
    })
    expect(after).toMatchObject({ status: 'active', runtime: 'v10', revision: before.revision + 1,
      v9Raw: before.v9Raw })
    expect(after.projects.some((item: { name: string }) => item.name === 'V10 復原候選專案')).toBe(true)
    expect(after.evidence).toBeTruthy()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(before.v9Raw)
  })

test('V10 Formal Recovery rejects a stale plan and keeps evidence export available',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    const before = await prepareInterruptedV10(page)
    await page.getByRole('button', { name: '完成 V10 交易' }).click()
    const dialog = page.getByRole('dialog', { name: '確認 V10 資料恢復' })
    await dialog.getByRole('checkbox', { name: '我已檢視影響範圍並確認執行' }).check()
    await page.evaluate((key) => localStorage.setItem(key, `${localStorage.getItem(key)} `), APP_DATA_V9_KEY)
    await dialog.getByRole('button', { name: '確認完成 V10 交易' }).click()
    await expect(page.getByText(/舊的恢復確認未執行/)).toBeVisible()
    await expect(page.getByText(/V9 遷移來源已變更/)).toBeVisible()
    await expect(page.getByRole('button', { name: '完成 V10 交易' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '匯出原始證據' })).toBeVisible()
    const latest = await page.evaluate(async () => ({
      raw: localStorage.getItem('aster-timetable-data-v10'),
      revision: JSON.parse(localStorage.getItem('aster-timetable-data-v10-activation-v1')!).revision,
      runtime: (await (await import('/aster-timetable/src/formalRuntime.ts'))
        .inspectFormalRuntime(localStorage)).runtime,
    }))
    expect(latest).toMatchObject({ raw: before.v10Raw, revision: before.revision + 1,
      runtime: 'blocked-v10' })
  })

test('V10 Formal Recovery remains blocked after a second interrupted write',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    const before = await prepareInterruptedV10(page)
    await page.getByRole('button', { name: '完成 V10 交易' }).click()
    const dialog = page.getByRole('dialog', { name: '確認 V10 資料恢復' })
    await dialog.getByRole('checkbox', { name: '我已檢視影響範圍並確認執行' }).check()
    await page.evaluate(() => {
      const original = Storage.prototype.setItem
      ;(window as unknown as { restoreV10RecoveryWrite: () => void }).restoreV10RecoveryWrite = () => {
        Storage.prototype.setItem = original
      }
      Storage.prototype.setItem = function (key, value) {
        if (key === 'aster-timetable-data-v10') throw new Error('second-interruption')
        return original.call(this, key, value)
      }
    })
    await dialog.getByRole('button', { name: '確認完成 V10 交易' }).click()
    await expect(page.getByText(/恢復未獲完整驗證/)).toBeVisible()
    await page.evaluate(() => (window as unknown as { restoreV10RecoveryWrite: () => void })
      .restoreV10RecoveryWrite())
    await expect(page.getByRole('heading', { name: '資料需要檢查' })).toBeVisible()
    await expect(page.getByRole('button', { name: '匯出原始證據' })).toBeVisible()
    expect(await page.evaluate((key) => localStorage.getItem(key), V10_KEY)).toBe(before.v10Raw)
    expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).revision, V10_META_KEY))
      .toBe(before.revision + 1)
  })
