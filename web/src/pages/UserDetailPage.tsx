import { useEffect, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { api, errorMessage } from '@/lib/api'
import { formatDate } from '@/lib/utils'
import { ROLES, type Role, type User, type UserUpdate } from '@/types'

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [user, setUser] = useState<User | null>(null)
  const [form, setForm] = useState({ full_name: '', email: '', role: 'user' as Role, password: '' })
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<User>(`/users/${id}`)
      .then((u) => {
        setUser(u)
        setForm({ full_name: u.full_name, email: u.email, role: u.role, password: '' })
      })
      .catch((err) => setError(errorMessage(err)))
  }, [id])

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!user) return
    setBusy(true)
    setError(null)
    setNotice(null)
    const body: UserUpdate = { ...user, full_name: form.full_name, email: form.email, role: form.role }
    if (form.password) body.password = form.password
    try {
      const updated = await api<User>(`/users/${user.id}`, { method: 'PUT', json: body })
      const next = { ...user, ...updated }
      setUser(next)
      setForm({ full_name: next.full_name, email: next.email, role: next.role, password: '' })
      setNotice('User saved')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!user) return <p className="text-sm text-muted-foreground">{error ?? 'Loading...'}</p>

  return (
    <div className="space-y-6">
      <PageHeader title={user.username} description={`Member since ${formatDate(user.created_at)}`} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>User details</CardTitle>
          <CardDescription>Update account details.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSave} className="space-y-4">
            <Field label="Full name" htmlFor="full_name">
              <Input id="full_name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </Field>
            <Field label="Email" htmlFor="email">
              <Input id="email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Role" htmlFor="role">
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as Role })}>
                <SelectTrigger id="role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
              <Input id="api_key" value={user.api_key ?? ''} readOnly className="font-mono text-xs" />
            </Field>
            <Button type="submit" disabled={busy}>
              Save user
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
