import { createContext, useContext } from 'react'
import type { AuthIdentity } from './firebaseAuthPreview'

export interface AccountContextValue {
  user: AuthIdentity | null
  configured: boolean
  busy: boolean
  error: string | null
  signIn: () => Promise<void>
  signOut: () => Promise<void>
}

export const AccountContext = createContext<AccountContextValue | null>(null)
export const usePreviewAccount = () => useContext(AccountContext)
