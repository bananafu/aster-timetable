import type { Auth } from 'firebase/auth'
import type { SpaceOwner } from '../data/accountSpacesV11'
import type { TeachingStoreV11 } from '../data/v11PreviewFixture'
import type { createTeachingHostV11 } from '../data/teachingHostV11'
import { createSyncCore } from './syncCore'
import { createDriveAuthorization, firebaseDriveIdentityPort } from './driveAuthorization'
import { GoogleDriveSnapshotAdapter } from './googleDriveAdapter'

/** R6-2B integration port. R6-2C supplies an explicit user action and UI; no runtime mounts it yet. */
export function createGoogleDriveSyncBridge(input: { auth: Auth; accountStore: TeachingStoreV11;
  owner: SpaceOwner; deviceId: string; isCurrent: () => boolean; isOnline: () => boolean;
  host?: ReturnType<typeof createTeachingHostV11>; deviceName?: () => string; transport?: typeof fetch }) {
  let stopSync: () => void = () => undefined
  const authorization = createDriveAuthorization(firebaseDriveIdentityPort(input.auth), input.owner,
    input.isCurrent, () => stopSync())
  const adapter = new GoogleDriveSnapshotAdapter(authorization, input.transport, undefined, input.accountStore)
  const core = createSyncCore({ accountStore: input.accountStore, owner: input.owner, deviceId: input.deviceId,
    cloud: adapter, isCurrent: input.isCurrent, isOnline: input.isOnline, isAuthorized: authorization.hasAccess,
    host: input.host, deviceName: input.deviceName })
  stopSync = core.stop
  return { authorizeFromUserAction: authorization.grantAccess, authorization, core, adapter,
    stop: () => { core.stop(); authorization.stop() } }
}
