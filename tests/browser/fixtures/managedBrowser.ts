interface OwnedContext<Page> {
  newPage(): Promise<Page>
  close(): Promise<void>
}
interface OwnedBrowser<Page> {
  newContext(): Promise<OwnedContext<Page>>
  close(): Promise<void>
}

export async function withOwnedBrowserPage<Page, Result>(launch: () => Promise<OwnedBrowser<Page>>,
  provide: (page: Page) => Promise<Result>): Promise<Result> {
  const browser = await launch()
  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    return await provide(page)
  } finally {
    // The browser owns all contexts. Do not let failed setup or a blocked context
    // close prevent the owned browser process from being shut down.
    await browser.close()
  }
}
