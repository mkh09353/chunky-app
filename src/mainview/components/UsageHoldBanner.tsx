import type { UsageHold } from "@chunky/protocol"
import { Hourglass } from "lucide-react"
import { useEffect, useState } from "react"
import { providerLabel } from "~/lib/api"
import { changeUsageHold } from "~/lib/secretsApi"
import { Button } from "./ui/button"

function countdown(remaining: number): string {
  const seconds = Math.max(0, Math.ceil(remaining / 1000))
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor(seconds % 86_400 / 3600)
  const minutes = Math.floor(seconds % 3600 / 60)
  if (days) return `${days}d ${hours}h`
  if (hours) return `${hours}h ${minutes}m`
  return `${minutes}m ${seconds % 60}s`
}

export function UsageHoldBanner({ hold }: { hold: UsageHold }) {
  const [now, setNow] = useState(Date.now)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  async function act(action: "resume-now" | "cancel") {
    setBusy(true)
    setError(null)
    try { await changeUsageHold(hold.sessionId, action) }
    catch { setError("Could not update this hold. Try again.") }
    finally { setBusy(false) }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2.5">
      <Hourglass className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-xs">
        <div className="font-medium">{providerLabel(hold.provider)} usage limit reached</div>
        <div className="text-muted-foreground">
          {hold.resumeAt > now ? `Resumes in ${countdown(hold.resumeAt - now)}` : "Resume is due"}
        </div>
        {error && <div role="alert" className="mt-1 text-destructive">{error}</div>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void act("resume-now")}>Resume now</Button>
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void act("cancel")}>Cancel</Button>
      </div>
    </div>
  )
}
