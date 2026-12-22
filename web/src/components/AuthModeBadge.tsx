import { Badge } from '@/components/ui/badge'
import { useLoadedAuthConfig } from '@/lib/authConfig'

export function AuthModeBadge({ className }: { className?: string }) {
  const config = useLoadedAuthConfig()
  if (!config) return null

  if (config.ad_enabled) {
    return (
      <Badge variant="default" className={className} title="Sign-in is authenticated against Active Directory (LDAP)">
        AD auth
      </Badge>
    )
  }

  return (
    <Badge variant="outline" className={className} title="Sign-in uses local portal accounts">
      Local auth
    </Badge>
  )
}
