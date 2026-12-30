import { useCallback } from 'react'
import { useV12LegacyImport } from './useV12LegacyImport'
import { migrateV12ToV13 } from '../data/migrateV12ToV13'
import { isCompatibleTeachingData } from '../data/validators/v11'
/** Conversion remains in memory until the existing replacement preview is explicitly confirmed. */
export function useV13LegacyImport(version?: number) {
  const { resolveLegacy: resolveV12, dialog } = useV12LegacyImport(version === 12 || version === 13)
  const resolveLegacy = useCallback(async (raw: string) => {
    const converted = await resolveV12(raw)
    const data = JSON.parse(converted)
    if (version !== 13 || data.schemaVersion !== 12) return converted
    if (!isCompatibleTeachingData(data)) throw new Error('備份資料驗證失敗。')
    return JSON.stringify(migrateV12ToV13(data))
  }, [resolveV12, version])
  return { resolveLegacy, dialog }
}
