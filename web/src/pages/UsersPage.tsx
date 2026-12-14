import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { PageHeader } from '@/components/PageHeader'
import { api, errorMessage } from '@/lib/api'
import { formatDate } from '@/lib/utils'
import type { User } from '@/types'

export default function UsersPage() {
  const [users, setUsers] = useState<User[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<User[]>('/users').then(setUsers).catch((err) => setError(errorMessage(err)))
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader title="Users" description="Directory of portal accounts." />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Card>
        <CardContent className="p-0 sm:p-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Username</TableHead>
                <TableHead>Full name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users === null && !error && (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground">Loading...</TableCell>
                </TableRow>
              )}
              {users?.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>{u.id}</TableCell>
                  <TableCell>
                    <Link to={`/users/${u.id}`} className="font-medium hover:underline">
                      {u.username}
                    </Link>
                  </TableCell>
                  <TableCell>{u.full_name}</TableCell>
                  <TableCell>{u.email}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{u.role}</Badge>
                  </TableCell>
                  <TableCell>{formatDate(u.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
