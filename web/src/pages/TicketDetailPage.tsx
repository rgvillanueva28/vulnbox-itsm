import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { PriorityBadge, StatusBadge } from '@/components/TicketBadges'
import { api, downloadFile, errorMessage, fetchBlobUrl } from '@/lib/api'
import { sanitizeHtml } from '@/lib/sanitize'
import { useUser } from '@/lib/session'
import { formatDate, formatSize } from '@/lib/utils'
import {
  isAgentOrAdmin,
  PRIORITIES,
  PRIORITY_LABEL,
  STATUSES,
  STATUS_LABEL,
  type Attachment,
  type Comment,
  type Priority,
  type Ticket,
  type TicketDetail,
  type TicketStatus,
} from '@/types'

interface Draft {
  title: string
  description: string
  status: TicketStatus
  priority: Priority
  assignee: string
}

function toDraft(t: Ticket): Draft {
  return {
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    assignee: t.assignee_id === null ? '' : String(t.assignee_id),
  }
}

export default function TicketDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const user = useUser()
  const staff = isAgentOrAdmin(user?.role)
  const isAdmin = user?.role === 'admin'
  const [ticket, setTicket] = useState<TicketDetail | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const [attachUrl, setAttachUrl] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    try {
      const t = await api<TicketDetail>(`/tickets/${id}`)
      setTicket(t)
      setDraft(toDraft(t))
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  async function runAction(action: () => Promise<unknown>, success?: string) {
    setError(null)
    setNotice(null)
    try {
      await action()
      if (success) setNotice(success)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  function saveFields(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!draft || !ticket) return
    const assigneeText = draft.assignee.trim()
    const assignee = assigneeText === '' ? null : Number(assigneeText)
    if (staff && assignee !== null && !Number.isInteger(assignee)) {
      setError('Assignee must be a user ID')
      return
    }
    const payload: TicketDetail = {
      ...ticket,
      title: draft.title,
      description: draft.description,
      ...(staff ? { status: draft.status, priority: draft.priority, assignee_id: assignee } : {}),
    }
    void runAction(() => api<Ticket>(`/tickets/${id}`, { method: 'PUT', json: payload }), 'Ticket saved')
  }

  function claim() {
    void runAction(() => api<Ticket>(`/tickets/${id}/claim`, { method: 'POST' }), 'Ticket claimed')
  }

  function postComment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!comment.trim()) return
    void runAction(async () => {
      await api<Comment>(`/tickets/${id}/comments`, { method: 'POST', json: { body: comment } })
      setComment('')
    }, 'Comment added')
  }

  function uploadFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const form = new FormData()
    form.append('file', file)
    void runAction(() => api<Attachment>(`/tickets/${id}/attachments`, { method: 'POST', body: form }), 'File uploaded')
  }

  function attachFromUrl(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!attachUrl.trim()) return
    void runAction(async () => {
      await api<Attachment>(`/tickets/${id}/attachments/from-url`, { method: 'POST', json: { url: attachUrl } })
      setAttachUrl('')
    }, 'Attachment added from URL')
  }

  async function deleteTicket() {
    try {
      await api<{ message: string }>(`/tickets/${id}`, { method: 'DELETE' })
      navigate('/tickets', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setDeleteOpen(false)
    }
  }

  if (error && !ticket) return <p className="text-sm text-destructive">{error}</p>
  if (!ticket || !draft) return <p className="text-sm text-muted-foreground">Loading...</p>

  return (
    <div className="space-y-6">
      <PageHeader
        title={`#${ticket.id} ${ticket.title}`}
        description={`Requested by ${ticket.requester_name} on ${formatDate(ticket.created_at)}`}
        actions={
          <>
            {staff && ticket.assignee_id === null && (
              <Button variant="outline" onClick={claim}>
                Claim
              </Button>
            )}
            {isAdmin && (
              <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
                Delete
              </Button>
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={ticket.status} />
        <PriorityBadge priority={ticket.priority} />
        <Badge variant="outline">Assignee: {ticket.assignee_id ?? 'unassigned'}</Badge>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {notice && <p className="text-sm text-muted-foreground">{notice}</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="prose max-w-none text-sm" dangerouslySetInnerHTML={{ __html: sanitizeHtml(ticket.description) }} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Comments</CardTitle>
              <CardDescription>{ticket.comments.length} comment(s)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {ticket.comments.length === 0 && <p className="text-sm text-muted-foreground">No comments yet.</p>}
              {ticket.comments.map((c) => (
                <div key={c.id} className="rounded-md border p-3">
                  <div className="mb-2 text-xs text-muted-foreground">
                    {c.author_name} · {formatDate(c.created_at)}
                  </div>
                  <div className="text-sm" dangerouslySetInnerHTML={{ __html: sanitizeHtml(c.body) }} />
                </div>
              ))}
              <form onSubmit={postComment} className="space-y-2">
                <Textarea placeholder="Add a comment..." value={comment} onChange={(e) => setComment(e.target.value)} />
                <Button type="submit" size="sm">
                  Post comment
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Attachments</CardTitle>
              <CardDescription>Upload a file or attach one from a URL.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {ticket.attachments.length === 0 && <p className="text-sm text-muted-foreground">No attachments.</p>}
              {ticket.attachments.map((att) => (
                <AttachmentItem key={att.id} attachment={att} />
              ))}
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Upload file" htmlFor="upload">
                  <Input id="upload" type="file" onChange={uploadFile} />
                </Field>
                <form onSubmit={attachFromUrl} className="space-y-1.5">
                  <label htmlFor="attach_url" className="text-sm font-medium">
                    Attach from URL
                  </label>
                  <div className="flex gap-2">
                    <Input id="attach_url" type="url" placeholder="https://..." value={attachUrl} onChange={(e) => setAttachUrl(e.target.value)} />
                    <Button type="submit" variant="secondary">
                      Attach
                    </Button>
                  </div>
                </form>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Edit ticket</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveFields} className="space-y-4">
              <Field label="Title" htmlFor="edit_title">
                <Input id="edit_title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
              </Field>
              <Field label="Description" htmlFor="edit_description">
                <Textarea id="edit_description" rows={6} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </Field>
              {staff && (
                <>
                  <Field label="Status" htmlFor="edit_status">
                    <Select value={draft.status} onValueChange={(v) => setDraft({ ...draft, status: v as TicketStatus })}>
                      <SelectTrigger id="edit_status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {STATUS_LABEL[s]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Priority" htmlFor="edit_priority">
                    <Select value={draft.priority} onValueChange={(v) => setDraft({ ...draft, priority: v as Priority })}>
                      <SelectTrigger id="edit_priority">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PRIORITIES.map((p) => (
                          <SelectItem key={p} value={p}>
                            {PRIORITY_LABEL[p]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Assignee user ID" htmlFor="edit_assignee">
                    <Input id="edit_assignee" inputMode="numeric" value={draft.assignee} onChange={(e) => setDraft({ ...draft, assignee: e.target.value })} />
                  </Field>
                </>
              )}
              <Button type="submit" className="w-full">
                Save changes
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete ticket?</DialogTitle>
            <DialogDescription>This removes the ticket and its comments. This cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void deleteTicket()}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AttachmentItem({ attachment: att }: { attachment: Attachment }) {
  const [viewUrl, setViewUrl] = useState<string | null>(null)
  const [viewError, setViewError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (viewUrl) URL.revokeObjectURL(viewUrl)
    }
  }, [viewUrl])

  async function toggleView() {
    if (viewUrl) {
      setViewUrl(null)
      return
    }
    setViewError(null)
    try {
      setViewUrl(await fetchBlobUrl(`/attachments/${att.id}/view`))
    } catch (err) {
      setViewError(errorMessage(err))
    }
  }

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{att.filename}</div>
          <div className="text-xs text-muted-foreground">
            {att.content_type} · {formatSize(att.size)} · {formatDate(att.created_at)}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => downloadFile(`/attachments/${att.id}/download`, att.filename).catch((err) => setViewError(errorMessage(err)))}>
            Download
          </Button>
          <Button variant="outline" size="sm" onClick={() => void toggleView()}>
            {viewUrl ? 'Hide' : 'View'}
          </Button>
        </div>
      </div>
      {viewError && <p className="text-xs text-destructive">{viewError}</p>}
      {viewUrl && <iframe title={att.filename} src={viewUrl} className="h-96 w-full rounded-md border bg-white" />}
    </div>
  )
}
