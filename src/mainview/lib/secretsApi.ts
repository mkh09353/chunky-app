import type { SecretMetadata, UsageHold } from "@chunky/protocol"
import { HttpError, req } from "./configApi"

export function answerSecret(id: string, body: { values: Record<string, string> } | { cancel: true }): Promise<{ ok: boolean }> {
  return req(`/api/secrets/requests/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

export async function listSecrets(): Promise<SecretMetadata[]> {
  return (await req<{ secrets: SecretMetadata[] }>("/api/secrets")).secrets
}

export function deleteSecret(id: string): Promise<{ ok: boolean }> {
  return req(`/api/secrets/${encodeURIComponent(id)}`, { method: "DELETE" })
}

export async function changeUsageHold(sessionId: UsageHold["sessionId"], action: "resume-now" | "cancel"): Promise<void> {
  try {
    await req(`/api/holds/${encodeURIComponent(sessionId)}/${action}`, { method: "POST" })
  } catch (error) {
    // The scheduled resume may win the race with a click.
    if (!(error instanceof HttpError && error.status === 404)) throw error
  }
}
