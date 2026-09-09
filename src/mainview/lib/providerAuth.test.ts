import { expect, test } from "bun:test"
import {
  applyProbeResult,
  authProviderLabel,
  findProviderRow,
  needsProviderLogin,
  providerAuthErrorSignal,
  providerAuthHeadline,
  shouldRefreshOnFocus,
  FOCUS_REFRESH_MIN_MS,
} from "./providerAuth"
import type { ProviderInfo } from "./configApi"

const row = (id: string, auth: ProviderInfo["auth"]): ProviderInfo => ({
  id,
  label: id === "anthropic" ? "Anthropic" : id,
  ready: auth.state === "ok",
  active: false,
  auth,
})

test("the banner only fires on a KNOWN failure that a login can fix", () => {
  expect(needsProviderLogin({ state: "expired", canLogin: true })).toBe(true)
  expect(needsProviderLogin({ state: "missing", canLogin: true })).toBe(true)
  // Signed in, inconclusive, or nothing to click: stay quiet.
  expect(needsProviderLogin({ state: "ok", canLogin: true })).toBe(false)
  expect(needsProviderLogin({ state: "unknown", canLogin: true })).toBe(false)
  expect(needsProviderLogin({ state: "expired", canLogin: false })).toBe(false)
  expect(needsProviderLogin(null)).toBe(false)
})

test("anthropic is called Claude, everything else keeps the server's label", () => {
  expect(authProviderLabel("anthropic", "Anthropic")).toBe("Claude")
  expect(authProviderLabel("codex", "Codex")).toBe("Codex")
  expect(authProviderLabel("codex")).toBe("codex")
  expect(providerAuthHeadline("anthropic", "Anthropic", { state: "expired", canLogin: true })).toBe(
    "Claude sign-in expired",
  )
  expect(providerAuthHeadline("anthropic", "Anthropic", { state: "missing", canLogin: true })).toBe(
    "Claude isn't authenticated",
  )
})

test("a real probe result replaces the cached state (and an unsupported one does not)", () => {
  const expired = { state: "expired", canLogin: true } as const
  expect(applyProbeResult(expired, { ok: true }, 5)).toEqual({ state: "ok", canLogin: true, checkedAt: 5 })
  expect(applyProbeResult({ state: "ok", canLogin: true }, { ok: false, error: "401" }, 7)).toEqual({
    state: "expired",
    canLogin: true,
    checkedAt: 7,
    detail: "401",
  })
  // No credential at all stays "missing" — it never expired, it was never there.
  expect(applyProbeResult({ state: "missing", canLogin: true }, { ok: false }, 9)).toEqual({
    state: "missing",
    canLogin: true,
    checkedAt: 9,
  })
  // A server/bundle without the /test route proves nothing.
  expect(applyProbeResult(expired, { ok: false, unsupported: true, error: "x" }, 11)).toBe(expired)
})

test("focus refresh is throttled to once a minute", () => {
  expect(shouldRefreshOnFocus(null, 1_000)).toBe(true)
  expect(shouldRefreshOnFocus(1_000, 1_000 + FOCUS_REFRESH_MIN_MS - 1)).toBe(false)
  expect(shouldRefreshOnFocus(1_000, 1_000 + FOCUS_REFRESH_MIN_MS)).toBe(true)
})

test("provider rows are looked up by id, tolerating an absent provider", () => {
  const rows = [row("anthropic", { state: "expired", canLogin: true }), row("codex", { state: "ok", canLogin: true })]
  expect(findProviderRow(rows, "anthropic")?.auth.state).toBe("expired")
  expect(findProviderRow(rows, "grok")).toBe(null)
  expect(findProviderRow(rows, null)).toBe(null)
})

test("the transcript signal counts only tagged errors for the tracked provider", () => {
  const items = [
    { kind: "assistant" },
    { kind: "error", text: "boom" },
    { kind: "error", code: "provider-auth", provider: "codex" },
  ] as Parameters<typeof providerAuthErrorSignal>[0]
  expect(providerAuthErrorSignal(items, "anthropic")).toBe(null)
  expect(providerAuthErrorSignal(items, "codex")).toBe("codex:1")
  expect(providerAuthErrorSignal([], "codex")).toBe(null)
  expect(providerAuthErrorSignal(items, null)).toBe(null)
  // A SECOND error for the same provider must move the signal, or the refresh
  // effect would ignore a fresh failure after the first one.
  expect(
    providerAuthErrorSignal([...items, { kind: "error", code: "provider-auth", provider: "codex" }], "codex"),
  ).toBe("codex:2")
})
