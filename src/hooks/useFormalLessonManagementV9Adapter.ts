import { classInTimetable } from '../data/classScopeV12'
import { useCallback, useRef, useState } from 'react'
import type { LessonDraftV4 } from '../data/lessonsV4'
import { createFormalLessonManagementV9Controller, FormalLessonV9Error,
  type FormalLessonV9Result } from '../formalLessonManagementV9'
import type { FormalV9HostPort } from '../formalRuntime'
import type { FormalProjectTimetableV9Selection } from '../formalProjectTimetableV9'
import type { AppDataV8 } from '../types'
import type { AppDataV9 } from '../types/v9'
import { asV8ValidationProjection } from '../data/validators/v9'
import type { FixedLessonPersistencePort, SwapOccurrenceCandidate,
  PermanentSwapRequest, SwapOccurrenceRequest } from '../components/LessonEditor'
import type { OneOffLessonPersistencePort, OneOffSaveRequest } from '../components/OneOffLessonEditor'
import { fromDateKey, toDateKey } from '../lib/date'
import { resolveV9Day } from '../lib/scheduleV9'
import { endRecurringLessonFromDateV9, getOneOffLessonConflictsV9, permanentlySwapLessonsV9,
  replaceSwapGroupV9, revokeSwapGroupV9,
  validateSwapGroupV9,
  swapOccurrencesV9 } from '../data/lessonMutationsV9'

const uid = () => crypto.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (value) => {
  const random = Math.floor(Math.random() * 16)
  return (value === 'x' ? random : (random & 0x3) | 0x8).toString(16)
})

export interface FormalLessonEditorV9Session {
  readonly data: AppDataV8
  lessonId: string | null
  occurrenceDate: string | null
  occurrenceOverrideId: string | null
  teachingUnitId: string | null
  port: FixedLessonPersistencePort
}

export interface FormalOneOffLessonEditorV9Session {
  readonly data: AppDataV8
  oneOffLessonId: string | null
  port: OneOffLessonPersistencePort
}

function toDraft(draft: LessonDraftV4) {
  return { projectId: draft.projectId, timetableId: draft.timetableId!,
    teachingUnitId: draft.teachingUnitId, subjectId: draft.subjectId, classId: draft.classId,
    day: draft.day, periodId: draft.periodId, weekPattern: draft.weekPattern, room: draft.room }
}

/** Resource managers may advance these collections while an editor draft remains open. */
function lessonSessionBaseline(document: AppDataV9): string {
  return JSON.stringify({ ...document, subjects: [], teachingUnitSubjects: [], classes: [] })
}

export function toFormalLessonEditorDataV9(document: AppDataV9,
  selection: FormalProjectTimetableV9Selection, lessonId: string | null = null): AppDataV8 | null {
  const project = document.projects.find((item) => item.id === selection.projectId && !item.archivedAt)
  const timetable = document.timetables.find((item) => item.id === selection.timetableId
    && item.projectId === selection.projectId)
  const lesson = lessonId ? document.recurringLessons.find((item) => item.id === lessonId
    && item.projectId === selection.projectId && item.timetableId === selection.timetableId) : null
  if (!project || project.term === null || !timetable || (lessonId && !lesson)) return null
  const unitIds = new Set(document.teachingUnits
    .filter((item) => item.projectId === project.id && (!lesson || item.id === lesson.teachingUnitId))
    .map((item) => item.id))
  const schoolIds = new Set(document.teachingUnits.filter((item) => unitIds.has(item.id)).map((item) => item.schoolId))
  const subjectIds = new Set(document.subjects
    .filter((item) => item.projectId === project.id && item.timetableId === timetable.id).map((item) => item.id))
  return {
    ...document,
    schemaVersion: 8,
    activeProjectId: project.id,
    projects: [{ ...project, term: project.term }],
    timetables: [timetable],
    schools: document.schools.filter((item) => item.projectId === project.id && schoolIds.has(item.id)),
    teachingUnits: document.teachingUnits.filter((item) => unitIds.has(item.id)),
    subjects: document.subjects.filter((item) => subjectIds.has(item.id)),
    teachingUnitSubjects: document.teachingUnitSubjects.filter((item) => item.projectId === project.id
      && unitIds.has(item.teachingUnitId) && subjectIds.has(item.subjectId)),
    classes: document.classes.filter((item) => item.projectId === project.id && unitIds.has(item.teachingUnitId) && classInTimetable(document, item, timetable.id)),
    recurringLessons: document.recurringLessons.filter((item) => item.projectId === project.id
      && item.timetableId === timetable.id),
    overrides: document.overrides.filter((item) => item.projectId === project.id
      && item.timetableId === timetable.id),
    oneOffLessons: document.oneOffLessons.filter((item) => item.projectId === project.id
      && item.timetableId === timetable.id),
    events: asV8ValidationProjection(document).events.filter((item) => item.ownershipStatus === 'resolved'
      && item.projectId === project.id && item.timetableId === timetable.id),
    teachingProgress: document.teachingProgress.filter((item) => item.projectId === project.id
      && item.timetableId === timetable.id),
    migrationWarnings: document.migrationWarnings.filter((item) => item.entityType !== 'lesson'
      || document.recurringLessons.some((candidate) => candidate.id === item.entityId
        && candidate.projectId === project.id && candidate.timetableId === timetable.id)),
  }
}

export function toFormalOneOffLessonEditorDataV9(document: AppDataV9,
  selection: FormalProjectTimetableV9Selection): AppDataV8 | null {
  return toFormalLessonEditorDataV9(document, selection, null)
}

/** Keeps editor identity fixed while projecting confirmed resource collections from the live V9 Host. */
export function useFormalLessonManagementV9Adapter(host: FormalV9HostPort,
  selection: FormalProjectTimetableV9Selection, createId: () => string = uid) {
  const hostRef = useRef(host)
  hostRef.current = host
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const submittingRef = useRef(false)
  const [pending, setPending] = useState(false)

  const open = useCallback((lessonId: string | null = null, occurrenceDate: string | null = null,
    occurrenceOverrideId: string | null = null): FormalLessonEditorV9Session | null => {
    const snapshot = hostRef.current
    if (!snapshot.document || !selectionRef.current.projectId || !selectionRef.current.timetableId) return null
    const capturedSelection = { ...selectionRef.current }
    const initialData = toFormalLessonEditorDataV9(snapshot.document, capturedSelection, lessonId)
    if (!initialData) return null
    const target = lessonId ? snapshot.document.recurringLessons.find((item) => item.id === lessonId
      && item.projectId === capturedSelection.projectId && item.timetableId === capturedSelection.timetableId) : null
    if (lessonId && !target) return null
    if ((occurrenceDate || occurrenceOverrideId) && (!lessonId || !target || !occurrenceDate)) return null
    if (target && occurrenceDate) {
      const occurrence = resolveV9Day(snapshot.document, { projectId: capturedSelection.projectId!,
        timetableId: capturedSelection.timetableId!, teachingUnitId: target.teachingUnitId },
      fromDateKey(occurrenceDate)).find((item) => item.kind === 'recurring' && item.id === target.id
        && item.date === occurrenceDate && (occurrenceOverrideId
          ? item.overrideId === occurrenceOverrideId : item.overrideId === undefined))
      if (!occurrence) return null
    }
    const baseline = lessonSessionBaseline(snapshot.document)
    const readData = () => {
      const current = hostRef.current.document
      return current ? toFormalLessonEditorDataV9(current, capturedSelection, lessonId) ?? initialData : initialData
    }
    const previewDocument = (unitId: string) => {
      const current = hostRef.current.document
      const currentSelection = selectionRef.current
      if (!current || lessonSessionBaseline(current) !== baseline
        || currentSelection.projectId !== capturedSelection.projectId
        || currentSelection.timetableId !== capturedSelection.timetableId
        || !toFormalLessonEditorDataV9(current, capturedSelection, lessonId)) {
        throw new FormalLessonV9Error('stale-document', 'Lesson session data changed before preview.')
      }
      return { current, scope: { projectId: capturedSelection.projectId!,
        timetableId: capturedSelection.timetableId!, teachingUnitId: unitId } }
    }
    const previewSwap = (request: SwapOccurrenceRequest, replacingOverrideId?: string) => {
      if (!projectedTarget) throw new FormalLessonV9Error('invalid-scope', 'Swap source is unavailable.')
      const { current, scope } = previewDocument(projectedTarget.teachingUnitId)
      const ids = { groupId: uid(), firstOverrideId: uid(), secondOverrideId: uid() }
      if (replacingOverrideId) replaceSwapGroupV9(current, scope, replacingOverrideId, request, ids)
      else swapOccurrencesV9(current, scope, request, ids)
    }
    const previewPermanentEnd = (id: string, date: string) => {
      if (!projectedTarget || projectedTarget.id !== id) {
        throw new FormalLessonV9Error('invalid-scope', 'Permanent end source is unavailable.')
      }
      const { current, scope } = previewDocument(projectedTarget.teachingUnitId)
      endRecurringLessonFromDateV9(current, scope, id, date)
    }
    const previewPermanentSwap = (request: PermanentSwapRequest) => {
      if (!projectedTarget || projectedTarget.id !== request.firstLessonId) {
        throw new FormalLessonV9Error('invalid-scope', 'Permanent swap source is unavailable.')
      }
      const { current, scope } = previewDocument(projectedTarget.teachingUnitId)
      permanentlySwapLessonsV9(current, scope, request,
        { firstLessonId: uid(), secondLessonId: uid() })
    }
    const permanentSwapCandidates = (id: string, date: string): readonly SwapOccurrenceCandidate[] => {
      if (!projectedTarget || projectedTarget.id !== id || !/^\d{4}-\d{2}-\d{2}$/.test(date)
        || toDateKey(fromDateKey(date)) !== date) return []
      try {
        const { current } = previewDocument(projectedTarget.teachingUnitId)
        const unit = current.teachingUnits.find((item) => item.id === projectedTarget.teachingUnitId)!
        const school = current.schools.find((item) => item.id === unit.schoolId)!
        return current.recurringLessons.filter((item) => item.id !== projectedTarget.id
          && item.seriesId !== projectedTarget.seriesId
          && item.projectId === capturedSelection.projectId
          && item.timetableId === capturedSelection.timetableId
          && item.teachingUnitId === projectedTarget.teachingUnitId
          && !current.recurringLessons.some((later) => later.seriesId === item.seriesId
            && later.effectiveStart > item.effectiveStart)
          && date >= projectedTarget.effectiveStart && date <= (projectedTarget.effectiveEnd ?? unit.endDate)
          && date >= item.effectiveStart && date <= (item.effectiveEnd ?? unit.endDate))
          .map((item) => {
            const period = unit.periods.find((candidate) => candidate.id === item.periodId)!
            return { id: item.id, date, startTime: period.startTime, endTime: period.endTime,
              teachingUnitId: unit.id, schoolId: school.id, schoolName: school.name,
              subjectName: current.subjects.find((subject) => subject.id === item.subjectId)?.name ?? item.subjectId,
              className: current.classes.find((schoolClass) => schoolClass.id === item.classId)?.name ?? item.classId }
          })
      } catch { return [] }
    }
    const swapCandidates = (date: string,
      replacingOverrideId?: string): readonly SwapOccurrenceCandidate[] => {
      if (!projectedTarget || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return []
      const targetDate = fromDateKey(date)
      if (toDateKey(targetDate) !== date) return []
      let candidateDocument: AppDataV9
      try {
        const { current, scope } = previewDocument(projectedTarget.teachingUnitId)
        if (!replacingOverrideId) candidateDocument = current
        else {
          const group = validateSwapGroupV9(current, scope, replacingOverrideId)
          const groupIds = new Set(group.map((item) => item.id))
          candidateDocument = { ...current,
            overrides: current.overrides.filter((item) => !groupIds.has(item.id)) }
        }
      } catch { return [] }
      return resolveV9Day(candidateDocument, { projectId: capturedSelection.projectId!,
        timetableId: capturedSelection.timetableId!, teachingUnitId: projectedTarget.teachingUnitId }, targetDate)
        .filter((item) => item.kind === 'recurring'
          && item.id !== projectedTarget.id && item.sourceDate === date && item.date === date
          && item.status === 'regular' && item.overrideId === undefined && item.movementRole === undefined)
        .map((item) => ({ id: item.id, date: item.date, startTime: item.startTime,
          endTime: item.endTime, teachingUnitId: item.teachingUnitId, schoolId: item.schoolId,
          schoolName: item.schoolName, subjectName: item.subjectName, className: item.className }))
    }
    const execute = async (unitId: string, operation: (controller: ReturnType<typeof createFormalLessonManagementV9Controller>) =>
    Promise<FormalLessonV9Result>) => {
      if (submittingRef.current) throw new Error('V9 Host write is already in progress.')
      submittingRef.current = true
      setPending(true)
      try {
        const currentHost = hostRef.current
        if (!currentHost.document || lessonSessionBaseline(currentHost.document) !== baseline
          || !toFormalLessonEditorDataV9(currentHost.document, capturedSelection, lessonId)) {
          throw new FormalLessonV9Error('stale-document', 'Lesson session data changed before submission.')
        }
        const scope = { projectId: capturedSelection.projectId!, timetableId: capturedSelection.timetableId!,
          teachingUnitId: unitId }
        const controller = createFormalLessonManagementV9Controller(currentHost, createId, scope, () => ({
          projectId: selectionRef.current.projectId ?? '', timetableId: selectionRef.current.timetableId ?? '',
          teachingUnitId: unitId,
        }))
        return await operation(controller)
      } finally {
        submittingRef.current = false
        setPending(false)
      }
    }
    const projectedTarget = lessonId ? initialData.recurringLessons.find((item) => item.id === lessonId) : null
    const port: FixedLessonPersistencePort = {
      fixedOnly: true,
      get pending() { return submittingRef.current },
      get configuredSubjectIds() {
        const data = readData()
        return Object.fromEntries(data.teachingUnits.map((unit) => [unit.id,
          data.teachingUnitSubjects.filter((item) => item.teachingUnitId === unit.id).map((item) => item.subjectId)]))
      },
      create: (draft) => execute(draft.teachingUnitId,
        (controller) => controller.createRecurring(toDraft(draft))),
      update: (id, draft) => execute(projectedTarget?.teachingUnitId ?? draft.teachingUnitId,
        (controller) => controller.updateRecurring(id, toDraft(draft))),
      permanentlyUpdate: (id, date, draft) => execute(projectedTarget?.teachingUnitId ?? draft.teachingUnitId,
        (controller) => controller.permanentlyUpdateFromDate(id, date, toDraft(draft))),
      permanentSwapCandidates,
      previewPermanentSwap,
      permanentlySwap: (request) => {
        if (!projectedTarget) return Promise.reject(new Error('Lesson does not exist.'))
        return execute(projectedTarget.teachingUnitId,
          (controller) => controller.permanentlySwapFromDate(request))
      },
      previewPermanentEnd,
      permanentlyEnd: (id, date) => {
        if (!projectedTarget) return Promise.reject(new Error('Lesson does not exist.'))
        return execute(projectedTarget.teachingUnitId,
          (controller) => controller.permanentlyEndFromDate(id, date))
      },
      delete: (id) => {
        if (!projectedTarget) return Promise.reject(new Error('Lesson does not exist.'))
        return execute(projectedTarget.teachingUnitId, (controller) => controller.deleteRecurring(id, true))
      },
      ...(projectedTarget && { occurrence: {
        cancel: (id: string, date: string) => execute(projectedTarget.teachingUnitId,
          (controller) => controller.cancelOccurrence(id, date)),
        move: (id: string, date: string, moveTarget: { date: string; periodId: number },
          allowConflict: boolean) => execute(projectedTarget.teachingUnitId,
          (controller) => controller.moveOccurrence(id, date, moveTarget, allowConflict === true)),
        replace: (id: string, date: string,
          replacement: { subjectId: string; classId: string; room?: string }) =>
          execute(projectedTarget.teachingUnitId,
            (controller) => controller.replaceOccurrence(id, date, replacement)),
        replaceChange: (id: string, change: Parameters<ReturnType<
          typeof createFormalLessonManagementV9Controller>['replaceOccurrenceChange']>[1]) =>
          execute(projectedTarget.teachingUnitId,
            (controller) => controller.replaceOccurrenceChange(id, change)),
        revoke: (id: string) => execute(projectedTarget.teachingUnitId,
          (controller) => controller.revokeOccurrenceOverride(id)),
        swapCandidates,
        previewSwap,
        swap: (request: SwapOccurrenceRequest) => execute(projectedTarget.teachingUnitId,
          (controller) => controller.swapOccurrences(request)),
        replaceSwapGroup: (id: string, request: SwapOccurrenceRequest) =>
          execute(projectedTarget.teachingUnitId,
            (controller) => controller.replaceSwapGroup(id, request)),
        previewRevokeSwapGroup: (id: string) => {
          const { current, scope } = previewDocument(projectedTarget.teachingUnitId)
          revokeSwapGroupV9(current, scope, id)
        },
        revokeSwapGroup: (id: string) => execute(projectedTarget.teachingUnitId,
          (controller) => controller.revokeSwapGroup(id)),
      } }),
    }
    return { get data() { return readData() }, lessonId, occurrenceDate, occurrenceOverrideId,
      teachingUnitId: projectedTarget?.teachingUnitId ?? null, port }
  }, [createId])

  const openOneOff = useCallback((oneOffLessonId: string | null = null): FormalOneOffLessonEditorV9Session | null => {
    const snapshot = hostRef.current
    if (!snapshot.document || !selectionRef.current.projectId || !selectionRef.current.timetableId) return null
    const capturedSelection = { ...selectionRef.current }
    const initialData = toFormalOneOffLessonEditorDataV9(snapshot.document, capturedSelection)
    if (!initialData) return null
    const target = oneOffLessonId ? snapshot.document.oneOffLessons.find((item) => item.id === oneOffLessonId
      && item.projectId === capturedSelection.projectId && item.timetableId === capturedSelection.timetableId) : null
    if (oneOffLessonId && !target) return null
    const baseline = lessonSessionBaseline(snapshot.document)
    const readData = () => {
      const current = hostRef.current.document
      return current ? toFormalOneOffLessonEditorDataV9(current, capturedSelection) ?? initialData : initialData
    }
    const execute = async (unitId: string, operation: (controller: ReturnType<
      typeof createFormalLessonManagementV9Controller>) => Promise<FormalLessonV9Result>) => {
      if (submittingRef.current) throw new Error('V9 Host write is already in progress.')
      submittingRef.current = true
      setPending(true)
      try {
        const currentHost = hostRef.current
        const currentData = currentHost.document
        if (!currentData || lessonSessionBaseline(currentData) !== baseline
          || !toFormalOneOffLessonEditorDataV9(currentData, capturedSelection)
          || (oneOffLessonId && !currentData.oneOffLessons.some((item) => item.id === oneOffLessonId
            && item.projectId === capturedSelection.projectId && item.timetableId === capturedSelection.timetableId))) {
          throw new FormalLessonV9Error('stale-document', 'One-off Lesson session data changed before submission.')
        }
        const scope = { projectId: capturedSelection.projectId!, timetableId: capturedSelection.timetableId!,
          teachingUnitId: unitId }
        const controller = createFormalLessonManagementV9Controller(currentHost, createId, scope, () => ({
          projectId: selectionRef.current.projectId ?? '', timetableId: selectionRef.current.timetableId ?? '',
          teachingUnitId: unitId,
        }))
        return await operation(controller)
      } finally {
        submittingRef.current = false
        setPending(false)
      }
    }
    const port: OneOffLessonPersistencePort = {
      get pending() { return submittingRef.current },
      get configuredSubjectIds() {
        const data = readData()
        return Object.fromEntries(data.teachingUnits.map((unit) => [unit.id,
          data.teachingUnitSubjects.filter((item) => item.teachingUnitId === unit.id).map((item) => item.subjectId)]))
      },
      previewConflicts: (draft, editingId) => {
        const current = hostRef.current.document
        if (!current) throw new FormalLessonV9Error('invalid-document', 'V9 document is unavailable.')
        return getOneOffLessonConflictsV9(current, {
          projectId: capturedSelection.projectId!, timetableId: capturedSelection.timetableId!,
          teachingUnitId: draft.teachingUnitId,
        }, draft, editingId)
      },
      save: (request: OneOffSaveRequest) => execute(request.draft.teachingUnitId, (controller) => request.id
        ? controller.updateOneOff(request.id, request.draft, request.allowConflict)
        : controller.createOneOff(request.draft, request.allowConflict)),
      delete: (id) => {
        if (!target) return Promise.reject(new Error('One-off Lesson does not exist.'))
        return execute(target.teachingUnitId, (controller) => controller.deleteOneOff(id, true))
      },
    }
    return { get data() { return readData() }, oneOffLessonId, port }
  }, [createId])

  return { open, openOneOff, pending }
}
