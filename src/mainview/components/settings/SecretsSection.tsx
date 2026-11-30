import { useState } from "react"
import { Trash2 } from "lucide-react"
import { deleteSecret, listSecrets } from "~/lib/secretsApi"
import { Button } from "../ui/button"
import { Card, EmptyNote, ErrorNote, InlineError, Loading, SectionShell, useAsync } from "./common"

export function SecretsSection() {
  const { data, error, loading, reload, setData } = useAsync(listSecrets, [])
  const [deleting, setDeleting] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function remove(id: string) {
    setDeleting(id)
    setDeleteError(null)
    try {
      await deleteSecret(id)
      setData((rows) => rows?.filter((row) => row.id !== id) ?? null)
    } catch {
      setDeleteError("Could not delete the secret.")
    } finally {
      setDeleting(null)
    }
  }

  return (
    <SectionShell title="Secrets" description="Credentials saved through private requests.">
      {loading && <Loading />}
      {error && <ErrorNote message={error} onRetry={reload} />}
      {deleteError && <InlineError>{deleteError}</InlineError>}
      {!loading && !error && data?.length === 0 && <EmptyNote>No saved secrets.</EmptyNote>}
      {data?.map((secret) => (
        <Card key={secret.id} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="break-words text-sm font-medium">{secret.label}</div>
            <time className="text-xs text-muted-foreground" dateTime={new Date(secret.createdAt).toISOString()}>
              {new Date(secret.createdAt).toLocaleDateString()}
            </time>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Delete ${secret.label}`}
            disabled={deleting !== null}
            onClick={() => void remove(secret.id)}
          >
            <Trash2 className="size-4" />
          </Button>
        </Card>
      ))}
    </SectionShell>
  )
}
