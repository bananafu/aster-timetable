import type { AppDataV9 } from '../types/v9'
import type { AppDataV10 } from '../types/v10'
import { isCompatibleAppDataV9 } from './validators/v9'
import { isCompatibleAppDataV10 } from './validators/v10'

/** V9 domain functions only see this temporary projection; it is never persisted. */
export function projectV10ToV9(data: AppDataV10): AppDataV9 {
  const { unitProgressStates: _states, teachingSessions: _sessions, ...legacy } = data
  void _states; void _sessions
  return { ...legacy, schemaVersion: 9 }
}

/** Only a complete V9 result may replace legacy fields. V10 collections retain exact identity and bytes. */
export function mergeV9ResultIntoV10(current: AppDataV10, result: AppDataV9): AppDataV10 {
  if (!isCompatibleAppDataV9(result)) throw new Error('invalid-v9-projection-result')
  const next: AppDataV10 = { ...result, schemaVersion: 10,
    unitProgressStates: current.unitProgressStates, teachingSessions: current.teachingSessions }
  if (!isCompatibleAppDataV10(next)) throw new Error('v10-reference-conflict')
  return next
}

export function receiptProjectsToV9(raw: string, expected: AppDataV9): boolean {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!isCompatibleAppDataV10(parsed)) return false
    return JSON.stringify(projectV10ToV9(parsed)) === JSON.stringify(expected)
  } catch { return false }
}
