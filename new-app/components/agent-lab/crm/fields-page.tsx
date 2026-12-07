'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Calendar, CheckSquare, ChevronDown, DollarSign, Hash, Link2, List, ListChecks, Mail, Phone, Plus, Search, SlidersHorizontal, Type, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import type { Field } from '@/lib/customers/types'
import { CrmFrame, Drawer, Empty, ErrorLine, FieldLabel, inputCls, RowsSkeleton, Segmented } from './ui'
import { cn } from '@/lib/utils'

type Obj = Field['object']
const TYPE: Record<Field['type'], { label: string; icon: LucideIcon }> = {
  text: { label: 'Text', icon: Type },
  number: { label: 'Number', icon: Hash },
  currency: { label: 'Currency', icon: DollarSign },
  date: { label: 'Date', icon: Calendar },
  select: { label: 'Single select', icon: List },
  multiselect: { label: 'Multi select', icon: ListChecks },
  checkbox: { label: 'Checkbox', icon: CheckSquare },
  url: { label: 'Link', icon: Link2 },
  email: { label: 'Email', icon: Mail },
  phone: { label: 'Phone', icon: Phone },
}
const OBJ_LABEL: Record<Obj, string> = { contact: 'Contacts', company: 'Companies', deal: 'Deals' }

export function FieldsPage() {
  const [obj, setObj] = useState<Obj>('contact')
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const { data, error, loading, reload } = useCrm<{ items: Field[] }>(`fields?object=${obj}`, ['field'])
  const items = data?.items ?? []
  const needle = q.trim().toLowerCase()
  const visible = items.filter((f) => !needle || `${f.label} ${f.key} ${TYPE[f.type].label} ${f.options.join(' ')}`.toLowerCase().includes(needle))
  // Grouped by kind so a long field list stays scannable (audit: grouping and
  // search over hiding — every field stays visible, just organised).
  const groups = (Object.keys(TYPE) as Field['type'][]).map((t) => ({ type: t, fields: visible.filter((f) => f.type === t) })).filter((g) => g.fields.length)
  return (
    <CrmFrame
      title="Custom fields"
      subtitle="Track what matters to you, like gate codes or service plans."
      actions={
        <Button onClick={() => setOpen(true)}>
          <Plus className="size-4" />
          New field
        </Button>
      }
    >
      <Segmented
        label="Object"
        value={obj}
        onChange={(v) => {
          setObj(v)
          setQ('')
          setExpanded(null)
        }}
        options={[
          { value: 'contact', label: 'Contacts' },
          { value: 'company', label: 'Companies' },
          { value: 'deal', label: 'Deals' },
        ]}
      />
      <div className="mt-5 max-w-[760px]">
        {error ? <ErrorLine message={error} onRetry={reload} /> : null}
        {loading && !data ? (
          <RowsSkeleton rows={3} />
        ) : !items.length ? (
          <Empty icon={SlidersHorizontal} title={`No custom fields on ${OBJ_LABEL[obj].toLowerCase()}`} body="Fields you add show on every record, can be edited inline, and your agent can read and fill them." />
        ) : (
          <>
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${items.length} field${items.length === 1 ? '' : 's'}…`} aria-label="Search fields" className={cn(inputCls, 'pl-9')} />
            </div>
            {!visible.length ? (
              <div className="mt-5">
                <Empty
                  icon={Search}
                  title={`No fields match “${q.trim()}”`}
                  body="Try the field's name, its key, or one of its options."
                  action={
                    <Button variant="outline" onClick={() => setQ('')}>
                      Clear the search
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="mt-5 flex flex-col gap-7">
                {groups.map((g) => {
                  const T = TYPE[g.type]
                  return (
                    <section key={g.type} aria-label={`${T.label} fields`}>
                      <h2 className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground">
                        <T.icon className="size-4 text-primary" />
                        {T.label}
                        <span className="tabular-nums text-muted-foreground/70">{g.fields.length}</span>
                      </h2>
                      <ul className="mt-1 divide-y divide-border border-y border-border">
                        {g.fields.map((f) => {
                          const openRow = expanded === f.id
                          return (
                            <li key={f.id}>
                              <button
                                type="button"
                                onClick={() => setExpanded(openRow ? null : f.id)}
                                aria-expanded={openRow}
                                className="flex min-h-11 w-full items-center gap-4 py-2.5 text-left"
                              >
                                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-primary">
                                  <T.icon className="size-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[14px] font-medium">{f.label}</span>
                                  <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                                    {T.label}
                                    {f.options.length ? `: ${f.options.join(', ')}` : ''}
                                  </span>
                                </span>
                                <code className="hidden rounded bg-muted px-1.5 py-0.5 text-[11.5px] text-muted-foreground sm:block">{f.key}</code>
                                <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-300', openRow && 'rotate-180')} />
                              </button>
                              {openRow && (
                                <div className="flex flex-col gap-2 pb-3.5 pl-12 pr-2 text-[13px] text-muted-foreground">
                                  <p>
                                    Shows on every {obj} record and can be edited inline. Your agent can read and fill it too — the field key is <code className="rounded bg-muted px-1.5 py-0.5 text-[11.5px]">{f.key}</code>.
                                  </p>
                                  {f.options.length > 0 && (
                                    <p className="flex flex-wrap items-center gap-1.5">
                                      Options:
                                      {f.options.map((o) => (
                                        <span key={o} className="rounded-full border border-border px-2 py-0.5 text-[12px] text-foreground">
                                          {o}
                                        </span>
                                      ))}
                                    </p>
                                  )}
                                </div>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
      <NewFieldDrawer open={open} onClose={() => setOpen(false)} object={obj} />
    </CrmFrame>
  )
}

function NewFieldDrawer({ open, onClose, object }: { open: boolean; onClose: () => void; object: Obj }) {
  const [label, setLabel] = useState('')
  const [type, setType] = useState<Field['type']>('text')
  const [options, setOptions] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const needsOptions = type === 'select' || type === 'multiselect'
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      await crm('fields', { method: 'POST', body: { object, label, type, options: needsOptions ? options.split(',').map((o) => o.trim()).filter(Boolean) : [] } })
      toast.success(`Added “${label}” to ${OBJ_LABEL[object].toLowerCase()}`)
      setLabel('')
      setOptions('')
      setType('text')
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not add the field')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="New field"
      description={`Adds a field to every record in ${OBJ_LABEL[object]}.`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-field" disabled={busy || !label.trim()}>
            {busy ? 'Adding…' : 'Add field'}
          </Button>
        </div>
      }
    >
      <form id="new-field" onSubmit={submit} className="space-y-5">
        <div>
          <FieldLabel htmlFor="nf-label">Name</FieldLabel>
          <input id="nf-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Gate code" className={inputCls} required />
        </div>
        <div>
          <FieldLabel htmlFor="nf-type">Type</FieldLabel>
          <select id="nf-type" value={type} onChange={(e) => setType(e.target.value as Field['type'])} className={inputCls}>
            {Object.entries(TYPE).map(([v, t]) => (
              <option key={v} value={v}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        {needsOptions ? (
          <div>
            <FieldLabel htmlFor="nf-opts" hint="Separate with commas">
              Options
            </FieldLabel>
            <input id="nf-opts" value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Asphalt, Metal, Tile" className={inputCls} />
          </div>
        ) : null}
        {err ? <p className="text-[13px] text-destructive">{err}</p> : null}
      </form>
    </Drawer>
  )
}
