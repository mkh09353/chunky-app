import { expect, test } from "bun:test"
import type { OrchestrationTask, PendingRequest } from "@chunky/protocol"
import { nestSessions, parseSearchSnippet } from "./orchestration"
import { initialState, mainItems, reduce } from "./transcript"
import { itemsToMessages } from "./mapTranscript"

test("nests visible descendants in order and keeps orphans at the root", () => {
  const child = { id: "child", parentSessionId: "parent" }
  const grandchild = { id: "grandchild", parentSessionId: "child" }
  const orphan = { id: "orphan", parentSessionId: "hidden" }
  const parent = { id: "parent" }
  const tree = nestSessions([grandchild, child, orphan, parent])
  expect(tree.roots).toEqual([orphan, parent])
  expect(tree.children.get("parent")).toEqual([child])
  expect(tree.children.get("child")).toEqual([grandchild])
})

test("keeps malformed cyclic rows reachable", () => {
  const a = { id: "a", parentSessionId: "b" }
  const b = { id: "b", parentSessionId: "a" }
  expect(nestSessions([a, b]).roots).toEqual([a, b])
})

test("highlights complete snippet markers and preserves literal text", () => {
  expect(parseSearchSnippet("A «match» & «second» and «literal")).toEqual([
    { text: "A ", match: false },
    { text: "match", match: true },
    { text: " & ", match: false },
    { text: "second", match: true },
    { text: " and «literal", match: false },
  ])
})

test("updates a task card in place and preserves report provenance", () => {
  const task: OrchestrationTask = {
    taskId: "t1", parentSessionId: "parent", childSessionId: "child",
    title: "Review", provider: "fake-harness", status: "running", createdAt: 1, delivered: false,
  }
  let state = reduce(initialState, { type: "task.update", sessionId: "parent", task })
  state = reduce(state, { type: "message.user", text: "All clear", from: "task t1" })
  const completed = { ...task, status: "completed" as const, result: "All clear" }
  state = reduce(state, { type: "task.update", sessionId: "parent", task: completed })
  const messages = itemsToMessages(mainItems(state))
  expect(messages).toHaveLength(2)
  expect(messages[0]?.task).toEqual(completed)
  expect(messages[1]?.notice?.from).toBe("task t1")
})

test("renders persona updates once and ignores harness session bookkeeping", () => {
  const update = { id: "update", personaId: "persona", kind: "done" as const, text: "Finished", createdAt: 1 }
  const event = { type: "persona.update" as const, update }
  const state = reduce(initialState, event)
  const replayed = reduce(state, event)
  expect(itemsToMessages(mainItems(replayed))).toEqual([
    { id: "persona-update:update", role: "assistant", blocks: [], personaUpdate: update },
  ])
  expect(reduce(state, { type: "harness.session", sessionId: "parent", harness: "codex" })).toBe(state)
})

test("a resolved request replaces its pending transcript card in place", () => {
  const request: PendingRequest = {
    id: "question", sessionId: "child", kind: "question", status: "pending", createdAt: 1,
    questions: [{ id: "color", prompt: "Which color?" }],
  }
  let state = reduce(initialState, { type: "request.update", sessionId: "child", request })
  state = reduce(state, { type: "message.user", text: "A later message" })
  const answered = { ...request, status: "answered" as const, answers: { color: ["blue"] }, answeredBy: "user", answeredAt: 2 }
  state = reduce(state, { type: "request.update", sessionId: "child", request: answered })
  const messages = itemsToMessages(mainItems(state))
  expect(messages).toHaveLength(2)
  expect(messages[0]?.request).toEqual(answered)
  expect(messages[1]?.role).toBe("user")
})
