import { checkV10Evidence, parseAppDataV10Raw } from './data/storageV10'
import { mergeV9ResultIntoV10, projectV10ToV9, receiptProjectsToV9 } from './data/v10Projection'
import type { FormalV9HostPort } from './formalRuntime'
import type { FormalReceiptOperation } from './formalReceiptV9'
import type { V9PersistenceReceipt } from './data/storageV9'
import type { AppDataV9 } from './types/v9'
import type { AppDataV10 } from './types/v10'
import type { useAppDataV10 } from './hooks/useAppDataV10'

type V10Host = ReturnType<typeof useAppDataV10>

/** A real V10 receipt is checked against persisted V10 bytes and its exact pre-write evidence. */
async function verifyV10ProjectedReceipt(receipt: V9PersistenceReceipt, confirmed: AppDataV9,
  initial: AppDataV9, revision: number, operation?: FormalReceiptOperation): Promise<boolean> {
  try {
    const checked = await checkV10Evidence(localStorage)
    if (checked.status !== 'active' || !checked.metadata || checked.raw !== receipt.raw
      || checked.metadata.revision !== revision + 1 || checked.metadata.attemptId !== receipt.attemptId
      || !receiptProjectsToV9(receipt.raw, confirmed)) return false
    const key = checked.metadata.evidenceKey
    const evidenceRaw = localStorage.getItem(key)
    if (!evidenceRaw) return false
    const evidence = JSON.parse(evidenceRaw) as { attemptId?: string; operation?: string;
      previousRaw?: string; nextRaw?: string; nextDigest?: string }
    if (evidence.attemptId !== receipt.attemptId || evidence.operation !== (operation ?? 'ordinary-update')
      || evidence.nextRaw !== receipt.raw || evidence.nextDigest !== checked.metadata.documentDigest
      || typeof evidence.previousRaw !== 'string') return false
    const before = parseAppDataV10Raw(evidence.previousRaw)
    const after = parseAppDataV10Raw(receipt.raw)
    return JSON.stringify(projectV10ToV9(before)) === JSON.stringify(initial)
      && JSON.stringify([before.unitProgressStates, before.teachingSessions])
        === JSON.stringify([after.unitProgressStates, after.teachingSessions])
  } catch { return false }
}

/** V9 domain operations run on a temporary projection; only the V10 Host commits. */
export function toFormalV10HostPort(host: V10Host): FormalV9HostPort {
  const data = host.data ? projectV10ToV9(host.data) : null
  const produceV10 = (produce: (current: AppDataV9) => AppDataV9) =>
    (current: AppDataV10) => mergeV9ResultIntoV10(current, produce(projectV10ToV9(current)))
  return {
    document: data,
    status: host.status === 'active' ? 'active' : 'conflict',
    writable: host.writable,
    pending: host.pending,
    receipt: host.receipt,
    revision: host.revision,
    errorCode: host.status === 'active' ? null : host.status,
    update: (produce) => host.update(produceV10(produce)),
    updateHighRisk: (produce, operation) => host.updateHighRisk(produceV10(produce), operation),
    deleteResolvedEventInternal: host.deleteResolvedEventInternal,
    verifyProjectedReceipt: verifyV10ProjectedReceipt,
  }
}
