import { Badge } from '@/components/ui/badge'
import { PRIORITY_LABEL, STATUS_LABEL, type Priority, type TicketStatus } from '@/types'

export function StatusBadge({ status }: { status: TicketStatus }) {
  const variant = status === 'open' ? 'default' : status === 'in_progress' ? 'secondary' : 'outline'
  return <Badge variant={variant}>{STATUS_LABEL[status]}</Badge>
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const variant = priority === 'critical' || priority === 'high' ? 'destructive' : 'outline'
  return <Badge variant={variant}>{PRIORITY_LABEL[priority]}</Badge>
}
