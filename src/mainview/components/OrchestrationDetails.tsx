import { Ban, Check, GitFork, Loader2, Users, X } from "lucide-react"
import { createContext, useContext, useEffect, useState } from "react"
import type { OrchestrationTask, OrchestrationTaskStatus, Persona, PersonaUpdate, SessionTasksResponse } from "@chunky/protocol"
import { prettyModel, providerLabel } from "~/lib/api"
import { copyText } from "~/lib/clipboard"
import { cn } from "~/lib/cn"
import { harnessLabel } from "~/lib/orchestration"
import { cancelTask, getThreadTitle, listSessionTasks } from "~/lib/orchestrationApi"
import { Badge } from "./settings/common"
import { Button } from "./ui/button"
import { Popover, PopoverPopup, PopoverTrigger } from "./ui/popover"

export const OrchestrationContext = createContext<{
  baseUrl: string
  personas: ReadonlyMap<string, Persona>
  openSession: (id: string) => void
} | null>(null)

const taskStatus = {
  running: { label: "Running", icon: Loader2, color: "animate-spin text-primary" },
  completed: { label: "Completed", icon: Check, color: "text-emerald-600 dark:text-emerald-400" },
  failed: { label: "Failed", icon: X, color: "text-destructive" },
  cancelled: { label: "Cancelled", icon: Ban, color: "text-muted-foreground" },
} satisfies Record<OrchestrationTaskStatus, { label: string; icon: typeof Check; color: string }>

export function TaskStatus({ status, compact = false }: { status: OrchestrationTaskStatus; compact?: boolean }) {
  const { icon: Icon, label, color } = taskStatus[status]
  return (
    <span className="inline-flex shrink-0 items-center gap-1" aria-label={compact ? label : undefined} title={compact ? label : undefined}>
      <Icon className={cn("size-3.5", color)} aria-hidden />
      {!compact && label}
    </span>
  )
}

export function HarnessBadge({ provider }: { provider?: string }) {
  const label = harnessLabel(provider)
  return label ? (
    <span className="shrink-0 rounded border border-border bg-muted/40 px-1.5 py-px text-[10px] leading-tight text-muted-foreground" title={label}>
      {label}
    </span>
  ) : null
}

export function TaskCard({ task }: { task: OrchestrationTask }) {
  const context = useContext(OrchestrationContext)
  const [cancelled, setCancelled] = useState<OrchestrationTask | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const current = task.status === "running" && cancelled?.taskId === task.taskId ? cancelled : task
  const result = current.error ?? current.result
  const output = current.output === undefined ? undefined : JSON.stringify(current.output, null, 2)
  const [copyStatus, setCopyStatus] = useState<{ output: string; ok: boolean } | null>(null)

  async function cancel() {
    if (!context) return
    setBusy(true)
    setError(null)
    try {
      setCancelled(await cancelTask(context.baseUrl, task.taskId))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ml-[2.875rem] max-w-[36rem] rounded-xl border border-border bg-card/50 px-3 py-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <GitFork className="size-3.5 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1 break-words font-medium">{task.title}</span>
        <TaskStatus status={current.status} />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
        <span>{harnessLabel(task.provider) ?? providerLabel(task.provider)}{task.model && ` · ${prettyModel(task.model)}`}</span>
        {context && (
          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" className="h-6 px-2 text-xs" variant="ghost" onClick={() => context.openSession(task.childSessionId)}>Open thread</Button>
            {current.status === "running" && <Button size="sm" className="h-6 px-2 text-xs" variant="outline" disabled={busy} onClick={() => void cancel()}>{busy ? "Cancelling…" : "Cancel"}</Button>}
          </div>
        )}
      </div>
      {result && (
        <details className="mt-1.5 border-t border-border/70 pt-1.5">
          <summary className="cursor-pointer text-muted-foreground">{current.error ? "Error details" : "Result preview"}</summary>
          <p className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words">{result}</p>
        </details>
      )}
      {output !== undefined && (
        <details className="mt-1.5 border-t border-border/70 pt-1.5">
          <summary className="cursor-pointer text-muted-foreground">Structured output</summary>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={async () => {
              setCopyStatus({ output, ok: await copyText(output) })
            }}>Copy JSON</Button>
            <span role="status" className="text-muted-foreground">{copyStatus?.output === output ? (copyStatus.ok ? "Copied" : "Could not copy") : ""}</span>
          </div>
          <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono">{output}</pre>
        </details>
      )}
      {current.outputMissing && <p className="mt-1.5 text-muted-foreground">Structured output missing</p>}
      {error && current.status === "running" && <p role="alert" className="mt-1 text-destructive">{error}</p>}
    </div>
  )
}

export function PersonaUpdateRow({ update, persona, onOpenSession }: {
  update: PersonaUpdate
  persona?: Persona
  onOpenSession?: (id: string) => void
}) {
  const time = new Date(update.createdAt)
  const id = update.sessionId
  return (
    <div className="flex min-w-0 items-start gap-2.5 rounded-lg border border-border/70 bg-card/40 px-3 py-2.5 text-xs">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm text-primary" aria-hidden>
        {persona?.emoji || <Users className="size-3.5" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium">{persona ? `@${persona.handle}` : "Persona"}</span>
          <Badge tone={update.kind === "blocker" ? "warning" : update.kind === "done" ? "success" : "muted"}>{update.kind}</Badge>
          <time className="text-[11px] text-muted-foreground" dateTime={time.toISOString()}>{time.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>
          {id && onOpenSession && <Button size="sm" variant="ghost" className="ml-auto h-6 px-2 text-xs" onClick={() => onOpenSession(id)}>Open thread</Button>}
        </div>
        <p className="mt-1 whitespace-pre-wrap break-words">{update.text}</p>
      </div>
    </div>
  )
}

export function TranscriptPersonaUpdate({ update }: { update: PersonaUpdate }) {
  const context = useContext(OrchestrationContext)
  return <div className="ml-[2.875rem] max-w-[36rem]">
    <PersonaUpdateRow update={update} persona={context?.personas.get(update.personaId)} />
  </div>
}

export function SessionTaskLinks({ sessionId, parentId, parentTitle, revision }: {
  sessionId: string
  parentId?: string
  parentTitle?: string
  revision: string
}) {
  const context = useContext(OrchestrationContext)
  const baseUrl = context?.baseUrl
  const [data, setData] = useState<SessionTasksResponse>()
  const [resolvedTitle, setResolvedTitle] = useState<{ id: string; title: string }>()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()
  const linkedId = parentId ?? data?.parent?.parentSessionId
  const linkedTitle = parentTitle ?? (resolvedTitle?.id === linkedId ? resolvedTitle?.title : undefined)

  useEffect(() => {
    if (!baseUrl) return
    const controller = new AbortController()
    setError(undefined)
    void listSessionTasks(baseUrl, sessionId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result)
    }).catch((err: Error) => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => controller.abort()
  }, [baseUrl, sessionId, revision, open])

  useEffect(() => {
    if (!baseUrl || !linkedId || parentTitle) return
    const controller = new AbortController()
    void getThreadTitle(baseUrl, linkedId, controller.signal).then((title) => {
      if (!controller.signal.aborted) setResolvedTitle({ id: linkedId, title })
    }).catch(() => {})
    return () => controller.abort()
  }, [baseUrl, linkedId, parentTitle])

  if (!context) return null
  const tasks = data?.tasks ?? []
  return (
    <>
      {linkedId && (
        <Button size="sm" variant="ghost" title={linkedTitle ?? "Parent thread"} onClick={() => context.openSession(linkedId)} className="h-6 min-w-0 px-2 text-xs">
          <span className="max-w-40 truncate">↳ task of {linkedTitle || "parent thread"}</span>
        </Button>
      )}
      {tasks.length > 0 && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<Button size="sm" variant="outline" className="h-6 px-2 text-xs" />}>{tasks.length} {tasks.length === 1 ? "task" : "tasks"}</PopoverTrigger>
          <PopoverPopup align="end" className="max-h-72 w-72 overflow-y-auto">
            {error && <p role="alert" className="p-2 text-xs text-destructive">{error}</p>}
            {tasks.map((task) => (
              <button key={task.taskId} type="button" className="flex w-full items-center gap-2 rounded-md p-2 text-left text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" onClick={() => {
                setOpen(false)
                context.openSession(task.childSessionId)
              }}>
                <TaskStatus status={task.status} compact />
                <span className="min-w-0 flex-1 truncate">{task.title}</span>
                <HarnessBadge provider={task.provider} />
              </button>
            ))}
          </PopoverPopup>
        </Popover>
      )}
    </>
  )
}
