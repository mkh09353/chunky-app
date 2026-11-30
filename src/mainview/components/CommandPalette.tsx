import { CornerDownLeft, Search } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
export interface PaletteAction { id: string; label: string; hint?: string; group: string }
type PaletteResult = PaletteAction & { hit?: ThreadSearchHit }
import type { ThreadSearchHit } from "@chunky/protocol"
import { cn } from "~/lib/cn"
import { parseSearchSnippet } from "~/lib/orchestration"
import { searchThreads } from "~/lib/orchestrationApi"
import { HarnessBadge } from "./OrchestrationDetails"
import { Dialog, DialogPopup, DialogTitle } from "./ui/dialog"
import { Kbd } from "./ui/kbd"

export function CommandPalette({
  open,
  onOpenChange,
  onRun,
  actions,
  baseUrl,
  onOpenThread,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onRun: (action: PaletteAction) => void
  actions: PaletteAction[]
  baseUrl?: string
  onOpenThread?: (hit: ThreadSearchHit) => void
}) {
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const resultRef = useRef<HTMLButtonElement>(null)
  const [search, setSearch] = useState<{ query: string; hits: ThreadSearchHit[]; error?: string }>()
  const term = query.trim()
  const serverResult = search?.query === term && baseUrl ? search : undefined
  const searching = !!baseUrl && !!term && !serverResult

  useEffect(() => {
    if (!open || !baseUrl || !term) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void searchThreads(baseUrl, term, controller.signal).then((hits) => {
        if (!controller.signal.aborted) {
          setSearch({ query: term, hits })
          setActive(0)
        }
      }).catch((err: Error) => {
        if (!controller.signal.aborted) setSearch({ query: term, hits: [], error: err.message })
      })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [open, baseUrl, term])

  const groups = useMemo(() => {
    const map = new Map<string, PaletteResult[]>()
    const hits = serverResult?.hits ?? []
    if (hits.length) map.set("Thread search", hits.map((hit) => ({
      id: `hit:${hit.sessionId}`, label: hit.title || "Untitled thread", group: "Thread search", hit,
    })))
    const q = term.toLowerCase()
    const matchedIds = new Set(hits.map((hit) => `session:${hit.sessionId}`))
    for (const action of actions) {
      if ((q && !action.label.toLowerCase().includes(q)) || matchedIds.has(action.id)) continue
      const group = map.get(action.group) ?? []
      group.push(action)
      map.set(action.group, group)
    }
    return [...map.entries()]
  }, [term, actions, serverResult])

  const results = groups.flatMap(([, items]) => items)

  useEffect(() => {
    if (open) {
      setQuery("")
      setSearch(undefined)
      setActive(0)
    }
  }, [open])

  useEffect(() => {
    setActive(0)
  }, [query])

  const run = (result: PaletteResult | undefined) => {
    if (!result) return
    if (result.hit) onOpenThread?.(result.hit)
    else onRun(result)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        showClose={false}
        className="top-[18%] max-w-xl translate-y-0 overflow-hidden p-0"
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault()
            setActive((i) => Math.max(0, Math.min(i + 1, results.length - 1)))
            requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: "nearest" }))
          } else if (e.key === "ArrowUp") {
            e.preventDefault()
            setActive((i) => Math.max(i - 1, 0))
            requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: "nearest" }))
          } else if (e.key === "Enter") {
            e.preventDefault()
            if (!searching || results.length > 0) run(results[active])
          }
        }}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <div className="flex items-center gap-2.5 border-border/70 border-b px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              if (e.target.value.trim() !== term) setSearch(undefined)
            }}
            placeholder="Type a command or search…"
            className="h-12 w-full bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground/70"
          />
          <Kbd>esc</Kbd>
        </div>

        <div className="max-h-[min(60vh,26rem)] overflow-y-auto p-2">
          {searching && <p role="status" className="px-3 py-2 text-xs text-muted-foreground">Searching threads…</p>}
          {serverResult?.error && <p role="alert" className="px-3 py-2 text-xs text-destructive">{serverResult.error}</p>}
          {results.length === 0 && !searching && !serverResult?.error ? (
            <p className="px-3 py-8 text-center text-muted-foreground text-sm">
              No results for “{query}”
            </p>
          ) : (
            groups.map(([group, items]) => (
              <div key={group} className="mb-1">
                <p className="px-2.5 py-1.5 font-medium text-[11px] text-muted-foreground uppercase tracking-wide">
                  {group}
                </p>
                {items.map((a) => {
                  const idx = results.indexOf(a)
                  const isActive = idx === active
                  return (
                    <button
                      key={a.id}
                      ref={isActive ? resultRef : undefined}
                      type="button"
                      onMouseMove={() => setActive(idx)}
                      onClick={() => run(a)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] outline-none transition-colors",
                        isActive ? "bg-accent text-accent-foreground" : "text-foreground/80",
                      )}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate">{a.label}</span>
                        {a.hit?.snippet && <span className="line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">
                          {parseSearchSnippet(a.hit.snippet).map((part, index) => part.match
                            ? <mark key={index} className="rounded-sm bg-primary/20 text-foreground">{part.text}</mark>
                            : part.text)}
                        </span>}
                      </span>
                      <HarnessBadge provider={a.hit?.provider} />
                      {a.hint && <Kbd>{a.hint}</Kbd>}
                      {isActive && <CornerDownLeft className="size-3.5 text-muted-foreground" />}
                    </button>
                  )
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center gap-3 border-border/70 border-t px-4 py-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            navigate
          </span>
          <span className="flex items-center gap-1">
            <Kbd>⏎</Kbd>
            select
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            <span className="flex size-4 items-center justify-center rounded bg-primary font-bold text-[9px] text-primary-foreground">
              C
            </span>
            Chunky
          </span>
        </div>
      </DialogPopup>
    </Dialog>
  )
}
