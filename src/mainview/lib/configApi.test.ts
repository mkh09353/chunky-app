import { expect, test } from "bun:test"
import { ROUTES } from "@chunky/protocol"
import {
  authLogoutRoute,
  authTestRoute,
  cancelProviderKeyRequest,
  logoutProvider,
  providerKeyRoute,
  submitProviderKey,
  testProviderAuth,
  UNSUPPORTED_LOGOUT,
  UNSUPPORTED_PROVIDER_KEY,
  UNSUPPORTED_TEST,
  normalizeAuthStatus,
  normalizeProviderAuth,
  normalizeProviderRow,
  normalizeSessionAgentConfig,
  type AuthRouteTable,
} from "./configApi"

// Regression guard for the v0.1.16 crash: a packaged renderer whose bundled
// @chunky/protocol snapshot predates the auth routes still calls them, so
// `ROUTES.authTest` is typed but undefined and `zt.authTest(...)` throws.
// Every route lookup must survive that and degrade to the existing
// "unsupported" behavior. The routes table is injected, so none of this
// mutates the canonical ROUTES.

/** A ROUTES snapshot from before the auth routes existed. */
const OLD_BUNDLE: AuthRouteTable = {}

test("resolvers build the real paths when the helpers exist", () => {
  expect(authTestRoute(ROUTES, "codex")).toBe("/api/auth/codex/test")
  expect(authLogoutRoute(ROUTES, "codex")).toBe("/api/auth/codex/logout")
  expect(providerKeyRoute(ROUTES, "together")).toBe("/api/providers/together/key")
  // Provider ids are encoded by the canonical route builders.
  expect(authTestRoute(ROUTES, "my provider/x")).toBe("/api/auth/my%20provider%2Fx/test")
  expect(providerKeyRoute(ROUTES, "my provider/x")).toBe("/api/providers/my%20provider%2Fx/key")
})

test("resolvers return null instead of throwing when the helper is missing", () => {
  expect(authTestRoute(OLD_BUNDLE, "codex")).toBe(null)
  expect(authLogoutRoute(OLD_BUNDLE, "codex")).toBe(null)
  expect(providerKeyRoute(OLD_BUNDLE, "together")).toBe(null)
})

test("a stale bundle cannot make the key hand-off throw, and never posts", async () => {
  // No network is touched: the guard returns before any request is made, so an
  // old server/bundle reports "unsupported" instead of eating the key.
  const sent = await submitProviderKey("together", { requestId: "r1", key: "sk-test" }, OLD_BUNDLE)
  expect(sent).toEqual({ ok: false, unsupported: true, error: UNSUPPORTED_PROVIDER_KEY })
  const cancelled = await cancelProviderKeyRequest("together", "r1", OLD_BUNDLE)
  expect(cancelled).toEqual({ ok: false, unsupported: true, error: UNSUPPORTED_PROVIDER_KEY })
})

test("resolvers tolerate every non-function shape a stale snapshot can carry", () => {
  for (const value of [undefined, null, "", "/api/auth/codex/test", 42, {}, []]) {
    const routes = { authTest: value, authLogout: value } as AuthRouteTable
    expect(authTestRoute(routes, "codex")).toBe(null)
    expect(authLogoutRoute(routes, "codex")).toBe(null)
  }
})

test("a route builder returning a non-string is treated as unavailable", () => {
  const routes: AuthRouteTable = { authTest: () => undefined, authLogout: () => "" }
  expect(authTestRoute(routes, "codex")).toBe(null)
  expect(authLogoutRoute(routes, "codex")).toBe(null)
})

test("a broken route builder is treated as unavailable", () => {
  const broken = () => {
    throw new TypeError("stale route builder")
  }
  const routes: AuthRouteTable = { authTest: broken, authLogout: broken }
  expect(authTestRoute(routes, "codex")).toBe(null)
  expect(authLogoutRoute(routes, "codex")).toBe(null)
})

test("testProviderAuth degrades gracefully instead of throwing a TypeError", async () => {
  // No network is touched: the guard returns before any request is made.
  const result = await testProviderAuth("codex", OLD_BUNDLE)
  expect(result).toEqual({ ok: false, unsupported: true, error: UNSUPPORTED_TEST })
  expect(result.error).toContain("does not support testing a provider connection")
})

test("logoutProvider throws the existing unsupported error, not a TypeError", async () => {
  let caught: unknown
  try {
    await logoutProvider("codex", OLD_BUNDLE)
  } catch (err) {
    caught = err
  }
  expect(caught).toBeInstanceOf(Error)
  expect(caught).not.toBeInstanceOf(TypeError)
  expect((caught as Error).message).toBe(UNSUPPORTED_LOGOUT)
})

test("the canonical ROUTES still carries both auth helpers (skew canary)", () => {
  // If this fails, the app is being built against a protocol that predates the
  // auth routes — exactly the skew the build typecheck gate is there to catch.
  expect(typeof ROUTES.authTest).toBe("function")
  expect(typeof ROUTES.authLogout).toBe("function")
  expect(typeof ROUTES.providerKey).toBe("function")
})

test("session agent config normalization keeps authoritative mode identity and pin provenance", () => {
  const normalized = normalizeSessionAgentConfig({
    selection: { provider: "zen", model: "glm-5.2", effort: "low", speed: "fast", solo: false },
    source: "session-mode",
    activeMode: "fire",
    advisor: { enabled: true, provider: "grok", model: "grok-4.5", effort: "high" },
    review: { enabled: false },
    sidekick: { enabled: true, provider: "codex", model: "gpt-5.6-luna", effort: "xhigh" },
    sidekickSeats: { frontend: { provider: "anthropic", model: "claude-opus-4-6", effort: "high" } },
  })

  expect(normalized).toEqual({
    selection: { provider: "zen", model: "glm-5.2", effort: "low", speed: "fast", solo: false, pinned: true },
    source: "session-mode",
    activeMode: "fire",
    advisor: { enabled: true, provider: "grok", model: "grok-4.5", effort: "high" },
    review: { enabled: false, provider: null, model: null, effort: null },
    sidekick: {
      default: { enabled: true, provider: "codex", model: "gpt-5.6-luna", effort: "xhigh" },
      seats: { frontend: { enabled: true, provider: "anthropic", model: "claude-opus-4-6", effort: "high" } },
    },
  })
})

test("global session agent config is explicitly unpinned", () => {
  const normalized = normalizeSessionAgentConfig({
    selection: { provider: "grok", model: "grok-4.5", solo: true },
    source: "global",
    activeMode: null,
    advisor: { enabled: false },
    review: { enabled: false },
    sidekick: { enabled: false },
    sidekickSeats: {},
  })
  expect(normalized.selection.pinned).toBe(false)
  expect(normalized.activeMode).toBeNull()
})

// ---- Provider auth state -------------------------------------------------
// The composer banner acts on `auth`, so a server that doesn't send one must
// still produce a state the banner can reason about — and must never produce a
// "log in" affordance for a provider that has no login flow.

test("a wire auth block is carried through verbatim", () => {
  expect(
    normalizeProviderAuth(
      { state: "expired", detail: "OAuth session expired", checkedAt: 42, canLogin: true },
      { ready: true, billing: "subscription" },
    ),
  ).toEqual({ state: "expired", detail: "OAuth session expired", checkedAt: 42, canLogin: true })
})

test("an auth-less (older) server synthesizes state from ready + the billing heuristic", () => {
  expect(normalizeProviderAuth(undefined, { ready: true, billing: "subscription" })).toEqual({
    state: "ok",
    canLogin: true,
  })
  expect(normalizeProviderAuth(undefined, { ready: false, billing: "subscription" })).toEqual({
    state: "missing",
    canLogin: true,
  })
  // Metered and custom providers authenticate with a stored key: no login flow.
  expect(normalizeProviderAuth(undefined, { ready: false, billing: "metered" })).toEqual({
    state: "missing",
    canLogin: false,
  })
  expect(
    normalizeProviderAuth(undefined, { ready: false, billing: "subscription", custom: true }),
  ).toEqual({ state: "missing", canLogin: false })
})

test("a garbage/partial auth block falls back rather than inventing a state", () => {
  expect(normalizeProviderAuth({ state: "weird" }, { ready: true, billing: "subscription" })).toEqual({
    state: "ok",
    canLogin: true,
  })
  expect(normalizeProviderAuth(null, { ready: true, canLogin: false })).toEqual({
    state: "ok",
    canLogin: false,
  })
})

test("provider rows normalize with and without auth", () => {
  const modern = normalizeProviderRow({
    id: "anthropic",
    label: "Anthropic",
    billing: "subscription",
    ready: false,
    active: true,
    auth: { state: "expired", canLogin: true, detail: "expired" },
  })
  expect(modern.auth.state).toBe("expired")
  expect(modern.ready).toBe(false)

  const legacy = normalizeProviderRow({ id: "codex", label: "Codex", billing: "subscription", ready: true })
  expect(legacy.auth).toEqual({ state: "ok", canLogin: true })
})

test("auth status keeps the old ready/authorized/error contract", () => {
  // Modern server.
  expect(normalizeAuthStatus({ ready: true, auth: { state: "ok", canLogin: true } })).toEqual({
    ready: true,
    auth: { state: "ok", canLogin: true },
  })
  // Old server: `authorized` meant ready, and `error` ended the login poll.
  const old = normalizeAuthStatus({ state: "authorized" })
  expect(old.ready).toBe(true)
  expect(old.auth.state).toBe("ok")
  const failed = normalizeAuthStatus({ ready: false, error: "denied" })
  expect(failed.error).toBe("denied")
  expect(failed.auth.state).toBe("missing")
})
