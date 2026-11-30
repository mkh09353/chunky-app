// "Claude isn't authenticated — Log in": the one row above the composer that
// turns an expired provider session into a click, BEFORE a send fails.
//
// It never blocks sending (the server fails fast with a clean error anyway) and
// it says nothing while the state is ok or merely unknown — an inconclusive
// probe is not evidence of a problem, and a nag that cries wolf gets ignored.
//
// All state lives in hooks/useProviderAuthStatus; this is presentation only.
import { KeyRound, Loader2 } from "lucide-react"
import { cn } from "~/lib/cn"
import { NO_DRAG_REGION } from "~/lib/dragRegion"
import type { ProviderAuthController } from "~/hooks/useProviderAuthStatus"

const LINK =
  "shrink-0 cursor-pointer font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40 rounded-sm"

export function ProviderAuthBanner({
  auth,
  onOpenSettings,
}: {
  auth: ProviderAuthController
  onOpenSettings?: () => void
}) {
  const login = auth.login
  const polling = login?.polling === true
  const loginError = login?.error ?? null
  // Nothing to say: signed in, unknown, or a provider with no login flow.
  if (!polling && !loginError && !auth.needsLogin) return null

  const browserFlow = login?.initiation?.kind === "browser-opened"
  const headline = polling
    ? browserFlow
      ? `Finish signing in to ${auth.label} in your browser…`
      : `Waiting for ${auth.label} to authorize…`
    : loginError
      ? `${auth.label} sign-in didn't finish`
      : auth.headline
  const detail = polling
    ? (login?.initiation?.instructions ?? null)
    : loginError
      ? loginError
      : (auth.auth?.detail ?? null)

  return (
    <div className="mx-auto flex w-full max-w-5xl px-4">
      <div
        className={cn(
          NO_DRAG_REGION,
          "flex min-w-0 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-500/40 border-l-2 border-l-amber-500 bg-amber-500/10 px-3 py-1.5 text-[12px] text-amber-700 shadow-xs backdrop-blur-sm dark:text-amber-300",
        )}
      >
        {polling ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin" />
        ) : (
          <KeyRound className="size-3.5 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <p className="min-w-0 whitespace-pre-wrap break-words font-medium">{headline}</p>
          {detail && (
            <p className="min-w-0 whitespace-pre-wrap break-words text-[11px] text-amber-700/70 dark:text-amber-300/70">
              {detail}
            </p>
          )}
        </div>
        {!polling && (
          <button type="button" onClick={auth.logIn} className={cn(NO_DRAG_REGION, LINK)}>
            {loginError ? "Try again" : "Log in"}
          </button>
        )}
        {polling && (
          <button type="button" onClick={auth.dismissLogin} className={cn(NO_DRAG_REGION, LINK)}>
            Cancel
          </button>
        )}
        {onOpenSettings && (
          <button type="button" onClick={onOpenSettings} className={cn(NO_DRAG_REGION, LINK)}>
            Open settings
          </button>
        )}
      </div>
    </div>
  )
}
