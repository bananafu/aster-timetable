import type { AppDataV10, TeachingSessionHistoryV10, TeachingSessionLessonRefV10 } from './v10'

export interface TeachingScopeV11 {
  projectId: string
  timetableId: string
  teachingUnitId: string
  classId: string
  subjectId: string
}

export interface CourseOutlineV11 {
  id: string
  /** Mutable plan metadata; absent only for legacy unnamed plans. */
  name?: string
  projectId: string
  timetableId: string
  /** V13 immutable origin; current Subject is resolved exclusively from the binding pointer. */
  subjectId: string
  currentSubjectBindingId?: string
  currentRevisionId: string
  createdAt: string
}
export interface OutlineUnitV11 {
  id: string
  name: string
  note: string
  plannedLessons?: number
  order: number
}
export interface OutlineChapterV11 extends OutlineUnitV11 { units: OutlineUnitV11[] }
export interface OutlineRevisionV11 {
  id: string
  outlineId: string
  createdAt: string
  chapters: OutlineChapterV11[]
}
export interface ClassOutlineAssignmentV11 extends TeachingScopeV11 {
  id: string
  outlineId: string
  revisionId: string
  subjectBindingId?: string
  effectiveStart: string
  effectiveEnd?: string
  createdAt: string
}
export type UnitStatusV11 = 'not-started' | 'in-progress' | 'completed'
interface ProgressBaseV11 extends TeachingScopeV11 {
  id: string
  status: UnitStatusV11
  createdAt: string
  updatedAt: string
}
export type UnitProgressStateV11 =
  | (ProgressBaseV11 & { kind: 'outline-unit'; assignmentId: string; unitId: string })
  | (ProgressBaseV11 & { kind: 'legacy-text'; chapter: string; unit: string })

export interface SessionUnitRefV11 { assignmentId: string; unitId: string }
export interface TeachingAuditV11 {
  at: string
  action: 'create' | 'edit' | 'cancel' | 'restore' | 'relink' | 'time-correction' | 'delete'
  previousRaw: string | null
  detail: string
}
export interface TeachingSessionV11 extends TeachingScopeV11 {
  id: string
  date: string
  lesson: TeachingSessionLessonRefV10 | null
  originalLesson: TeachingSessionLessonRefV10 | null
  timeGroupId: string
  unitRefs: SessionUnitRefV11[]
  legacyText?: { chapter: string; unit: string }
  content: string
  note: string
  nextPlan: string | null
  status: 'active' | 'cancelled'
  createdAt: string
  updatedAt: string
  history: TeachingSessionHistoryV10[]
  audit: TeachingAuditV11[]
}

export type TimeSnapshotV11 =
  | { kind: 'scheduled'; startTime: string; endTime: string; timezone: 'Asia/Taipei'; durationMinutes: number; capturedAt: string }
  | { kind: 'unlinked-minutes'; durationMinutes: number }
  | { kind: 'none' }
  | { kind: 'legacy-unknown' }
export interface AllocationEvidenceV11 {
  at: string
  action: 'create' | 'auto' | 'manual' | 'orphan' | 'restore' | 'time-correction'
  previous: Array<SessionUnitRefV11 & { minutes: number }>
  next: Array<SessionUnitRefV11 & { minutes: number }>
}
export interface TeachingTimeGroupV11 extends TeachingScopeV11 {
  id: string
  association: { kind: 'lesson'; lesson: TeachingSessionLessonRefV10 }
    | { kind: 'unlinked'; sessionId: string }
  sourceLesson: TeachingSessionLessonRefV10 | null
  snapshot: TimeSnapshotV11
  standardMinutes: number | null
  standardSource: 'configuration' | 'teacher' | 'legacy-unknown'
  allocationMode: 'auto' | 'manual' | 'legacy-unverified'
  unitMinutes: Array<SessionUnitRefV11 & { minutes: number }>
  allocationHistory: AllocationEvidenceV11[]
  timeHistory: Array<{ at: string; previousSnapshot: TimeSnapshotV11; previousStandardMinutes: number | null;
    nextSnapshot: TimeSnapshotV11; nextStandardMinutes: number | null }>
  createdAt: string
  updatedAt: string
  retiredAt?: string
}

export type AppDataV11 = Omit<AppDataV10, 'schemaVersion' | 'unitProgressStates' | 'teachingSessions'> & {
  /** One teaching Host supports the versioned V11/V12/V13 contracts. */
  schemaVersion: 11 | 12 | 13
  unitProgressStates: UnitProgressStateV11[]
  teachingSessions: TeachingSessionV11[]
  outlineSubjectBindings?: OutlineSubjectBindingV13[]
  courseOutlines: CourseOutlineV11[]
  outlineRevisions: OutlineRevisionV11[]
  classOutlineAssignments: ClassOutlineAssignmentV11[]
  teachingTimeGroups: TeachingTimeGroupV11[]
}

/** Local-only state. Neither field participates in AppDataV11 or teaching totals. */
export interface TeachingPreferencesLocalV1 {
  version: 1; projectId: string; timetableId: string
  view: 'class' | 'compare' | 'timeline'; classId: string | null; subjectId: string | null
  sort: 'newest' | 'oldest'; includeCancelled: boolean; updatedAt: string
}
export interface TeachingDraftLocalV1 {
  version: 1; draftId: string; projectId: string; timetableId: string
  classId: string; subjectId: string; mode: 'create' | 'edit'; recordId?: string
  baseRevision: number; baseDigest: string; lessonSourceDigest: string | null
  updatedAt: string; payload: Record<string, unknown>
}

export type AppDataV12 = AppDataV11 & { schemaVersion: 12; classes: Array<AppDataV11['classes'][number] & { timetableId: string }> }

export interface OutlineSubjectBindingV13 {
  id: string; outlineId: string; subjectId: string | null; previousBindingId: string | null
  effectiveFrom: string | null; createdAt: string
}
export type AppDataV13 = AppDataV11 & { schemaVersion: 13; outlineSubjectBindings: OutlineSubjectBindingV13[];
  courseOutlines: Array<CourseOutlineV11 & { currentSubjectBindingId: string }>;
  classOutlineAssignments: Array<ClassOutlineAssignmentV11 & { subjectBindingId: string }>;
  classes: Array<AppDataV11['classes'][number] & { timetableId: string }> }
