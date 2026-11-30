import type { SecretRequestEvent } from "@chunky/protocol"
import { ExternalLink, KeyRound } from "lucide-react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { HttpError } from "~/lib/configApi"
import { isExternalUrl, openExternal } from "~/lib/openExternal"
import { clearSecretRequest, currentSecretRequest, subscribeSecretRequests } from "~/lib/secretRequests"
import { answerSecret } from "~/lib/secretsApi"
import { Button } from "./ui/button"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "./ui/dialog"
import { Input } from "./ui/input"

export function SecretRequestHost() {
  const request = useSyncExternalStore(subscribeSecretRequests, currentSecretRequest, () => null)
  return request && <SecretRequestDialog key={request.requestId} request={request} />
}

function SecretRequestDialog({ request }: { request: SecretRequestEvent }) {
  const { requestId, expiresAt, fields, label, reason, url } = request
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const firstInput = useRef<HTMLInputElement>(null)
  const answering = useRef(false)
  const complete = fields.every(({ name }) => typeof values[name] === "string" && values[name].trim())

  useEffect(() => {
    const timer = window.setTimeout(() => clearSecretRequest(requestId), Math.max(0, expiresAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [requestId, expiresAt])

  function cancel() {
    if (answering.current) return
    answering.current = true
    clearSecretRequest(requestId)
    void answerSecret(requestId, { cancel: true }).catch(() => {})
  }

  async function submit() {
    if (answering.current || !complete) return
    answering.current = true
    setBusy(true)
    setError(null)
    try {
      await answerSecret(requestId, { values })
      clearSecretRequest(requestId)
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) clearSecretRequest(requestId)
      else setError("Could not submit the secret. Try again or cancel.")
    } finally {
      setBusy(false)
      answering.current = false
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) cancel() }}>
      <DialogPopup
        showClose={false}
        className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto"
        initialFocus={firstInput}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return
          event.preventDefault()
          event.stopPropagation()
          cancel()
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4 shrink-0 text-primary" />
            <span className="break-words">{label}</span>
          </DialogTitle>
          <DialogDescription className="break-words">{reason}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => { event.preventDefault(); void submit() }}>
          <div className="flex max-h-[45vh] flex-col gap-3 overflow-y-auto px-6 py-2">
            {fields.map((field, index) => (
              <label key={field.name} className="flex flex-col gap-1 text-sm">
                {field.label}
                <Input
                  ref={index === 0 ? firstInput : undefined}
                  type={field.secret === false ? "text" : "password"}
                  value={typeof values[field.name] === "string" ? values[field.name] : ""}
                  disabled={busy}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={65_536}
                  placeholder={field.placeholder}
                  onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
                  className="font-mono text-xs"
                />
              </label>
            ))}
            {isExternalUrl(url) && (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" onClick={() => openExternal(url)}>
                  <ExternalLink className="size-3.5" /> Open sign-in page
                </Button>
                <span className="break-all text-xs text-muted-foreground">{new URL(url).host}</span>
              </div>
            )}
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={cancel}>Cancel</Button>
            <Button type="submit" disabled={busy || !complete}>{busy ? "Submitting…" : "Submit"}</Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  )
}
