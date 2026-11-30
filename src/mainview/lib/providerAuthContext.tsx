// The one provider-auth action the transcript can offer, provided once.
//
// A `provider-auth` error renders as an actionable notice with a "Log in"
// button, and that button must drive the SAME controller as the composer banner
// (one login flow, one poll). Rather than thread callbacks through
// ChatView → MessageView, the chat provides the controller's small action
// surface here and the notice reads it — the same shape fileLinkContext uses.
//
// No provider is a supported state: the notice then renders without an action
// (demo mode, previews, tests), never as a dead button.
import { createContext, useContext, type ReactNode } from "react"

export interface ProviderAuthAction {
  /** The provider the chat currently tracks (the effective executor's). */
  provider: string | null
  /** Display name, e.g. "Claude". */
  label: string
  /** Whether that provider still needs a login right now. */
  needsLogin: boolean
  /** A login flow is running for it. */
  busy: boolean
  onLogin: () => void
  /** Open Settings → Providers (the secondary way out). */
  onOpenSettings?: () => void
}

const ProviderAuthContext = createContext<ProviderAuthAction | null>(null)

export function ProviderAuthProvider({
  value,
  children,
}: {
  value: ProviderAuthAction
  children: ReactNode
}): ReactNode {
  return <ProviderAuthContext.Provider value={value}>{children}</ProviderAuthContext.Provider>
}

/** The active action surface, or null when the chat provides none. */
export function useProviderAuthAction(): ProviderAuthAction | null {
  return useContext(ProviderAuthContext)
}
