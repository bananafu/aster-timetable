import { createContext, useContext, useLayoutEffect, useRef } from 'react'

export interface SpaceExitGuard { blocked: () => boolean; request: () => void; priority: number }
export interface SpaceExitRegistry {
  register: (guard: SpaceExitGuard) => () => void
  changed: () => void
}
export const AccountSpaceExitContext = createContext<SpaceExitRegistry | null>(null)
/** Existing dialogs retain their own close/three-choice workflow. */
export function useAccountSpaceExitGuard(blocked: boolean, request: () => void = () => undefined, priority = 0) {
  const registry = useContext(AccountSpaceExitContext)
  const latest = useRef({ blocked, request })
  latest.current = { blocked, request }
  useLayoutEffect(() => registry?.register({ priority,
    blocked: () => latest.current.blocked, request: () => latest.current.request() }), [registry, priority])
  useLayoutEffect(() => { registry?.changed() }, [registry, blocked])
}
