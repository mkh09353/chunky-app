import { expect, test } from "bun:test"
import type { ArtifactHtmlEvent } from "@chunky/protocol"
import { artifactRequest, artifactViewUrl, previewHeight, recordingFrameAt, reportedPreviewHeight } from "./artifacts"
import { initialState, reduce, MAIN } from "./transcript"

const artifact: ArtifactHtmlEvent = {
  type: "artifact.html", sessionId: "thread", artifactId: "2a474923-4562-4eda-a99a-c9c31341c66f",
  title: "A chart", version: 2,
}
const grant = `/api/artifacts/view/${artifact.artifactId}/2/${"a".repeat(64)}/preview.html`

test("builds scoped asset URLs for Vite and the desktop server", () => {
  expect(artifactRequest("/chunky-api", artifact, "access")).toBe(`/chunky-api/api/artifacts/${artifact.artifactId}/access?v=2`)
  expect(artifactViewUrl("/chunky-api", "http://localhost:5185", artifact, grant)).toBe("http://localhost:5185/chunky-api" + grant)
  expect(artifactViewUrl("http://127.0.0.1:4620", "views://mainview/", artifact, grant)).toBe("http://127.0.0.1:4620" + grant)
  expect(() => artifactViewUrl("/chunky-api", "http://localhost:5185", artifact, grant + "?token=any")).toThrow()
  expect(() => artifactViewUrl("/chunky-api", "http://localhost:5185", artifact, "//outside.example/" + grant)).toThrow()
})

test("accepts clamped resize messages only from the card's own opaque frame", () => {
  const frame = {} as Window
  const event = { origin: "null", source: frame, data: { type: "chunky.artifact.resize", height: 2000 } }
  expect(reportedPreviewHeight(event as MessageEvent, frame)).toBe(720)
  expect(reportedPreviewHeight({ ...event, source: {} } as MessageEvent, frame)).toBeNull()
  expect(reportedPreviewHeight({ ...event, origin: "https://example.com" } as MessageEvent, frame)).toBeNull()
  expect(previewHeight(Infinity)).toBeNull()
  expect(previewHeight(40)).toBe(96)
})

test("preview versions replace the original card and ignore stale replays", () => {
  const one = reduce(initialState, { ...artifact, version: 1 })
  const two = reduce(one, artifact)
  const replay = reduce(two, { ...artifact, version: 1 })
  expect(replay.threads[MAIN]?.items).toEqual([{ kind: "artifact", event: artifact }])
})

test("frame fallback chooses the most recent available frame at the playhead", () => {
  expect([0, 129, 130, 999].map((ms) => recordingFrameAt([0, 130, 275], ms))).toEqual([0, 0, 1, 2])
})
