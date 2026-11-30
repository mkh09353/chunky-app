import type { PreviewsEvent } from "@chunky/protocol"

export function artifactRequest(baseUrl: string, artifact: PreviewsEvent, mode: "access" | "source") {
  return `${baseUrl.replace(/\/$/, "")}/api/artifacts/${encodeURIComponent(artifact.artifactId)}/${mode}?v=${artifact.version}`
}

export function artifactViewUrl(baseUrl: string, origin: string, artifact: PreviewsEvent, path: unknown): string {
  const prefix = `/api/artifacts/view/${encodeURIComponent(artifact.artifactId)}/${artifact.version}/`
  const filename = artifact.type === "artifact.html" ? "preview.html" : artifact.format === "mp4" ? "recording.mp4" : ""
  if (typeof path !== "string" || !path.startsWith(prefix) ||
    !/^[a-f0-9]{64}\/$/.test(path.slice(prefix.length, filename ? -filename.length : undefined)) || !path.endsWith(filename)) {
    throw new Error("Invalid artifact URL")
  }
  const url = new URL(baseUrl.replace(/\/$/, "") + path, origin)
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Invalid artifact server")
  return url.href
}

export function previewHeight(value: unknown, max = 720): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.min(max, Math.max(96, Math.ceil(value)))
    : null
}

export function reportedPreviewHeight(event: MessageEvent, frame: Window | null | undefined): number | null {
  if (!frame || event.source !== frame || event.origin !== "null" || event.data?.type !== "chunky.artifact.resize") return null
  return previewHeight(event.data.height)
}

export function recordingFrameAt(times: readonly number[], time: number): number {
  const next = times.findIndex((elapsed) => elapsed > time)
  return next === -1 ? Math.max(0, times.length - 1) : Math.max(0, next - 1)
}
