import { APP_DATA_V9_KEY, createFormalV9BrowserFixture, expect, initializeFormalV9ThroughProductionEntry,
  proveBrowserContextIsolation, test } from './fixtures/formalV9'
import { seedFormalV10Teaching } from './fixtures/formalV10Teaching'

test('V10 teaching adapter mount is read-only and exact native receipt evidence survives reload',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await createFormalV9BrowserFixture(page, { anchorDate: '2026-10-19', anchorPattern: 'A' })
    const source = await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)
    await page.evaluate(async () => {
      const url = '/aster-timetable/src/data/storageV10.ts'
      await (await import(url)).activateV10FromV9(localStorage)
    })
    await seedFormalV10Teaching(page, '2026-10-19')
    const before = await page.evaluate(() => ({
      raw: localStorage.getItem('aster-timetable-data-v10'),
      metadata: localStorage.getItem('aster-timetable-data-v10-activation-v1'),
    }))
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
    const checked = await page.evaluate(async () => {
      const storageUrl = '/aster-timetable/src/data/storageV10.ts'
      const controllerUrl = '/aster-timetable/src/formalTeachingManagementV10.ts'
      const storage = await import(storageUrl)
      const { verifyTeachingReceiptV10 } = await import(controllerUrl)
      const loaded = await storage.checkV10Evidence(localStorage)
      const meta = loaded.metadata!
      const evidence = JSON.parse(localStorage.getItem(meta.evidenceKey)!)
      const receipt = { raw: loaded.raw!, digest: meta.documentDigest, revision: meta.revision,
        attemptId: meta.attemptId, evidenceKey: meta.evidenceKey, operation: evidence.operation }
      const expected = { previousRaw: JSON.stringify(JSON.parse(evidence.previousRaw)), nextRaw: loaded.raw!,
        revision: meta.revision - 1, operation: evidence.operation }
      return { raw: loaded.raw, metadata: loaded.metadataRaw,
        verified: await verifyTeachingReceiptV10(localStorage, receipt, expected),
        forged: await verifyTeachingReceiptV10(localStorage, { ...receipt, attemptId: crypto.randomUUID() }, expected),
        sessions: loaded.document!.teachingSessions, states: loaded.document!.unitProgressStates }
    })
    expect(checked.raw).toBe(before.raw)
    expect(checked.metadata).toBe(before.metadata)
    expect(checked.verified).toBe(true)
    expect(checked.forged).toBe(false)
    expect(checked.sessions).toHaveLength(1)
    expect(checked.states[0].status).toBe('in-progress')
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(source)
  })
