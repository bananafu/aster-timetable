import { fingerprintV7Raw } from './data/activationV8'
import { parseAppDataV10Raw, type V10Receipt } from './data/storageV10'
import type { AppDataV10 } from './types/v10'

type Digest = `sha256:${string}`
export interface V10ImportCandidate {
  fileName: string
  raw: string
  digest: Digest
  identity: string
  document: AppDataV10
}
export interface V10ExportSnapshot { raw: string; digest: Digest; revision: number }
export interface V10JsonHostPort {
  exportVerified(): Promise<V10ExportSnapshot>
  importValidated(raw: string): Promise<V10Receipt>
}

/** Validation never repairs, merges, or silently converts an older JSON version. */
export async function parseV10JsonCandidate(fileName: string, raw: string): Promise<V10ImportCandidate> {
  const document = parseAppDataV10Raw(raw)
  const digest = await fingerprintV7Raw(raw)
  return Object.freeze({ fileName, raw, digest, identity: `${digest}:${raw.length}`, document })
}

export function createFormalV10JsonTransfer(host: V10JsonHostPort) {
  let pending = false
  return Object.freeze({
    exportVerified: () => host.exportVerified(),
    prepareImport: async (fileName: string, raw: string) => ({
      candidate: await parseV10JsonCandidate(fileName, raw), baseline: await host.exportVerified(),
    }),
    confirmImport: async (prepared: { candidate: V10ImportCandidate; baseline: V10ExportSnapshot },
      identity: string, acknowledged: boolean) => {
      if (pending) throw new Error('duplicate-import')
      if (!acknowledged) throw new Error('confirmation-required')
      if (identity !== prepared.candidate.identity) throw new Error('candidate-changed')
      pending = true
      try {
        const current = await host.exportVerified()
        if (current.raw !== prepared.baseline.raw || current.digest !== prepared.baseline.digest
          || current.revision !== prepared.baseline.revision) throw new Error('stale-import-preview')
        const receipt = await host.importValidated(prepared.candidate.raw)
        if (receipt.raw !== prepared.candidate.raw || receipt.digest !== prepared.candidate.digest
          || receipt.revision !== current.revision + 1 || receipt.operation !== 'import-json') {
          throw new Error('import-receipt-mismatch')
        }
        const readback = await host.exportVerified()
        if (readback.raw !== receipt.raw || readback.digest !== receipt.digest
          || readback.revision !== receipt.revision) throw new Error('import-readback-mismatch')
        return receipt
      } finally { pending = false }
    },
  })
}
