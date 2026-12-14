import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/PageHeader'
import { api, errorMessage } from '@/lib/api'

export default function DebugPage() {
  const [config, setConfig] = useState<unknown>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    api<unknown>('/debug/config')
      .then((c) => {
        setConfig(c)
        setError(null)
      })
      .catch((err) => setError(errorMessage(err)))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Debug"
        description="Runtime configuration as seen by the server."
        actions={
          <Button variant="outline" onClick={load}>
            Refresh
          </Button>
        }
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Card>
        <CardHeader>
          <CardTitle>Config</CardTitle>
          <CardDescription>GET /debug/config</CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="overflow-auto whitespace-pre-wrap rounded-md bg-muted p-4 text-xs">{config === null ? 'Loading...' : JSON.stringify(config, null, 2)}</pre>
        </CardContent>
      </Card>
    </div>
  )
}
