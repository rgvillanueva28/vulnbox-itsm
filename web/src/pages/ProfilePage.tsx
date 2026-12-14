import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { api, errorMessage } from '@/lib/api'
import { setUser } from '@/lib/session'
import { formatDate } from '@/lib/utils'
import type { User, UserUpdate } from '@/types'

export default function ProfilePage() {
  const [me, setMe] = useState<User | null>(null)
  const [form, setForm] = useState({ full_name: '', email: '', password: '' })
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<User>('/me')
      .then((u) => {
        setMe(u)
        setUser(u)
        setForm({ full_name: u.full_name, email: u.email, password: '' })
      })
      .catch((err) => setError(errorMessage(err)))
  }, [])

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!me) return
    setBusy(true)
    setError(null)
    setNotice(null)
    const body: UserUpdate = { ...me, full_name: form.full_name, email: form.email }
    if (form.password) body.password = form.password
    try {
      const updated = await api<User>(`/users/${me.id}`, { method: 'PUT', json: body })
      const next = { ...me, ...updated }
      setMe(next)
      setUser(next)
      setForm({ full_name: next.full_name, email: next.email, password: '' })
      setNotice('Profile saved')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!me) return <p className="text-sm text-muted-foreground">{error ?? 'Loading...'}</p>

  return (
    <div className="space-y-6">
      <PageHeader title="Profile" description={`Username ${me.username} · Member since ${formatDate(me.created_at)}`} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Account details</CardTitle>
          <CardDescription>Update your name, email and password.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSave} className="space-y-4">
            <Field label="Full name" htmlFor="full_name">
              <Input id="full_name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </Field>
            <Field label="Email" htmlFor="email">
              <Input id="email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="New password" htmlFor="password">
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                placeholder="Leave blank to keep the current password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </Field>
            <Field label="API key" htmlFor="api_key">
              <Input id="api_key" value={me.api_key ?? ''} readOnly className="font-mono text-xs" />
            </Field>
            <Button type="submit" disabled={busy}>
              Save profile
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
