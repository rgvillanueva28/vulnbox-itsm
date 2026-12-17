import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AuthShell } from '@/components/AuthShell'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, errorMessage, setToken } from '@/lib/api'
import { toast } from '@/lib/toast'
import { setUser } from '@/lib/session'
import { useAuthConfig } from '@/lib/authConfig'
import type { User } from '@/types'

export default function RegisterPage() {
  const navigate = useNavigate()
  const authConfig = useAuthConfig()
  const [form, setForm] = useState({ username: '', email: '', full_name: '', password: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function update(field: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm((prev) => ({ ...prev, [field]: e.target.value }))
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ token: string; user: User }>('/auth/register', { method: 'POST', json: form })
      setToken(res.token)
      setUser(res.user)
      toast.success('Account created')
      navigate('/')
    } catch (err) {
      toast.error(errorMessage(err))
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!authConfig.registration_enabled) {
    return (
      <AuthShell
        title="Create account"
        description="Account creation is disabled."
        footer={
          <Link to="/login" className="underline">
            Back to sign in
          </Link>
        }
      >
        <p className="text-sm text-muted-foreground">
          Accounts are managed by Active Directory. Contact your administrator if you need access.
        </p>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Create account"
      description="Register for an ITSM portal account."
      footer={
        <Link to="/login" className="underline">
          Already have an account? Sign in
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Full name" htmlFor="full_name">
          <Input id="full_name" value={form.full_name} onChange={update('full_name')} required />
        </Field>
        <Field label="Username" htmlFor="username">
          <Input id="username" value={form.username} onChange={update('username')} autoComplete="username" required />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" value={form.email} onChange={update('email')} autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" value={form.password} onChange={update('password')} autoComplete="new-password" required />
        </Field>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          Register
        </Button>
      </form>
    </AuthShell>
  )
}
