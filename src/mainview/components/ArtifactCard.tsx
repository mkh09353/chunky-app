import { Clapperboard, Code2, Copy, ExternalLink, Globe2, Maximize2, Minimize2, Pause, Play } from "lucide-react"
import { createContext, useContext, useEffect, useRef, useState } from "react"
import type { ArtifactHtmlEvent, ArtifactVideoEvent, PreviewsEvent } from "@chunky/protocol"
import { artifactRequest, artifactViewUrl, previewHeight, recordingFrameAt, reportedPreviewHeight } from "~/lib/artifacts"
import { openInAppBrowser } from "~/lib/browserNav"
import { copyText } from "~/lib/clipboard"
import { openExternal } from "~/lib/openExternal"
import { Button } from "~/components/ui/button"

export const ArtifactContext = createContext<{ baseUrl: string; colorScheme: "light" | "dark" }>({ baseUrl: "", colorScheme: "light" })

const buttonClass = "size-7 text-muted-foreground hover:text-foreground"

function HtmlFrame({ artifact, src, colorScheme, expanded }: {
  artifact: ArtifactHtmlEvent
  src: string
  colorScheme: "light" | "dark"
  expanded: boolean
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(previewHeight(artifact.height) ?? (artifact.kind === "mockup" ? 460 : 340))
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      const next = reportedPreviewHeight(event, frame.current?.contentWindow)
      if (next != null) setHeight(next)
    }
    window.addEventListener("message", listener)
    return () => window.removeEventListener("message", listener)
  }, [])
  return <iframe
    ref={frame}
    title={artifact.title}
    src={src}
    sandbox="allow-scripts"
    referrerPolicy="no-referrer"
    className="block w-full bg-background"
    style={{ height: expanded ? "max(320px, 75dvh)" : height, colorScheme }}
  />
}

function FramePlayer({ artifact, src }: { artifact: ArtifactVideoEvent; src: string }) {
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const start = useRef(0)
  const duration = artifact.durationMs
  useEffect(() => {
    if (!playing) return
    let request: number
    function update(now: number) {
      const next = Math.min(duration, now - start.current)
      setPosition(next)
      if (next >= duration) setPlaying(false)
      else request = requestAnimationFrame(update)
    }
    request = requestAnimationFrame(update)
    return () => cancelAnimationFrame(request)
  }, [duration, playing])

  const frame = recordingFrameAt(artifact.frameTimesMs ?? [], position)
  return (
    <div>
      <img
        className="mx-auto block max-h-[70vh] max-w-full object-contain"
        src={`${src}frame-${String(frame).padStart(4, "0")}.png`}
        referrerPolicy="no-referrer"
        alt={`${artifact.title}, frame ${frame + 1}`}
      />
      <div className="flex items-center gap-2 border-t border-border/60 px-3 py-1.5">
        <Button variant="ghost" size="icon" className={buttonClass} aria-label={playing ? "Pause recording" : "Play recording"} onClick={() => {
          if (playing) setPlaying(false)
          else {
            start.current = performance.now() - (position >= duration ? 0 : position)
            setPlaying(true)
          }
        }}>{playing ? <Pause /> : <Play />}</Button>
        <input type="range" className="min-w-0 flex-1 accent-primary" min={0} max={duration} value={Math.round(position)}
          aria-label="Recording position" onChange={(event) => {
            const next = Number(event.target.value)
            setPosition(next)
            start.current = performance.now() - next
          }} />
        <span className="min-w-20 text-right text-xs tabular-nums text-muted-foreground">
          {(position / 1000).toFixed(1)} / {(duration / 1000).toFixed(1)}s
        </span>
      </div>
    </div>
  )
}

function ArtifactCardBody({ artifact, expanded, setExpanded }: {
  artifact: PreviewsEvent
  expanded: boolean
  setExpanded: (expanded: boolean) => void
}) {
  const { baseUrl, colorScheme } = useContext(ArtifactContext)
  const [result, setResult] = useState<{ url?: string; error?: string }>()
  const [feedback, setFeedback] = useState("")
  const [retry, setRetry] = useState(0)
  const card = useRef<HTMLElement>(null)
  const isHtml = artifact.type === "artifact.html"
  const Icon = isHtml ? Code2 : Clapperboard
  const canOpen = isHtml || artifact.format === "mp4"

  useEffect(() => {
    if (!baseUrl) return
    const controller = new AbortController()
    fetch(artifactRequest(baseUrl, artifact, "access"), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Preview unavailable")
        const { path } = await response.json()
        return artifactViewUrl(baseUrl, window.location.href, artifact, path)
      })
      .then((url) => { if (!controller.signal.aborted) setResult({ url }) })
      .catch(() => { if (!controller.signal.aborted) setResult({ error: "This preview could not be loaded." }) })
    return () => controller.abort()
  }, [artifact, baseUrl, retry])

  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(""), 2000)
    return () => clearTimeout(timer)
  }, [feedback])

  const copy = async () => {
    const source = fetch(artifactRequest(baseUrl, artifact, "source")).then(async (response) => {
      if (!response.ok) throw new Error("Preview source unavailable")
      const { html } = await response.json()
      if (typeof html !== "string") throw new Error("Preview source unavailable")
      return html
    })
    try {
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        // Establish the clipboard gesture before waiting for the source. This
        // matters in WebKit when the renderer is running in a packaged view.
        try {
          await navigator.clipboard.write([new ClipboardItem({ "text/plain": source.then((html) => new Blob([html], { type: "text/plain" })) })])
          setFeedback("HTML copied")
          return
        } catch { /* Use the app's clipboard fallback. */ }
      }
      if (!await copyText(await source)) throw new Error("Clipboard unavailable")
      setFeedback("HTML copied")
    } catch {
      setFeedback("Couldn’t copy HTML")
    }
  }

  const toggleSize = () => {
    const node = card.current
    if (expanded) {
      if (document.fullscreenElement === node) void document.exitFullscreen().catch(() => {})
      setExpanded(false)
      return
    }
    setExpanded(true)
    if (node?.requestFullscreen) void node.requestFullscreen().catch(() => {})
  }

  useEffect(() => {
    const onFullscreen = () => { if (!document.fullscreenElement) setExpanded(false) }
    document.addEventListener("fullscreenchange", onFullscreen)
    return () => document.removeEventListener("fullscreenchange", onFullscreen)
  }, [setExpanded])

  return (
    <section ref={card} aria-label={artifact.title} className="ml-[2.875rem] min-w-0 max-w-[min(72rem,calc(100%-2.875rem))] overflow-hidden rounded-xl border border-border bg-card shadow-xs fullscreen:ml-0 fullscreen:max-w-none fullscreen:rounded-none">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border/70 px-3 py-1.5">
        <Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-medium" title={artifact.title}>{artifact.title}</h3>
        {isHtml && artifact.version > 1 && <span className="rounded border border-border px-1.5 text-[11px] text-muted-foreground">v{artifact.version}</span>}
        <span className="text-xs text-muted-foreground" role="status">{feedback}</span>
        <div className="ml-auto flex items-center gap-0.5">
          {canOpen && <>
            <Button variant="ghost" size="icon" className={buttonClass} title="Open in browser pane" aria-label="Open in browser pane"
              disabled={!result?.url} onClick={() => result?.url && openInAppBrowser(result.url)}><Globe2 /></Button>
            <Button variant="ghost" size="icon" className={buttonClass} title="Open externally" aria-label="Open externally"
              disabled={!result?.url} onClick={() => result?.url && openExternal(result.url)}><ExternalLink /></Button>
          </>}
          {isHtml && <Button variant="ghost" size="icon" className={buttonClass} title="Copy HTML" aria-label="Copy HTML"
            disabled={!result?.url} onClick={() => void copy()}><Copy /></Button>}
          <Button variant="ghost" size="icon" className={buttonClass} title={expanded ? "Collapse preview" : "Expand preview"}
            aria-label={expanded ? "Collapse preview" : "Expand preview"} aria-expanded={expanded} disabled={!result?.url} onClick={toggleSize}>
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
      </header>
      {result?.url ? isHtml ? <HtmlFrame artifact={artifact} src={result.url} colorScheme={colorScheme} expanded={expanded} />
        : artifact.format === "mp4" ? <video className="mx-auto block max-h-[75dvh] max-w-full" aria-label={artifact.title}
          src={result.url} controls playsInline preload="metadata" />
        : <FramePlayer artifact={artifact} src={result.url} />
        : <div className="px-3 py-5 text-sm text-muted-foreground">
          {result?.error ?? (baseUrl ? "Loading preview…" : "Connect to Chunky to view this preview.")}
          {result?.error && <Button variant="ghost" size="sm" onClick={() => { setResult(undefined); setRetry((n) => n + 1) }}>Retry</Button>}
        </div>}
    </section>
  )
}

export function ArtifactCard({ artifact }: { artifact: PreviewsEvent }) {
  const { baseUrl } = useContext(ArtifactContext)
  const [expanded, setExpanded] = useState(false)
  return <ArtifactCardBody key={`${baseUrl}:${artifact.artifactId}:${artifact.version}`} artifact={artifact} expanded={expanded} setExpanded={setExpanded} />
}
