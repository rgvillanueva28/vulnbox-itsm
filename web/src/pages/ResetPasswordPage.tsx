import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AuthShell } from '@/components/AuthShell'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, errorMessage } from '@/lib/api'
import { useAuthConfig } from '@/lib/authConfig'

export default function ResetPasswordPage() {
  const authConfig = useAuthConfig()
  const [form, setForm] = useState({ email: '', code: '', new_password: '' })
  const [message, setMessage] = useState<string | null>(null)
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
      const res = await api<{ message: string }>('/auth/reset-password', { method: 'POST', json: form })
      setMessage(res.message)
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
      title="Reset password"
      description="Enter the reset code and choose a new password."
      footer={
        <Link to="/login" className="underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" value={form.email} onChange={update('email')} required />
        </Field>
        <Field label="Reset code" htmlFor="code">
          <Input id="code" value={form.code} onChange={update('code')} required />
        </Field>
        <Field label="New password" htmlFor="new_password">
          <Input id="new_password" type="password" value={form.new_password} onChange={update('new_password')} autoComplete="new-password" required />
        </Field>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {message && <p className="rounded-md bg-muted p-3 text-sm">{message}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          Set new password
        </Button>
      </form>
    </AuthShell>
  )
}
