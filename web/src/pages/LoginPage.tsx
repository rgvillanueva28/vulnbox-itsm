import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AuthShell } from '@/components/AuthShell'
import { AuthModeBadge } from '@/components/AuthModeBadge'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, errorMessage, setToken } from '@/lib/api'
import { toast } from '@/lib/toast'
import { setUser } from '@/lib/session'
import { useAuthConfig } from '@/lib/authConfig'
import type { User } from '@/types'

export default function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const authConfig = useAuthConfig()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ token: string; user: User }>('/auth/login', { method: 'POST', json: { username, password } })
      setToken(res.token)
      setUser(res.user)
      const next = params.get('next')
      if (next) {
        // post-login bounce goes through the server's redirect helper (GET /api/v1/redirect?url=)
        window.location.href = `/api/v1/redirect?url=${encodeURIComponent(next)}`
        return
      }
      navigate('/')
    } catch (err) {
      toast.error(errorMessage(err))
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const canRegister = authConfig.registration_enabled
  const canReset = authConfig.password_reset_enabled
  const footer =
    canRegister || canReset ? (
      <span>
        {canRegister && (
          <Link to="/register" className="underline">
            Create account
          </Link>
        )}
        {canRegister && canReset && ' · '}
        {canReset && (
          <Link to="/forgot-password" className="underline">
            Forgot password?
          </Link>
        )}
      </span>
    ) : undefined

  return (
    <AuthShell
      title="Sign in"
      description={authConfig.ad_enabled ? 'Sign in with your Active Directory credentials to access the portal.' : 'Enter your credentials to access the portal.'}
      footer={footer}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <span>Authentication mode</span>
          <AuthModeBadge />
        </div>
        <Field label="Username" htmlFor="username">
          <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          Sign in
        </Button>
      </form>
    </AuthShell>
  )
}
