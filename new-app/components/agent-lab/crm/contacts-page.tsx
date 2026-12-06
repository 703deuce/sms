'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Bot, Plus, Search, UserPlus, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { LIFECYCLE_LABEL, money, prettyPhone, relTime } from '@/lib/customers/format'
import type { Contact, ContactList } from '@/lib/customers/types'
import { NewContactDrawer } from './forms'
import { AgentMark, Avatar, CrmFrame, Empty, ErrorLine, inputCls, LifecyclePill, RowsSkeleton, Segmented, Stat, StatRow, Tag } from './ui'

type View = 'all' | 'leads' | 'customers' | 'mine' | 'agent'
type Stats = { contacts: number; leads: number; customers: number; pipeline_cents: number; open_deals: number }

export function ContactsPage() {
  const router = useRouter()
  const [view, setView] = useState<View>('all')
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [tag, setTag] = useState('')
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 180)
    return () => clearTimeout(t)
  }, [q])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input,textarea,select,[contenteditable]')) return
      if (e.key === '/') {
        e.preventDefault()
        search.current?.focus()
      } else if (e.key === 'c') {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const params = new URLSearchParams({ view, ...(debounced ? { q: debounced } : {}), ...(tag ? { tag } : {}) })
  const { data, error, loading, reload } = useCrm<{ items: Contact[]; tags: string[] }>(`contacts?${params}`, ['contact', 'deal', 'activity', 'note'])
  const stats = useCrm<Stats>('stats', ['contact', 'deal'])
  const lists = useCrm<{ items: ContactList[] }>('lists', ['list'])
  const items = useMemo(() => data?.items ?? [], [data])
  const allOn = items.length > 0 && items.every((c) => sel.has(c.id))

  async function bulkStage(lifecycle: string) {
    const ids = [...sel]
    await Promise.all(ids.map((id) => crm(`contacts/${id}`, { method: 'PATCH', body: { lifecycle } }).catch(() => null)))
    toast.success(`${ids.length} contact${ids.length > 1 ? 's' : ''} moved to ${LIFECYCLE_LABEL[lifecycle]}`)
    setSel(new Set())
  }

  async function bulkList(listId: string) {
    const ids = [...sel]
    const l = lists.data?.items.find((x) => x.id === listId)
    try {
      const r = await crm<{ changed: number }>(`lists/${listId}/members`, { method: 'POST', body: { contact_ids: ids } })
      toast.success(`Added ${r.changed} to ${l?.name ?? 'the list'}`)
      setSel(new Set())
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not add to the list')
    }
  }

  return (
    <CrmFrame
      title="Contacts"
      subtitle="Everyone who has called, texted or worked with you, kept up to date by your agent."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="size-4" />
          New contact
          <kbd className="ml-1 rounded border border-white/30 px-1 text-[10px] font-medium text-white/80">C</kbd>
        </Button>
      }
    >
      <StatRow>
        <Stat label="Contacts" value={stats.data?.contacts ?? '–'} />
        <Stat label="Open leads" value={stats.data?.leads ?? '–'} hint="Lead stage, not yet quoted" />
        <Stat label="Customers" value={stats.data?.customers ?? '–'} />
        <Stat label="Open pipeline" value={stats.data ? money(stats.data.pipeline_cents) : '–'} hint={stats.data ? `${stats.data.open_deals} open deals` : undefined} />
      </StatRow>

      <div className="flex flex-wrap items-center gap-3 pb-4">
        <Segmented
          label="Saved views"
          value={view}
          onChange={(v) => {
            setView(v)
            setSel(new Set())
          }}
          options={[
            { value: 'all', label: 'All' },
            { value: 'leads', label: 'Leads' },
            { value: 'customers', label: 'Customers' },
            { value: 'mine', label: 'Mine' },
            { value: 'agent', label: 'Agent', icon: Bot },
          ]}
        />
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, email" className={`${inputCls} pl-9 pr-8`} aria-label="Search contacts" />
          <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-border px-1 text-[10px] text-muted-foreground">/</kbd>
        </div>
        {data?.tags?.length ? (
          <select value={tag} onChange={(e) => setTag(e.target.value)} className={inputCls.replace('w-full', 'w-auto')} aria-label="Filter by tag">
            <option value="">All tags</option>
            {data.tags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {sel.size > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-foreground px-4 py-2 text-[13px] text-white">
          <span className="font-medium">{sel.size} selected</span>
          <span className="mx-2 h-4 w-px bg-white/20" />
          <span className="text-white/70">Move to</span>
          {(['lead', 'prospect', 'customer', 'past'] as const).map((l) => (
            <button key={l} type="button" onClick={() => void bulkStage(l)} className="rounded-md px-2 py-1 font-medium hover:bg-white/10">
              {LIFECYCLE_LABEL[l]}
            </button>
          ))}
          {lists.data?.items.length ? (
            <>
              <span className="mx-2 h-4 w-px bg-white/20" />
              <select
                aria-label="Add selected to a list"
                value=""
                onChange={(e) => e.target.value && void bulkList(e.target.value)}
                className="h-7 rounded-md border border-white/20 bg-transparent px-2 text-[13px] text-white outline-none [&>option]:text-foreground"
              >
                <option value="">Add to list…</option>
                {lists.data.items.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </>
          ) : null}
          <button type="button" onClick={() => setSel(new Set())} className="ml-auto rounded-md px-2 py-1 text-white/70 hover:bg-white/10">
            Clear
          </button>
        </div>
      ) : null}

      {error ? <ErrorLine message={error} onRetry={reload} /> : null}
      {loading && !data ? (
        <RowsSkeleton />
      ) : items.length === 0 && !error ? (
        debounced || tag || view !== 'all' ? (
          <Empty icon={Search} title="No contacts match" body="Try another name or number, or clear the filters." action={<Button variant="outline" onClick={() => (setQ(''), setTag(''), setView('all'))}>Clear filters</Button>} />
        ) : (
          <Empty
            icon={Users}
            title="Your contact list starts here"
            body="People who text or call your business number appear automatically. You can also add someone yourself, or ask your agent to."
            action={
              <Button onClick={() => setOpen(true)}>
                <UserPlus className="size-4" />
                Add your first contact
              </Button>
            }
          />
        )
      ) : (
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[860px] border-separate border-spacing-0 text-[13.5px]">
            <thead>
              <tr className="text-left text-[12px] font-medium text-muted-foreground">
                <th className="w-10 border-b border-border px-2 py-2.5">
                  <input type="checkbox" aria-label="Select all" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(items.map((c) => c.id)))} className="size-3.5 accent-primary" />
                </th>
                <th className="border-b border-border px-2 py-2.5 font-medium">Name</th>
                <th className="border-b border-border px-2 py-2.5 font-medium">Phone</th>
                <th className="border-b border-border px-2 py-2.5 font-medium">Stage</th>
                <th className="hidden border-b border-border px-2 py-2.5 font-medium lg:table-cell">Tags</th>
                <th className="hidden border-b border-border px-2 py-2.5 font-medium xl:table-cell">Source</th>
                <th className="border-b border-border px-2 py-2.5 text-right font-medium">Open deals</th>
                <th className="border-b border-border px-2 py-2.5 text-right font-medium">Last activity</th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr
                  key={c.id}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('input,a,button')) return
                    router.push(`/app/agent-lab/contacts/${c.id}`)
                  }}
                  className="group cursor-pointer transition-colors hover:bg-muted/50"
                >
                  <td className="border-b border-border px-2 py-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${c.name ?? c.phone}`}
                      checked={sel.has(c.id)}
                      onChange={() => {
                        const n = new Set(sel)
                        if (n.has(c.id)) n.delete(c.id)
                        else n.add(c.id)
                        setSel(n)
                      }}
                      className="size-3.5 accent-primary"
                    />
                  </td>
                  <td className="border-b border-border px-2 py-3">
                    <Link href={`/app/agent-lab/contacts/${c.id}`} className="flex min-w-0 items-center gap-3 outline-none">
                      <Avatar name={c.name} seed={c.id} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-foreground group-hover:text-primary">{c.name ?? prettyPhone(c.phone)}</span>
                        <span className="block truncate text-[12.5px] text-muted-foreground">
                          {[c.title, c.company_name].filter(Boolean).join(' at ') || c.email || '—'}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="whitespace-nowrap border-b border-border px-2 py-3 tabular-nums text-foreground/85">
                    {prettyPhone(c.phone)}
                    {c.opted_out ? <span className="ml-2 text-[11.5px] font-medium text-destructive">Opted out</span> : null}
                  </td>
                  <td className="border-b border-border px-2 py-3">
                    <LifecyclePill value={c.lifecycle} />
                  </td>
                  <td className="hidden border-b border-border px-2 py-3 lg:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {c.tags.slice(0, 3).map((t) => (
                        <Tag key={t}>{t}</Tag>
                      ))}
                      {c.tags.length > 3 ? <span className="text-[12px] text-muted-foreground">+{c.tags.length - 3}</span> : null}
                    </div>
                  </td>
                  <td className="hidden border-b border-border px-2 py-3 text-muted-foreground xl:table-cell">
                    {c.owner === 'agent' ? <AgentMark label={c.lead_source ?? 'Agent'} /> : c.lead_source ?? '—'}
                  </td>
                  <td className="whitespace-nowrap border-b border-border px-2 py-3 text-right tabular-nums">
                    {c.open_deals ? (
                      <span className="text-foreground">{money(c.open_deals_cents)}</span>
                    ) : (
                      <span className="text-muted-foreground/60">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap border-b border-border px-2 py-3 text-right text-muted-foreground">{relTime(c.last_activity_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-2 pt-3 text-[12px] text-muted-foreground">
            {items.length} {items.length === 1 ? 'contact' : 'contacts'}
          </p>
        </div>
      )}
      <NewContactDrawer open={open} onClose={() => setOpen(false)} onCreated={(c) => router.push(`/app/agent-lab/contacts/${c.id}`)} />
    </CrmFrame>
  )
}
