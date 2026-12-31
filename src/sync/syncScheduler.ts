export const SYNC_UPLOAD_DELAY_MS = 5_000
export const SYNC_POLL_MS = 60_000

/** Scheduling only. The supplied transaction still performs all Host and DAG checks. */
export function createSyncScheduler(input: {
  run: () => Promise<void>
  automatic: () => boolean
  ready: () => boolean
  visible: () => boolean
  onError: (error: unknown) => void
}) {
  let debounce: ReturnType<typeof setTimeout> | null = null
  let interval: ReturnType<typeof setInterval> | null = null
  let flight: Promise<void> | null = null
  let rerun = false, stopped = false
  const clearDebounce = () => { if (debounce) clearTimeout(debounce); debounce = null }
  const execute = (manual = false): Promise<void> => {
    if (stopped || !input.ready() || !manual && !input.automatic()) return Promise.resolve()
    clearDebounce()
    if (flight) { rerun = true; return flight }
    flight = (async () => {
      try { await input.run() }
      catch (error) { input.onError(error) }
      finally {
        flight = null
        if (rerun && !stopped) {
          rerun = false
          if (input.ready()) void execute(true)
        }
      }
    })()
    return flight
  }
  const afterReceipt = () => {
    if (stopped || !input.ready() || !input.automatic()) return
    clearDebounce()
    debounce = setTimeout(() => { debounce = null; void execute() }, SYNC_UPLOAD_DELAY_MS)
  }
  const check = () => {
    if (!input.visible() || !input.ready() || !input.automatic()) return
    void execute()
  }
  const start = () => {
    if (interval || stopped) return
    interval = setInterval(check, SYNC_POLL_MS)
    check()
  }
  const setAutomatic = (enabled: boolean) => { if (!enabled) clearDebounce(); else check() }
  const stop = () => { stopped = true; rerun = false; clearDebounce(); if (interval) clearInterval(interval); interval = null }
  return { start, afterReceipt, check, execute, setAutomatic, stop }
}
