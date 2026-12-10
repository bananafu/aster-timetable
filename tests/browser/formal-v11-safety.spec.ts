import { expect, initializeFormalV9ThroughProductionEntry, proveBrowserContextIsolation,
  test } from './fixtures/formalV9'

test('fixture-only V11 activation blocks production mount and detects the real old V10 writer',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await page.evaluate(async () => {
      const v10 = await import('/aster-timetable/src/data/storageV10.ts')
      const v11 = await import('/aster-timetable/src/data/storageV11.ts')
      await v10.activateV10FromV9(localStorage)
      const preview = await v11.preflightV11Migration(localStorage)
      await v11.activateV11FromV10(localStorage, preview)
    })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'Toki 資料安全檢查' })).toBeVisible()
    await expect(page.getByText('狀態：active。')).toBeVisible()
    await page.evaluate(async () => {
      const v10 = await import('/aster-timetable/src/data/storageV10.ts')
      const source = await v10.checkV10Evidence(localStorage)
      await v10.importAppDataV10(localStorage, source.document!, source.raw!, {
        raw: source.raw!, metadataRaw: source.metadataRaw!, revision: source.metadata!.revision })
    })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByText('狀態：source-changed。')).toBeVisible()
    const evidence = await page.evaluate(() => ({
      old: localStorage.getItem('aster-timetable-data-v10'),
      newer: localStorage.getItem('aster-timetable-data-v11'),
    }))
    expect(evidence.old).not.toBeNull()
    expect(evidence.newer).not.toBeNull()
  })
