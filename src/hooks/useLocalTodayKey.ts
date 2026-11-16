import { useEffect, useState } from 'react'
import { toDateKey } from '../lib/date'

/** Repaint the local date at midnight, and after a background tab becomes active. */
export function useLocalTodayKey(enabled = true): string {
  const [, refresh] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let timer: number
    const schedule = () => {
      const now = new Date()
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = window.setTimeout(() => {
        refresh((value) => value + 1)
        schedule()
      }, Math.max(1, nextMidnight.getTime() - now.getTime() + 25))
    }
    const resume = () => {
      window.clearTimeout(timer)
      refresh((value) => value + 1)
      schedule()
    }
    const onVisibilityChange = () => { if (!document.hidden) resume() }
    schedule()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', resume)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', resume)
    }
  }, [enabled])
  return toDateKey(new Date())
}
