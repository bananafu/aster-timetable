import type { Auth } from 'firebase/auth'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CloudSnapshotAdapter } from './cloudAdapter'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import type { createTeachingHostV11 } from '../data/teachingHostV11'
import { v11StorageScope } from '../data/v11StorageScope'
import { usePreviewAccount } from '../auth/PreviewAccountContext'
import { createSyncCore } from './syncCore'
import { createGoogleDriveSyncBridge } from './googleDriveSyncBridge'
import { createSyncRuntimeController } from './syncRuntimeController'
import { installationDeviceId, readSyncSettings, SYNC_SETTINGS_KEY } from './syncSettings'
import type { SyncController } from './SyncRuntimeContext'

export interface PreviewSyncConnection {
  cloud: CloudSnapshotAdapter
  authorize: () => Promise<void>
  isAuthorized: () => boolean
  isOnline: () => boolean
  installationStore: Pick<Storage, 'getItem' | 'setItem'>
}
export function useSyncRuntimeConnection(input: { store: TeachingStoreV11;
  host: ReturnType<typeof createTeachingHostV11>; refresh: () => Promise<unknown>;
  auth?: Auth; preview?: PreviewSyncConnection }) {
  const account = usePreviewAccount()
  const accountRef = useRef(account)
  accountRef.current = account
  const blocked = useRef(true)
  const controllerRef = useRef<SyncController | null>(null)
  const [connection, setConnection] = useState<{ controller: SyncController | null; error: string | null } | null>(null)
  const { store, host, refresh, auth, preview } = input
  useEffect(() => {
    if (!auth && !preview) { setConnection(null); return }
    const owner = v11StorageScope(store)?.owner
    if (!owner?.uid || accountRef.current?.user?.uid !== owner.uid) { setConnection(null); return }
    let stopped = false
    let startTimer: ReturnType<typeof setTimeout> | null = null
    let stopBridge: (() => void) | null = null
    let controller: SyncController | null = null
    try {
      const installation = preview?.installationStore ?? localStorage
      const deviceId = installationDeviceId(installation)
      const isCurrent = () => !stopped && accountRef.current?.user?.uid === owner.uid
      const isOnline = () => preview?.isOnline() ?? navigator.onLine
      const deviceName = () => readSyncSettings(store, owner, '此裝置').deviceName
      const session = auth ? createGoogleDriveSyncBridge({ auth, accountStore: store, owner,
        deviceId, deviceName, host, isCurrent, isOnline }) : null
      const simulatedAuthorized = preview?.isAuthorized ?? (() => false)
      const core = session?.core ?? createSyncCore({ accountStore: store, owner, deviceId, deviceName,
        cloud: preview!.cloud, host, isCurrent, isOnline, isAuthorized: simulatedAuthorized })
      stopBridge = session?.stop ?? core.stop
      controller = createSyncRuntimeController({ core, authorize: session?.authorizeFromUserAction ?? preview!.authorize,
        isAuthorized: session ? session.authorization.hasAccess : simulatedAuthorized,
        owner, store, deviceName: '此裝置', isOnline,
        initialKind: async () => {
          const current = await host.read()
          return current.expected.revision === 0 && current.data.projects.length === 0
            && current.data.timetables.length === 0 ? 'new-empty' : 'existing'
        },
        isVisible: () => document.visibilityState !== 'hidden', canApply: () => !blocked.current,
        afterCloudApply: async () => { await refresh() } })
      setConnection({ controller, error: null })
      controllerRef.current = controller
      startTimer = setTimeout(() => { if (!stopped) controller?.start() }, 0)
    } catch {
      setConnection({ controller: null, error: '同步設定無法驗證，已停止雲端操作。此裝置資料仍保留。' })
    }
    const check = () => controller?.check()
    const external = (event: StorageEvent) => {
      if (event.key === v11StorageScope(store)?.id + SYNC_SETTINGS_KEY) controller?.reloadSettings()
      else if (event.key?.startsWith(v11StorageScope(store)?.id + 'toki-r6-sync:')) controller?.check()
    }
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    window.addEventListener('focus', check)
    window.addEventListener('storage', external)
    return () => {
      stopped = true
      if (startTimer) clearTimeout(startTimer)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('storage', external)
      controller?.stop()
      if (controllerRef.current === controller) controllerRef.current = null
      stopBridge?.()
    }
  }, [store, host, refresh, auth, preview])
  const setEditorBlocked = useCallback((value: boolean) => {
    const wasBlocked = blocked.current
    blocked.current = value
    if (wasBlocked && !value) controllerRef.current?.check()
  }, [])
  return { connection, setEditorBlocked }
}
