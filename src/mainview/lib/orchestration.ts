import { HARNESS_PROVIDER_IDS, type HarnessInfo } from "@chunky/protocol"

const HARNESS_LABELS: ReadonlyMap<string, string> = new Map([
  [HARNESS_PROVIDER_IDS["claude-code"], "Claude Code"],
  [HARNESS_PROVIDER_IDS.codex, "Codex"],
  [HARNESS_PROVIDER_IDS.cursor, "Cursor"],
  [HARNESS_PROVIDER_IDS.antigravity, "Antigravity"],
  [HARNESS_PROVIDER_IDS.pi, "Pi"],
  ["fake-harness", "Fake Harness"],
])

export function harnessLabel(provider?: string): string | undefined {
  return provider ? HARNESS_LABELS.get(provider) : undefined
}

export function harnessState(harness: HarnessInfo): string {
  if (!harness.installed) return "Not installed"
  if (harness.auth === "missing") return "Not signed in"
  return harness.auth === "ok" ? "Signed in" : "Sign-in unverified"
}

/** A Forest over the rows that passed the caller's visibility filters. */
export function nestSessions<T extends { id: string; parentSessionId?: string }>(rows: readonly T[]) {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const roots: T[] = []
  const children = new Map<string, T[]>()
  for (const row of rows) {
    const parentId = row.parentSessionId
    const seen = new Set([row.id])
    let ancestor = parentId
    while (ancestor && !seen.has(ancestor)) {
      seen.add(ancestor)
      ancestor = byId.get(ancestor)?.parentSessionId
    }
    if (!parentId || !byId.has(parentId) || ancestor) {
      roots.push(row)
      continue
    }
    const siblings = children.get(parentId) ?? []
    siblings.push(row)
    children.set(parentId, siblings)
  }
  return { roots, children }
}

export function parseSearchSnippet(snippet: string): { text: string; match: boolean }[] {
  const parts: { text: string; match: boolean }[] = []
  let cursor = 0
  for (const hit of snippet.matchAll(/«([^«»]+)»/g)) {
    if (cursor < hit.index) parts.push({ text: snippet.slice(cursor, hit.index), match: false })
    parts.push({ text: hit[1]!, match: true })
    cursor = hit.index + hit[0].length
  }
  if (cursor < snippet.length) parts.push({ text: snippet.slice(cursor), match: false })
  return parts
}
