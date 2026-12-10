import type { AppDataV10 } from '../types/v10'
import type { AppDataV11, TeachingTimeGroupV11 } from '../types/v11'
import { isCompatibleAppDataV10 } from './validators/v10'
import { isCompatibleAppDataV11 } from './validators/v11'

/** Bijective for source session IDs; candidate validation still rejects collisions with other IDs. */
function legacyGroupId(id: string): string {
  const head = ((Number.parseInt(id.slice(0, 8), 16) ^ 0xa11c0a7e) >>> 0).toString(16).padStart(8, '0')
  return `${head}${id.slice(8)}`
}

/** Pure, repeatable candidate construction. No clock, storage, or guessed history. */
export function migrateV10ToV11Candidate(source: AppDataV10): AppDataV11 {
  if (!isCompatibleAppDataV10(source)) throw new Error('invalid-v10-source')
  const preserved = structuredClone(source)
  const teachingTimeGroups: TeachingTimeGroupV11[] = preserved.teachingSessions.map((session) => ({
    id: legacyGroupId(session.id), projectId: session.projectId, timetableId: session.timetableId,
    teachingUnitId: session.teachingUnitId, classId: session.classId, subjectId: session.subjectId,
    association: { kind: 'lesson', lesson: structuredClone(session.lesson) },
    sourceLesson: structuredClone(session.originalLesson), snapshot: { kind: 'legacy-unknown' },
    standardMinutes: null, standardSource: 'legacy-unknown', allocationMode: 'legacy-unverified',
    unitMinutes: [], allocationHistory: [], timeHistory: [], createdAt: session.createdAt, updatedAt: session.updatedAt,
  }))
  const candidate: AppDataV11 = {
    ...preserved, schemaVersion: 11,
    unitProgressStates: preserved.unitProgressStates.map((state) => ({ ...state, kind: 'legacy-text' })),
    teachingSessions: preserved.teachingSessions.map((session) => {
      const { chapter, unit, ...legacy } = session
      return { ...legacy, timeGroupId: legacyGroupId(session.id), unitRefs: [],
        legacyText: { chapter, unit }, nextPlan: null, audit: [] }
    }),
    courseOutlines: [], outlineRevisions: [], classOutlineAssignments: [], teachingTimeGroups,
  }
  if (!isCompatibleAppDataV11(candidate)) throw new Error('invalid-v11-candidate')
  return candidate
}
