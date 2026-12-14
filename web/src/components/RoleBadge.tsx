import { Badge } from '@/components/ui/badge'
import type { Role } from '@/types'

const VARIANT = { admin: 'destructive', agent: 'default', user: 'outline' } as const
const LABEL: Record<Role, string> = { admin: 'Admin', agent: 'Agent', user: 'User' }

export function RoleBadge({ role }: { role: Role | string | undefined }) {
  if (!role) return null
  const known = role in VARIANT
  return <Badge variant={known ? VARIANT[role as Role] : 'outline'}>{known ? LABEL[role as Role] : role}</Badge>
}
