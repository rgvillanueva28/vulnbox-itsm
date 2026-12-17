import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AuthShell } from '@/components/AuthShell'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, errorMessage } from '@/lib/api'
import { useAuthConfig } from '@/lib/authConfig'

export default function ForgotPasswordPage() {
  const authConfig = useAuthConfig()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api<{ message: string }>('/auth/forgot-password', { method: 'POST', json: { email } })
      setSent(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!authConfig.password_reset_enabled) {
    return (
      <AuthShell
        title="Password reset is disabled"
        description="Password resets are managed by Active Directory."
        footer={
          <Link to="/login" className="underline">
            Back to sign in
          </Link>
        }
      >
        <p className="text-sm text-muted-foreground">
          Contact your administrator to change your Active Directory password.
        </p>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Forgot password"
      description="Request a reset code for your account."
      footer={
        <Link to="/reset-password" className="underline">
          I have a reset code
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Field>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {sent && <p className="rounded-md bg-muted p-3 text-sm">If the account exists, a reset code has been sent.</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          Send reset code
        </Button>
      </form>
    </AuthShell>
  )
}
