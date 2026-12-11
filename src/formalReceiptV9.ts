import { fingerprintV7Raw } from './data/activationV8'
import { V9_AUTO_BACKUP_PREFIX, type V9HighRiskOperation,
  type V9PersistenceReceipt } from './data/storageV9'
import type { AppDataV9 } from './types/v9'

export type FormalReceiptOperation = V9HighRiskOperation | 'delete-event' | 'delete-school' | 'delete-teaching-unit'

/** V10 ports verify the actual V10 bytes; legacy V9 ports retain their exact receipt contract. */
export async function verifyFormalReceiptV9(receipt: V9PersistenceReceipt, confirmed: AppDataV9,
  initial: AppDataV9, revision: number, operation?: FormalReceiptOperation,
  verifyV10?: (receipt: V9PersistenceReceipt, confirmed: AppDataV9,
    initial: AppDataV9, revision: number, operation?: FormalReceiptOperation) => Promise<boolean>): Promise<boolean> {
  if (verifyV10) return verifyV10(receipt, confirmed, initial, revision, operation)
  if (receipt.raw !== JSON.stringify(confirmed) || receipt.revision !== revision + 1
    || !receipt.attemptId) return false
  if (!operation) return true
  const backup = receipt.preMutationBackup
  return !!backup && backup.operation === operation && backup.revision === revision
    && backup.rawDocument === JSON.stringify(initial) && !!receipt.mutationAttemptId
    && backup.mutationAttemptId === receipt.mutationAttemptId
    && backup.key === `${V9_AUTO_BACKUP_PREFIX}${receipt.mutationAttemptId}`
    && backup.digest === await fingerprintV7Raw(JSON.stringify(initial))
}
