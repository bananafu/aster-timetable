import { fingerprintV7Raw } from './activationV8'
import { migrateV12ToV13, verifyV13Migration } from './migrateV12ToV13'
import { createV12Store } from './v12Store'
import { verifyV12Runtime } from './activationV12'
import { APP_DATA_V12_KEY, V12_ACTIVATION_KEY, V12_LOCAL_PREFIX } from './v12Keys'
import { createTeachingHostV11, type V11HostSnapshot } from './teachingHostV11'
import { checkV11Evidence, initializeFreshV11, type V11Expected, type V11Receipt } from './storageV11'
import { inspectV11Recovery, resolveV11Transaction } from './recoveryV11'
import { v11StorageScope, withV11StorageLock } from './v11StorageScope'
import { createV13Store, isV13DataKey } from './v13Store'
import { hasV13Artifacts, isV13StorageKey, V13_UPGRADE_KEY } from './v13Keys'
import { V11_BACKUP_PREFIX } from './v11Keys'
import type { TeachingStoreV11 } from './v11PreviewFixture'
import { isCompatibleTeachingData } from './validators/v11'
import type { AppDataV11 } from '../types/v11'
const exact = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
type Entry = [string, string]
export interface UpgradePlanV13 {
  namespace: string; owner: { projectId: string; uid: string | null } | null
  sourceExpected: V11Expected | null; sourceEntries: Entry[]; candidateRaw: string | null
  mappings: Array<{ outlineId: string; bindingId: string }>; localEntries: Entry[]; mode: 'migration' | 'fresh' | 'copy'
  identity: `sha256:${string}`
}
interface JournalV13 { kind: 'toki-v13-upgrade'; version: 1; status: 'preparing' | 'ready' | 'rolled-back'
  plan: UpgradePlanV13; receipt: V11Receipt | null; retainedTarget?: Entry[] }
const context = (store: object) => {
  const scope = v11StorageScope(store), owner = scope?.owner
  return { namespace: scope?.id ?? 'formal-local', owner: owner ? { projectId: owner.projectId, uid: owner.uid } : null }
}
export function captureV12SourceEntries(store: TeachingStoreV11): Entry[] {
  const rows: Entry[] = []
  for (let i = 0, length = store.length; i < length; i++) {
    const key = store.key(i)
    if (key === null) throw new Error('upgrade-source-enumeration-changed')
    if (isV13StorageKey(key) || !v11StorageScope(store) && !(key.startsWith('aster-timetable-') || /^toki-v\d+-/.test(key) && !/^toki-v\d+-fixture-source:/.test(key))) continue
    const raw = store.getItem(key)
    if (raw === null || rows.some(([old]) => old === key)) throw new Error('upgrade-source-enumeration-changed')
    rows.push([key, raw])
  }
  return rows.sort(([a], [b]) => a.localeCompare(b))
}
/** Read-only retained V12 source. V13 never rewrites any old physical key. */
export function retainedV12Store(store: TeachingStoreV11) { return createV12Store(store, true) }
function migrateLocalEntries(entries: Entry[]): Entry[] {
  return entries.filter(([key]) => key.startsWith(V12_LOCAL_PREFIX)).map(([key, raw]) => ['toki-v11-teaching-local:' + key.slice(V12_LOCAL_PREFIX.length), raw])
}
const seal = async (value: Omit<UpgradePlanV13, 'identity'>): Promise<UpgradePlanV13> => ({ ...value, identity: await fingerprintV7Raw(JSON.stringify(value)) })
function journal(store: TeachingStoreV11): JournalV13 | null {
  const raw = store.getItem(V13_UPGRADE_KEY)
  return raw === null ? null : JSON.parse(raw)
}
async function verifyLease(store: object) { await v11StorageScope(store)?.transaction?.(async () => undefined) }
function writeJournal(store: TeachingStoreV11, value: JournalV13) {
  const raw = JSON.stringify(value); store.setItem(V13_UPGRADE_KEY, raw)
  if (store.getItem(V13_UPGRADE_KEY) !== raw) throw new Error('upgrade-backup-readback-failed')
}
async function validatePlan(store: TeachingStoreV11, plan: UpgradePlanV13) {
  const { identity, ...content } = plan
  if (!exact(context(store), { namespace: plan.namespace, owner: plan.owner })
    || identity !== await fingerprintV7Raw(JSON.stringify(content)) || !['migration', 'fresh', 'copy'].includes(plan.mode)
    || !Array.isArray(plan.sourceEntries) || plan.sourceEntries.some((e) => !Array.isArray(e) || e.length !== 2 || e.some((v) => typeof v !== 'string') || isV13StorageKey(e[0]))
    || new Set(plan.sourceEntries.map(([k]) => k)).size !== plan.sourceEntries.length) throw new Error('upgrade-owner-or-evidence-invalid')
  if (!Array.isArray(plan.localEntries) || plan.localEntries.some((e) => !Array.isArray(e) || e.length !== 2
    || e.some((v) => typeof v !== 'string') || !e[0].startsWith('toki-v11-teaching-local:'))
    || new Set(plan.localEntries.map(([k]) => k)).size !== plan.localEntries.length) throw new Error('upgrade-invalid-local-evidence')
  if (plan.mode === 'fresh' && (plan.candidateRaw !== null || plan.localEntries.length)
    || plan.mode === 'copy' && (!plan.candidateRaw || JSON.parse(plan.candidateRaw).schemaVersion !== 13 || !isCompatibleTeachingData(JSON.parse(plan.candidateRaw)))) throw new Error('upgrade-invalid-candidate')
  if (plan.mode === 'migration') {
    if (!plan.sourceExpected || !plan.candidateRaw || !verifyV13Migration(JSON.parse(plan.sourceExpected.raw), JSON.parse(plan.candidateRaw))
      || !exact(plan.mappings, JSON.parse(plan.candidateRaw).courseOutlines.map((o: { id: string; currentSubjectBindingId: string }) => ({ outlineId: o.id, bindingId: o.currentSubjectBindingId })))
      || new Map(plan.sourceEntries).get(APP_DATA_V12_KEY) !== plan.sourceExpected.raw
      || new Map(plan.sourceEntries).get(V12_ACTIVATION_KEY) !== plan.sourceExpected.metadataRaw
      || !exact(plan.localEntries, migrateLocalEntries(plan.sourceEntries))) throw new Error('upgrade-invalid-candidate')
  } else if (plan.sourceExpected !== null || plan.mappings.length) throw new Error('upgrade-invalid-source')
}
async function assertSource(store: TeachingStoreV11, plan: UpgradePlanV13, allEntries: boolean) {
  if (plan.sourceExpected) {
    const source = await createTeachingHostV11(retainedV12Store(store)).read()
    if (!exact(source.expected, plan.sourceExpected)) throw new Error('upgrade-source-revision-conflict')
  }
  if (allEntries && !exact(captureV12SourceEntries(store), plan.sourceEntries)) throw new Error('upgrade-source-entries-changed')
}
export async function prepareV13Upgrade(store: TeachingStoreV11): Promise<UpgradePlanV13> {
  if (hasV13Artifacts(store)) throw new Error('upgrade-already-started')
  const source = await verifyV12Runtime(store), before = captureV12SourceEntries(store)
  const candidate = migrateV12ToV13(source.data)
  if (!exact(captureV12SourceEntries(store), before)) throw new Error('upgrade-source-entries-changed')
  return seal({ ...context(store), mode: 'migration', sourceExpected: source.expected, sourceEntries: before,
    candidateRaw: JSON.stringify(candidate), mappings: candidate.courseOutlines.map((o) => ({ outlineId: o.id, bindingId: o.currentSubjectBindingId! })), localEntries: migrateLocalEntries(before) })
}
async function currentReceipt(store: TeachingStoreV11): Promise<V11Receipt> {
  const checked = await checkV11Evidence(store), meta = checked.metadata
  if (checked.status !== 'active' || !checked.raw || !meta) throw new Error('upgrade-receipt-unverified')
  const evidence = JSON.parse(store.getItem(meta.evidenceKey)!)
  return { raw: checked.raw, revision: meta.revision, attemptId: meta.attemptId, evidenceKey: meta.evidenceKey, digest: meta.documentDigest, operation: evidence.operation }
}
/** Only orchestrates the established Host's fresh/import/Recovery transactions; no second writer. */
export async function activateV13Upgrade(store: TeachingStoreV11, plan: UpgradePlanV13, acknowledged: true): Promise<V11Receipt> {
  if (acknowledged !== true) throw new Error('upgrade-confirmation-required')
  plan = JSON.parse(JSON.stringify(plan)) as UpgradePlanV13
  await validatePlan(store, plan)
  return withV11StorageLock(store, () => withV11StorageLock(createV12Store(store, true), async () => {
    await validatePlan(store, plan)
    await assertSource(store, plan, true)
    const old = journal(store), target = createV13Store(store, true)
    if (old && (old.kind !== 'toki-v13-upgrade' || old.version !== 1 || !exact(old.plan, plan))) throw new Error('upgrade-conflicting-activation')
    if (!old && hasV13Artifacts(store)) throw new Error('upgrade-orphan-target')
    if (old?.status === 'ready') { await verifyV13Runtime(store); return currentReceipt(target) }
    if (old?.status === 'rolled-back') throw new Error('upgrade-rolled-back')
    await verifyLease(store)
    writeJournal(store, { kind: 'toki-v13-upgrade', version: 1, status: 'preparing', plan, receipt: null })
    if (!target.length) await initializeFreshV11(target)
    let checked = await checkV11Evidence(target)
    if (checked.status !== 'active') {
      const inspection = await inspectV11Recovery(target)
      if (!inspection.identity || !inspection.canComplete && !(inspection.kind === 'backup-only' && inspection.canAbort)) throw new Error('upgrade-target-needs-recovery')
      // Explicit retry resolves the exact journalled attempt; backup-only imports are aborted before replay.
      await resolveV11Transaction(target, { identity: inspection.identity, action: inspection.kind === 'backup-only' ? 'abort' : 'complete', acknowledged: true })
      checked = await checkV11Evidence(target)
    }
    const host = createTeachingHostV11(target), base = await host.read()
    if (plan.candidateRaw && (base.expected.raw !== plan.candidateRaw || base.expected.revision === 0)) {
      if (base.expected.revision !== 0 || base.data.projects.length) throw new Error('upgrade-target-conflict')
      const prepared = await host.prepareImport(base, plan.candidateRaw)
      await host.importJson(base, plan.candidateRaw, prepared.identity)
    }
    if (plan.candidateRaw && (await host.read()).expected.raw !== plan.candidateRaw) throw new Error('upgrade-candidate-readback-failed')
    for (const [key, raw] of plan.localEntries) {
      const existing = target.getItem(key)
      if (existing !== null && existing !== raw) throw new Error('upgrade-local-conflict')
      target.setItem(key, raw)
      if (target.getItem(key) !== raw) throw new Error('upgrade-local-readback-failed')
    }
    await assertSource(store, plan, true)
    const receipt = await currentReceipt(target)
    await verifyLease(store)
    writeJournal(store, { kind: 'toki-v13-upgrade', version: 1, status: 'ready', plan, receipt })
    await verifyV13Runtime(store)
    return receipt
  }))
}
export async function initializeV13Space(store: TeachingStoreV11, acknowledged: true, copy?: { data: AppDataV11; localEntries: Entry[] }) {
  if (acknowledged !== true) throw new Error('upgrade-confirmation-required')
  const old = journal(store)
  if (old) {
    if (!['fresh', 'copy'].includes(old.plan.mode)) throw new Error('upgrade-migration-required')
    return activateV13Upgrade(store, old.plan, true)
  }
  if (captureV12SourceEntries(store).length || hasV13Artifacts(store)) throw new Error('upgrade-existing-source')
  const plan = await seal({ ...context(store), mode: copy ? 'copy' : 'fresh', sourceExpected: null, sourceEntries: [],
    candidateRaw: copy ? JSON.stringify(copy.data) : null, mappings: [], localEntries: copy?.localEntries ?? [] })
  return activateV13Upgrade(store, plan, true)
}
async function verifyActivationReceipt(store: TeachingStoreV11, saved: JournalV13) {
  const target = createV13Store(store), receipt = saved.receipt
  if (!receipt) throw new Error('upgrade-activation-receipt-invalid')
  // Initial activation evidence is protected from ordinary backup rotation.
  const evidence = JSON.parse(target.getItem(receipt.evidenceKey) ?? 'null')
  if (!evidence || receipt.evidenceKey !== V11_BACKUP_PREFIX + receipt.attemptId
    || receipt.revision !== (saved.plan.candidateRaw ? 1 : 0) || receipt.operation !== (saved.plan.candidateRaw ? 'import-json' : 'fresh')
    || evidence.operation !== receipt.operation || evidence.nextRaw !== receipt.raw || evidence.nextDigest !== receipt.digest || evidence.attemptId !== receipt.attemptId
    || await fingerprintV7Raw(receipt.raw) !== receipt.digest || saved.plan.candidateRaw && saved.plan.candidateRaw !== receipt.raw) throw new Error('upgrade-activation-receipt-invalid')
}
export async function verifyV13Runtime(store: TeachingStoreV11): Promise<V11HostSnapshot> {
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (!key || isV13StorageKey(key) && key !== V13_UPGRADE_KEY && !isV13DataKey(key)) throw new Error('upgrade-unknown-v13-evidence')
  }
  const saved = journal(store)
  if (!saved || saved.kind !== 'toki-v13-upgrade' || saved.version !== 1 || saved.status !== 'ready' || !saved.receipt) throw new Error('upgrade-activation-incomplete')
  await validatePlan(store, saved.plan); await assertSource(store, saved.plan, false)
  await verifyActivationReceipt(store, saved)
  const target = createV13Store(store), receipt = saved.receipt
  const snapshot = await createTeachingHostV11(target).read()
  if (snapshot.data.schemaVersion !== 13 || snapshot.expected.revision < receipt.revision) throw new Error('upgrade-runtime-version-invalid')
  return snapshot
}
export async function rollbackV13Upgrade(store: TeachingStoreV11, expected: V11Expected, acknowledged: true) {
  expected = { ...expected }
  if (acknowledged !== true) throw new Error('upgrade-confirmation-required')
  return withV11StorageLock(store, async () => {
    const saved = journal(store)
    if (!saved || saved.status !== 'ready' || !saved.receipt || saved.plan.mode !== 'migration') throw new Error('upgrade-no-retained-source')
    await validatePlan(store, saved.plan); await assertSource(store, saved.plan, true); await verifyActivationReceipt(store, saved)
    const target = createV13Store(store, true)
    return withV11StorageLock(target, async () => {
      const current = await createTeachingHostV11(target).read()
      if (!exact(current.expected, expected)) throw new Error('upgrade-stale-rollback')
      if (current.expected.raw !== saved.receipt!.raw || current.expected.revision !== saved.receipt!.revision) throw new Error('V13 已有新修改，不能無損直接降級至 V12。')
      const retainedTarget: Entry[] = Array.from({ length: target.length }, (_, i) => { const key = target.key(i)!; return [key, target.getItem(key)!] })
      writeJournal(store, { ...saved, status: 'rolled-back', retainedTarget })
      return createTeachingHostV11(retainedV12Store(store)).read()
    })
  })
}
export function pendingV13Upgrade(store: TeachingStoreV11) { return journal(store) }
export async function resumeV13Upgrade(store: TeachingStoreV11, identity: string, acknowledged: true) {
  const saved = journal(store)
  if (!saved || saved.plan.identity !== identity || saved.status !== 'preparing') throw new Error('upgrade-stale-confirmation')
  return activateV13Upgrade(store, saved.plan, acknowledged)
}

export async function recoverV13Transaction(store: TeachingStoreV11, identity: `sha256:${string}`, action: 'complete' | 'restore' | 'abort', acknowledged: true) {
  const saved = journal(store)
  if (!saved || saved.status !== 'ready' || acknowledged !== true) throw new Error('upgrade-recovery-confirmation-required')
  await validatePlan(store, saved.plan); await assertSource(store, saved.plan, false)
  await resolveV11Transaction(createV13Store(store, true), { identity, action, acknowledged })
  return verifyV13Runtime(store)
}

export async function reactivateRetainedV13(store: TeachingStoreV11, expected: V11Expected, acknowledged: true) {
  expected = { ...expected }
  if (acknowledged !== true) throw new Error('upgrade-confirmation-required')
  return withV11StorageLock(store, async () => {
    const saved = journal(store)
    if (!saved || saved.status !== 'rolled-back') throw new Error('upgrade-not-rolled-back')
    await validatePlan(store, saved.plan); await assertSource(store, saved.plan, false); await verifyActivationReceipt(store, saved); await verifyLease(store)
    const target = createV13Store(store, true)
    return withV11StorageLock(target, async () => {
      const current = await createTeachingHostV11(target).read()
      if (!exact(current.expected, expected)) throw new Error('upgrade-stale-confirmation')
      writeJournal(store, { ...saved, status: 'ready' })
      return verifyV13Runtime(store)
    })
  })
}
export function exportV13RecoveryBundle(store: TeachingStoreV11) {
  const legacyKeys = new Set(captureV12SourceEntries(store).map(([key]) => key))
  const all: Entry[] = []
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (!key || !legacyKeys.has(key) && !isV13StorageKey(key)) continue
    const raw = store.getItem(key)
    if (raw === null) throw new Error('upgrade-recovery-export-changed')
    all.push([key, raw])
  }
  return JSON.stringify({ kind: 'toki-v13-recovery', version: 1, ...context(store), entries: all })
}
