import type { SpaceOwner } from '../data/accountSpacesV11'
import { accountSpacePrefix } from '../data/accountSpacesV11'
import type { SyncEnvelope } from './syncEnvelope'

/** R6-2B must implement these immutable operations in appDataFolder with drive.appdata scope.
 * putIfAbsent is logical idempotence by snapshot ID, not a Drive-wide atomic CAS.
 * A real adapter may create duplicate physical files after a lost response; list must collapse
 * byte-identical duplicates and reject conflicting copies of one snapshot ID. */
export interface CloudSnapshotAdapter {
  list(owner: SpaceOwner, signal: AbortSignal): Promise<SyncEnvelope[]>
  putIfAbsent(snapshot: SyncEnvelope, signal: AbortSignal): Promise<void>
}

type Fault = 'list' | 'put' | 'response-lost'
const clone = <T>(value: T): T => structuredClone(value)

/** Shared by independent simulated devices. Faults and delays are deterministic and one-shot. */
export class SimulatedCloudAdapter implements CloudSnapshotAdapter {
  private readonly objects = new Map<string, Map<string, SyncEnvelope>>()
  private delayMs = 0
  private faults: Fault[] = []
  setDelay(ms: number) { this.delayMs = ms }
  failNext(fault: Fault) { this.faults.push(fault) }
  private async wait(signal: AbortSignal) {
    if (signal.aborted) throw new Error('sync-session-revoked')
    if (this.delayMs) await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, this.delayMs)
      const abort = () => { clearTimeout(timer); reject(new Error('sync-session-revoked')) }
      signal.addEventListener('abort', abort, { once: true })
    })
    if (signal.aborted) throw new Error('sync-session-revoked')
  }
  private take(fault: Fault) {
    const index = this.faults.indexOf(fault)
    if (index < 0) return false
    this.faults.splice(index, 1)
    return true
  }
  async list(owner: SpaceOwner, signal: AbortSignal) {
    await this.wait(signal)
    if (this.take('list')) throw new Error('sync-network-failure')
    return [...(this.objects.get(accountSpacePrefix(owner))?.values() ?? [])].map(clone)
  }
  async putIfAbsent(snapshot: SyncEnvelope, signal: AbortSignal) {
    await this.wait(signal)
    if (this.take('put')) throw new Error('sync-network-failure')
    const key = accountSpacePrefix(snapshot.owner)
    let records = this.objects.get(key)
    if (!records) { records = new Map(); this.objects.set(key, records) }
    const current = records.get(snapshot.snapshotId)
    if (current && JSON.stringify(current) !== JSON.stringify(snapshot)) throw new Error('sync-snapshot-id-collision')
    records.set(snapshot.snapshotId, clone(snapshot))
    if (this.take('response-lost')) throw new Error('sync-response-lost')
  }
  /** Simulation controls never appear on the production adapter contract. */
  removeForTest(owner: SpaceOwner, snapshotId: string) { this.objects.get(accountSpacePrefix(owner))?.delete(snapshotId) }
  replaceForTest(snapshot: SyncEnvelope, bucket: SpaceOwner = snapshot.owner) { this.objects.get(accountSpacePrefix(bucket))?.set(snapshot.snapshotId, clone(snapshot)) }
}
