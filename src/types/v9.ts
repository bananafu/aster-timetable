import type { AppDataV8, ResolvedCalendarEventV8, SubjectV8, TimetableProject,
  UnresolvedCalendarEventV8 } from './v4'

/** null means that the user has not configured a term; never infer one. */
export type ProjectV9 = Omit<TimetableProject, 'term'> & { term: TimetableProject['term'] | null }

/** Internal persisted contract for Toki V8's teacher-owned Subject library. */
export type SubjectV9 = SubjectV8 & { timetableId: string }

type EventBaseV9 = Omit<ResolvedCalendarEventV8, 'type' | 'startTime' | 'endTime'>
export type ResolvedCalendarEventV9 =
  | (EventBaseV9 & { type: 'meeting' | 'task'; startTime: string; endTime: string;
      endDate?: never; allDay?: never })
  | (EventBaseV9 & { type: 'activity'; endDate?: string; allDay?: false;
      startTime: string; endTime: string })
  | (EventBaseV9 & { type: 'activity'; endDate?: string; allDay: true;
      startTime?: never; endTime?: never })
export type CalendarEventV9 = ResolvedCalendarEventV9
  | (UnresolvedCalendarEventV8 & { endDate?: never; allDay?: never })

export type AppDataV9 = Omit<AppDataV8, 'schemaVersion' | 'subjects' | 'projects' | 'events'> & {
  schemaVersion: 9
  projects: ProjectV9[]
  subjects: SubjectV9[]
  events: CalendarEventV9[]
}
