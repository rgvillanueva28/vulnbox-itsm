import { Link } from 'react-router-dom'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDate } from '@/lib/utils'
import type { Ticket } from '@/types'
import { PriorityBadge, StatusBadge } from './TicketBadges'

export function TicketTable({ tickets, loading }: { tickets: Ticket[]; loading?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>ID</TableHead>
          <TableHead>Title</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Priority</TableHead>
          <TableHead>Requester</TableHead>
          <TableHead>Assignee</TableHead>
          <TableHead>Created</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading && (
          <TableRow>
            <TableCell colSpan={7} className="text-muted-foreground">Loading...</TableCell>
          </TableRow>
        )}
        {!loading && tickets.length === 0 && (
          <TableRow>
            <TableCell colSpan={7} className="text-muted-foreground">No tickets found.</TableCell>
          </TableRow>
        )}
        {tickets.map((t) => (
          <TableRow key={t.id}>
            <TableCell>#{t.id}</TableCell>
            <TableCell>
              <Link to={`/tickets/${t.id}`} className="font-medium hover:underline">
                {t.title}
              </Link>
            </TableCell>
            <TableCell>
              <StatusBadge status={t.status} />
            </TableCell>
            <TableCell>
              <PriorityBadge priority={t.priority} />
            </TableCell>
            <TableCell>{t.requester_name}</TableCell>
            <TableCell>{t.assignee_id ?? '-'}</TableCell>
            <TableCell>{formatDate(t.created_at)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
