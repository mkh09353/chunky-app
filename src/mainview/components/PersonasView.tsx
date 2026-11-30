import { HeartPulse, MessageSquare, Pencil, Plus, Trash2, Users, X } from "lucide-react"
import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import type { Persona, PersonaInput, PersonaOwnership, PersonaUpdate, Repo } from "@chunky/protocol"
import { prettyModel, providerLabel, type ModelRow, type ProviderRow } from "~/lib/api"
import { confirm } from "~/lib/confirm"
import { relativeTime } from "~/lib/format"
import { harnessLabel } from "~/lib/orchestration"
import {
  deletePersona,
  listPersonaUpdates,
  messagePersona,
  openPersonaHome,
  runPersonaHeartbeat,
  savePersona,
} from "~/lib/orchestrationApi"
import { PersonaUpdateRow } from "./OrchestrationDetails"
import { Badge, Card, EmptyNote, ErrorNote, Loading, Select } from "./settings/common"
import { Button } from "./ui/button"
import { Dialog, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "./ui/dialog"
import { Input } from "./ui/input"
import { ScrollArea } from "./ui/scroll-area"
import { Switch } from "./ui/switch"
import { Textarea } from "./ui/textarea"

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium">{label}{children}</label>
}

function PersonaEditor({ persona, providers, models, repos, busy, error, onClose, onSave }: {
  persona?: Persona
  providers: ProviderRow[]
  models: ModelRow[]
  repos: Repo[]
  busy: boolean
  error?: string
  onClose: () => void
  onSave: (input: PersonaInput) => void
}) {
  const [name, setName] = useState(persona?.name ?? "")
  const [handle, setHandle] = useState(persona?.handle ?? "")
  const [emoji, setEmoji] = useState(persona?.emoji ?? "")
  const [driver, setDriver] = useState<Persona["driver"]>(persona?.driver ?? { provider: "chunky" })
  const [instructions, setInstructions] = useState(persona?.instructions ?? "")
  const [memory, setMemory] = useState(persona?.memory ?? "")
  const [owns, setOwns] = useState<PersonaOwnership[]>(persona?.owns ?? [])
  const [heartbeat, setHeartbeat] = useState(persona?.heartbeatMinutes?.toString() ?? "")
  const catalog = models.filter((row) => row.provider === driver.provider)
  const [formError, setFormError] = useState<string>()
  const driverLabel = (id: string) => harnessLabel(id) ?? providers.find((provider) => provider.id === id)?.label ?? providerLabel(id)

  function changeOwnership(index: number, patch: Partial<PersonaOwnership>) {
    setOwns((current) => current.map((row, i) => i === index ? { ...row, ...patch } : row))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const normalizedHandle = handle.trim().replace(/^@/, "").toLowerCase()
    if (!name.trim() || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(normalizedHandle)) {
      setFormError("Enter a name and a handle with 1–32 letters, digits, underscores or hyphens. Start the handle with a letter or digit.")
      return
    }
    if (owns.some((row) => !row.ref.trim())) {
      setFormError("Choose a repository or enter a reference for each ownership entry.")
      return
    }
    setFormError(undefined)
    const input: PersonaInput = {}
    const interval = heartbeat ? Number(heartbeat) : null
    if (name.trim() !== persona?.name) input.name = name.trim()
    if (normalizedHandle !== persona?.handle) input.handle = normalizedHandle
    if (emoji.trim() !== (persona?.emoji ?? "")) input.emoji = emoji.trim()
    const previousDriver = persona?.driver
    if (driver.provider !== previousDriver?.provider || driver.model !== previousDriver?.model || driver.effort !== previousDriver?.effort) {
      input.driver = driver
    }
    if (instructions !== (persona?.instructions ?? "")) input.instructions = instructions
    if (memory !== (persona?.memory ?? "")) input.memory = memory
    if (owns !== persona?.owns && (owns.length || persona?.owns.length)) {
      input.owns = owns.map(({ kind, ref, label }) => ({
        kind, ref: ref.trim(), ...(label?.trim() && { label: label.trim() }),
      }))
    }
    if (interval !== (persona?.heartbeatMinutes ?? null)) input.heartbeatMinutes = interval
    onSave(input)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogPopup className="max-w-xl">
        <DialogHeader><DialogTitle>{persona ? "Edit persona" : "New persona"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-col">
          <div className="max-h-[min(65vh,40rem)] space-y-4 overflow-y-auto px-6 py-2">
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.25rem] gap-2">
              <Field label="Name"><Input value={name} onChange={(event) => setName(event.target.value)} required /></Field>
              <Field label="Handle"><Input value={handle} placeholder="@handle" onChange={(event) => setHandle(event.target.value)} required maxLength={33} /></Field>
              <Field label="Emoji"><Input value={emoji} onChange={(event) => setEmoji(event.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Driver provider">
                <Select value={driver.provider} onChange={(provider) => setDriver({ provider })}>
                  <option value="chunky">Chunky default</option>
                  {driver.provider !== "chunky" && !providers.some(({ id }) => id === driver.provider) && (
                    <option value={driver.provider}>{driverLabel(driver.provider)}</option>
                  )}
                  {providers.filter(({ id }) => id !== "chunky").map(({ id }) => (
                    <option key={id} value={id}>{driverLabel(id)}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Driver model">
                <Select value={driver.model ?? ""} disabled={driver.provider === "chunky"} onChange={(model) => {
                  setDriver(({ provider, effort }) => ({ provider, ...(effort && { effort }), ...(model && { model }) }))
                }}>
                  <option value="">Provider default</option>
                  {driver.model && !catalog.some((row) => row.model.id === driver.model) && (
                    <option value={driver.model}>{prettyModel(driver.model)}</option>
                  )}
                  {catalog.map(({ model }) => <option key={model.id} value={model.id}>{model.name || prettyModel(model.id)}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Instructions"><Textarea rows={3} value={instructions} onChange={(event) => setInstructions(event.target.value)} /></Field>
            <Field label="Memory"><Textarea rows={3} value={memory} onChange={(event) => setMemory(event.target.value)} /></Field>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium">Owns</span>
                <Button type="button" variant="outline" size="sm" className="h-6" onClick={() => setOwns((current) => [...current, { kind: repos.length ? "repo" : "area", ref: "" }])}><Plus className="size-3" /> Add ownership</Button>
              </div>
              {owns.map((row, index) => (
                <div className="grid grid-cols-[5.5rem_minmax(0,1.4fr)_minmax(0,1fr)_2rem] items-end gap-2" key={index}>
                  <Field label="Kind">
                    <Select value={row.kind} onChange={(kind) => changeOwnership(index, { kind: kind as PersonaOwnership["kind"], ref: "" })}>
                      <option value="repo">Repo</option>
                      <option value="area">Area</option>
                      <option value="project">Project</option>
                    </Select>
                  </Field>
                  {row.kind === "repo" ? (
                    <Field label="Repository">
                      <Select value={row.ref} onChange={(ref) => changeOwnership(index, { ref })}>
                        <option value="">Select a repository</option>
                        {row.ref && !repos.some(({ id, path }) => id === row.ref || path === row.ref) && <option value={row.ref}>{row.ref}</option>}
                        {repos.map((repo) => <option key={repo.id} value={row.ref === repo.path ? repo.path : repo.id}>{repo.name}</option>)}
                      </Select>
                    </Field>
                  ) : (
                    <Field label="Reference"><Input value={row.ref} onChange={(event) => changeOwnership(index, { ref: event.target.value })} required /></Field>
                  )}
                  <Field label="Label"><Input value={row.label ?? ""} placeholder="Optional" onChange={(event) => changeOwnership(index, { label: event.target.value })} /></Field>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ownership ${index + 1}`}
                    onClick={() => setOwns((current) => current.filter((_, i) => i !== index))}><X className="size-4" /></Button>
                </div>
              ))}
            </div>
            <Field label="Heartbeat interval (minutes)">
              <Input className="max-w-48" type="number" min={1} step={1} value={heartbeat} placeholder="Off" onChange={(event) => setHeartbeat(event.target.value)} />
            </Field>
            {(formError || error) && <ErrorNote message={formError ?? error ?? ""} />}
          </div>
          <DialogFooter>
            <Button type="button" size="sm" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" size="sm" disabled={busy}>{busy ? "Saving…" : "Save persona"}</Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  )
}

export function PersonasView({ baseUrl, personas, loading, loadError, onReload, onChange, onRemove, onOpenSession, providers, models, repos }: {
  baseUrl: string
  personas: readonly Persona[]
  loading: boolean
  loadError?: string
  onReload: () => void
  onChange: (persona: Persona) => void
  onRemove: (id: string) => void
  onOpenSession: (id: string) => void
  providers: ProviderRow[]
  models: ModelRow[]
  repos: Repo[]
}) {
  const [dialog, setDialog] = useState<{ type: "edit"; persona?: Persona } | { type: "message"; persona: Persona }>()
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [updates, setUpdates] = useState<PersonaUpdate[]>()
  const [updatesError, setUpdatesError] = useState<string>()

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const next = await listPersonaUpdates(baseUrl)
        if (!stopped) {
          setUpdates(next)
          setUpdatesError(undefined)
        }
      } catch (err) {
        if (!stopped) setUpdatesError((err as Error).message)
      } finally {
        if (!stopped) timer = setTimeout(() => void load(), 15_000)
      }
    }
    void load()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [baseUrl])

  function showDialog(next: typeof dialog) {
    setError(undefined)
    setDialog(next)
    setMessage("")
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(persona: Persona) {
    if (!await confirm({
      title: `Delete @${persona.handle}?`,
      confirmLabel: "Delete persona",
      destructive: true,
    })) return
    await perform(async () => {
      await deletePersona(baseUrl, persona.id)
      onRemove(persona.id)
    })
  }

  return (
    <ScrollArea className="min-h-0 min-w-0 flex-1" viewportClassName="p-5 md:px-8">
      <div className="@container mx-auto max-w-5xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-lg font-semibold"><Users className="size-4 text-primary" /> Personas</h1>
          <Button size="sm" onClick={() => showDialog({ type: "edit" })} disabled={busy}><Plus className="size-4" /> New persona</Button>
        </div>
        {error && !dialog && <div className="mb-3"><ErrorNote message={error} /></div>}
        <div className="grid gap-6 @min-[50rem]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <section aria-label="Personas" className="space-y-3">
            {loadError && <ErrorNote message={loadError} onRetry={onReload} />}
            {loading && !personas.length ? <Loading rows={2} /> : !loadError && !personas.length && <EmptyNote>No personas yet.</EmptyNote>}
            {personas.map((persona) => (
              <Card key={persona.id} className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-lg text-primary" aria-hidden>
                    {persona.emoji || <Users className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="break-words text-sm font-semibold">{persona.name}</h2>
                    <p className="break-words text-xs text-muted-foreground">@{persona.handle}</p>
                  </div>
                  <Switch checked={persona.enabled} disabled={busy} aria-label={`Enable @${persona.handle}`}
                    onCheckedChange={(enabled) => void perform(async () => onChange(await savePersona(baseUrl, { enabled }, persona.id)))} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge>{persona.driver.provider === "chunky" ? "Chunky default" : harnessLabel(persona.driver.provider) ?? providerLabel(persona.driver.provider)}
                    {persona.driver.model && ` · ${prettyModel(persona.driver.model)}`}</Badge>
                  <Badge>{persona.heartbeatMinutes ? `Heartbeat every ${persona.heartbeatMinutes} min` : "Heartbeat off"}</Badge>
                </div>
                {persona.lastHeartbeatAt && <p className="text-xs text-muted-foreground">Last heartbeat {relativeTime(persona.lastHeartbeatAt)}</p>}
                {persona.owns.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Owns</span>
                    {persona.owns.map((row, index) => (
                      <Badge key={index}>{row.label || repos.find((repo) => row.kind === "repo" && (repo.id === row.ref || repo.path === row.ref))?.name || row.ref}</Badge>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2">
                  <Button size="sm" className="h-6 px-2 text-xs" variant="outline" disabled={busy} onClick={() => void perform(async () => {
                    onOpenSession(await openPersonaHome(baseUrl, persona.id))
                  })}>Open home thread</Button>
                  <Button size="sm" className="h-6 px-2 text-xs" variant="outline" disabled={busy || !persona.enabled} onClick={() => showDialog({ type: "message", persona })}>
                    <MessageSquare className="size-3" /> Message
                  </Button>
                  <Button size="sm" className="h-6 px-2 text-xs" variant="ghost" disabled={busy || !persona.enabled} onClick={() => void perform(async () => {
                    await runPersonaHeartbeat(baseUrl, persona.id)
                    onReload()
                  })}><HeartPulse className="size-3" /> Run heartbeat</Button>
                  <Button size="icon-xs" variant="ghost" aria-label={`Edit @${persona.handle}`} disabled={busy} onClick={() => showDialog({ type: "edit", persona })}><Pencil className="size-3" /></Button>
                  <Button size="icon-xs" variant="ghost" aria-label={`Delete @${persona.handle}`} className="text-destructive" disabled={busy} onClick={() => void remove(persona)}><Trash2 className="size-3" /></Button>
                </div>
              </Card>
            ))}
          </section>
          <section className="space-y-2.5" aria-labelledby="persona-updates">
            <h2 id="persona-updates" className="text-sm font-semibold">Updates</h2>
            {updatesError && <ErrorNote message={updatesError} />}
            {!updates && !updatesError && <Loading rows={2} />}
            {updates?.length === 0 && <EmptyNote>No updates yet.</EmptyNote>}
            {updates?.map((update) => <PersonaUpdateRow key={update.id} update={update} persona={personas.find(({ id }) => id === update.personaId)} onOpenSession={onOpenSession} />)}
          </section>
        </div>
      </div>
      {dialog?.type === "edit" && (
        <PersonaEditor persona={dialog.persona} providers={providers} models={models} repos={repos}
          busy={busy} error={error} onClose={() => showDialog(undefined)}
          onSave={(input) => void perform(async () => {
            onChange(await savePersona(baseUrl, input, dialog.persona?.id))
            showDialog(undefined)
          })} />
      )}
      {dialog?.type === "message" && (
        <Dialog open onOpenChange={(open) => { if (!open && !busy) showDialog(undefined) }}>
          <DialogPopup>
            <DialogHeader><DialogTitle>Message @{dialog.persona.handle}</DialogTitle></DialogHeader>
            <form onSubmit={(event) => {
              event.preventDefault()
              if (!message.trim()) return
              void perform(async () => {
                const { sessionId } = await messagePersona(baseUrl, dialog.persona.id, message.trim())
                showDialog(undefined)
                onOpenSession(sessionId)
              })
            }}>
              <div className="space-y-3 px-6 py-2">
                <Field label="Message"><Textarea rows={4} value={message} onChange={(event) => setMessage(event.target.value)} required /></Field>
                {error && <ErrorNote message={error} />}
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" size="sm" onClick={() => showDialog(undefined)} disabled={busy}>Cancel</Button>
                <Button type="submit" size="sm" disabled={busy || !message.trim()}>{busy ? "Sending…" : "Send message"}</Button>
              </DialogFooter>
            </form>
          </DialogPopup>
        </Dialog>
      )}
    </ScrollArea>
  )
}
