import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { toast } from '@/lib/toast'
import { api, apiText, downloadFile, errorMessage } from '@/lib/api'

const SAMPLE_INLINE = `users:
  - username: jdoe
    email: jdoe@example.com
    full_name: Jane Doe
    role: user
    password: changeme
tickets:
  - title: Example ticket
    description: Created by import
    priority: medium
    requester_id: "3"`

const REPORT_TEMPLATES = ['summary', 'tickets', 'users', 'priority']

export default function AdminPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Admin" description="Reporting, diagnostics and data tools." />
      <Tabs defaultValue="report">
        <TabsList>
          <TabsTrigger value="report">Reports</TabsTrigger>
          <TabsTrigger value="ping">Ping</TabsTrigger>
          <TabsTrigger value="import">YAML import</TabsTrigger>
          <TabsTrigger value="export">Export</TabsTrigger>
        </TabsList>
        <TabsContent value="report">
          <ReportPanel />
        </TabsContent>
        <TabsContent value="ping">
          <PingPanel />
        </TabsContent>
        <TabsContent value="import">
          <ImportPanel />
        </TabsContent>
        <TabsContent value="export">
          <ExportPanel />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function ReportPanel() {
  const [template, setTemplate] = useState(REPORT_TEMPLATES[0])
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function generate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      setHtml(await apiText(`/admin/report?template=${encodeURIComponent(template)}`))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Report</CardTitle>
        <CardDescription>Pick a report template and render it below.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={generate} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Template" htmlFor="template">
            <Select value={template} onValueChange={setTemplate}>
              <SelectTrigger id="template" className="sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REPORT_TEMPLATES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Button type="submit" disabled={busy}>
            Generate
          </Button>
        </form>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {html !== null && <iframe title="Report" srcDoc={html} className="h-[500px] w-full rounded-md border bg-white" />}
      </CardContent>
    </Card>
  )
}

function PingPanel() {
  const [host, setHost] = useState('')
  const [output, setOutput] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function ping(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    try {
      const res = await api<{ output: string }>('/admin/ping', { method: 'POST', json: { host } })
      setOutput(res.output)
      toast.success('Ping finished')
    } catch (err) {
      toast.error(errorMessage(err))
      setError(errorMessage(err))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ping host</CardTitle>
        <CardDescription>Run a connectivity check from the server.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={ping} className="flex gap-2">
          <Input placeholder="hostname or IP" value={host} onChange={(e) => setHost(e.target.value)} required />
          <Button type="submit">Ping</Button>
        </form>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {output !== null && <pre className="overflow-auto whitespace-pre-wrap rounded-md bg-muted p-4 text-xs">{output}</pre>}
      </CardContent>
    </Card>
  )
}

function ImportPanel() {
  const [yaml, setYaml] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function loadSample() {
    try {
      setYaml(await apiText('/admin/import/sample'))
      toast.info('Sample loaded into the editor')
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function importYaml(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const res = await api<{ message: string }>('/admin/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-yaml' },
        body: yaml,
      })
      setMessage(res.message)
      toast.info('Import accepted. It runs in the background; check the server log for skipped rows.')
    } catch (err) {
      toast.error(errorMessage(err))
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>YAML import</CardTitle>
        <CardDescription>Paste a YAML document and submit it to the import endpoint.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-xs">
          <div className="font-medium">Expected format</div>
          <p className="text-muted-foreground">
            Top-level <code>users</code> and <code>tickets</code> lists. User fields: username, email, full_name, role (user | agent | admin), password. Ticket fields: title,
            description, priority, requester_id (a user ID).
          </p>
          <pre className="overflow-auto rounded bg-background p-2">{SAMPLE_INLINE}</pre>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadSample()}>
            Load full sample
          </Button>
        </div>
        <form onSubmit={importYaml} className="space-y-4">
          <Textarea rows={14} className="font-mono text-xs" value={yaml} onChange={(e) => setYaml(e.target.value)} placeholder="key: value" />
          {error && <p className="text-sm text-destructive">{error}</p>}
          {message && <p className="text-sm text-muted-foreground">{message}</p>}
          <Button type="submit" disabled={busy}>
            Import
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

function ExportPanel() {
  const [error, setError] = useState<string | null>(null)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Export</CardTitle>
        <CardDescription>Download a full JSON export of portal data.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button
          variant="outline"
          onClick={() =>
            downloadFile('/admin/export', 'export.json')
              .then(() => toast.success('Export downloaded'))
              .catch((err) => {
                toast.error(errorMessage(err))
                setError(errorMessage(err))
              })
          }
        >
          Download export
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  )
}
