'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, ListChecks, MessageSquareText, Plus, Search, X } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { prettyPhone, relTime, contactLabel } from '@/lib/customers/format'
import type { Contact, ContactList } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { Avatar, CrmFrame, Drawer, Empty, ErrorLine, FieldLabel, inputCls, LifecyclePill, RowsSkeleton, Segmented } from './ui'

/** Lists: static groups you add people to by hand (or the agent does). Live counts; a list is a texting audience. */
export function ListsPage() {
  // CR-40 (F-05): lists can be archived and restored; the service already lists archived ones with ?archived=1.
  const [view, setView] = useState<'active' | 'archived'>('active')
  const { data, error, loading, reload } = useCrm<{ items: ContactList[] }>(view === 'archived' ? 'lists?archived=1' : 'lists', ['list', 'contact'])
  const [creating, setCreating] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  return (
    <CrmFrame
      title="Lists"
      subtitle="Groups you pick by hand. Text a whole list from SMS."
      actions={
        <>
          <Segmented label="Show" value={view} onChange={(v) => setView(v as 'active' | 'archived')} options={[{ value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }]} />
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            New list
          </Button>
        </>
      }
    >
      {error ? <ErrorLine message={error} onRetry={reload} /> : null}
      {loading && !data ? (
        <RowsSkeleton rows={4} />
      ) : !data?.items.length && view === 'archived' ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No archived lists. Lists you archive show up here, and you can restore them.</p>
      ) : !data?.items.length ? (
        <Empty
          icon={ListChecks}
          title="No lists yet"
          body="Make a list, add people from Contacts, then text the whole list from SMS. Your agent can build lists for you too."
          action={
            <Button variant="outline" onClick={() => setCreating(true)}>
              <Plus className="size-4" />
              Create a list
            </Button>
          }
        />
      ) : (
        <AudienceTable
          rows={data.items.map((l) => ({ id: l.id, name: l.name, sub: l.description, count: l.count, reachable: l.reachable, by: l.created_by, at: l.updated_at, audience: l.audience }))}
          onOpen={setOpenId}
        />
      )}
      <NewListDrawer open={creating} onClose={() => setCreating(false)} onCreated={(id) => setOpenId(id)} />
      <ListDrawer id={openId} onClose={() => setOpenId(null)} onArchived={() => { setOpenId(null); void reload() }} />
    </CrmFrame>
  )
}

export type AudienceRow = { id: string; name: string; sub: string | null; count: number; reachable: number; by: string; at: string; audience: string }

/** Ruled table shared by Lists and Segments (S6). */
export function AudienceTable({ rows, onOpen }: { rows: AudienceRow[]; onOpen: (id: string) => void }) {
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
        <thead className="sticky top-0 bg-background">
          <tr className="text-left text-meta text-muted-foreground">
            <th className="border-b border-border px-2 py-2.5 font-medium">Name</th>
            <th className="border-b border-border px-2 py-2.5 text-right font-medium">People</th>
            <th className="border-b border-border px-2 py-2.5 text-right font-medium">Can text</th>
            <th className="border-b border-border px-2 py-2.5 font-medium">Made by</th>
            <th className="border-b border-border px-2 py-2.5 font-medium">Updated</th>
            <th className="border-b border-border px-2 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => onOpen(r.id)} className="group cursor-pointer transition-colors duration-300 hover:bg-muted/50">
              <td className="h-14 border-b border-border px-2">
                <p className="font-medium text-foreground">{r.name}</p>
                {r.sub ? <p className="mt-0.5 truncate text-meta text-muted-foreground">{r.sub}</p> : null}
              </td>
              <td className="border-b border-border px-2 text-right tabular-nums">{r.count.toLocaleString()}</td>
              <td className="border-b border-border px-2 text-right tabular-nums text-muted-foreground">{r.reachable.toLocaleString()}</td>
              <td className="border-b border-border px-2 text-muted-foreground">{r.by === 'agent' ? 'Agent' : 'You'}</td>
              <td className="border-b border-border px-2 text-muted-foreground">{relTime(r.at)}</td>
              <td className="border-b border-border px-2 text-right">
                <Link
                  href={`/app/agent-lab/sms?audience=${encodeURIComponent(r.audience)}`}
                  onClick={(e) => e.stopPropagation()}
                  className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100')}
                >
                  <MessageSquareText className="size-3.5" />
                  Text this group
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function NewListDrawer({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const r = await crm<{ list: ContactList }>('lists', { method: 'POST', body: { name, description: description || undefined } })
      toast.success(`Created “${r.list.name}”`)
      setName('')
      setDescription('')
      onClose()
      onCreated(r.list.id)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create the list')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="New list"
      description="You'll add people next."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-list" disabled={busy || !name.trim()}>
            {busy ? 'Creating…' : 'Create list'}
          </Button>
        </>
      }
    >
      <form id="new-list" onSubmit={submit} className="space-y-5">
        <div>
          <FieldLabel htmlFor="nl-name">Name</FieldLabel>
          <input id="nl-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Spring maintenance" className={inputCls} required />
        </div>
        <div>
          <FieldLabel htmlFor="nl-desc" hint="Optional">
            What it's for
          </FieldLabel>
          <input id="nl-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Customers due a tune-up in April" className={inputCls} />
        </div>
        {err ? <p className="text-sm text-destructive">{err}</p> : null}
      </form>
    </Drawer>
  )
}

function ListDrawer({ id, onClose, onArchived }: { id: string | null; onClose: () => void; onArchived: () => void }) {
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [archiving, setArchiving] = useState(false)
  useEffect(() => setConfirmArchive(false), [id])
  const { data, reload } = useCrm<{ list: ContactList; members: Contact[] }>(id ? `lists/${id}` : null, ['list', 'contact'])
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Contact[]>([])
  useEffect(() => {
    if (!q.trim()) return setFound([])
    const t = setTimeout(() => {
      crm<{ items: Contact[] }>(`contacts?q=${encodeURIComponent(q)}&limit=8`).then((r) => setFound(r.items)).catch(() => setFound([]))
    }, 180)
    return () => clearTimeout(t)
  }, [q])
  const l = data?.list && data.list.id === id ? data.list : null
  const inList = new Set(data?.members.map((m) => m.id))
  async function change(contactId: string, add: boolean) {
    try {
      await crm(`lists/${id}/members${add ? '' : '/remove'}`, { method: 'POST', body: { contact_ids: [contactId] } })
      void reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update the list')
    }
  }
  async function setArchived(archived: boolean) {
    setArchiving(true)
    try {
      await crm(`lists/${id}`, { method: 'PATCH', body: { archived } })
      toast.success(archived ? `Archived “${l?.name ?? 'list'}”` : `Restored “${l?.name ?? 'list'}”`)
      onArchived()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update the list')
    } finally {
      setArchiving(false)
      setConfirmArchive(false)
    }
  }
  const footer = l ? (
    l.archived_at ? (
      <Button variant="outline" disabled={archiving} onClick={() => void setArchived(false)} data-testid="list-restore">
        <ArchiveRestore className="size-4" />
        Restore list
      </Button>
    ) : confirmArchive ? (
      <>
        <span className="mr-auto self-center text-sm text-muted-foreground">Archive this list? People stay in Contacts; you can restore it from Archived.</span>
        <Button variant="ghost" onClick={() => setConfirmArchive(false)}>Keep it</Button>
        <Button variant="destructive" disabled={archiving} onClick={() => void setArchived(true)} data-testid="list-archive-confirm">Archive</Button>
      </>
    ) : (
      <Button variant="outline" onClick={() => setConfirmArchive(true)} data-testid="list-archive">
        <Archive className="size-4" />
        Archive list
      </Button>
    )
  ) : undefined
  return (
    <Drawer open={!!id} onClose={onClose} title={l?.name ?? 'List'} description={l ? `${l.count} people, ${l.reachable} can be texted${l.archived_at ? ' · Archived' : ''}` : undefined} width={520} footer={footer}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add people by name or number" aria-label="Find contacts to add" className={`${inputCls} pl-9`} />
      </div>
      {found.length ? (
        <ul className="mt-2 divide-y divide-border rounded-panel border border-border">
          {found.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-3 py-2">
              <Avatar name={c.name} seed={c.id} size={26} />
              <span className="min-w-0 flex-1 truncate text-sm">{contactLabel(c)}</span>
              {inList.has(c.id) ? (
                <span className="text-meta text-muted-foreground">In list</span>
              ) : (
                <Button size="xs" variant="outline" onClick={() => void change(c.id, true)}>
                  <Plus className="size-3" />
                  Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <h3 className="mt-7 text-section-title font-semibold">People</h3>
      {data && !data.members.length ? <p className="py-4 text-sm text-muted-foreground">No one yet. Search above, or select people on Contacts and add them here.</p> : null}
      <ul className="mt-1 divide-y divide-border">
        {data?.members.map((m) => (
          <li key={m.id} className="group flex h-12 items-center gap-3">
            <Avatar name={m.name} seed={m.id} size={28} />
            <Link href={`/app/agent-lab/contacts/${m.id}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:text-primary">
              {contactLabel(m)}
            </Link>
            {m.opted_out ? <span className="text-meta text-destructive">Opted out</span> : <LifecyclePill value={m.lifecycle} />}
            <button type="button" onClick={() => void change(m.id, false)} aria-label={`Remove ${contactLabel(m)}`} className={cn(buttonVariants({ variant: 'ghost', size: 'icon-xs' }), 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-md:opacity-100')}>
              <X />
            </button>
          </li>
        ))}
      </ul>
    </Drawer>
  )
}
