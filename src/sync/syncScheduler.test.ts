import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSyncScheduler, SYNC_POLL_MS, SYNC_UPLOAD_DELAY_MS } from './syncScheduler'

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })
describe('R6-2C single-flight automatic sync scheduler', () => {
  it('debounces verified receipts for five seconds and polls only while visible', async () => {
    vi.useFakeTimers()
    let visible = true, automatic = true
    const run = vi.fn(async () => undefined), errors = vi.fn()
    const scheduler = createSyncScheduler({ run, onError: errors, ready: () => true,
      automatic: () => automatic, visible: () => visible })
    scheduler.afterReceipt()
    await vi.advanceTimersByTimeAsync(SYNC_UPLOAD_DELAY_MS - 1000)
    scheduler.afterReceipt()
    await vi.advanceTimersByTimeAsync(SYNC_UPLOAD_DELAY_MS - 1)
    expect(run).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(1)
    scheduler.start()
    visible = false
    await vi.advanceTimersByTimeAsync(SYNC_POLL_MS)
    expect(run).toHaveBeenCalledTimes(2) // start checks once; hidden polling does not
    visible = true
    await vi.advanceTimersByTimeAsync(SYNC_POLL_MS)
    expect(run).toHaveBeenCalledTimes(3)
    automatic = false; scheduler.setAutomatic(false)
    await vi.advanceTimersByTimeAsync(SYNC_POLL_MS)
    expect(run).toHaveBeenCalledTimes(3)
    await scheduler.execute(true)
    expect(run).toHaveBeenCalledTimes(4)
    scheduler.stop()
    expect(errors).not.toHaveBeenCalled()
  })

  it('runs one transaction at a time, queues a follow-up and stops new work on logout', async () => {
    vi.useFakeTimers()
    let release: (() => void) | undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    const run = vi.fn().mockImplementationOnce(() => gate).mockResolvedValue(undefined)
    const scheduler = createSyncScheduler({ run, onError: vi.fn(), ready: () => true,
      automatic: () => true, visible: () => true })
    const first = scheduler.execute(true)
    scheduler.afterReceipt()
    await vi.advanceTimersByTimeAsync(SYNC_UPLOAD_DELAY_MS)
    expect(run).toHaveBeenCalledTimes(1)
    release?.()
    await first
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    scheduler.stop()
    scheduler.afterReceipt()
    await vi.advanceTimersByTimeAsync(SYNC_POLL_MS)
    expect(run).toHaveBeenCalledTimes(2)
  })
})
