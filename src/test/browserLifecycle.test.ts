import { describe, expect, it, vi } from 'vitest'
import { setImmediate } from 'node:timers/promises'
import { withOwnedBrowserPage } from '../../tests/browser/fixtures/managedBrowser'

function owner() {
  const page = { id: 'owned-page' }
  const context = { newPage: vi.fn(async () => page), close: vi.fn(async (): Promise<void> => undefined) }
  const browser = { newContext: vi.fn(async () => context), close: vi.fn(async () => undefined) }
  return { page, context, browser, launch: vi.fn(async () => browser) }
}

describe('owned native-browser fixture lifetime', () => {
  it('closes the launched browser if context setup fails', async () => {
    const resource = owner()
    resource.browser.newContext.mockRejectedValueOnce(new Error('context-setup'))
    await expect(withOwnedBrowserPage(resource.launch, async () => undefined)).rejects.toThrow('context-setup')
    expect(resource.browser.close).toHaveBeenCalledOnce()
  })
  it('closes the launched browser if page setup fails', async () => {
    const resource = owner()
    resource.context.newPage.mockRejectedValueOnce(new Error('page-setup'))
    await expect(withOwnedBrowserPage(resource.launch, async () => undefined)).rejects.toThrow('page-setup')
    expect(resource.browser.close).toHaveBeenCalledOnce()
  })
  it('closes the browser and preserves a failed test body', async () => {
    const resource = owner()
    await expect(withOwnedBrowserPage(resource.launch, async () => { throw new Error('test-body') })).rejects.toThrow('test-body')
    expect(resource.browser.close).toHaveBeenCalledOnce()
  })
  it('cannot let an unresponsive context teardown prevent owned-browser shutdown', async () => {
    const resource = owner()
    let release!: () => void
    const blocked = new Promise<void>((done) => { release = done })
    resource.context.close.mockReturnValueOnce(blocked)
    const operation = withOwnedBrowserPage(resource.launch, async () => undefined)
    try {
      // Yield the actual promise chain; the blocked context never resolves before this assertion.
      await setImmediate()
      expect(resource.browser.close).toHaveBeenCalledOnce()
    } finally { release(); await operation }
  })
  it('preserves the page result and closes exactly once on success', async () => {
    const resource = owner(), use = vi.fn(async (page: { id: string }) => page.id)
    expect(await withOwnedBrowserPage(resource.launch, use)).toBe('owned-page')
    expect(use).toHaveBeenCalledWith(resource.page)
    expect(resource.browser.close).toHaveBeenCalledOnce()
  })
  it('does not hide a browser shutdown failure', async () => {
    const resource = owner()
    resource.browser.close.mockRejectedValueOnce(new Error('browser-close'))
    await expect(withOwnedBrowserPage(resource.launch, async () => undefined)).rejects.toThrow('browser-close')
  })
})
