import { registerV11StorageScope, v11StorageScope } from './v11StorageScope'
import { createV9LocalPreviewFixture } from './v9LocalPreviewFixture'
import { migrateV9ToV10Candidate } from './migrateV9ToV10'
import { migrateV10ToV11Candidate } from './migrateV10ToV11'
import { createOutlineV11, assignOutlineV11 } from './teachingDomainV11'
import { createTeachingHostV11 } from './teachingHostV11'
import { initializeFreshV11, importAppDataV11, prepareV11Replacement } from './storageV11'

// DEV composition supplies this namespace; canonical keys remain unchanged behind the port.
export const V11_PREVIEW_PREFIX = 'toki-disposable-v11-preview:'
export type TeachingStoreV11 = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
export function scopedV11PreviewStore(backend: TeachingStoreV11): TeachingStoreV11 {
  const keys = () => Array.from({ length: backend.length }, (_, i) => backend.key(i))
    .filter((key): key is string => !!key?.startsWith(V11_PREVIEW_PREFIX))
  const store: TeachingStoreV11 = {
    get length() { return keys().length },
    key: (i) => keys()[i]?.slice(V11_PREVIEW_PREFIX.length) ?? null,
    getItem: (key) => backend.getItem(V11_PREVIEW_PREFIX + key),
    setItem: (key, value) => backend.setItem(V11_PREVIEW_PREFIX + key, value),
    removeItem: (key) => backend.removeItem(V11_PREVIEW_PREFIX + key),
  }
  registerV11StorageScope(store, { id: V11_PREVIEW_PREFIX, lockName: `${V11_PREVIEW_PREFIX}transaction`,
    acceptsEvent: (key) => key === null || key.startsWith(V11_PREVIEW_PREFIX) })
  return store
}

export function createV11PreviewFixture() {
  let data = migrateV10ToV11Candidate(migrateV9ToV10Candidate(createV9LocalPreviewFixture()))
  const projectId = data.activeProjectId!
  const at = '2026-03-01T00:00:00.000Z'
  const id = () => crypto.randomUUID()
  const outlineId = id(), revisionId = id()
  data = createOutlineV11(data, { name: 'Test plan', id: outlineId, revisionId, projectId,
    timetableId: 'preview-timetable-a', subjectId: 'preview-subject-a', at,
    chapters: [{ id: id(), name: '閱讀與表達', note: '', plannedLessons: 12, order: 0,
      units: [{ id: id(), name: '閱讀理解', note: '', plannedLessons: 4, order: 0 },
        { id: id(), name: '文章結構', note: '', plannedLessons: 6, order: 1 }] }] })
  // Keep this pre-R5 fixture unnamed to exercise lossless legacy reads and teacher naming.
  data = { ...data, courseOutlines: data.courseOutlines.map(({ name: legacyName, ...outline }) => { void legacyName; return outline }) }
  for (const classId of ['preview-class-a', 'preview-class-b']) {
    const schoolClass = data.classes.find((c) => c.id === classId)!
    data = assignOutlineV11(data, { id: id(), scope: { projectId,
      timetableId: 'preview-timetable-a', subjectId: 'preview-subject-a', classId,
      teachingUnitId: schoolClass.teachingUnitId }, outlineId, revisionId,
      effectiveStart: '2026-03-01', at, confirmed: true, expectedAffectedIds: [] })
  }
  // An unassigned class exercises the approved empty-outline/free-text flow.
  data = { ...data, classes: [...data.classes, { ...data.classes[0], id: 'preview-class-empty', name: '七年二班' }] }
  return data
}

export async function initializeV11PreviewFixture(store: TeachingStoreV11) {
  return navigator.locks.request(`${v11StorageScope(store)?.id ?? V11_PREVIEW_PREFIX}initialize`, { mode: 'exclusive' }, async () => {
  // Existing/incomplete evidence is never replaced or silently reset.
  if (store.length !== 0) return
  await initializeFreshV11(store)
  const snapshot = await createTeachingHostV11(store).read()
  const raw = JSON.stringify(createV11PreviewFixture())
  const preview = await prepareV11Replacement(store, raw, snapshot.expected)
  await importAppDataV11(store, snapshot.data, raw, snapshot.expected,
    { identity: preview.identity, acknowledged: true })
  })
}
