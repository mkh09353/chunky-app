import type {
  ScheduledTask, ScheduledTaskInput, SessionSummary, ThreadOrganization, ThreadOrganizeInput,
} from "@chunky/protocol"
import { ROUTES } from "@chunky/protocol"
import { jsonRequest } from "./api"
import { jsonInit } from "./configApi"

const schedules = "/api/scheduled-tasks"
const schedulePath = (id: string) => `${schedules}/${encodeURIComponent(id)}`

export async function organizeSession(base: string, id: string, input: ThreadOrganizeInput): Promise<ThreadOrganization> {
  return (await jsonRequest<{ organization: ThreadOrganization }>(
    `${base}/api/sessions/${encodeURIComponent(id)}/organize`, jsonInit("POST", input),
  )).organization
}

export async function listSchedules(base: string, signal?: AbortSignal): Promise<ScheduledTask[]> {
  return (await jsonRequest<{ tasks: ScheduledTask[] }>(base + schedules, { signal })).tasks
}

export async function saveSchedule(base: string, input: Partial<ScheduledTaskInput>, id?: string): Promise<ScheduledTask> {
  return (await jsonRequest<{ task: ScheduledTask }>(
    base + (id ? schedulePath(id) : schedules), jsonInit(id ? "PATCH" : "POST", input),
  )).task
}

export function runSchedule(base: string, id: string): Promise<{ runId: string }> {
  return jsonRequest(`${base}${schedulePath(id)}/run`, jsonInit("POST"))
}

export async function deleteSchedule(base: string, id: string): Promise<void> {
  await jsonRequest(base + schedulePath(id), jsonInit("DELETE"))
}

export async function listScheduleTargets(base: string, signal: AbortSignal): Promise<SessionSummary[]> {
  const { sessions } = await jsonRequest<{ sessions: SessionSummary[] }>(base + ROUTES.shellSessions, { signal })
  return sessions.filter(({ incognito }) => !incognito)
}
