import { createTeachingHostV11 } from './teachingHostV11'
import { initializeV11PreviewFixture, scopedV11PreviewStore, type TeachingStoreV11 } from './v11PreviewFixture'
import { scopedV12PreviewStore, v12FixtureSourceBackend, V12_PREVIEW_PREFIX } from './v12PreviewStore'
import { classMigrationStatusV12, prepareClassMigrationV12, confirmClassMigrationV12, verifyMigrationEvidenceV12 } from './classMigrationV12'
import { registerV11StorageScope } from './v11StorageScope'

/** Opt-in synthetic-only setup. Never reads the user's existing anonymous or Google-account source. */
export async function initializeClassPreviewV12(backend: TeachingStoreV11) {
  return navigator.locks.request(V12_PREVIEW_PREFIX + 'fixture-initialize', { mode: 'exclusive' }, async () => {
    const target = scopedV12PreviewStore(backend)
    if (classMigrationStatusV12(backend) === 'rolled-back') throw new Error('此隔離遷移已回復；來源與目標證據均已保留。')
    const source = scopedV11PreviewStore(v12FixtureSourceBackend(backend))
    registerV11StorageScope(source, { id: 'toki-v12-fixture-source', lockName: 'toki-v12-fixture-source:transaction', acceptsEvent: () => false })
    if (target.length) {
      if (!await verifyMigrationEvidenceV12(backend, source)) throw new Error('遷移尚未確認完成或證據不符。')
      await createTeachingHostV11(target).read(); return
    }
    await initializeV11PreviewFixture(source)
    const before = await createTeachingHostV11(source).read()
    // This ID is part of the synthetic fixture's declared unassigned class, not a user's inferred ownership.
    const preview = await prepareClassMigrationV12(before, { 'preview-class-empty': ['preview-timetable-a'] })
    await confirmClassMigrationV12(backend, source, preview, true)
  })
}
