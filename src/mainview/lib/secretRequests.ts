import type { AgentEvent, SecretRequestEvent } from "@chunky/protocol"

const pending = new Map<string, SecretRequestEvent>()
const listeners = new Set<() => void>()

export function currentSecretRequest(): SecretRequestEvent | null {
  return pending.values().next().value ?? null
}

export function subscribeSecretRequests(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function clearSecretRequest(id: string): void {
  if (pending.delete(id)) for (const listener of listeners) listener()
}

export function consumeSecretRequest(event: AgentEvent): boolean {
  if (event.type === "app.secret_request_closed") {
    clearSecretRequest(event.requestId)
    return true
  }
  if (event.type !== "app.request_secret") return false
  if (event.expiresAt > Date.now() && !pending.has(event.requestId)) {
    pending.set(event.requestId, event)
    for (const listener of listeners) listener()
  }
  return true
}
