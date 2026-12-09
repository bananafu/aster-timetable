import { APP_DATA_V9_KEY, FORMAL_V9_FIXTURE_IDS, createFormalV9BrowserFixture,
  dateKeyAtStartOfBrowserWeek, expect,
  initializeFormalV9ThroughProductionEntry, openOneOffDraft, proveBrowserContextIsolation,
  seedFormalV9SwapPartner,
  test } from './fixtures/formalV9'
import { readFile } from 'node:fs/promises'

test('V10 Formal Activity writes real V10 bytes, reloads and blocks changed V9 source',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await createFormalV9BrowserFixture(page)
    const receipt = await page.evaluate(async () => {
      const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
      const storage = await import(moduleUrl)
      return storage.activateV10FromV9(localStorage)
    })
    expect(receipt.revision).toBe(0)
    const sourceRaw = await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: '總覽' })).toBeVisible()
    await page.getByRole('button', { name: '會議與活動' }).click()
    const dialog = page.getByRole('dialog', { name: '會議與活動' })
    await dialog.getByRole('button', { name: '新增活動' }).click()
    await dialog.getByLabel('事件名稱').fill('V10 跨日活動')
    await dialog.getByLabel('起日').fill(dateKeyAtStartOfBrowserWeek(1))
    await dialog.getByLabel('迄日').fill(dateKeyAtStartOfBrowserWeek(2))
    await dialog.getByLabel('全天活動').check()
    await dialog.getByRole('button', { name: '儲存' }).click()
    await expect(dialog.getByText('V10 跨日活動')).toBeVisible()
    const written = await page.evaluate(() => ({
      v9: localStorage.getItem('aster-timetable-data-v9'),
      v10: JSON.parse(localStorage.getItem('aster-timetable-data-v10')!) as {
        schemaVersion: number; events: Array<{ title: string; allDay?: boolean; startTime?: string }> },
    }))
    expect(written.v9).toBe(sourceRaw)
    expect(written.v10.schemaVersion).toBe(10)
    expect(written.v10.events.find((item) => item.title === 'V10 跨日活動')).toMatchObject({ allDay: true })
    expect(written.v10.events.find((item) => item.title === 'V10 跨日活動')).not.toHaveProperty('startTime')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '會議與活動' }).click()
    await expect(page.getByRole('dialog', { name: '會議與活動' }).getByText('V10 跨日活動')).toBeVisible()
    await dialog.locator('.event-row').filter({ hasText: 'V10 跨日活動' })
      .getByRole('button', { name: '編輯' }).click()
    await dialog.getByLabel('事件名稱').fill('V10 活動修改')
    await dialog.getByRole('button', { name: '儲存' }).click()
    await expect(dialog.getByText('V10 活動修改')).toBeVisible()
    await dialog.locator('.event-row').filter({ hasText: 'V10 活動修改' })
      .getByRole('button', { name: '編輯' }).click()
    await dialog.getByRole('button', { name: '刪除事件' }).click()
    await dialog.getByRole('button', { name: '確認刪除事件' }).click()
    await expect(dialog.getByText('V10 活動修改')).toHaveCount(0)
    expect(await page.evaluate(() => {
      const meta = JSON.parse(localStorage.getItem('aster-timetable-data-v10-activation-v1')!)
      return JSON.parse(localStorage.getItem(meta.evidenceKey)!).operation
    })).toBe('delete-event')
    await dialog.getByRole('button', { name: '新增會議' }).click()
    await dialog.getByLabel('事件名稱').fill('V10 會議')
    await dialog.getByLabel('日期').fill(dateKeyAtStartOfBrowserWeek(1))
    await dialog.getByRole('button', { name: '儲存' }).click()
    await expect(dialog.getByText('V10 會議')).toBeVisible()
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(sourceRaw)
    await page.evaluate((key) => localStorage.setItem(key, `${localStorage.getItem(key)} `), APP_DATA_V9_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: '資料需要檢查' })).toBeVisible()
    await expect(page.getByRole('button', { name: '匯出原始證據' })).toBeVisible()
  })

test('V10 Formal Class and Project writes preserve the V9 source and survive reload',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await createFormalV9BrowserFixture(page)
    await page.evaluate(async () => {
      const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
      await (await import(moduleUrl)).activateV10FromV9(localStorage)
    })
    const sourceRaw = await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '新增課程' }).click()
    await page.getByRole('dialog', { name: '新增課程' }).getByRole('button', { name: /管理班級/ }).click()
    const classes = page.getByRole('dialog', { name: '管理班級' })
    await classes.getByRole('button', { name: '＋ 新增班級' }).click()
    await classes.getByRole('form', { name: '新增班級表單' }).getByLabel('新班級班號').fill('2')
    await classes.getByRole('button', { name: '新增班級', exact: true }).click()
    await expect(classes.getByText('已儲存：已新增班級。')).toBeVisible()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      .classes.some((item: { name: string }) => item.name === '102'))).toBe(true)
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(sourceRaw)
    await classes.getByRole('button', { name: '關閉對話框' }).click()
    await page.getByRole('dialog', { name: '新增課程' }).getByRole('button', { name: '關閉對話框' }).click()
    await page.getByRole('button', { name: '新增', exact: true }).click()
    await page.getByRole('menuitem', { name: '新增專案' }).click()
    const project = page.getByRole('dialog', { name: '專案設定' })
    await project.getByLabel('專案名稱').fill('V10 新專案')
    await project.getByRole('button', { name: '建立並切換' }).click()
    await expect(project.getByText('學期設定')).toBeVisible()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      .projects.some((item: { name: string }) => item.name === 'V10 新專案'))).toBe(true)
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(sourceRaw)
    await project.getByRole('button', { name: '關閉對話框' }).click()
    await page.getByRole('button', { name: '專案設定' }).click()
    const historyDialog = page.getByRole('dialog', { name: '專案設定' })
    await historyDialog.getByRole('button', { name: /歷史與專案管理/ }).click()
    page.once('dialog', (confirmation) => { void confirmation.accept() })
    await historyDialog.locator('.project-history-row').filter({ hasText: 'V10 新專案' })
      .getByRole('button', { name: '刪除' }).click()
    await expect(historyDialog.locator('.project-history-row').filter({ hasText: 'V10 新專案' })).toHaveCount(0)
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      .projects.some((item: { name: string }) => item.name === 'V10 新專案'))).toBe(false)
    const deletionEvidence = await page.evaluate(() => {
      const activation = JSON.parse(localStorage.getItem('aster-timetable-data-v10-activation-v1')!)
      return JSON.parse(localStorage.getItem(activation.evidenceKey)!) as {
        operation: string; previousRaw: string }
    })
    expect(deletionEvidence.operation).toBe('delete-project')
    expect(JSON.parse(deletionEvidence.previousRaw).projects.some((item: { name: string }) =>
      item.name === 'V10 新專案')).toBe(true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      .classes.some((item: { name: string }) => item.name === '102'))).toBe(true)
  })

test('V10 progress collections survive an existing Formal Activity operation',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await createFormalV9BrowserFixture(page)
    await page.evaluate(async (ids) => {
      const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
      const storage = await import(moduleUrl)
      await storage.activateV10FromV9(localStorage)
      const loaded = await storage.checkV10Evidence(localStorage)
      if (!loaded.document || !loaded.raw || !loaded.metadataRaw || !loaded.metadata) throw new Error('v10-not-ready')
      const scope = { projectId: ids.project, timetableId: ids.timetable,
        teachingUnitId: ids.teachingUnit, classId: ids.schoolClass, subjectId: ids.subject }
      const at = '2026-10-20T01:00:00.000Z'
      const lesson = { kind: 'recurring', lessonId: ids.recurringLesson, occurrenceDate: '2026-10-19' }
      const next = { ...loaded.document,
        unitProgressStates: [{ id: '123e4567-e89b-42d3-a456-426614174121', ...scope,
          chapter: '第一章', unit: '一', status: 'in-progress', createdAt: at, updatedAt: at }],
        teachingSessions: [{ id: '123e4567-e89b-42d3-a456-426614174122', ...scope,
          date: '2026-10-19', lesson, originalLesson: lesson,
          chapter: '第一章', unit: '一', content: '第一堂', note: '',
          status: 'active', createdAt: at, updatedAt: at, history: [] }],
      }
      await storage.persistAppDataV10(localStorage, loaded.document, next,
        { raw: loaded.raw, metadataRaw: loaded.metadataRaw, revision: loaded.metadata.revision })
    }, FORMAL_V9_FIXTURE_IDS)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '會議與活動' }).click()
    const dialog = page.getByRole('dialog', { name: '會議與活動' })
    await dialog.getByRole('button', { name: '新增活動' }).click()
    await dialog.getByLabel('事件名稱').fill('保留教學紀錄')
    await dialog.getByLabel('起日').fill(dateKeyAtStartOfBrowserWeek(1))
    await dialog.getByLabel('迄日').fill(dateKeyAtStartOfBrowserWeek(1))
    await dialog.getByRole('button', { name: '儲存' }).click()
    await expect(dialog.getByText('保留教學紀錄')).toBeVisible()
    const collections = await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      return { states: data.unitProgressStates, sessions: data.teachingSessions }
    })
    expect(collections.states).toHaveLength(1)
    expect(collections.states[0].status).toBe('in-progress')
    expect(collections.sessions).toHaveLength(1)
    expect(collections.sessions[0].content).toBe('第一堂')
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      .teachingSessions.length)).toBe(1)
  })

test('V10 Formal JSON export and confirmed import use V10 bytes and protected backup',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await createFormalV9BrowserFixture(page)
    await page.evaluate(async () => {
      const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
      await (await import(moduleUrl)).activateV10FromV9(localStorage)
    })
    const sourceRaw = await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '專案設定' }).click()
    const modal = page.getByRole('dialog', { name: '專案設定' })
    await modal.getByRole('button', { name: /資料管理/ }).click()
    const downloadPromise = page.waitForEvent('download')
    await modal.getByRole('button', { name: '匯出 JSON' }).click()
    const download = await downloadPromise
    const raw = await readFile((await download.path())!, 'utf8')
    expect(JSON.parse(raw).schemaVersion).toBe(10)
    expect(download.suggestedFilename()).toContain('v10')
    await modal.getByLabel('選擇 JSON 檔案').setInputFiles({ name: 'v10.json',
      mimeType: 'application/json', buffer: Buffer.from(raw) })
    await expect(modal.getByText('JSON schema version：10')).toBeVisible()
    await modal.getByRole('checkbox', { name: '我了解目前資料將被替換' }).check()
    await modal.getByRole('button', { name: '確認匯入' }).click()
    const evidence = await page.evaluate(() => {
      const meta = JSON.parse(localStorage.getItem('aster-timetable-data-v10-activation-v1')!)
      return { operation: JSON.parse(localStorage.getItem(meta.evidenceKey)!).operation,
        revision: meta.revision, raw: localStorage.getItem('aster-timetable-data-v10') }
    })
    expect(evidence.operation).toBe('import-json')
    expect(evidence.raw).toBe(raw)
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(sourceRaw)
  })

test('V10 Formal OneOff creates and deletes through protected V10 receipts',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const fixture = await createFormalV9BrowserFixture(page)
    await page.evaluate(async () => {
      const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
      await (await import(moduleUrl)).activateV10FromV9(localStorage)
    })
    const sourceRaw = await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '新增課程' }).click()
    await page.getByRole('dialog', { name: '新增課程' }).getByRole('button', { name: /新增單日課程/ }).click()
    const dialog = page.getByRole('dialog', { name: '新增單日課程' })
    await dialog.getByLabel('指定日期', { exact: true }).fill(dateKeyAtStartOfBrowserWeek(1))
    await dialog.getByRole('combobox', { name: '學校', exact: true }).selectOption(FORMAL_V9_FIXTURE_IDS.school)
    await dialog.getByRole('combobox', { name: '學制', exact: true }).selectOption(FORMAL_V9_FIXTURE_IDS.teachingUnit)
    await dialog.getByRole('combobox', { name: '班級', exact: true }).selectOption(FORMAL_V9_FIXTURE_IDS.schoolClass)
    await dialog.getByRole('combobox', { name: '科目', exact: true }).selectOption(FORMAL_V9_FIXTURE_IDS.subject)
    await dialog.getByRole('combobox', { name: '節次', exact: true }).selectOption(String(fixture.periodIds[1]))
    await dialog.getByRole('button', { name: '送出新增' }).click()
    await expect(dialog).toBeHidden()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      .oneOffLessons.length)).toBe(1)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /編輯單日課程/ }).click()
    page.once('dialog', (confirmation) => { void confirmation.accept() })
    await page.getByRole('dialog', { name: '編輯單日課程' })
      .getByRole('button', { name: '刪除單日課程' }).click()
    await expect(page.getByRole('dialog', { name: '編輯單日課程' })).toBeHidden()
    const evidence = await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      const meta = JSON.parse(localStorage.getItem('aster-timetable-data-v10-activation-v1')!)
      return { count: data.oneOffLessons.length,
        operation: JSON.parse(localStorage.getItem(meta.evidenceKey)!).operation }
    })
    expect(evidence).toEqual({ count: 0, operation: 'delete-one-off-lesson' })
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(sourceRaw)
  })

test('V10 Formal permanent Lesson update keeps history and protected evidence',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const monday = dateKeyAtStartOfBrowserWeek(0)
    await createFormalV9BrowserFixture(page, { anchorDate: monday, anchorPattern: 'A' })
    await page.evaluate(async () => {
      const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
      await (await import(moduleUrl)).activateV10FromV9(localStorage)
    })
    const sourceRaw = await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /編輯 Browser Smoke 數學・Browser Smoke 101/ }).click()
    const editor = page.getByRole('dialog', { name: '編輯課程' })
    await editor.getByRole('button', { name: /從指定日期起/ }).click()
    await editor.getByPlaceholder('依班級預設').fill('V10-Permanent')
    await editor.getByRole('button', { name: '預覽異動' }).click()
    await editor.getByRole('button', { name: '確認套用' }).click()
    await expect(editor).toBeHidden()
    const result = await page.evaluate((id) => {
      const data = JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      const meta = JSON.parse(localStorage.getItem('aster-timetable-data-v10-activation-v1')!)
      return { versions: data.recurringLessons.filter((item: { seriesId: string }) => item.seriesId === id),
        operation: JSON.parse(localStorage.getItem(meta.evidenceKey)!).operation }
    }, FORMAL_V9_FIXTURE_IDS.recurringLesson)
    expect(result.versions).toHaveLength(2)
    expect(result.versions.some((item: { room: string }) => item.room === 'V10-Permanent')).toBe(true)
    expect(result.operation).toBe('permanently-update-lesson')
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(sourceRaw)
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect(await page.evaluate((id) => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      .recurringLessons.filter((item: { seriesId: string }) => item.seriesId === id).length,
    FORMAL_V9_FIXTURE_IDS.recurringLesson)).toBe(2)
  })

test('V10 Formal Subject and Timetable management write only the V10 key',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await createFormalV9BrowserFixture(page)
    await page.evaluate(async () => {
      const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
      await (await import(moduleUrl)).activateV10FromV9(localStorage)
    })
    const sourceRaw = await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /管理科目，已選/ }).click()
    const subjects = page.getByRole('dialog', { name: '管理科目' })
    await subjects.getByRole('button', { name: '＋ 新增科目' }).click()
    await subjects.getByLabel('新科目名稱').fill('V10 科學')
    await subjects.getByLabel('新科目簡稱').fill('科')
    await subjects.getByRole('form', { name: '新增科目表單' })
      .getByRole('button', { name: '新增科目', exact: true }).click()
    await expect(subjects.getByText('已儲存：已新增科目。')).toBeVisible()
    await subjects.getByRole('button', { name: '關閉對話框' }).click()
    await page.getByRole('button', { name: '新增', exact: true }).click()
    await page.getByRole('menuitem', { name: '新增空白課表' }).click()
    const timetable = page.getByRole('dialog', { name: '建立空白課表' })
    await timetable.getByLabel('課表名稱').fill('V10 第二課表')
    await timetable.getByLabel('授課教師姓名').fill('乙教師')
    await timetable.getByRole('button', { name: '建立並切換' }).click()
    await expect(timetable).toBeHidden()
    const result = await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      return { subjects: data.subjects, timetables: data.timetables }
    })
    expect(result.subjects.some((item: { name: string }) => item.name === 'V10 科學')).toBe(true)
    expect(result.timetables.some((item: { name: string }) => item.name === 'V10 第二課表')).toBe(true)
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(sourceRaw)
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      .timetables.some((item: { name: string }) => item.name === 'V10 第二課表'))).toBe(true)
  })

test('V10 stale Formal draft cannot overwrite a newer tab revision',
  async ({ browser, formalPage: firstPage }) => {
    await proveBrowserContextIsolation(browser, firstPage)
    await initializeFormalV9ThroughProductionEntry(firstPage)
    const fixture = await createFormalV9BrowserFixture(firstPage)
    await firstPage.evaluate(async () => {
      const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
      await (await import(moduleUrl)).activateV10FromV9(localStorage)
    })
    await firstPage.reload({ waitUntil: 'domcontentloaded' })
    const stale = await openOneOffDraft(firstPage, { date: dateKeyAtStartOfBrowserWeek(1),
      purpose: 'extra', mode: 'period', periodId: fixture.periodIds[1], room: 'Stale-V10' })
    const secondPage = await firstPage.context().newPage()
    await secondPage.goto('?runtime=formal', { waitUntil: 'domcontentloaded' })
    const fresh = await openOneOffDraft(secondPage, { date: dateKeyAtStartOfBrowserWeek(2),
      purpose: 'substitute', mode: 'period', periodId: fixture.periodIds[2], room: 'Newer-V10' })
    await fresh.getByRole('button', { name: '送出新增' }).click()
    await expect(fresh).toBeHidden()
    await stale.getByRole('button', { name: '送出新增' }).click()
    await expect(stale.getByRole('alert')).toBeVisible()
    await expect(stale.getByLabel('教室（選填）', { exact: true })).toHaveValue('Stale-V10')
    const persisted = await firstPage.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!))
    expect(persisted.oneOffLessons).toHaveLength(1)
    expect(persisted.oneOffLessons[0].room).toBe('Newer-V10')
    await secondPage.close()
  })

test('V10 Formal single-occurrence swap persists one revision and reloads',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const monday = dateKeyAtStartOfBrowserWeek(0)
    await createFormalV9BrowserFixture(page, { anchorDate: monday, anchorPattern: 'A' })
    await seedFormalV9SwapPartner(page, 1, 'B')
    await page.evaluate(async () => {
      const moduleUrl = '/aster-timetable/src/data/storageV10.ts'
      await (await import(moduleUrl)).activateV10FromV9(localStorage)
    })
    const sourceRaw = await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /編輯 Browser Smoke 數學・Browser Smoke 101/ }).first().click()
    const editor = page.getByRole('dialog', { name: '編輯課程' })
    await editor.getByRole('button', { name: /僅此日期/ }).click()
    await editor.getByLabel('課程異動類型').selectOption('swap')
    await editor.getByLabel('移至日期').fill(dateKeyAtStartOfBrowserWeek(7))
    await editor.getByLabel('交換課程').selectOption(FORMAL_V9_FIXTURE_IDS.swapPartner)
    await editor.getByRole('button', { name: '預覽異動' }).click()
    await editor.getByRole('button', { name: '確認套用' }).click()
    await expect(editor).toBeHidden()
    const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!))
    expect(persisted.overrides).toHaveLength(2)
    expect(persisted.overrides[0].groupId).toBe(persisted.overrides[1].groupId)
    expect(await page.evaluate((key) => localStorage.getItem(key), APP_DATA_V9_KEY)).toBe(sourceRaw)
    await page.reload({ waitUntil: 'domcontentloaded' })
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('aster-timetable-data-v10')!)
      .overrides.length)).toBe(2)
  })
