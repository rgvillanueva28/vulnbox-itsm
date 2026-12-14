import { useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/PageHeader'
import { TicketTable } from '@/components/TicketTable'
import { api, errorMessage } from '@/lib/api'
import { STATUSES, STATUS_LABEL, type Ticket } from '@/types'

export default function DashboardPage() {
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<Ticket[]>('/tickets').then(setTickets).catch((err) => setError(errorMessage(err)))
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="Overview of ticket activity." />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STATUSES.map((status) => (
          <Card key={status}>
            <CardHeader className="pb-2">
              <CardDescription>{STATUS_LABEL[status]}</CardDescription>
              <CardTitle className="text-3xl">{tickets ? tickets.filter((t) => t.status === status).length : '-'}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Recent tickets</CardTitle>
        </CardHeader>
        <CardContent className="p-0 sm:p-6 sm:pt-0">
          <TicketTable tickets={tickets?.slice(0, 8) ?? []} loading={tickets === null && !error} />
        </CardContent>
      </Card>
    </div>
  )
}
