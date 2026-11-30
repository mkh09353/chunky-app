import { CalendarClock, Copy, Pencil, Play, Plus, Trash2 } from "lucide-react"
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import type { Persona, Repo, ScheduledTask, ScheduledTaskInput, ScheduledTarget, TaskSchedule } from "@chunky/protocol"
import type { ModelRow, ProviderRow } from "~/lib/api"
import { copyText } from "~/lib/clipboard"
import { confirm } from "~/lib/confirm"
import { deleteSchedule, listSchedules, listScheduleTargets, runSchedule, saveSchedule } from "~/lib/lifecycleApi"
import { Badge, Card, EmptyNote, ErrorNote, Loading, Select } from "./settings/common"
import { Button } from "./ui/button"
import { Dialog, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "./ui/dialog"
import { Input } from "./ui/input"
import { ScrollArea } from "./ui/scroll-area"
import { Switch } from "./ui/switch"
import { Textarea } from "./ui/textarea"

interface ScheduleCatalog {
  baseUrl: string
  providers: ProviderRow[]
  models: ModelRow[]
  personas: Persona[]
  repos: Repo[]
}

const types: Record<TaskSchedule["type"], string> = {
  interval: "Interval", fixed_time: "Fixed time", once: "One time", webhook: "Webhook",
}
const statusLabels: Record<ScheduledTask["lastStatus"], string> = {
  never: "No runs yet", running: "Running", succeeded: "Succeeded", failed: "Failed",
}
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const displayDate = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })

function asLocalInput(time: number): string {
  const date = new Date(time)
  return new Date(time - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium">{label}{children}</label>
}

function ScheduleEditor({ task, baseUrl, providers, models, personas, repos, busy, error, onClose, onSave }: ScheduleCatalog & {
  task?: ScheduledTask
  busy: boolean
  error?: string
  onClose: () => void
  onSave: (input: Partial<ScheduledTaskInput>) => void
}) {
  const savedSchedule = task?.schedule
  const initialRunAt = savedSchedule?.type === "once" ? asLocalInput(Date.parse(savedSchedule.runAt)) : ""
  const [title, setTitle] = useState(task?.title ?? "")
  const [prompt, setPrompt] = useState(task?.prompt ?? "")
  const [type, setType] = useState<TaskSchedule["type"]>(savedSchedule?.type ?? "interval")
  const [minutes, setMinutes] = useState(savedSchedule?.type === "interval" ? String(savedSchedule.everyMs / 60_000) : "60")
  const [time, setTime] = useState(savedSchedule?.type === "fixed_time" ? savedSchedule.timeOfDay : "09:00")
  const [tz, setTz] = useState(savedSchedule?.type === "fixed_time" ? savedSchedule.tz ?? "" : "")
  const [days, setDays] = useState(savedSchedule?.type === "fixed_time" ? savedSchedule.weekdays ?? [] : [])
  const [runAt, setRunAt] = useState(initialRunAt)
  const [secret, setSecret] = useState("")
  const [removeSignature, setRemoveSignature] = useState(false)
  const [dedupe, setDedupe] = useState(savedSchedule?.type === "webhook" ? (savedSchedule.dedupeSeconds ?? "").toString() : "")
  const [targetMode, setTargetMode] = useState<ScheduledTarget["mode"]>(task?.target.mode ?? "new_thread")
  const [sessionId, setSessionId] = useState(task?.target.mode === "bound" ? task.target.sessionId : "")
  const [newThread, setNewThread] = useState<Extract<ScheduledTarget, { mode: "new_thread" }>>(
    task?.target.mode === "new_thread" ? task.target : { mode: "new_thread" },
  )
  const [threads, setThreads] = useState<Awaited<ReturnType<typeof listScheduleTargets>>>()
  const [threadError, setThreadError] = useState<string>()
  const [formError, setFormError] = useState<string>()
  const providerId = newThread.provider?.replace(/^chunky:/, "")
  const personaModelProvider = personas.find(({ id, handle }) => id === newThread.persona || handle === newThread.persona)?.driver.provider
  const defaultProvider = providers.find(({ active }) => active)?.id
  const modelProvider = providerId || personaModelProvider
  const modelOptions = models.filter(({ provider }) => provider === (modelProvider && modelProvider !== "chunky" ? modelProvider : defaultProvider))
  const useChunkyPrefix = (provider: ProviderRow) => provider.harness ? provider.id : `chunky:${provider.id}`

  useEffect(() => {
    if (targetMode !== "bound") return
    const ac = new AbortController()
    setThreadError(undefined)
    void listScheduleTargets(baseUrl, ac.signal).then((rows) => {
      if (!ac.signal.aborted) setThreads(rows)
    }).catch((err: Error) => {
      if (!ac.signal.aborted) setThreadError(err.message)
    })
    return () => ac.abort()
  }, [baseUrl, targetMode])

  function setDriver<K extends keyof typeof newThread>(key: K, value: (typeof newThread)[K]) {
    setNewThread((current) => ({ ...current, [key]: value || undefined }))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setFormError(undefined)
    if (!title.trim() || !prompt.trim()) return setFormError("Enter a title and prompt.")
    if (targetMode === "bound" && !sessionId) return setFormError("Choose a thread.")
    let schedule: TaskSchedule
    switch (type) {
      case "interval":
        schedule = { type, everyMs: Math.round(Number(minutes) * 60_000) }
        break
      case "fixed_time":
        schedule = { type, timeOfDay: time, ...(days.length ? { weekdays: days } : {}), ...(tz.trim() ? { tz: tz.trim() } : {}) }
        break
      case "once": {
        const time = Date.parse(runAt)
        if (!Number.isFinite(time)) return setFormError("Choose a date and time.")
        schedule = { type, runAt: savedSchedule?.type === "once" && runAt === initialRunAt ? savedSchedule.runAt : new Date(time).toISOString() }
        break
      }
      case "webhook":
        schedule = {
          type, ...(dedupe === "" ? {} : { dedupeSeconds: Number(dedupe) }),
          ...(removeSignature ? { secret: null } : secret ? { secret } : {}),
        }
        break
    }
    const target: ScheduledTarget = targetMode === "bound" ? { mode: "bound", sessionId } : newThread
    onSave({
      title: title.trim(),
      prompt: prompt.trim(),
      ...(JSON.stringify(savedSchedule) === JSON.stringify(schedule) ? {} : { schedule }),
      ...(JSON.stringify(task?.target) === JSON.stringify(target) ? {} : { target }),
    })
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogPopup className="max-w-xl">
        <DialogHeader><DialogTitle>{task ? "Edit schedule" : "New schedule"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-col">
          <div className="max-h-[min(68vh,42rem)] space-y-4 overflow-y-auto px-6 py-2">
            <Field label="Title"><Input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Prompt"><Textarea required rows={4} value={prompt} onChange={(e) => setPrompt(e.target.value)} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Schedule type">
                <Select value={type} onChange={(value) => setType(value as TaskSchedule["type"])}>
                  {Object.entries(types).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </Select>
              </Field>
              {type === "interval" && <Field label="Every (minutes)">
                <Input required type="number" min={1} step="any" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
              </Field>}
              {type === "fixed_time" && <Field label="Time of day">
                <Input required type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </Field>}
              {type === "once" && <Field label="Run at (local time)">
                <Input required type="datetime-local" value={runAt} onChange={(e) => setRunAt(e.target.value)} />
              </Field>}
            </div>
            {type === "fixed_time" && (
              <div className="space-y-3">
                <fieldset>
                  <legend className="mb-1.5 text-xs font-medium">Days (leave blank for every day)</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {weekdays.map((day, index) => (
                      <Button key={day} size="sm" variant={days.includes(index) ? "default" : "outline"}
                        type="button" aria-pressed={days.includes(index)}
                        onClick={() => setDays((current) => current.includes(index) ? current.filter((value) => value !== index) : [...current, index].sort())}>
                        {day}
                      </Button>
                    ))}
                  </div>
                </fieldset>
                <Field label="Timezone">
                  <Input value={tz} placeholder="Server local time or America/New_York" onChange={(e) => setTz(e.target.value)} />
                </Field>
              </div>
            )}
            {type === "webhook" && (
              <div className="space-y-2">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Signing secret">
                    <Input type="password" maxLength={4096} autoComplete="new-password" disabled={removeSignature}
                      value={secret} placeholder={task?.webhookSigned ? "Keep existing secret" : "Optional"}
                      onChange={(e) => setSecret(e.target.value)} />
                  </Field>
                  <Field label="Deduplication window (seconds)">
                    <Input type="number" min={0} step={1} value={dedupe}
                      placeholder="Off" onChange={(e) => setDedupe(e.target.value)} />
                  </Field>
                </div>
                {task?.webhookSigned && (
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={removeSignature} onChange={(e) => setRemoveSignature(e.target.checked)} />
                    Remove signing secret
                  </label>
                )}
                <p className="text-xs text-muted-foreground">
                  Send HMAC-SHA256 in <code>x-hub-signature-256</code>. The prompt can reference <code>{"{{body}}"}</code>, <code>{"{{body.path}}"}</code>, <code>{"{{headers.name}}"}</code> and <code>{"{{query.name}}"}</code>.
                </p>
              </div>
            )}
            <Field label="Run in">
              <Select value={targetMode} onChange={(value) => setTargetMode(value as ScheduledTarget["mode"])}>
                <option value="new_thread">New thread each time</option>
                <option value="bound">Existing thread</option>
              </Select>
            </Field>
            {targetMode === "bound" ? (
              <Field label="Thread">
                <Select value={sessionId} onChange={setSessionId}>
                  <option value="">{threads ? "Choose a thread" : threadError ? "Threads unavailable" : "Loading threads…"}</option>
                  {sessionId && !threads?.some((thread) => thread.sessionId === sessionId) && <option value={sessionId}>Current thread</option>}
                  {threads?.map((thread) => <option key={thread.sessionId} value={thread.sessionId}>{thread.title}</option>)}
                </Select>
                {threadError && <span className="text-xs text-destructive">{threadError}</span>}
              </Field>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Persona">
                  <Select value={newThread.persona ?? ""} onChange={(value) => setNewThread((current) => ({ ...current, persona: value || undefined, model: undefined }))}>
                    <option value="">None</option>
                    {newThread.persona && !personas.some(({ id }) => id === newThread.persona) && <option value={newThread.persona}>{newThread.persona}</option>}
                    {personas.filter(({ enabled, id }) => enabled || id === newThread.persona).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </Select>
                </Field>
                <Field label="Provider or harness">
                  <Select value={newThread.provider ?? ""} onChange={(value) => setNewThread((current) => ({ ...current, provider: value || undefined, model: undefined }))}>
                    <option value="">{newThread.persona ? "Persona default" : "Server default"}</option>
                    {newThread.provider && !providers.some((provider) => useChunkyPrefix(provider) === newThread.provider) && (
                      <option value={newThread.provider}>{newThread.provider}</option>
                    )}
                    {providers.map((provider) => <option key={provider.id} value={useChunkyPrefix(provider)}>{provider.label}</option>)}
                  </Select>
                </Field>
                <Field label="Model">
                  <Select value={newThread.model ?? ""} onChange={(value) => setDriver("model", value)}>
                    <option value="">Default model</option>
                    {newThread.model && !modelOptions.some(({ model }) => model.id === newThread.model) && <option value={newThread.model}>{newThread.model}</option>}
                    {modelOptions.map(({ model }) => <option key={model.id} value={model.id}>{model.name || model.id}</option>)}
                  </Select>
                </Field>
                <Field label="Reasoning effort">
                  <Select value={newThread.effort ?? ""} onChange={(value) => setDriver("effort", value)}>
                    <option value="">Default effort</option>
                    {["low", "medium", "high", "xhigh", "max"].map((effort) => <option key={effort} value={effort}>{effort}</option>)}
                  </Select>
                </Field>
                <Field label="Repository">
                  <Select value={newThread.workspace ?? ""} onChange={(value) => setDriver("workspace", value)}>
                    <option value="">No repository</option>
                    {newThread.workspace && !repos.some(({ id }) => id === newThread.workspace) && <option value={newThread.workspace}>{newThread.workspace}</option>}
                    {repos.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </Select>
                </Field>
              </div>
            )}
            {(formError || error) && <ErrorNote message={formError ?? error ?? ""} />}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save schedule"}</Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  )
}

export function SchedulesView({ onOpenSession, ...catalog }: ScheduleCatalog & { onOpenSession: (id: string) => void }) {
  const { baseUrl } = catalog
  const [tasks, setTasks] = useState<ScheduledTask[]>()
  const [editor, setEditor] = useState<{ task?: ScheduledTask }>()
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string>()
  const [actionError, setActionError] = useState<string>()
  const [copied, setCopied] = useState<string>()
  const requestNumber = useRef(0)

  const reload = useCallback(async (signal?: AbortSignal) => {
    const current = ++requestNumber.current
    try {
      const rows = await listSchedules(baseUrl, signal)
      if (current === requestNumber.current && !signal?.aborted) {
        setTasks(rows)
        setLoadError(undefined)
      }
    } catch (err) {
      if (current === requestNumber.current && !signal?.aborted) setLoadError((err as Error).message)
    }
  }, [baseUrl])

  useEffect(() => {
    const ac = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      await reload(ac.signal)
      if (!ac.signal.aborted) timer = setTimeout(() => void poll(), 2500)
    }
    void poll()
    return () => { ac.abort(); clearTimeout(timer) }
  }, [reload])

  async function perform(action: () => Promise<unknown>) {
    setBusy(true)
    setActionError(undefined)
    try {
      await action()
      await reload()
    } catch (err) {
      setActionError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(task: ScheduledTask) {
    if (!await confirm({ title: `Delete “${task.title}”?`, confirmLabel: "Delete schedule", destructive: true })) return
    await perform(() => deleteSchedule(baseUrl, task.id))
  }

  function edit(task?: ScheduledTask) {
    setActionError(undefined)
    setEditor({ task })
  }

  return (
    <ScrollArea className="min-h-0 min-w-0 flex-1" viewportClassName="p-5 md:px-8">
      <div className="mx-auto max-w-4xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-lg font-semibold"><CalendarClock className="size-4 text-primary" /> Schedules</h1>
          <Button size="sm" onClick={() => edit()} disabled={busy || (!tasks && !!loadError)}><Plus className="size-4" /> New schedule</Button>
        </div>
        <div className="space-y-3">
          {loadError && <ErrorNote message={loadError} onRetry={() => void reload()} />}
          {!editor && actionError && <ErrorNote message={actionError} />}
          {!tasks && !loadError && <Loading rows={2} />}
          {tasks?.length === 0 && <EmptyNote>No schedules yet.</EmptyNote>}
          {tasks?.map((task) => (
            <Card key={task.id} className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="break-words text-sm font-semibold">{task.title}</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {types[task.schedule.type]} · {task.target.mode === "bound" ? "Existing thread" : "New thread"}
                  </p>
                </div>
                <Switch checked={task.enabled} disabled={busy} aria-label={`Enable ${task.title}`}
                  onCheckedChange={(enabled) => void perform(() => saveSchedule(baseUrl, { enabled }, task.id))} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>{task.nextRunAt !== null ? `Next run ${displayDate(task.nextRunAt)}`
                  : task.enabled && task.schedule.type === "webhook" ? "Waiting for webhook" : "No upcoming run"}</span>
                {task.lastRunAt !== null && <span>Last run {displayDate(task.lastRunAt)}</span>}
                <Badge tone={task.lastStatus === "failed" ? "destructive" : task.lastStatus === "running" ? "primary" : "muted"}>
                  {statusLabels[task.lastStatus]}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" disabled={busy || task.lastStatus === "running"} onClick={() => void perform(() => runSchedule(baseUrl, task.id))}>
                  <Play className="size-3" /> Run now
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => edit(task)}><Pencil className="size-3" /> Edit</Button>
                {task.lastSessionId && <Button size="sm" variant="outline" onClick={() => onOpenSession(task.lastSessionId!)}>Open last run</Button>}
                {task.webhookUrl && <Button size="sm" variant="outline" onClick={() => {
                  setActionError(undefined)
                  void copyText(task.webhookUrl!).then((ok) => {
                    if (ok) setCopied(task.id)
                    else setActionError("Could not copy the webhook URL.")
                  })
                }}><Copy className="size-3" /> {copied === task.id ? "Copied" : "Copy webhook URL"}</Button>}
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(task)}><Trash2 className="size-3" /> Delete</Button>
              </div>
            </Card>
          ))}
        </div>
      </div>
      {editor && <ScheduleEditor {...catalog} task={editor.task} busy={busy} error={actionError}
        onClose={() => { setEditor(undefined); setActionError(undefined) }}
        onSave={(input) => void perform(async () => {
          await saveSchedule(baseUrl, input, editor.task?.id)
          setEditor(undefined)
        })} />}
    </ScrollArea>
  )
}
