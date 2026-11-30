import type { QueueEntry, RequestAnswers } from "@chunky/protocol"

async function hitlRequest(baseUrl: string, path: string, method: string, body?: unknown): Promise<void> {
  const res = await fetch(baseUrl + path, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error || `Request failed (${res.status}).`)
  }
}

export function resolveRequest(baseUrl: string, id: string, answers?: RequestAnswers): Promise<void> {
  return hitlRequest(baseUrl, `/api/requests/${encodeURIComponent(id)}/${answers ? "answer" : "cancel"}`, "POST", answers && { answers })
}

export function editQueuedPrompt(baseUrl: string, sessionId: string, entry: QueueEntry, text: string): Promise<void> {
  return hitlRequest(baseUrl, queuePath(sessionId, entry.id), "PATCH", { text, version: entry.version })
}

export function moveQueuedPrompt(baseUrl: string, sessionId: string, entry: QueueEntry, beforeId?: string): Promise<void> {
  return hitlRequest(baseUrl, queuePath(sessionId, entry.id) + "/reorder", "POST", { before_entry_id: beforeId, version: entry.version })
}

function queuePath(sessionId: string, id: string): string {
  return `/api/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(id)}`
}
