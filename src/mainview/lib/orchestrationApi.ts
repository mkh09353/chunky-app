import {
  ORCHESTRATION_ROUTES as routes,
  ROUTES,
  type HarnessInfo,
  type OrchestrationTask,
  type Persona,
  type PersonaInput,
  type PersonaMessageResponse,
  type PersonaOwnership,
  type PersonaUpdate,
  type SessionSummary,
  type SessionTasksResponse,
  type ThreadSearchHit,
} from "@chunky/protocol"
import { jsonRequest } from "./api"
import { jsonInit } from "./configApi"

type Row = Record<string, unknown>

function record(value: unknown): Row | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Row : undefined
}

const strings = (row: Row, keys: string[]) => keys.every((key) => typeof row[key] === "string")
const optionalStrings = (row: Row, keys: string[]) => keys.every((key) => row[key] === undefined || typeof row[key] === "string")
const number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)

export function isHarnessInfo(value: unknown): value is HarnessInfo {
  const row = record(value)
  const caps = record(row?.capabilities)
  return !!row && !!caps && strings(row, ["id", "providerId", "label"]) &&
    optionalStrings(row, ["version", "binaryPath", "detail", "installHint"]) &&
    typeof row.installed === "boolean" && typeof row.enabled === "boolean" &&
    (row.auth === "ok" || row.auth === "missing" || row.auth === "unknown") &&
    ["resume", "images", "orchestrationTools", "interrupt", "effort"].every((key) => typeof caps[key] === "boolean")
}

function isTask(value: unknown): value is OrchestrationTask {
  const row = record(value)
  return !!row && strings(row, ["taskId", "parentSessionId", "childSessionId", "title", "provider"]) &&
    optionalStrings(row, ["role", "model", "personaId", "result", "error"]) &&
    (row.status === "running" || row.status === "completed" || row.status === "failed" || row.status === "cancelled") &&
    number(row.createdAt) && (row.completedAt === undefined || number(row.completedAt)) &&
    typeof row.delivered === "boolean"
}

function isSearchHit(value: unknown): value is ThreadSearchHit {
  const row = record(value)
  return !!row && strings(row, ["sessionId", "title", "snippet"]) &&
    optionalStrings(row, ["provider", "personaId", "parentSessionId"]) &&
    (row.workspace === null || typeof row.workspace === "string") && number(row.lastActivity)
}

function isOwnership(value: unknown): value is PersonaOwnership {
  const row = record(value)
  return !!row && (row.kind === "repo" || row.kind === "area" || row.kind === "project") &&
    typeof row.ref === "string" && optionalStrings(row, ["label"])
}

function isPersona(value: unknown): value is Persona {
  const row = record(value)
  const driver = record(row?.driver)
  return !!row && !!driver && strings(row, ["id", "handle", "name", "instructions", "memory"]) &&
    optionalStrings(row, ["emoji", "homeSessionId"]) && typeof driver.provider === "string" &&
    optionalStrings(driver, ["model", "effort"]) && Array.isArray(row.owns) && row.owns.every(isOwnership) &&
    typeof row.enabled === "boolean" && number(row.createdAt) && number(row.updatedAt) &&
    (row.heartbeatMinutes == null || number(row.heartbeatMinutes)) &&
    (row.lastHeartbeatAt === undefined || number(row.lastHeartbeatAt))
}

function isUpdate(value: unknown): value is PersonaUpdate {
  const row = record(value)
  return !!row && strings(row, ["id", "personaId", "text"]) && optionalStrings(row, ["sessionId"]) &&
    (row.kind === "update" || row.kind === "blocker" || row.kind === "done" || row.kind === "question") && number(row.createdAt)
}

function field(data: unknown, key: string): unknown {
  return record(data)?.[key]
}

function rows<T>(data: unknown, key: string, valid: (value: unknown) => value is T): T[] {
  const value = field(data, key)
  if (!Array.isArray(value)) throw new Error(`Invalid ${key} response`)
  return value.filter(valid)
}

function sessionId(data: unknown): string {
  const id = field(data, "sessionId")
  if (typeof id !== "string" || !id) throw new Error("The server did not return a session")
  return id
}

export async function listHarnesses(base: string, refresh = false): Promise<HarnessInfo[]> {
  const data = await jsonRequest<unknown>(base + routes.harnesses + (refresh ? "?refresh=1" : ""))
  return rows(data, "harnesses", isHarnessInfo)
}

export async function setHarnessEnabled(base: string, provider: string, enabled: boolean): Promise<void> {
  await jsonRequest(base + `/api/providers/${encodeURIComponent(provider)}/enabled`, jsonInit("PUT", { enabled }))
}

export async function searchThreads(base: string, query: string, signal: AbortSignal): Promise<ThreadSearchHit[]> {
  const params = new URLSearchParams({ q: query, limit: "20" })
  const data = await jsonRequest<unknown>(base + routes.search + "?" + params, { signal })
  return rows(data, "hits", isSearchHit)
}

export async function listSessionTasks(base: string, id: string, signal: AbortSignal): Promise<SessionTasksResponse> {
  const data = await jsonRequest<unknown>(base + routes.sessionTasks(id), { signal })
  const parent = field(data, "parent")
  return { tasks: rows(data, "tasks", isTask), ...(isTask(parent) ? { parent } : {}) }
}

export async function cancelTask(base: string, id: string): Promise<OrchestrationTask> {
  const task = field(await jsonRequest(base + routes.taskCancel(id), jsonInit("POST")), "task")
  if (!isTask(task)) throw new Error("The server did not return the cancelled task")
  return task
}

export async function listPersonas(base: string): Promise<Persona[]> {
  return rows(await jsonRequest(base + routes.personas), "personas", isPersona)
}

export async function savePersona(base: string, input: PersonaInput, id?: string): Promise<Persona> {
  const data = await jsonRequest(base + (id ? routes.persona(id) : routes.personas), jsonInit(id ? "PATCH" : "POST", input))
  const persona = field(data, "persona")
  if (!isPersona(persona)) throw new Error("Invalid persona response")
  return persona
}

export async function deletePersona(base: string, id: string): Promise<void> {
  const data = await jsonRequest(base + routes.persona(id), jsonInit("DELETE"))
  if (field(data, "ok") !== true) throw new Error("The server did not delete the persona")
}

export async function openPersonaHome(base: string, id: string): Promise<string> {
  return sessionId(await jsonRequest(base + routes.persona(id) + "/home", jsonInit("POST")))
}

export async function messagePersona(base: string, id: string, text: string): Promise<PersonaMessageResponse> {
  const data = await jsonRequest(base + routes.personaMessage(id), jsonInit("POST", { text }))
  const delivered = field(data, "delivered")
  if (delivered !== "now" && delivered !== "queued") throw new Error("Invalid message delivery response")
  return { sessionId: sessionId(data), delivered }
}

export async function runPersonaHeartbeat(base: string, id: string): Promise<void> {
  const data = await jsonRequest(base + routes.personaHeartbeat(id), jsonInit("POST"))
  if (field(data, "delivered") !== true) throw new Error("The heartbeat was not delivered")
}

export async function listPersonaUpdates(base: string): Promise<PersonaUpdate[]> {
  const data = await jsonRequest(base + routes.updates)
  return rows(data, "updates", isUpdate).sort((a, b) => b.createdAt - a.createdAt)
}

export async function getThreadTitle(base: string, id: string, signal: AbortSignal): Promise<string> {
  const data = await jsonRequest(base + `/api/sessions/${encodeURIComponent(id)}/transcript`, { signal })
  const title = field(data, "title")
  return typeof title === "string" ? title : ""
}

export async function findSessionSummary(base: string, id: string): Promise<SessionSummary | undefined> {
  const data = await jsonRequest(base + ROUTES.shellSessions)
  return rows(data, "sessions", (value): value is SessionSummary => {
    const row = record(value)
    return !!row && strings(row, ["sessionId", "title"]) && number(row.createdAt) && number(row.lastActivity) &&
      optionalStrings(row, ["repoId"]) &&
      (row.repositoryScope === undefined || row.repositoryScope === "repository" || row.repositoryScope === "none") &&
      (row.workspace === null || typeof row.workspace === "string")
  }).find((row) => row.sessionId === id)
}
