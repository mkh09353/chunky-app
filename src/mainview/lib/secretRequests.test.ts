import { expect, test } from "bun:test"
import type { SecretRequestEvent } from "@chunky/protocol"
import { isPersistedSessionEvent } from "./sessionCache"
import { clearSecretRequest, consumeSecretRequest, currentSecretRequest } from "./secretRequests"

function request(requestId: string): SecretRequestEvent {
  return {
    type: "app.request_secret",
    requestId,
    sessionId: "session",
    label: "Token",
    reason: "Connect a server",
    fields: [{ name: "token", label: "Token" }],
    expiresAt: Date.now() + 10_000,
  }
}

test("secret prompts remain live-only and successive requests close independently", () => {
  const first = request("first")
  const second = request("second")
  try {
    expect(isPersistedSessionEvent(first)).toBe(false)
    expect(consumeSecretRequest(first)).toBe(true)
    expect(consumeSecretRequest(second)).toBe(true)
    expect(currentSecretRequest()).toBe(first)
    const closed = { type: "app.secret_request_closed", sessionId: "session", requestId: "first" } as const
    expect(isPersistedSessionEvent(closed)).toBe(false)
    expect(consumeSecretRequest(closed)).toBe(true)
    expect(currentSecretRequest()).toBe(second)
    expect(consumeSecretRequest(closed)).toBe(true)
    expect(currentSecretRequest()).toBe(second)
  } finally {
    clearSecretRequest("first")
    clearSecretRequest("second")
  }
})
