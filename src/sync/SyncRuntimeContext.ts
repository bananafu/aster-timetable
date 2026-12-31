import { createContext, useContext, useSyncExternalStore } from 'react'
import type { createSyncRuntimeController, SyncView } from './syncRuntimeController'

export type SyncController = ReturnType<typeof createSyncRuntimeController>
export const SyncRuntimeContext = createContext<{ controller: SyncController | null; error: string | null;
  settingsOpen: boolean; openSettings: () => void; closeSettings: () => void;
  setEditorBlocked: (value: boolean) => void } | null>(null)
export const useSyncRuntime = () => useContext(SyncRuntimeContext)
export function useSyncView(controller: SyncController | null): SyncView | null {
  return useSyncExternalStore(controller?.subscribe ?? (() => () => undefined),
    controller?.getSnapshot ?? (() => null), controller?.getSnapshot ?? (() => null))
}
