import { useEffect } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Bug, Inbox, LayoutDashboard, LogOut, Plus, Shield, User as UserIcon, Users, type LucideIcon } from 'lucide-react'
import { api } from '@/lib/api'
import { clearSession, setUser, useUser } from '@/lib/session'
import { cn } from '@/lib/utils'
import { ticketsTitle, type Role, type User } from '@/types'
import { Button } from '@/components/ui/button'
import { RoleBadge } from '@/components/RoleBadge'
import { AuthModeBadge } from '@/components/AuthModeBadge'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end: boolean
}

function navFor(role: Role | undefined): NavItem[] {
  const items: NavItem[] = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/tickets', label: ticketsTitle(role), icon: Inbox, end: true },
    { to: '/tickets/new', label: 'New ticket', icon: Plus, end: true },
    { to: '/profile', label: 'Profile', icon: UserIcon, end: true },
  ]
  if (role === 'admin') {
    items.push(
      { to: '/users', label: 'Users', icon: Users, end: false },
      { to: '/admin', label: 'Admin', icon: Shield, end: false },
      { to: '/debug', label: 'Debug', icon: Bug, end: false },
    )
  }
  return items
}

export function Layout() {
  const navigate = useNavigate()
  const me = useUser()

  useEffect(() => {
    api<User>('/me')
      .then(setUser)
      .catch(() => undefined)
  }, [])

  function logout() {
    clearSession()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <span className="font-semibold">ITSM Portal</span>
              <AuthModeBadge />
            </div>
            <nav className="flex flex-wrap items-center gap-1">
              {navFor(me?.role).map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                    )
                  }
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3">
            {me && (
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                {me.full_name || me.username}
                <RoleBadge role={me.role} />
              </span>
            )}
            <Button variant="outline" size="sm" onClick={logout}>
              <LogOut className="h-4 w-4" />
              Log out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 p-4">
        <Outlet />
      </main>
    </div>
  )
}
