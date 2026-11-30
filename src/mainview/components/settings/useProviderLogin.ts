// Moved to ~/hooks/useProviderLogin so the chat surface (the composer's
// provider-auth banner) can drive the same flow as Settings and Onboarding
// without a second copy of the polling/timeout semantics. Re-exported here so
// the settings components keep their local import path.
export {
  useProviderLogin,
  type ProviderLoginController,
  type ProviderLoginState,
  type StartLoginOptions,
} from "~/hooks/useProviderLogin"
