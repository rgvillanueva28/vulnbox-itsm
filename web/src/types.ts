export type Role = 'user' | 'agent' | 'admin'
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed'
export type Priority = 'low' | 'medium' | 'high' | 'critical'

export interface User {
  id: number
  username: string
  email: string
  full_name: string
  role: Role
  created_at: string
  api_key?: string
}

export type UserUpdate = User & { password?: string }

export interface Ticket {
  id: number
  title: string
  description: string
  status: TicketStatus
  priority: Priority
  requester_id: number
  requester_name: string
  assignee_id: number | null
  created_at: string
}

export interface Comment {
  id: number
  ticket_id: number
  author_id: number
  author_name: string
  body: string
  created_at: string
}

export interface Attachment {
  id: number
  ticket_id: number
  filename: string
  content_type: string
  size: number
  uploaded_by: number
  created_at: string
}

export interface TicketDetail extends Ticket {
  comments: Comment[]
  attachments: Attachment[]
}

export const STATUSES: TicketStatus[] = ['open', 'in_progress', 'resolved', 'closed']
export const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'critical']
export const ROLES: Role[] = ['user', 'agent', 'admin']

export const STATUS_LABEL: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
}

export function isAgentOrAdmin(role: Role | undefined): boolean {
  return role === 'agent' || role === 'admin'
}

export function ticketsTitle(role: Role | undefined): string {
  if (role === 'admin') return 'All tickets'
  if (role === 'agent') return 'Queue'
  return 'My tickets'
}
