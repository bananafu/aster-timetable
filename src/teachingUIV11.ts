import { classInTimetable } from './data/classScopeV12'
import type { ReactNode } from 'react'
import type { ScheduleViewPreference } from './lib/scheduleDisplay'
import type { ScheduleDisplayOccurrence } from './lib/scheduleDisplay'
import type { AppDataV11, CourseOutlineV11, TeachingScopeV11, TeachingSessionV11 } from './types/v11'
import type { V11HostSnapshot, createTeachingHostV11 } from './data/teachingHostV11'
import type { V11Receipt } from './data/storageV11'
import { teachingCandidates } from './data/teachingRelationsV10'
import { projectV11ToV9 } from './data/validators/v11'

export type TeachingOperationV11 = (host: ReturnType<typeof createTeachingHostV11>,
  snapshot: V11HostSnapshot) => Promise<V11Receipt>
export interface TeachingShellV11 {
  storageStatus: 'saved' | 'read-error' | 'write-error'
  storageLabel: string
  workspace: ReactNode
  overlays: ReactNode
  busy: boolean
  recordOpen: boolean
  requestNavigation: (intent: () => void) => void
  registerPageExit: (exit: (() => void) | null) => void
  scheduleView?: ScheduleViewPreference
  onScheduleChange: (view: ScheduleViewPreference) => void
  shortcut: (occurrence: ScheduleDisplayOccurrence) => ReactNode
  lessonInfo: (lessonId: string, date: string | null, onProgress: () => void) => ReactNode
}
export const teachingStatusLabel = { unknown: '尚未設定', 'not-started': '未開始',
  'in-progress': '進行中', completed: '已完成' }
export const teachingOutlineNameV11 = (outline: Pick<CourseOutlineV11, 'name'>) => outline.name ?? '未命名課程計畫'
export function teachingTodayV11() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric',
    month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  return ['year', 'month', 'day'].map((key) => parts.find((p) => p.type === key)!.value).join('-')
}
export function teachingScopeV11(data: AppDataV11, projectId: string, timetableId: string,
  classId: string, subjectId: string): TeachingScopeV11 | null {
  const schoolClass = data.classes.find((c) => c.id === classId && c.projectId === projectId && classInTimetable(data, c, timetableId))
  if (!schoolClass || !data.subjects.some((s) => s.id === subjectId && s.projectId === projectId
    && s.timetableId === timetableId) || !data.teachingUnitSubjects.some((r) =>
    r.subjectId === subjectId && r.teachingUnitId === schoolClass.teachingUnitId)) return null
  return { projectId, timetableId, classId, subjectId, teachingUnitId: schoolClass.teachingUnitId }
}
export function teachingCandidatesV11(data: AppDataV11, scope: TeachingScopeV11, date: string) {
  return teachingCandidates({ ...projectV11ToV9(data), schemaVersion: 10,
    unitProgressStates: [], teachingSessions: [] }, scope, date)
}
export function teachingRecordUnitsV11(data: AppDataV11, session: Pick<TeachingSessionV11, 'unitRefs' | 'legacyText'>) {
  return session.unitRefs.map((ref) => {
    const assignment = data.classOutlineAssignments.find((a) => a.id === ref.assignmentId)
    return data.outlineRevisions.find((r) => r.id === assignment?.revisionId)?.chapters
      .flatMap((c) => c.units).find((u) => u.id === ref.unitId)?.name ?? '歷史單元'
  }).join('、') || [session.legacyText?.chapter, session.legacyText?.unit].filter(Boolean).join('／')
}
export function teachingErrorV11(error: unknown) {
  const code = error instanceof Error ? error.message : 'unknown'
  if (code === 'outline-name-required') return '請填寫課程計畫名稱。'
  if (/stale|diverged|source-changed/.test(code)) return '資料或課堂來源已在其他分頁變更。輸入已保留，請先檢查最新資料，重新開啟後再操作。'
  if (/receipt|readback|active-failure|document-failure|preparing-failure/.test(code)) return '無法確認寫入結果。輸入已保留；請先檢查最新紀錄與儲存證據，勿重複送出。'
  if (/backup/.test(code)) return '保護備份失敗，已停止寫入並保留輸入。'
  if (/archived/.test(code)) return '封存學期僅供查閱，無法修改。'
  if (/future/.test(code)) return '無法建立未來的實際授課紀錄。'
  if (/unit-or-content/.test(code)) return '請選擇授課單元或填寫本堂教學內容。'
  if (/basis/.test(code)) return '請選擇當時適用的標準課堂分鐘數。'
  if (/allocation|group-conflict/.test(code)) return '授課時間分配有衝突，請檢查受影響紀錄及分配；原資料與輸入已保留。'
  if (/same-day-assignment/.test(code)) return '同一天已有大綱配置，請選擇另一個生效日期；原配置與歷史保留。'
  if (/reference/.test(code)) return '此內容仍被歷史資料引用，操作已停止。'
  return '目前無法安全完成操作，輸入已保留。請檢查欄位、課堂來源與最新資料後再操作。'
}
