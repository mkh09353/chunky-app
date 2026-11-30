// Sign-in state of the provider that would actually RUN the attached session,
// tracked so the composer can say "Claude isn't authenticated" before a send
// instead of after a failed turn.
//
// Refresh policy (deliberately quiet — never a poll loop while things are fine):
//   * boot / server reconnect                → read /api/providers + ONE real probe
//   * the effective provider changes         → read /api/providers
//   * window focus, at most once per minute  → read /api/providers
//   * a `provider-auth` error for it lands   → read /api/providers, and probe if
//                                              the cached answer still says "ok"
//   * a login finishes                       → read + ONE real probe
// The only 2s polling is inside useProviderLogin, for the duration of a login.
//
// The probe (POST /api/auth/:id/test) is the expensive one (2-3s) but the server
// caches a success for five minutes, so a boot probe costs at most one round of
// it — and it is the only thing that catches a token that expired overnight,
// because the cached state would still read "ok".
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { listProviders, testProviderAuth } from "~/lib/configApi"
import type { ProviderAuthInfo } from "~/lib/configApi"
import {
  applyProbeResult,
  authProviderLabel,
  findProviderRow,
  needsProviderLogin,
  providerAuthHeadline,
  shouldRefreshOnFocus,
} from "~/lib/providerAuth"
import { useProviderLogin } from "./useProviderLogin"
import type { ProviderLoginState } from "./useProviderLogin"

export interface ProviderAuthController {
  /** The provider being tracked (the effective executor's), or null. */
  provider: string | null
  /** Display name — "Claude" for anthropic, else the server's label. */
  label: string
  auth: ProviderAuthInfo | null
  /** Broken state + a login flow that can fix it: show the banner. */
  needsLogin: boolean
  /** One line for the banner ("Claude sign-in expired"). */
  headline: string
  /** The in-flight (or last failed) login for THIS provider. */
  login: ProviderLoginState | null
  /** Start the login flow for the tracked provider. */
  logIn: () => void
  /** Drop a finished/failed login banner state. */
  dismissLogin: () => void
  /** Re-read the cached state; `probe` also forces a real credential check. */
  refresh: (options?: { probe?: boolean; confirmOk?: boolean }) => Promise<void>
}

export interface ProviderAuthStatusInput {
  /** False in demo/offline mode: nothing is fetched at all. */
  enabled: boolean
  /** Provider of the session's EFFECTIVE executor selection. */
  provider: string | null
  /** Changes when the app resolves onto another server (forces a re-read). */
  connectionKey: string | null
  /** From lib/providerAuth.providerAuthErrorSignal over the attached transcript. */
  errorSignal: string | null
}

export function useProviderAuthStatus({
  enabled,
  provider,
  connectionKey,
  errorSignal,
}: ProviderAuthStatusInput): ProviderAuthController {
  // One value, so the provider it describes travels WITH it: a late answer for
  // the previous provider can then never be read as the current one's state.
  const [entry, setEntry] = useState<{
    provider: string
    auth: ProviderAuthInfo | null
    label?: string
  } | null>(null)
  const gen = useRef(0)
  const probed = useRef(new Set<string>())
  const lastRefreshAt = useRef<number | null>(null)

  const refresh = useCallback(
    async (options: { probe?: boolean; confirmOk?: boolean } = {}) => {
      const target = provider
      if (!enabled || !target) return
      const mine = ++gen.current
      lastRefreshAt.current = Date.now()
      let row: ProviderAuthInfo | null = null
      try {
        const providers = await listProviders()
        if (mine !== gen.current) return
        const found = findProviderRow(providers, target)
        row = found?.auth ?? null
        setEntry({ provider: target, auth: row, ...(found?.label ? { label: found.label } : {}) })
      } catch {
        // A server we can't reach is the connection banner's problem, not a
        // sign-in problem: leave whatever we last knew in place.
        return
      }
      // A probe is only worth its 2-3s at the moments listed at the top of the
      // file — plus "the transcript says it failed but the cache says ok",
      // which is exactly the disagreement a real check settles.
      if (!options.probe && !(options.confirmOk && row?.state === "ok")) return
      const result = await testProviderAuth(target)
      if (mine !== gen.current) return
      probed.current.add(`${connectionKey ?? ""}:${target}`)
      setEntry((prev) =>
        prev && prev.provider === target
          ? { ...prev, auth: applyProbeResult(prev.auth, result, Date.now()) }
          : prev,
      )
    },
    [enabled, provider, connectionKey],
  )

  const refreshRef = useRef(refresh)
  useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])

  // A finished login: re-read AND prove it, so the banner only clears on a
  // credential that actually works.
  const loginController = useProviderLogin(
    useCallback(() => {
      void refreshRef.current({ probe: true })
    }, []),
  )
  const { login, startLogin, clearLogin } = loginController

  // Boot / reconnect / provider switch. The probe runs once per provider per
  // server connection — that is the "expired overnight" catch.
  useEffect(() => {
    if (!enabled || !provider) {
      setEntry(null)
      return
    }
    const key = `${connectionKey ?? ""}:${provider}`
    void refreshRef.current({ probe: !probed.current.has(key) })
  }, [enabled, provider, connectionKey])

  // Window focus: the session may have been signed out elsewhere while the app
  // was in the background. Cached read only, at most once a minute.
  useEffect(() => {
    if (!enabled || !provider) return
    const onFocus = () => {
      if (!shouldRefreshOnFocus(lastRefreshAt.current, Date.now())) return
      void refreshRef.current()
    }
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [enabled, provider])

  // A tagged provider-auth error in the attached transcript is ground truth
  // that something is wrong right now.
  useEffect(() => {
    if (!enabled || !provider || !errorSignal) return
    void refreshRef.current({ confirmOk: true })
  }, [enabled, provider, errorSignal])

  const shown = entry && entry.provider === provider ? entry.auth : null
  const label = entry && entry.provider === provider ? entry.label : undefined
  const logIn = useCallback(() => {
    if (!provider) return
    void startLogin(provider, {
      // Starting from a VERIFIED failure means the cached state cannot move on
      // its own; the flow has to prove the new credential itself.
      verifyWithProbe: shown?.state === "expired" || shown?.state === "unknown",
    })
  }, [provider, startLogin, shown])

  return useMemo<ProviderAuthController>(
    () => ({
      provider,
      label: authProviderLabel(provider ?? "", label),
      auth: shown,
      needsLogin: needsProviderLogin(shown),
      headline: shown ? providerAuthHeadline(provider ?? "", label, shown) : "",
      login: login && login.provider === provider ? login : null,
      logIn,
      dismissLogin: clearLogin,
      refresh,
    }),
    [provider, label, shown, login, logIn, clearLogin, refresh],
  )
}
