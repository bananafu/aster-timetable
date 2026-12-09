import type { AppDataV9 } from '../types/v9'
import type { AppDataV10 } from '../types/v10'
import { isCompatibleAppDataV9 } from './validators/v9'

/** Pure candidate construction. No storage key, Host or user data is touched. */
export function migrateV9ToV10Candidate(source: AppDataV9): AppDataV10 {
  if (!isCompatibleAppDataV9(source)) throw new Error('invalid-v9-source')
  const candidate = { ...source, schemaVersion: 10 as const,
    unitProgressStates: [], teachingSessions: [] }
  return candidate
}
