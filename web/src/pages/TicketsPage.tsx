import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/PageHeader'
import { TicketTable } from '@/components/TicketTable'
import { api, errorMessage } from '@/lib/api'
import { useUser } from '@/lib/session'
import { STATUSES, STATUS_LABEL, ticketsTitle, type Ticket } from '@/types'

export default function TicketsPage() {
  const user = useUser()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const status = params.get('status') ?? 'all'
  const unassignedOnly = user?.role === 'agent' && params.get('unassigned') === '1'
  const [draft, setDraft] = useState(q)
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const qs = new URLSearchParams()
    if (q) qs.set('q', q)
    if (status !== 'all') qs.set('status', status)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    setTickets(null)
    api<Ticket[]>(`/tickets${suffix}`)
      .then((list) => {
        setTickets(list)
        setError(null)
      })
      .catch((err) => setError(errorMessage(err)))
  }, [q, status])

  function applyFilters(next: { q: string; status: string; unassigned: boolean }) {
    const p = new URLSearchParams()
    if (next.q.trim()) p.set('q', next.q.trim())
    if (next.status !== 'all') p.set('status', next.status)
    if (next.unassigned) p.set('unassigned', '1')
    setParams(p)
  }

  function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    applyFilters({ q: draft, status, unassigned: unassignedOnly })
  }

  const visible = tickets && unassignedOnly ? tickets.filter((t) => t.assignee_id === null) : tickets

  return (
    <div className="space-y-6">
      <PageHeader
        title={ticketsTitle(user?.role)}
        description="Search and filter service tickets."
        actions={
          <Link to="/tickets/new" className={buttonVariants()}>
            New ticket
          </Link>
        }
      />
      <Card>
        <CardContent className="space-y-4 pt-6">
          <form onSubmit={onSearch} className="flex flex-col gap-3 sm:flex-row">
            <Input
              name="q"
              placeholder="Search tickets..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="sm:max-w-sm"
            />
            <Select value={status} onValueChange={(v) => applyFilters({ q: draft, status: v, unassigned: unassignedOnly })}>
              <SelectTrigger className="sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </form>
          {user?.role === 'agent' && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={unassignedOnly}
                onChange={(e) => applyFilters({ q: draft, status, unassigned: e.target.checked })}
              />
              Unassigned only
            </label>
          )}
        </CardContent>
      </Card>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Card>
        <CardContent className="p-0 sm:p-6">
          <TicketTable tickets={visible ?? []} loading={tickets === null && !error} />
        </CardContent>
      </Card>
    </div>
  )
}
