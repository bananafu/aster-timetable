import type { AppDataV11, AppDataV13 } from '../types/v11'
import { isCompatibleTeachingData } from './validators/v11'
export function migrateV12ToV13(data: AppDataV11, id: () => string = () => crypto.randomUUID()): AppDataV13 {
  if (data.schemaVersion !== 12 || !isCompatibleTeachingData(data)) throw new Error('invalid-v12-source')
  const bindings = data.courseOutlines.map((o) => ({ id: id(), outlineId: o.id, subjectId: o.subjectId,
    previousBindingId: null, effectiveFrom: null, createdAt: o.createdAt }))
  const next = { ...structuredClone(data), schemaVersion: 13 as const, outlineSubjectBindings: bindings,
    courseOutlines: data.courseOutlines.map((o) => ({ ...o, currentSubjectBindingId: bindings.find((b) => b.outlineId === o.id)!.id })),
    classOutlineAssignments: data.classOutlineAssignments.map((a) => ({ ...a, subjectBindingId: bindings.find((b) => b.outlineId === a.outlineId)!.id })) } as AppDataV13
  if (!verifyV13Migration(data, next)) throw new Error('invalid-v13-candidate')
  return next
}
export function verifyV13Migration(source: AppDataV11, target: AppDataV11) {
  if (source.schemaVersion !== 12 || target.schemaVersion !== 13 || !isCompatibleTeachingData(source) || !isCompatibleTeachingData(target)) return false
  if (target.outlineSubjectBindings!.length !== source.courseOutlines.length || target.outlineSubjectBindings!.some((b) => b.previousBindingId !== null || b.effectiveFrom !== null)) return false
  const { outlineSubjectBindings, ...rest } = target; void outlineSubjectBindings
  const restored = { ...rest, schemaVersion: 12,
    courseOutlines: target.courseOutlines.map(({ currentSubjectBindingId, ...o }) => { void currentSubjectBindingId; return o }),
    classOutlineAssignments: target.classOutlineAssignments.map(({ subjectBindingId, ...a }) => { void subjectBindingId; return a }) }
  return JSON.stringify(source) === JSON.stringify(restored)
}
