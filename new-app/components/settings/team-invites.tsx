'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Panel } from '@/components/app/page-primitives'
import { StatusBadge } from '@/components/app/status'
import { ConfirmDialog } from '@/components/app/confirm-dialog'
import { inputCls } from '@/components/agent-lab/billing/ui'

/**
 * Settings > Team (RS-TEAM, Dec 9 2026). Real invites: the CRM service stores each invite and sends the email through
 * Transovo's platform mail setup. Roles are admin or member. Every error sentence comes from the service and is shown as is.
 */
type Invite = { id: string; email: string; name: string | null; role: 'admin' | 'member'; status: string; sent_at: string | null; created_at: string; error: string | null }
const API = '/api/agent-lab/crm/team/invites'

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(path, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' })
  const text = await r.text()
  let data: { error?: string } | null = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  if (!r.ok) throw new Error(data?.error || 'Something went wrong. Try again in a moment.')
  return data as T
}

const STATUS: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  sent: { label: 'Invite sent', tone: 'warning' },
  sending: { label: 'Sending', tone: 'warning' },
  not_sent: { label: 'Not sent', tone: 'danger' },
}

export function TeamInvites() {
  const [items, setItems] = useState<Invite[] | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<'admin' | 'member'>('member')
  const [busy, setBusy] = useState<string | null>(null)
  const [formErr, setFormErr] = useState<string | null>(null)
  const [revoke, setRevoke] = useState<Invite | null>(null)
  const sending = useRef(false)

  const load = useCallback(async () => {
    try { setItems((await call<{ items: Invite[] }>(API)).items); setLoadErr(null) } catch (e) { setLoadErr(e instanceof Error ? e.message : 'Could not load the team') }
  }, [])
  useEffect(() => { void load() }, [load])

  const invite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (sending.current) return
    sending.current = true
    setBusy('invite'); setFormErr(null)
    try {
      const r = await call<{ invite: Invite }>(API, 'POST', { email: email.trim(), name: name.trim() || undefined, role })
      toast.success(`Invite sent to ${r.invite?.email ?? email.trim()}`)
      setEmail(''); setName(''); setOpen(false)
      await load()
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Could not send the invite')
      await load()
    } finally { sending.current = false; setBusy(null) }
  }
  const resend = async (i: Invite) => {
    setBusy(i.id)
    try { await call(`${API}/${i.id}/resend`, 'POST', {}); toast.success(`Invite sent again to ${i.email}`); await load() } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not resend the invite') } finally { setBusy(null) }
  }
  const doRevoke = async (i: Invite) => {
    setBusy(i.id)
    try { await call(`${API}/${i.id}`, 'DELETE'); toast.success(`Invite for ${i.email} revoked`); await load() } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not revoke the invite') } finally { setBusy(null) }
  }

  return (
    <Panel
      title="Team & permissions"
      description="Invite people by email. They get a note that they were invited; sign-in turns on later."
      bodyClassName="p-0"
      actions={<Button size="sm" onClick={() => { setOpen((v) => !v); setFormErr(null) }}><UserPlus />Invite</Button>}
    >
      {open ? (
        <form onSubmit={invite} className="grid gap-3 border-b border-border p-5 md:grid-cols-[1.4fr_1fr_auto_auto] md:items-end">
          <div className="flex flex-col gap-1.5"><Label htmlFor="invite-email">Email</Label><Input id="invite-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="invite-name">Name (optional)</Label><Input id="invite-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="invite-role">Role</Label>
            <select id="invite-role" className={`${inputCls} h-9`} value={role} onChange={(e) => setRole(e.target.value as 'admin' | 'member')}><option value="member">Team member</option><option value="admin">Admin</option></select>
          </div>
          <Button type="submit" disabled={busy === 'invite' || !email.trim()}>{busy === 'invite' ? 'Sending…' : 'Send invite'}</Button>
          {formErr ? <p role="alert" className="text-sm text-destructive md:col-span-4">{formErr}</p> : null}
        </form>
      ) : null}
      {loadErr ? <p role="alert" className="p-5 text-sm text-destructive">{loadErr}</p> : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-5">Name</TableHead>
            <TableHead className="hidden md:table-cell">Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="pr-5 text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="pl-5 font-medium">You</TableCell>
            <TableCell className="hidden text-muted-foreground md:table-cell">Workspace owner</TableCell>
            <TableCell>Owner</TableCell>
            <TableCell><StatusBadge tone="success">Active</StatusBadge></TableCell>
            <TableCell className="pr-5" />
          </TableRow>
          {(items ?? []).map((m) => {
            const st = STATUS[m.status] ?? { label: m.status, tone: 'warning' as const }
            return (
              <TableRow key={m.id}>
                <TableCell className="pl-5 font-medium">{m.name || m.email}</TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">{m.email}</TableCell>
                <TableCell>{m.role === 'admin' ? 'Admin' : 'Team member'}</TableCell>
                <TableCell>
                  <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                  {m.sent_at ? <div className="mt-1 text-xs text-muted-foreground">{new Date(m.sent_at).toLocaleString()}</div> : null}
                  {m.status === 'not_sent' && m.error ? <div className="mt-1 text-xs text-destructive">{m.error}</div> : null}
                </TableCell>
                <TableCell className="pr-5 text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" disabled={busy === m.id} onClick={() => void resend(m)}>Resend</Button>
                    <Button size="sm" variant="ghost" disabled={busy === m.id} onClick={() => setRevoke(m)}>Revoke</Button>
                  </div>
                </TableCell>
              </TableRow>
            )
          })}
          {items && items.length === 0 ? <TableRow><TableCell colSpan={5} className="pl-5 text-sm text-muted-foreground">No one else yet. Use Invite to add a teammate.</TableCell></TableRow> : null}
        </TableBody>
      </Table>
      <ConfirmDialog open={!!revoke} title="Revoke this invite?" description={revoke ? `${revoke.email} will no longer be invited. You can invite them again later.` : ''} confirmLabel="Revoke" destructive onClose={() => setRevoke(null)} onConfirm={() => { const i = revoke; setRevoke(null); if (i) void doRevoke(i) }} />
    </Panel>
  )
}
