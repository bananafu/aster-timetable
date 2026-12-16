import { createFormalV9BrowserFixture, dateKeyAtStartOfBrowserWeek, expect, initializeFormalV9ThroughProductionEntry,
  V9_ACTIVATION_KEY, V9_AUTO_BACKUP_PREFIX,
  proveBrowserContextIsolation, readFormalV9Evidence, reloadFormalV9, test } from './fixtures/formalV9'

test('Sidebar Meeting and Activity use verified V9 writes, week display, confirmation and reload',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    const fixture = await createFormalV9BrowserFixture(page)
    await reloadFormalV9(page)
    const monday = dateKeyAtStartOfBrowserWeek(0)
    let expectedRevision = fixture.fixtureRevision
    for (const [kind, label] of [['meeting', '會議'], ['activity', '活動']] as const) {
      await page.getByRole('button', { name: '會議與活動' }).click()
      const dialog = page.getByRole('dialog', { name: '會議與活動' })
      await dialog.getByRole('button', { name: '新增', exact: true }).click()
      await dialog.getByLabel('類型').selectOption(kind)
      await dialog.getByLabel('事件名稱').fill(`${label}原名`)
      await dialog.getByLabel(kind === 'activity' ? '起日' : '日期').fill(monday)
      await dialog.getByRole('button', { name: '儲存' }).click()
      await expect(dialog.getByText(`${label}原名`)).toBeVisible()
      expectedRevision += 1
      expect(await readFormalV9Evidence(page)).toMatchObject({ revision: expectedRevision,
        validDocument: true, writeEvidenceValid: true, runtime: 'v9' })
      await dialog.getByRole('button', { name: '關閉對話框' }).click()
      await expect(page.getByRole('group', { name: new RegExp(`${label} 12:20 至 13:00 ${label}原名`) })).toBeVisible()
      await page.getByRole('button', { name: '我的課表' }).click()
      await expect(page.getByRole('group', { name: new RegExp(`${label} 12:20 至 13:00 ${label}原名`) })).toBeVisible()
      await reloadFormalV9(page)
      await page.getByRole('button', { name: '會議與活動' }).click()
      const row = dialog.locator('.event-row').filter({ hasText: `${label}原名` })
      await row.getByRole('button', { name: '編輯' }).click()
      await dialog.getByLabel('事件名稱').fill(`${label}修改`)
      await dialog.getByRole('button', { name: '儲存' }).click()
      await expect(dialog.getByText(`${label}修改`)).toBeVisible()
      expectedRevision += 1
      await dialog.locator('.event-row').filter({ hasText: `${label}修改` }).getByRole('button', { name: '編輯' }).click()
      await dialog.getByRole('button', { name: '刪除事件' }).click()
      await expect(dialog.getByText(`永久刪除「${label}修改」？`)).toBeVisible()
      await expect(dialog.getByText(`日期：${monday}`)).toBeVisible()
      await dialog.getByRole('button', { name: '取消' }).click()
      expect((await readFormalV9Evidence(page)).document?.events.some((item) => item.title === `${label}修改`)).toBe(true)
      const preDelete = await readFormalV9Evidence(page)
      await dialog.getByRole('button', { name: '刪除事件' }).click()
      await dialog.getByRole('button', { name: '確認刪除事件' }).click()
      await expect(dialog.getByText(`${label}修改`)).toBeHidden()
      expectedRevision += 1
      expect(await readFormalV9Evidence(page)).toMatchObject({ revision: expectedRevision,
        validDocument: true, writeEvidenceValid: true, runtime: 'v9' })
      const backups = await page.evaluate((prefix) => Array.from({ length: localStorage.length }, (_, index) =>
        localStorage.key(index)).filter((key): key is string => !!key?.startsWith(prefix))
        .map((key) => JSON.parse(localStorage.getItem(key)!)), V9_AUTO_BACKUP_PREFIX)
      expect(backups.some((backup) => backup.operation === 'delete-event'
        && backup.revision === preDelete.revision && backup.rawDocument === preDelete.rawDocument)).toBe(true)
      await dialog.getByRole('button', { name: '關閉對話框' }).click()
      await reloadFormalV9(page)
      expect((await readFormalV9Evidence(page)).document?.events.some((item) => item.type === kind)).toBe(false)
    }
  })

test('Event manager isolates two Timetables and two Projects in disposable V9 storage',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await createFormalV9BrowserFixture(page)
    await page.evaluate(async () => {
      const moduleUrl = (path: string) => `/aster-timetable/src/${path}`
      const [storage, management, subjects, events, academic] = await Promise.all([
        import(moduleUrl('data/storageV9.ts')), import(moduleUrl('data/managementV9.ts')),
        import(moduleUrl('data/teacherSubjectsV9.ts')), import(moduleUrl('data/eventMutationsV9.ts')),
        import(moduleUrl('data/academicSettingsV4.ts')),
      ])
      const loaded = storage.loadAppDataV9(localStorage)
      if (!loaded.document || !loaded.rawDocument || !loaded.rawMetadata || !loaded.metadata) throw new Error('no fixture')
      const now = new Date().toISOString()
      const date = now.slice(0, 10)
      const draft = { title: '甲教師會議', type: 'meeting' as const, date, startTime: '12:00',
        endTime: '13:00', location: '', notes: '', color: '#A66D52', teachingUnitId: 'browser-smoke-unit' }
      let next = events.createEventV9(loaded.document,
        { projectId: 'browser-smoke-project', timetableId: 'browser-smoke-timetable' }, draft, 'event-first')
      next = subjects.createTeacherTimetableV9(next, 'browser-smoke-project',
        { name: '乙課表', teacherName: '乙老師' }, 'teacher-second')
      next = events.createEventV9(next,
        { projectId: 'browser-smoke-project', timetableId: 'teacher-second' },
        { ...draft, title: '乙教師活動', type: 'activity' }, 'event-second')
      next = management.createEmptyProjectV9(next, { name: '乙專案' }, 'project-second', now)
      next = management.createSchoolV9(next, 'project-second', { name: '乙校', color: '#647C88' }, 'school-second')
      next = management.createTeachingUnitV9(next, 'project-second', {
        schoolId: 'school-second', name: '乙高中部', schoolLevel: 'senior-high',
        startDate: '2020-01-01', endDate: '2035-12-31', periods: academic.createDefaultPeriods('senior-high'),
        weekCycle: { enabled: false, anchorDate: '2020-01-06', anchorPattern: 'A' },
      }, 'unit-second')
      next = subjects.createTeacherTimetableV9(next, 'project-second',
        { name: '丙課表', teacherName: '丙老師' }, 'teacher-third')
      next = management.configureProjectTermV9(next, 'project-second',
        { academicYear: 115, semester: 'first' }, now)
      next = events.createEventV9(next,
        { projectId: 'project-second', timetableId: 'teacher-third' },
        { ...draft, title: '丙專案會議', teachingUnitId: 'unit-second' }, 'event-third')
      next = subjects.switchActiveProjectV9(next, 'browser-smoke-project')
      await storage.persistAppDataV9(localStorage, loaded.document, next,
        { raw: loaded.rawDocument, metadataRaw: loaded.rawMetadata, revision: loaded.metadata.documentRevision })
    })
    await reloadFormalV9(page)
    const open = async () => { await page.getByRole('button', { name: '會議與活動' }).click()
      return page.getByRole('dialog', { name: '會議與活動' }) }
    let dialog = await open()
    await expect(dialog.getByText('甲教師會議')).toBeVisible()
    await expect(dialog.getByText('乙教師活動')).toHaveCount(0)
    await expect(dialog.getByText('丙專案會議')).toHaveCount(0)
    await dialog.getByRole('button', { name: '關閉', exact: true }).click()
    await page.getByRole('button', { name: '切換課表' }).click()
    await page.getByRole('menuitemradio', { name: /乙課表/ }).click()
    dialog = await open()
    await expect(dialog.getByText('乙教師活動')).toBeVisible()
    await expect(dialog.getByText('甲教師會議')).toHaveCount(0)
    await dialog.getByRole('button', { name: '關閉', exact: true }).click()
    await page.getByRole('button', { name: '展開側邊欄' }).click()
    await page.getByRole('button', { name: '切換專案' }).click()
    await page.getByRole('menuitemradio', { name: /乙專案/ }).click()
    dialog = await open()
    await expect(dialog.getByText('丙專案會議')).toBeVisible()
    await expect(dialog.getByText('乙教師活動')).toHaveCount(0)
    await expect(dialog.getByText('甲教師會議')).toHaveCount(0)
    expect(await readFormalV9Evidence(page)).toMatchObject({ validDocument: true,
      writeEvidenceValid: true, runtime: 'v9', v9Status: 'active' })
  })

test('multi-unit Event creation requires the user to choose a valid TeachingUnit',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await createFormalV9BrowserFixture(page)
    await page.evaluate(async () => {
      const moduleUrl = (path: string) => `/aster-timetable/src/${path}`
      const [storage, management, academic] = await Promise.all([
        import(moduleUrl('data/storageV9.ts')), import(moduleUrl('data/managementV9.ts')),
        import(moduleUrl('data/academicSettingsV4.ts')),
      ])
      const loaded = storage.loadAppDataV9(localStorage)
      if (!loaded.document || !loaded.rawDocument || !loaded.rawMetadata || !loaded.metadata) throw new Error('no fixture')
      const next = management.createTeachingUnitV9(loaded.document, 'browser-smoke-project', {
        schoolId: 'browser-smoke-school', name: '國中部', schoolLevel: 'junior-high',
        startDate: '2020-01-01', endDate: '2035-12-31', periods: academic.createDefaultPeriods('junior-high'),
        weekCycle: { enabled: false, anchorDate: '2020-01-06', anchorPattern: 'A' },
      }, 'browser-junior-unit')
      await storage.persistAppDataV9(localStorage, loaded.document, next,
        { raw: loaded.rawDocument, metadataRaw: loaded.rawMetadata, revision: loaded.metadata.documentRevision })
    })
    await reloadFormalV9(page)
    const before = await readFormalV9Evidence(page)
    await page.getByRole('button', { name: '會議與活動' }).click()
    const dialog = page.getByRole('dialog', { name: '會議與活動' })
    await dialog.getByRole('button', { name: '新增', exact: true }).click()
    await dialog.getByLabel('類型').selectOption('activity')
    await expect(dialog.getByRole('button', { name: '儲存' })).toBeDisabled()
    await expect(dialog.getByLabel('選擇學制')).toBeVisible()
    expect((await readFormalV9Evidence(page)).revision).toBe(before.revision)
    await dialog.getByLabel('選擇學制').selectOption('browser-junior-unit')
    await dialog.getByLabel('事件名稱').fill('明確歸屬的活動')
    await dialog.getByRole('button', { name: '儲存' }).click()
    await expect(dialog.getByText('明確歸屬的活動')).toBeVisible()
    const after = await readFormalV9Evidence(page)
    expect(after).toMatchObject({ revision: before.revision! + 1, validDocument: true,
      writeEvidenceValid: true, runtime: 'v9' })
    expect(after.document?.events.find((item) => item.title === '明確歸屬的活動'))
      .toMatchObject({ type: 'activity', teachingUnitId: 'browser-junior-unit',
        projectId: 'browser-smoke-project', timetableId: 'browser-smoke-timetable' })
  })

test('unapproved Event disappearance is rejected and invalid V9 evidence closes the Runtime Gate',
  async ({ browser, formalPage: page }) => {
    await proveBrowserContextIsolation(browser, page)
    await initializeFormalV9ThroughProductionEntry(page)
    await createFormalV9BrowserFixture(page)
    await reloadFormalV9(page)
    await page.getByRole('button', { name: '會議與活動' }).click()
    const dialog = page.getByRole('dialog', { name: '會議與活動' })
    await dialog.getByRole('button', { name: '新增', exact: true }).click()
    await dialog.getByLabel('事件名稱').fill('受保護會議')
    await dialog.getByRole('button', { name: '儲存' }).click()
    await expect(dialog.getByText('受保護會議')).toBeVisible()
    const before = await readFormalV9Evidence(page)
    const direct = await page.evaluate(async () => {
      const moduleUrl = (path: string) => `/aster-timetable/src/${path}`
      const storage = await import(moduleUrl('data/storageV9.ts'))
      const loaded = storage.loadAppDataV9(localStorage)
      if (!loaded.document || !loaded.rawDocument || !loaded.rawMetadata || !loaded.metadata) throw new Error('no document')
      try {
        await storage.persistAppDataV9(localStorage, loaded.document,
          { ...loaded.document, events: [] },
          { raw: loaded.rawDocument, metadataRaw: loaded.rawMetadata, revision: loaded.metadata.documentRevision })
        return 'unexpected-success'
      } catch (cause) { return cause !== null && typeof cause === 'object' && 'code' in cause ? cause.code : 'unknown' }
    })
    expect(direct).toBe('unsafe-update')
    expect(await readFormalV9Evidence(page)).toMatchObject({ rawDocument: before.rawDocument,
      revision: before.revision, writeEvidenceValid: true, runtime: 'v9' })
    await page.evaluate((key) => localStorage.setItem(key, '{invalid-activation'), V9_ACTIVATION_KEY)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('button', { name: '會議與活動' })).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('aster-timetable-data-v9'))).toBe(before.rawDocument)
  })
