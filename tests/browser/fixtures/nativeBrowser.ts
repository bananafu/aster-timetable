import { chromium, firefox, webkit, type Page } from '@playwright/test'
import { test as base } from './formalV9'
import { withOwnedBrowserPage } from './managedBrowser'

const engines = { chromium, firefox, webkit }
export const test = base.extend<{ nativePage: Page; nativeEngine: keyof typeof engines }>({
  nativeEngine: ['chromium', { option: true }],
  nativePage: async ({ nativeEngine }, provide, info) => {
    const started = performance.now()
    await withOwnedBrowserPage(() => engines[nativeEngine].launch(), async (page) => {
      info.annotations.push({ type: 'native-page-fixture-ms', description: String(Math.round(performance.now() - started)) })
      await provide(page)
    })
    info.annotations.push({ type: 'native-browser-closed', description: nativeEngine })
  },
})
