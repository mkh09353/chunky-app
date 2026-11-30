import { useEffect, useState } from "react"
import { RefreshCw } from "lucide-react"
import type { HarnessCapabilities, HarnessInfo } from "@chunky/protocol"
import { harnessState } from "~/lib/orchestration"
import { listHarnesses, setHarnessEnabled } from "~/lib/orchestrationApi"
import { Button } from "../ui/button"
import { Switch } from "../ui/switch"
import { Badge, Card, EmptyNote, ErrorNote, Loading, SectionShell, useAsync } from "./common"
import { ProviderMark } from "./ProviderMark"

const capabilities: [keyof HarnessCapabilities, string][] = [
  ["resume", "Resume"], ["images", "Images"], ["orchestrationTools", "Orchestration"],
  ["interrupt", "Interrupt"], ["effort", "Reasoning effort"],
]

export function HarnessesSection({ baseUrl }: { baseUrl?: string }) {
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const harnesses = useAsync(() => baseUrl ? listHarnesses(baseUrl, refresh > 0) : Promise.resolve([]), [baseUrl, refresh])
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  useEffect(() => setOverrides({}), [baseUrl, refresh])

  async function toggle(harness: HarnessInfo, enabled: boolean) {
    if (!baseUrl) return
    setBusy(harness.providerId)
    setError(null)
    try {
      await setHarnessEnabled(baseUrl, harness.providerId, enabled)
      setOverrides((current) => ({ ...current, [harness.providerId]: enabled }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <SectionShell
      title="Harnesses"
      description="Use coding agents installed on the machine running your Chunky server."
      actions={baseUrl && (
        <Button size="sm" variant="outline" disabled={harnesses.loading || busy !== null} onClick={() => {
          setError(null)
          setRefresh((value) => value + 1)
        }}>
          <RefreshCw className="size-3.5" /> Refresh
        </Button>
      )}
    >
      {error && <ErrorNote message={error} />}
      {!baseUrl ? <EmptyNote>Harnesses are available when connected to a Chunky server.</EmptyNote>
        : harnesses.loading ? <Loading />
        : harnesses.error ? <ErrorNote message={harnesses.error} onRetry={harnesses.reload} />
        : harnesses.data?.length === 0 ? <EmptyNote>No harnesses reported by the server.</EmptyNote>
        : harnesses.data?.map((harness) => (
          <Card key={harness.providerId} className="flex gap-3">
            <ProviderMark id={harness.providerId} label={harness.label} className="mt-0.5 size-8 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="font-medium text-[13px]">{harness.label}</h3>
                {harness.installed && <Badge>Installed{harness.version ? ` · ${harness.version}` : ""}</Badge>}
                <Badge tone={harness.installed && harness.auth === "ok" ? "success" : "muted"}>{harnessState(harness)}</Badge>
              </div>
              {harness.binaryPath && <p className="break-all font-mono text-[11px] text-muted-foreground">{harness.binaryPath}</p>}
              {harness.detail && <p className="text-xs text-muted-foreground">{harness.detail}</p>}
              {harness.installHint && <p className="text-xs text-muted-foreground">{harness.installHint}</p>}
              <div className="flex flex-wrap gap-1">
                {capabilities.map(([key, label]) => harness.capabilities[key] && <Badge key={key}>{label}</Badge>)}
              </div>
            </div>
            <Switch aria-label={`Enable ${harness.label}`} checked={overrides[harness.providerId] ?? harness.enabled}
              disabled={busy !== null} onCheckedChange={(enabled) => void toggle(harness, enabled)} />
          </Card>
        ))}
    </SectionShell>
  )
}
