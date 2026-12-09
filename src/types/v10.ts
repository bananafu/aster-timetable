import type { AppDataV9 } from './v9'

export type UnitProgressStatusV10 = 'not-started' | 'in-progress' | 'completed'
export interface UnitProgressStateV10 {
  id: string
  projectId: string
  timetableId: string
  teachingUnitId: string
  classId: string
  subjectId: string
  chapter: string
  unit: string
  status: UnitProgressStatusV10
  createdAt: string
  updatedAt: string
}

export interface TeachingSessionLessonRefV10 {
  kind: 'recurring' | 'one-off'
  lessonId: string
  occurrenceDate: string
  overrideId?: string
}
export interface TeachingSessionHistoryV10 {
  at: string
  action: 'edit' | 'cancel' | 'restore' | 'relink'
  previousLesson?: TeachingSessionLessonRefV10
  nextLesson?: TeachingSessionLessonRefV10
}
export interface TeachingSessionV10 {
  id: string
  projectId: string
  timetableId: string
  teachingUnitId: string
  classId: string
  subjectId: string
  date: string
  lesson: TeachingSessionLessonRefV10
  originalLesson: TeachingSessionLessonRefV10
  chapter: string
  unit: string
  content: string
  note: string
  status: 'active' | 'cancelled'
  createdAt: string
  updatedAt: string
  history: TeachingSessionHistoryV10[]
}

/** Existing V9 entities remain byte-for-byte identical in a V10 candidate. */
export type AppDataV10 = Omit<AppDataV9, 'schemaVersion'> & {
  schemaVersion: 10
  unitProgressStates: UnitProgressStateV10[]
  teachingSessions: TeachingSessionV10[]
}
