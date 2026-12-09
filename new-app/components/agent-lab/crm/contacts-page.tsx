'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Archive, ArrowDown, ArrowUp, ArrowUpDown, Bot, ChevronLeft, ChevronRight, Columns3, Download, ListPlus, Plus, Search, Tags, Upload, UserPlus, Users, X } from 'lucide-react'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ImportDrawer } from './contacts-import'
import { ConfirmDialog } from '@/components/app/confirm-dialog'
import { toastWithUndo } from '@/lib/undo-toast'
import { Button, buttonVariants } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { LIFECYCLE_LABEL, money, prettyPhone, relTime, contactLabel } from '@/lib/customers/format'
import type { Contact, ContactList } from '@/lib/customers/types'
import { NewContactDrawer } from './forms'
import { AgentMark, Avatar, CrmFrame, Empty, ErrorLine, inputCls, LifecyclePill, RowsSkeleton, Segmented, Stat, StatRow, Tag } from './ui'

type View = 'all' | 'leads' | 'customers' | 'mine' | 'agent'
type SortKey = 'name' | 'phone' | 'stage' | 'last_activity' | 'created'
type ColKey = 'phone' | 'email' | 'stage' | 'tags' | 'source' | 'company' | 'deals' | 'activity' | 'created'
const COLS: { key: ColKey; label: string }[] = [
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'stage', label: 'Stage' },
  { key: 'tags', label: 'Tags' },
  { key: 'source', label: 'Source' },
  { key: 'company', label: 'Company' },
  { key: 'deals', label: 'Open deals' },
  { key: 'activity', label: 'Last activity' },
  { key: 'created', label: 'Added' },
]
const DEFAULT_COLS: ColKey[] = ['phone', 'stage', 'tags', 'source', 'deals', 'activity']
const COLS_KEY = 'transovo.crm.contacts.cols'
const PAGE_SIZES = [25, 50, 100, 250]

type Stats = { contacts: number; leads: number; customers: number; pipeline_cents: number; open_deals: number }

export function ContactsPage() {
  const router = useRouter()
  const [view, setView] = useState<View>('all')
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [tag, setTag] = useState('')
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'last_activity', dir: 'desc' })
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(50)
  const [cols, setCols] = useState<ColKey[]>(DEFAULT_COLS)
  const [importOpen, setImportOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [tagText, setTagText] = useState('')
  const [newList, setNewList] = useState<string | null>(null)
  const search = useRef<HTMLInputElement>(null)
  // CR-57: CRM settings links here with ?import=1 to open the Import drawer straight away.
  useEffect(() => {
    const u = new URL(window.location.href)
    if (u.searchParams.get('import') === '1') {
      setImportOpen(true)
      u.searchParams.delete('import')
      router.replace(u.pathname + (u.search ? u.search : ''))
    }
  }, [router])
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(COLS_KEY) ?? 'null')
      if (Array.isArray(v)) setCols(v.filter((k): k is ColKey => COLS.some((c) => c.key === k)))
    } catch {
      /* default columns */
    }
  }, [])
  function toggleCol(k: ColKey) {
    const next = cols.includes(k) ? cols.filter((x) => x !== k) : COLS.map((c) => c.key).filter((x) => x === k || cols.includes(x))
    setCols(next)
    try {
      localStorage.setItem(COLS_KEY, JSON.stringify(next))
    } catch {
      /* private mode */
    }
  }
  const show = (k: ColKey) => cols.includes(k)
  function sortBy(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'last_activity' || key === 'created' ? 'desc' : 'asc' }))
    setPage(0)
  }
  useEffect(() => setPage(0), [view, debounced, tag, size])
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
  const filters = new URLSearchParams({ view, ...(debounced ? { q: debounced } : {}), ...(tag ? { tag } : {}) })
  const params = new URLSearchParams(filters)
  params.set('sort', sort.key)
  params.set('dir', sort.dir)
  params.set('limit', String(size))
  params.set('offset', String(page * size))
  const { data, error, loading, reload } = useCrm<{ items: Contact[]; tags: string[]; total?: number }>(`contacts?${params}`, ['contact', 'deal', 'activity', 'note'])
  const total = data?.total ?? data?.items.length ?? 0
  const pages = Math.max(1, Math.ceil(total / size))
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

  async function bulkTag(mode: 'add' | 'remove') {
    const t = tagText.trim()
    if (!t) return
    try {
      const r = await crm<{ changed: number }>('contacts/bulk/tags', { method: 'POST', body: { contact_ids: [...sel], [mode]: [t] } })
      toast.success(`${mode === 'add' ? 'Added' : 'Removed'} “${t}” ${mode === 'add' ? 'to' : 'from'} ${r.changed} contact${r.changed === 1 ? '' : 's'}`)
      setTagText('')
      void reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update tags')
    }
  }

  async function bulkArchive() {
    const ids = [...sel]
    setArchiving(true)
    try {
      const results = await Promise.all(ids.map((id) => crm(`contacts/${id}/archive`, { method: 'POST', body: { archived: true } }).then(() => id).catch(() => null)))
      const okIds = results.filter((x): x is string => !!x)
      if (okIds.length) {
        // Archiving is reversible, so the confirmation toast carries Undo
        // (audit W10: one ConfirmDialog + Undo pattern everywhere).
        toastWithUndo(`Archived ${okIds.length} contact${okIds.length === 1 ? '' : 's'}`, async () => {
          await Promise.all(okIds.map((id) => crm(`contacts/${id}/archive`, { method: 'POST', body: { archived: false } }).catch(() => null)))
          void reload()
        })
      }
      if (okIds.length < ids.length) toast.error(`Could not archive ${ids.length - okIds.length} contact${ids.length - okIds.length === 1 ? '' : 's'}`)
    } finally {
      setArchiving(false)
      setArchiveOpen(false)
      setSel(new Set())
      void reload()
    }
  }

  async function createListWithSelected() {
    const name = (newList ?? '').trim()
    if (!name) return
    try {
      const r = await crm<{ list: ContactList }>('lists', { method: 'POST', body: { name } })
      await crm(`lists/${r.list.id}/members`, { method: 'POST', body: { contact_ids: [...sel] } })
      toast.success(`Created “${r.list.name}” with ${sel.size} ${sel.size === 1 ? 'person' : 'people'}`, {
        action: { label: 'Open lists', onClick: () => router.push('/app/agent-lab/contacts/lists') },
      })
      setNewList(null)
      setSel(new Set())
      void lists.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create the list')
    }
  }

  const exportHref = `/api/agent-lab/crm/contacts/export?${filters}`
  const SortTh = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => {
    const on = sort.key === k
    const Icon = !on ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
    return (
      <th className={`border-b border-border px-2 py-2.5 font-medium ${className ?? ''}`} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button type="button" onClick={() => sortBy(k)} className={`inline-flex items-center gap-1 rounded transition-colors hover:text-foreground ${on ? 'text-foreground' : ''}`}>
          {children}
          <Icon className={`size-3 ${on ? 'text-primary' : 'opacity-50'}`} />
        </button>
      </th>
    )
  }

  return (
    <CrmFrame
      title="Contacts"
      subtitle="Everyone who has called, texted or worked with you, kept up to date by your agent."
      actions={
        <>
        <Button variant="outline" onClick={() => setImportOpen(true)}>
          <Upload className="size-4" />
          Import
        </Button>
        <a href={exportHref} download className={buttonVariants({ variant: 'outline' })}>
          <Download className="size-4" />
          Export
        </a>
        <Button onClick={() => setOpen(true)}>
          <Plus className="size-4" />
          New contact
          <kbd className="ml-1 rounded border border-white/30 px-1 text-[10px] font-medium text-white/80">C</kbd>
        </Button>
        </>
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
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" aria-label="Choose columns" />}>
            <Columns3 className="size-3.5" />
            Columns
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Show columns</DropdownMenuLabel>
              {COLS.map((c) => (
                <DropdownMenuCheckboxItem key={c.key} checked={show(c.key)} onCheckedChange={() => toggleCol(c.key)} closeOnClick={false}>
                  {c.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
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
          <span className="mx-2 h-4 w-px bg-white/20" />
          {newList === null ? (
            <select
              aria-label="Add selected to a list"
              value=""
              onChange={(e) => {
                const v = e.target.value
                if (v === '__new') setNewList('')
                else if (v) void bulkList(v)
              }}
              className="h-7 rounded-md border border-white/20 bg-transparent px-2 text-[13px] text-white outline-none [&>option]:text-foreground"
            >
              <option value="">Add to list…</option>
              <option value="__new">+ New list…</option>
              {lists.data?.items.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          ) : (
            <form onSubmit={(e) => (e.preventDefault(), void createListWithSelected())} className="flex items-center gap-1">
              <ListPlus className="size-3.5 text-white/70" />
              <input
                autoFocus
                value={newList}
                onChange={(e) => setNewList(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setNewList(null)}
                placeholder="New list name"
                aria-label="New list name"
                className="h-7 w-40 rounded-md border border-white/30 bg-white/10 px-2 text-[13px] text-white outline-none placeholder:text-white/50"
              />
              <button type="submit" disabled={!newList.trim()} className="rounded-md px-2 py-1 font-medium hover:bg-white/10 disabled:opacity-40">Create</button>
              <button type="button" onClick={() => setNewList(null)} aria-label="Cancel new list" className="rounded-md p-1 text-white/70 hover:bg-white/10"><X className="size-3.5" /></button>
            </form>
          )}
          <span className="mx-2 h-4 w-px bg-white/20" />
          <form onSubmit={(e) => (e.preventDefault(), void bulkTag('add'))} className="flex items-center gap-1">
            <Tags className="size-3.5 text-white/70" />
            <input
              value={tagText}
              onChange={(e) => setTagText(e.target.value)}
              list="crm-bulk-tags"
              placeholder="Tag"
              aria-label="Tag to add or remove"
              className="h-7 w-28 rounded-md border border-white/30 bg-white/10 px-2 text-[13px] text-white outline-none placeholder:text-white/50"
            />
            <datalist id="crm-bulk-tags">{data?.tags?.map((t) => <option key={t} value={t} />)}</datalist>
            <button type="submit" disabled={!tagText.trim()} className="rounded-md px-2 py-1 font-medium hover:bg-white/10 disabled:opacity-40">Add tag</button>
            <button type="button" disabled={!tagText.trim()} onClick={() => void bulkTag('remove')} className="rounded-md px-2 py-1 font-medium hover:bg-white/10 disabled:opacity-40">Remove tag</button>
          </form>
          <span className="mx-2 h-4 w-px bg-white/20" />
          <button type="button" onClick={() => setArchiveOpen(true)} className="flex items-center gap-1 rounded-md px-2 py-1 font-medium hover:bg-white/10">
            <Archive className="size-3.5" />
            Archive
          </button>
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
                <SortTh k="name">Name</SortTh>
                {show('phone') ? <SortTh k="phone">Phone</SortTh> : null}
                {show('email') ? <th className="border-b border-border px-2 py-2.5 font-medium">Email</th> : null}
                {show('stage') ? <SortTh k="stage">Stage</SortTh> : null}
                {show('tags') ? <th className="border-b border-border px-2 py-2.5 font-medium">Tags</th> : null}
                {show('source') ? <th className="border-b border-border px-2 py-2.5 font-medium">Source</th> : null}
                {show('company') ? <th className="border-b border-border px-2 py-2.5 font-medium">Company</th> : null}
                {show('deals') ? <th className="border-b border-border px-2 py-2.5 text-right font-medium">Open deals</th> : null}
                {show('activity') ? <SortTh k="last_activity" className="text-right">Last activity</SortTh> : null}
                {show('created') ? <SortTh k="created" className="text-right">Added</SortTh> : null}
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
                      aria-label={`Select ${contactLabel(c)}`}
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
                        <span className="block truncate font-medium text-foreground group-hover:text-primary">{contactLabel(c)}</span>
                        <span className="block truncate text-[12.5px] text-muted-foreground">
                          {[c.title, c.company_name].filter(Boolean).join(' at ') || c.email || '—'}
                        </span>
                      </span>
                    </Link>
                  </td>
                  {show('phone') ? <td className="whitespace-nowrap border-b border-border px-2 py-3 tabular-nums text-foreground/85">
                    {prettyPhone(c.phone)}
                    {c.opted_out ? <span className="ml-2 text-[11.5px] font-medium text-destructive">Opted out</span> : null}
                  </td> : null}
                  {show('email') ? <td className="max-w-56 truncate border-b border-border px-2 py-3 text-foreground/85">{c.email ?? <span className="text-muted-foreground/60">—</span>}</td> : null}
                  {show('stage') ? <td className="border-b border-border px-2 py-3">
                    <LifecyclePill value={c.lifecycle} />
                  </td> : null}
                  {show('tags') ? <td className="border-b border-border px-2 py-3">
                    <div className="flex flex-wrap gap-1">
                      {c.tags.slice(0, 3).map((t) => (
                        <Tag key={t}>{t}</Tag>
                      ))}
                      {c.tags.length > 3 ? <span className="text-[12px] text-muted-foreground">+{c.tags.length - 3}</span> : null}
                    </div>
                  </td> : null}
                  {show('source') ? <td className="border-b border-border px-2 py-3 text-muted-foreground">
                    {c.owner === 'agent' ? <AgentMark label={c.lead_source ?? 'Agent'} /> : c.lead_source ?? '—'}
                  </td> : null}
                  {show('company') ? <td className="border-b border-border px-2 py-3 text-muted-foreground">{c.company_name ?? '—'}</td> : null}
                  {show('deals') ? <td className="whitespace-nowrap border-b border-border px-2 py-3 text-right tabular-nums">
                    {c.open_deals ? (
                      <span className="text-foreground">{money(c.open_deals_cents)}</span>
                    ) : (
                      <span className="text-muted-foreground/60">—</span>
                    )}
                  </td> : null}
                  {show('activity') ? <td className="whitespace-nowrap border-b border-border px-2 py-3 text-right text-muted-foreground">{relTime(c.last_activity_at)}</td> : null}
                  {show('created') ? <td className="whitespace-nowrap border-b border-border px-2 py-3 text-right text-muted-foreground">{relTime(c.created_at)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-3 px-2 pt-3 text-[12px] text-muted-foreground">
            <span className="tabular-nums">
              {total ? `${(page * size + 1).toLocaleString()}–${Math.min(total, page * size + items.length).toLocaleString()} of ${total.toLocaleString()}` : '0'} {total === 1 ? 'contact' : 'contacts'}
            </span>
            <label className="ml-auto flex items-center gap-1.5">
              Rows
              <select value={size} onChange={(e) => setSize(Number(e.target.value))} className="h-7 rounded-md border border-border bg-transparent px-1.5 text-[12px]" aria-label="Rows per page">
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <span className="tabular-nums">Page {page + 1} of {pages}</span>
            <Button variant="outline" size="icon-xs" aria-label="Previous page" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="icon-xs" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight />
            </Button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={archiveOpen}
        title={`Archive ${sel.size} contact${sel.size === 1 ? '' : 's'}?`}
        description="They leave your lists and stop counting as active contacts. Nothing is deleted — you can restore them any time, and Undo is offered right after."
        confirmLabel="Archive"
        destructive
        busy={archiving}
        onConfirm={() => void bulkArchive()}
        onClose={() => setArchiveOpen(false)}
      />
      <ImportDrawer open={importOpen} onClose={() => setImportOpen(false)} lists={lists.data?.items ?? []} onDone={() => void reload()} />
      <NewContactDrawer open={open} onClose={() => setOpen(false)} onCreated={(c) => router.push(`/app/agent-lab/contacts/${c.id}`)} />
    </CrmFrame>
  )
}
