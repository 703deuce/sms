'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Calendar, CheckSquare, DollarSign, Hash, Link2, List, ListChecks, Mail, Phone, Plus, SlidersHorizontal, Type, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import type { Field } from '@/lib/customers/types'
import { CrmFrame, Drawer, Empty, ErrorLine, FieldLabel, inputCls, RowsSkeleton, Segmented } from './ui'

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
  const { data, error, loading, reload } = useCrm<{ items: Field[] }>(`fields?object=${obj}`, ['field'])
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
        onChange={setObj}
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
        ) : !data?.items.length ? (
          <Empty icon={SlidersHorizontal} title={`No custom fields on ${OBJ_LABEL[obj].toLowerCase()}`} body="Fields you add show on every record, can be edited inline, and your agent can read and fill them." />
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {data.items.map((f) => {
              const T = TYPE[f.type]
              return (
                <li key={f.id} className="flex items-center gap-4 py-3.5">
                  <span className="grid size-8 place-items-center rounded-md bg-accent text-primary">
                    <T.icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium">{f.label}</p>
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                      {T.label}
                      {f.options.length ? `: ${f.options.join(', ')}` : ''}
                    </p>
                  </div>
                  <code className="rounded bg-muted px-1.5 py-0.5 text-[11.5px] text-muted-foreground">{f.key}</code>
                </li>
              )
            })}
          </ul>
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
