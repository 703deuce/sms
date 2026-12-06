'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Building2, Plus, Search, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { fullTime, money, prettyPhone, relTime } from '@/lib/customers/format'
import type { Company, Contact, Deal, Field } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { EditableRow } from './editable'
import { NewCompanyDrawer } from './forms'
import { NoteComposer } from './timeline'
import { Avatar, CrmFrame, CrmPage, Empty, ErrorLine, inputCls, LifecyclePill, RowsSkeleton } from './ui'

export function CompaniesPage() {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const { data, error, loading, reload } = useCrm<{ items: Company[] }>('companies', ['company', 'contact', 'deal'])
  const items = useMemo(() => {
    const t = q.trim().toLowerCase()
    const all = data?.items ?? []
    return t ? all.filter((c) => [c.name, c.domain, c.city, c.industry].some((x) => x?.toLowerCase().includes(t))) : all
  }, [data, q])
  return (
    <CrmFrame
      title="Companies"
      subtitle="Property managers, builders and businesses you work with."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="size-4" />
          New company
        </Button>
      }
    >
      <div className="relative mb-4 w-full sm:w-80">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search companies" aria-label="Search companies" className={`${inputCls} pl-9`} />
      </div>
      {error ? <ErrorLine message={error} onRetry={reload} /> : null}
      {loading && !data ? (
        <RowsSkeleton />
      ) : !data?.items.length ? (
        <Empty
          icon={Building2}
          title="No companies yet"
          body="Group people who work together, like a property manager with several buildings. Typing a company on a contact creates it here."
          action={
            <Button variant="outline" onClick={() => setOpen(true)}>
              <Plus className="size-4" />
              Add a company
            </Button>
          }
        />
      ) : (
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-0 text-[13.5px]">
            <thead>
              <tr className="text-left text-[12px] text-muted-foreground">
                {['Company', 'Industry', 'Location', 'People', 'Open deals', 'Updated'].map((h, i) => (
                  <th key={h} className={cn('border-b border-border px-2 py-2.5 font-medium', (i === 3 || i === 4) && 'text-right')}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id} onClick={() => router.push(`/app/agent-lab/companies/${c.id}`)} className="cursor-pointer hover:bg-muted/50">
                  <td className="border-b border-border px-2 py-3">
                    <Link href={`/app/agent-lab/companies/${c.id}`} className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                      <Avatar name={c.name} seed={c.id} size={28} square />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{c.name}</span>
                        {c.domain ? <span className="block truncate text-[12px] text-muted-foreground">{c.domain}</span> : null}
                      </span>
                    </Link>
                  </td>
                  <td className="border-b border-border px-2 py-3 text-muted-foreground">{c.industry ?? '—'}</td>
                  <td className="border-b border-border px-2 py-3 text-muted-foreground">{[c.city, c.state].filter(Boolean).join(', ') || '—'}</td>
                  <td className="border-b border-border px-2 py-3 text-right tabular-nums">{c.people}</td>
                  <td className="border-b border-border px-2 py-3 text-right tabular-nums">{c.open_deals_cents ? money(c.open_deals_cents) : '—'}</td>
                  <td className="border-b border-border px-2 py-3 text-muted-foreground">{relTime(c.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <NewCompanyDrawer open={open} onClose={() => setOpen(false)} onCreated={(c) => router.push(`/app/agent-lab/companies/${c.id}`)} />
    </CrmFrame>
  )
}

type CompanyDetail = {
  company: Company
  people: Contact[]
  deals: Deal[]
  notes: { id: string; body: string; author: string; created_at: string }[]
  activities: { id: string; title: string; actor: string; at: string }[]
  fields: Field[]
}

export function CompanyRecord({ id }: { id: string }) {
  const { data, error, reload } = useCrm<CompanyDetail>(`companies/${id}`, ['company', 'contact', 'deal', 'note'])
  if (error) {
    return (
      <CrmPage>
        <Back />
        {error.includes('not found') ? <Empty icon={Building2} title="This company doesn't exist" body="The link may be wrong." /> : <div className="mt-6"><ErrorLine message={error} onRetry={reload} /></div>}
      </CrmPage>
    )
  }
  if (!data) return <CrmPage><Back /><div className="mt-6"><RowsSkeleton rows={4} /></div></CrmPage>
  const c = data.company
  const save = (field: string) => async (v: string) => {
    await crm(`companies/${c.id}`, { method: 'PATCH', body: { [field]: v } })
  }
  const open = data.deals.filter((d) => d.status === 'open')
  return (
    <CrmPage>
      <Back />
      <header className="mt-5 flex items-center gap-4">
        <Avatar name={c.name} seed={c.id} size={56} square />
        <div className="min-w-0">
          <h1 className="truncate text-page-title tracking-tight">{c.name}</h1>
          <p className="mt-1 text-[13.5px] text-muted-foreground">
            {[c.industry, [c.city, c.state].filter(Boolean).join(', '), `${data.people.length} ${data.people.length === 1 ? 'person' : 'people'}`, open.length ? `${money(open.reduce((s, d) => s + d.amount_cents, 0))} open` : null].filter(Boolean).join(', ')}
          </p>
        </div>
      </header>
      <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-8 border-t border-border pt-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside>
          <h3 className="text-section-title font-semibold">Details</h3>
          <dl className="mt-1">
            <EditableRow label="Name" value={c.name} onSave={save('name')} />
            <EditableRow label="Website" kind="url" value={c.domain ?? ''} onSave={save('domain')} />
            <EditableRow label="Phone" kind="tel" value={c.phone ?? ''} display={c.phone ? prettyPhone(c.phone) : undefined} onSave={save('phone')} />
            <EditableRow label="Industry" value={c.industry ?? ''} onSave={save('industry')} />
            <EditableRow label="Size" value={c.size ?? ''} onSave={save('size')} />
            <EditableRow label="Address" value={c.address ?? ''} onSave={save('address')} />
            <EditableRow label="City" value={c.city ?? ''} onSave={save('city')} />
            <EditableRow label="State" value={c.state ?? ''} onSave={save('state')} />
            {data.fields.map((f) => (
              <EditableRow
                key={f.id}
                label={f.label}
                value={c.custom?.[f.key] == null ? '' : String(c.custom[f.key])}
                kind={f.type === 'select' ? 'select' : f.type === 'date' ? 'date' : f.type === 'number' || f.type === 'currency' ? 'number' : 'text'}
                options={f.options.map((o) => ({ value: o, label: o }))}
                onSave={async (v) => {
                  await crm(`companies/${c.id}`, { method: 'PATCH', body: { custom: { [f.key]: v } } })
                }}
              />
            ))}
          </dl>
          <p className="mt-6 border-t border-border pt-4 text-[12px] text-muted-foreground">Added {fullTime(c.created_at)}</p>
        </aside>
        <main className="min-w-0">
          <h3 className="text-section-title font-semibold">People</h3>
          {data.people.length ? (
            <ul className="mt-2 divide-y divide-border">
              {data.people.map((p) => (
                <li key={p.id}>
                  <Link href={`/app/agent-lab/contacts/${p.id}`} className="group flex items-center gap-3 py-3">
                    <Avatar name={p.name} seed={p.id} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium group-hover:text-primary">{p.name ?? prettyPhone(p.phone)}</span>
                      <span className="block truncate text-[12px] text-muted-foreground">{[p.title, prettyPhone(p.phone)].filter(Boolean).join(', ')}</span>
                    </span>
                    <LifecyclePill value={p.lifecycle} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 flex items-center gap-2 py-3 text-[13px] text-muted-foreground">
              <Users className="size-4" />
              No one linked yet. Set this company on a contact to add them.
            </p>
          )}
          <h3 className="mt-8 text-section-title font-semibold">Deals</h3>
          {data.deals.length ? (
            <ul className="mt-2 divide-y divide-border">
              {data.deals.map((d) => (
                <li key={d.id}>
                  <Link href={`/app/agent-lab/deals?deal=${d.id}`} className="group flex items-center justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-medium group-hover:text-primary">{d.name}</span>
                      <span className="block text-[12px] text-muted-foreground">{d.stage_name}</span>
                    </span>
                    <span className="tabular-nums text-[13.5px]">{money(d.amount_cents)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 py-3 text-[13px] text-muted-foreground">No deals with this company yet.</p>
          )}
          <h3 className="mt-8 text-section-title font-semibold">Notes</h3>
          <div className="mt-3">
            <NoteComposer target={{ company_id: c.id }} />
          </div>
          <ul className="mt-4 space-y-3">
            {data.notes.map((n) => (
              <li key={n.id} className="border-l-2 border-warning/40 pl-3 text-[13.5px] leading-relaxed">
                {n.body}
                <span className="mt-0.5 block text-[12px] text-muted-foreground">
                  {n.author === 'agent' ? 'Agent' : 'You'}, {fullTime(n.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </main>
      </div>
    </CrmPage>
  )
}

function Back() {
  return (
    <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
      <Link href="/app/agent-lab/companies" className="transition-colors hover:text-foreground">
        Companies
      </Link>
    </nav>
  )
}
