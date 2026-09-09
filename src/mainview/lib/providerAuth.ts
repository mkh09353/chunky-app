// Provider sign-in state, as the CHAT surface needs it.
//
// Settings owns the full provider roster; this module owns the one question the
// composer cares about: "can the provider that would actually run this session
// talk to its API right now?" — so an expired Claude OAuth session is visible
// BEFORE a send instead of only as a failed turn.
//
// Everything here is pure: the hook (hooks/useProviderAuthStatus.ts) does the
// fetching, this file decides what the answers mean. That keeps the refresh
// policy (never poll while ok; focus refresh throttled; probe only at the
// moments that can plausibly have changed the answer) testable on its own.
import type { ProviderAuthInfo, ProviderInfo, ProviderTestResult } from "./configApi"

/** Window-focus refreshes are throttled to at most one per minute. */
export const FOCUS_REFRESH_MIN_MS = 60_000

/**
 * The name the chat uses for a provider. "anthropic" is the product's Claude
 * subscription; calling it "Anthropic" in a sign-in prompt reads as a different
 * thing than the app the user actually logs into.
 */
export function authProviderLabel(provider: string, label?: string): string {
  if (provider === "anthropic") return "Claude"
  return label && label.trim() ? label : provider
}

/**
 * Whether the composer banner should be shown: a state we KNOW is broken, and a
 * login flow that can fix it. "unknown" never nags (an inconclusive probe is not
 * evidence of a problem) and a provider without a login flow gets no banner
 * because there would be nothing to click.
 */
export function needsProviderLogin(auth: ProviderAuthInfo | null | undefined): boolean {
  if (!auth) return false
  return (auth.state === "expired" || auth.state === "missing") && auth.canLogin === true
}

/** The row for `provider` in a /api/providers response, or null. */
export function findProviderRow(
  providers: readonly ProviderInfo[],
  provider: string | null | undefined,
): ProviderInfo | null {
  if (!provider) return null
  return providers.find((p) => p.id === provider) ?? null
}

/** Fold a REAL probe result into the cached state we hold for a provider. */
export function applyProbeResult(
  auth: ProviderAuthInfo | null,
  result: ProviderTestResult,
  now: number,
): ProviderAuthInfo | null {
  // A server/bundle without the /test route proves nothing either way.
  if (result.unsupported === true) return auth
  const canLogin = auth?.canLogin === true
  if (result.ok) return { state: "ok", canLogin, checkedAt: now }
  return {
    // A provider with no credential at all stays "missing"; anything else that
    // failed a live probe is a credential that no longer works.
    state: auth?.state === "missing" ? "missing" : "expired",
    canLogin,
    checkedAt: now,
    ...(result.error ? { detail: result.error } : {}),
  }
}

/** Throttle gate for the window-focus refresh. */
export function shouldRefreshOnFocus(
  lastRefreshAt: number | null,
  now: number,
  minIntervalMs: number = FOCUS_REFRESH_MIN_MS,
): boolean {
  if (lastRefreshAt === null) return true
  return now - lastRefreshAt >= minIntervalMs
}

/** One line for the banner: "Claude isn't authenticated" / "Claude sign-in expired". */
export function providerAuthHeadline(provider: string, label: string | undefined, auth: ProviderAuthInfo): string {
  const name = authProviderLabel(provider, label)
  return auth.state === "expired" ? `${name} sign-in expired` : `${name} isn't authenticated`
}

/**
 * A `provider-auth` error carried by the attached transcript, reduced to the one
 * value an effect can depend on: which provider, and how many such errors we
 * have seen. A new error for the same provider still changes the signal, so the
 * refresh runs again; replay of the same transcript does not.
 */
export interface ProviderAuthErrorItem {
  kind: string
  code?: string
  provider?: string
}

export function providerAuthErrorSignal(
  items: readonly ProviderAuthErrorItem[],
  provider: string | null,
): string | null {
  if (!provider) return null
  let count = 0
  for (const item of items) {
    if (item.kind === "error" && item.code === "provider-auth" && item.provider === provider) count++
  }
  return count === 0 ? null : `${provider}:${count}`
}
