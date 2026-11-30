import { useState } from "react"
import type { PendingRequest, RequestAnswers } from "@chunky/protocol"
import { Button } from "./ui/button"

function answerFor<T>(record: Record<string, T> | undefined, id: string): T | undefined {
  return record && Object.hasOwn(record, id) ? record[id] : undefined
}

export function RequestSummary({ request }: { request: PendingRequest }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2 text-sm">
      <div className="font-medium">{request.title ?? "Agent question"}</div>
      <div className="text-xs text-muted-foreground" role="status">
        {request.status === "pending" ? "Waiting for an answer" :
          request.status === "answered" ? request.answeredBy === "user" ? "Answered by you" : "Answered by the parent agent" :
          request.status === "expired" ? "Expired" : "Cancelled"}
      </div>
      {request.questions.map((q) => {
        const answer = answerFor(request.answers, q.id)
        return (
          <div key={q.id} className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">
            {q.prompt}
            {!!answer?.length && <div className="text-foreground">{answer.join(", ")}</div>}
          </div>
        )
      })}
    </div>
  )
}

export function RequestCard({
  request,
  onResolve,
}: {
  request: PendingRequest
  onResolve: (id: string, answers?: RequestAnswers) => Promise<void>
}) {
  const [selected, setSelected] = useState<RequestAnswers>({})
  const [written, setWritten] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const answers = Object.fromEntries(request.questions.flatMap((q) => {
    const choice = answerFor(selected, q.id) ?? []
    const text = answerFor(written, q.id)
    const values = text?.trim()
      ? q.multiSelect ? [...choice, text] : [text]
      : choice
    return values.length ? [[q.id, values]] : []
  }))
  const ready = request.questions.every((q) => q.required === false || answerFor(answers, q.id)?.length)

  async function submit(values?: RequestAnswers) {
    setBusy(true)
    setError(undefined)
    try {
      await onResolve(request.id, values)
      setWritten({})
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <form className="mx-auto w-full max-w-5xl px-4" onSubmit={(event) => { event.preventDefault(); if (ready && !busy) void submit(answers) }}>
      <div className="space-y-3 rounded-lg border border-primary/30 bg-card px-4 py-3 text-sm">
        <h3 className="whitespace-pre-wrap break-words font-semibold">{request.title ?? "Agent question"}</h3>
        {request.questions.map((q) => (
          <fieldset key={q.id} disabled={busy} className="min-w-0 space-y-2">
            <legend className="whitespace-pre-wrap break-words">{q.prompt}{q.required === false && <span className="text-muted-foreground"> (optional)</span>}</legend>
            {!!q.options?.length && (
              <div className="flex flex-wrap gap-2">
                {[...new Set(q.options)].map((option) => {
                  const choice = answerFor(selected, q.id) ?? []
                  const chosen = choice.includes(option)
                  return (
                    <Button key={option} variant={chosen ? "default" : "outline"} size="sm" type="button" aria-pressed={chosen}
                      className="h-auto max-w-full whitespace-normal text-left"
                      onClick={() => {
                        setSelected((old) => ({ ...old, [q.id]: chosen ? choice.filter((v) => v !== option) : q.multiSelect ? [...choice, option] : [option] }))
                        if (!q.multiSelect) setWritten((old) => ({ ...old, [q.id]: "" }))
                      }}>
                      {option}
                    </Button>
                  )
                })}
              </div>
            )}
            {q.allowFreeText !== false && (
              <input
                type={q.sensitive ? "password" : "text"}
                autoComplete={q.sensitive ? "off" : undefined}
                aria-label={q.prompt}
                value={answerFor(written, q.id) ?? ""}
                placeholder={q.options?.length ? "Other answer" : "Type an answer"}
                onChange={(event) => {
                  setWritten((old) => ({ ...old, [q.id]: event.target.value }))
                  if (!q.multiSelect && event.target.value) setSelected((old) => ({ ...old, [q.id]: [] }))
                }}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 focus-visible:outline-2 focus-visible:outline-ring"
              />
            )}
          </fieldset>
        ))}
        {error && <div role="alert" className="text-destructive">{error}</div>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" type="button" disabled={busy} onClick={() => void submit()}>Cancel request</Button>
          <Button size="sm" type="submit" disabled={busy || !ready}>Submit answer</Button>
        </div>
      </div>
    </form>
  )
}
