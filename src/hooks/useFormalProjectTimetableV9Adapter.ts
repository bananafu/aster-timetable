import type { TimetableDeletionPreviewV11 } from '../data/timetableDeletionV11'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ConfigureProjectTermV9Input, EmptyProjectV9Input } from '../data/managementV9'
import type { CopyProjectV8Input } from '../data/projectRuntimeV8'
import type { TimetableV8Details } from '../data/timetablesV8'
import { createFormalProjectTimetableV9Controller, reconcileFormalProjectTimetableV9Selection,
  type FormalProjectTimetableV9Selection, type FormalTimetableCopyInput } from '../formalProjectTimetableV9'
import { createFormalV9JsonTransferController, type PreparedV9JsonImport } from '../formalV9JsonTransfer'
import { toFormalV9HostPort, type FormalV9HostPort } from '../formalRuntime'
import { useAppDataV9 } from './useAppDataV9'
import type { V9Host } from './useAppDataV9'
import type { FormalJsonTransfer, PreparedFormalJson } from '../components/FormalV9DataManagement'

type FormalV9Controller = ReturnType<typeof createFormalProjectTimetableV9Controller>
type Select = (selection: FormalProjectTimetableV9Selection) => void

const uid = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`

/**
 * Maps formal-product callbacks to the Stage 1A controller. It is intentionally
 * not mounted by the production entry while Stage 0 keeps active V9 fail-closed.
 */
export function createFormalProjectTimetableV9Actions(controller: FormalV9Controller, select: Select) {
  const confirmed = async <T extends Promise<{ selection: FormalProjectTimetableV9Selection }>>(write: T): Promise<Awaited<T>> => {
    const result = await write
    select(result.selection)
    return result
  }
  return {
    selection: controller.selection,
    exportExactJson: () => controller.exportExactJson(),
    selectProject: (projectId: string) => select(controller.selectProject(projectId)),
    selectTimetable: (timetableId: string) => select(controller.selectTimetable(controller.selection, timetableId)),
    project: {
      createEmptyFromName: (input: EmptyProjectV9Input) => confirmed(controller.createProject(input)),
      configureTerm: (input: ConfigureProjectTermV9Input) =>
        confirmed(controller.configureSelectedProjectTerm(input)),
      rename: null,
      viewArchived: null,
      copy: (input: CopyProjectV8Input) => confirmed(controller.copyProject(input)),
      archive: (projectId: string) => confirmed(controller.archiveProject(projectId)),
      reactivate: (projectId: string) => confirmed(controller.reactivateProject(projectId)),
      deletionImpact: (projectId: string) => controller.getProjectImpact(projectId),
      delete: (projectId: string) => confirmed(controller.deleteProject(projectId, true)),
    },
    timetable: {
      create: (projectId: string, details: TimetableV8Details) =>
        confirmed(controller.createTimetable(projectId, details)),
      update: (projectId: string, timetableId: string, details: TimetableV8Details) =>
        confirmed(controller.updateTimetable(projectId, timetableId, details)),
      copySettings: (projectId: string, timetableId: string, input: FormalTimetableCopyInput) =>
        confirmed(controller.copyTimetableSettings(projectId, timetableId, input)),
      deletionImpact: (projectId: string, timetableId: string): ReturnType<FormalV9Controller['getTimetableImpact']> & { owned?: TimetableDeletionPreviewV11 } =>
        controller.getTimetableImpact(projectId, timetableId),
      delete: (projectId: string, timetableId: string) =>
        confirmed(controller.deleteTimetable(projectId, timetableId, true)),
    },
  }
}

type HostView = Pick<V9Host, 'data' | 'status' | 'writable' | 'pending' | 'receipt' | 'revision' | 'errorCode'>

export function useFormalProjectTimetableV9AdapterFromPort(host: HostView,
  sourcePort: FormalV9HostPort, jsonHost?: V9Host,
  externalJsonTransfer?: FormalJsonTransfer, externalJsonVersion: 9 | 10 | 11 | 12 | 13 = 10,
  initialSelection: FormalProjectTimetableV9Selection = { projectId: null, timetableId: null }) {
  const hostRef = useRef(jsonHost)
  hostRef.current = jsonHost
  const [selection, setSelection] = useState<FormalProjectTimetableV9Selection>(initialSelection)
  const preserveImportedNullSelectionRef = useRef(false)
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const snapshotRef = useRef(sourcePort)
  snapshotRef.current = sourcePort
  useEffect(() => {
    const document = host.data
    if (!document) return
    if (preserveImportedNullSelectionRef.current && document.activeProjectId === null) {
      preserveImportedNullSelectionRef.current = false
      setSelection({ projectId: null, timetableId: null })
      return
    }
    setSelection((current) => reconcileFormalProjectTimetableV9Selection(document, current))
  }, [host.data])
  const port = useMemo(() => ({
    get document() { return snapshotRef.current.document },
    get status() { return snapshotRef.current.status },
    get writable() { return snapshotRef.current.writable },
    get pending() { return snapshotRef.current.pending },
    get receipt() { return snapshotRef.current.receipt },
    get revision() { return snapshotRef.current.revision },
    get errorCode() { return snapshotRef.current.errorCode },
    update: (produce: Parameters<FormalV9HostPort['update']>[0]) => snapshotRef.current.update(produce),
    get updateHighRisk() { return snapshotRef.current.updateHighRisk },
    get verifyProjectedReceipt() { return snapshotRef.current.verifyProjectedReceipt },
  }), [])
  const controller = useMemo(() => host.data ? createFormalProjectTimetableV9Controller(
    port, uid, selection, () => selectionRef.current,
  ) : null, [host, port, selection])
  const select = useCallback<Select>((next) => setSelection(next), [])
  const actions = useMemo(() => controller
    ? createFormalProjectTimetableV9Actions(controller, select) : null, [controller, select])
  const jsonTransferController = useMemo(() => jsonHost ? createFormalV9JsonTransferController({
    get document() { return hostRef.current!.data },
    get status() { return hostRef.current!.status },
    get writable() { return hostRef.current!.writable },
    get pending() { return hostRef.current!.pending },
    get revision() { return hostRef.current!.revision },
    createConfirmedExportSnapshot: () => hostRef.current!.createConfirmedExportSnapshot(),
    replaceDocumentFromValidatedImport: (input) =>
      hostRef.current!.replaceDocumentFromValidatedImport(input),
  }) : null, [jsonHost])
  const legacyJsonTransfer = useMemo<FormalJsonTransfer | null>(() => jsonTransferController ? ({
    exportVerified: () => jsonTransferController.exportVerified(),
    prepareImport: (fileName: string, raw: string) =>
      jsonTransferController.prepareImport(fileName, raw),
    confirmImport: async (prepared: PreparedFormalJson, candidateIdentity: string,
      acknowledged: boolean) => {
      const verified = prepared as PreparedV9JsonImport
      const result = await jsonTransferController.confirmImport(verified, candidateIdentity, acknowledged)
      if (result.activeProjectId === null) {
        preserveImportedNullSelectionRef.current = true
        setSelection({ projectId: null, timetableId: null })
      } else {
        setSelection(reconcileFormalProjectTimetableV9Selection(verified.candidate.document,
          { projectId: result.activeProjectId }))
      }
      return result
    },
  }) : null, [jsonTransferController])
  return { host, port: sourcePort, controller, actions, selection,
    jsonTransfer: externalJsonTransfer ?? legacyJsonTransfer,
    jsonVersion: externalJsonTransfer ? externalJsonVersion : 9 as const }
}

export function useFormalProjectTimetableV9Adapter() {
  const host = useAppDataV9()
  return useFormalProjectTimetableV9AdapterFromPort(host, toFormalV9HostPort(host), host)
}
