import { vi } from 'vitest'
import { memoryStorage } from './teachingV10Fixture'
import { initializeV11PreviewFixture, scopedV11PreviewStore } from '../data/v11PreviewFixture'
import { createTeachingHostV11 } from '../data/teachingHostV11'

export function queuedSpaceLocks() {
  const tails = new Map<string, Promise<unknown>>()
  const request = vi.fn((name: string, _options: unknown, operation: (lock: unknown) => Promise<unknown>) => {
    const task = (tails.get(name) ?? Promise.resolve()).catch(() => undefined).then(() => operation({ name }))
    tails.set(name, task)
    return task
  })
  vi.stubGlobal('navigator', { onLine: true, locks: { request } })
  return request
}
export async function anonymousFixture() {
  const backend = memoryStorage()
  backend.setItem('aster-timetable-data-v11', 'formal sentinel never read or written')
  const source = scopedV11PreviewStore(backend)
  await initializeV11PreviewFixture(source)
  return { backend, source }
}
export function entries(store: Pick<Storage, 'getItem' | 'key' | 'length'>) {
  return Array.from({ length: store.length }, (_, i) => {
    const key = store.key(i)!
    return [key, store.getItem(key)]
  }).sort(([a], [b]) => String(a).localeCompare(String(b)))
}
export async function namePlan(store: Parameters<typeof createTeachingHostV11>[0], name: string) {
  const host = createTeachingHostV11(store), base = await host.read(), outline = base.data.courseOutlines[0]
  return host.renameOutline(base, { outlineId: outline.id, name, expectedRaw: JSON.stringify(outline), confirmed: true })
}
export function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
