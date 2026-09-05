// Read-only view of the model's persistent notes for a session.
//
// The agent writes virtual note files (the server's `notes` tool) so knowledge
// survives context compaction. Bodies are NOT carried on TranscriptState: the
// reducer only bumps `notesVersion`, and this panel re-fetches ROUTES.notes
// through the centralized authenticated wrapper in lib/api.
import { ChevronRight, FileText } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { fetchSessionNotes, type SessionNote } from "~/lib/api"
import { cn } from "~/lib/cn"
import { NO_DRAG_REGION } from "~/lib/dragRegion"
import { relativeTime, threadLabel } from "~/lib/format"
import { Markdown } from "~/lib/markdown"

function bytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
}

/** Notes are keyed by (threadId, path): the same filename can exist per thread. */
function noteKey(note: SessionNote): string {
  return `${note.threadId}:${note.path}`
}

function ownerLabel(note: SessionNote, sessionId: string | null, titles: Record<string, string>): string {
  if (!note.threadId || note.threadId === sessionId) return "lead"
  const title = titles[note.threadId]
  return title ? threadLabel(title) : note.threadId.slice(0, 8)
}

export interface NotesPanelProps {
  /** Authenticated server base URL; null disables fetching (offline/demo). */
  baseUrl: string | null
  sessionId: string | null
  /** Bumped by the transcript reducer on `notes.update`; triggers a re-fetch. */
  notesVersion: number
  /** Live thread titles, for labelling notes owned by child threads. */
  threadTitles?: Record<string, string>
}

/** Collapsible, read-only notes card pinned above the Composer next to Tasks. */
export function NotesPanel({ baseUrl, sessionId, notesVersion, threadTitles = {} }: NotesPanelProps) {
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<SessionNote[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState(false)

  const load = useCallback(
    (signal: { cancelled: boolean }) => {
      if (!baseUrl || !sessionId) {
        setNotes([])
        return
      }
      void fetchSessionNotes(baseUrl, sessionId)
        .then((rows) => {
          if (signal.cancelled) return
          setNotes(rows)
          setError(false)
        })
        .catch(() => {
          if (signal.cancelled) return
          setNotes([])
          setError(true)
        })
    },
    [baseUrl, sessionId],
  )

  // Session switch resets selection; `notesVersion` re-fetches after a write.
  useEffect(() => {
    setSelected(null)
  }, [sessionId])

  useEffect(() => {
    const signal = { cancelled: false }
    load(signal)
    return () => {
      signal.cancelled = true
    }
    // Re-fetch on session change, on open, and whenever the agent writes a note.
  }, [load, notesVersion, open])

  if (!sessionId || !baseUrl) return null

  const active = notes.find((n) => noteKey(n) === selected) ?? notes[0] ?? null

  return (
    <div className="mx-auto w-full max-w-5xl px-4">
      <div className="overflow-hidden rounded-xl border border-border bg-card/70 shadow-xs backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            NO_DRAG_REGION,
            "flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/40",
          )}
        >
          <ChevronRight
            className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")}
          />
          <FileText className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="font-medium text-[12.5px]">Notes</span>
          {notes.length > 0 && (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground leading-none">
              {notes.length}
            </span>
          )}
        </button>
        {open && (
          <div className="border-border border-t">
            {notes.length === 0 ? (
              <p className="px-3 py-2 text-[12px] break-words text-muted-foreground">
                {error
                  ? "Notes are unavailable on this server."
                  : "No notes yet — the agent writes notes to survive context compaction."}
              </p>
            ) : (
              <div className="flex min-w-0 flex-col">
                <ul className="flex min-w-0 flex-wrap gap-1 px-3 py-2">
                  {notes.map((note) => (
                    <li key={noteKey(note)} className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelected(noteKey(note))}
                        className={cn(
                          NO_DRAG_REGION,
                          "flex max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-[11.5px] outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/40",
                          active && noteKey(active) === noteKey(note)
                            ? "bg-accent/60 text-foreground"
                            : "text-muted-foreground",
                        )}
                        title={`${note.path} · ${ownerLabel(note, sessionId, threadTitles)}`}
                      >
                        <span className="min-w-0 truncate font-medium">{note.path}</span>
                        <span className="shrink-0 text-[10.5px] text-muted-foreground/80">
                          {ownerLabel(note, sessionId, threadTitles)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {active && (
                  <div className="min-w-0 border-border border-t">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 px-3 py-1.5 text-[11px] text-muted-foreground">
                      <span className="min-w-0 break-words font-medium text-foreground/80">{active.path}</span>
                      <span>· {ownerLabel(active, sessionId, threadTitles)}</span>
                      <span>
                        · {active.lines} line{active.lines === 1 ? "" : "s"} · {bytesLabel(active.bytes)}
                      </span>
                      <span>· {relativeTime(active.updatedAt)}</span>
                    </div>
                    <div className="max-h-72 min-w-0 overflow-y-auto px-3 pb-3 text-[12.5px] break-words">
                      <Markdown source={active.text} />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
