'use client'

import { contactLabel } from '@/lib/customers/format'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm } from '@/lib/customers/client'
import type { Company, Contact, Deal, Pipeline, Task } from '@/lib/customers/types'
import { Drawer, FieldLabel, inputCls } from './ui'

function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run<T>(fn: () => Promise<T>): Promise<T | null> {
    setBusy(true)
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
      return null
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}

function Footer({ onClose, busy, label, form }: { onClose: () => void; busy: boolean; label: string; form: string }) {
  return (
    <>
      <Button variant="outline" onClick={onClose} type="button">
        Cancel
      </Button>
      <Button type="submit" form={form} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : null}
        {label}
      </Button>
    </>
  )
}

function Err({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="mt-5 text-[13px] font-medium text-destructive">
      {text}
    </p>
  ) : null
}

export function NewContactDrawer({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (c: Contact) => void }) {
  const router = useRouter()
  const s = useSubmit()
  const [f, setF] = useState({ first_name: '', last_name: '', phone: '', email: '', company: '', title: '', lifecycle: 'lead', lead_source: '', tags: '' })
  useEffect(() => {
    if (open) {
      setF({ first_name: '', last_name: '', phone: '', email: '', company: '', title: '', lifecycle: 'lead', lead_source: '', tags: '' })
      s.setError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  const digits = f.phone.replace(/\D/g, '')
  const phoneOk = digits.length === 10 || (digits.length === 11 && digits.startsWith('1')) || (f.phone.trim().startsWith('+') && digits.length >= 8)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!f.first_name.trim() && !f.last_name.trim()) return s.setError('Add a first or last name.')
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())
    if (!f.phone.trim() && !emailOk) return s.setError('Add a phone number or an email address.')
    if (f.phone.trim() && !phoneOk) return s.setError('That phone number is not valid. Use 10 digits, or leave it blank and add an email.')
    if (f.email.trim() && !emailOk) return s.setError('That email address is not valid.')
    const r = await s.run(() =>
      crm<{ contact: Contact; existing: boolean; matched_on?: string }>('contacts', {
        method: 'POST',
        body: { ...f, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean) },
      }),
    )
    if (r) {
      if (r.existing) {
        toast.info(`Already exists: this ${r.matched_on === 'email' ? 'email' : 'phone number'} belongs to ${r.contact.name || 'a contact'} already. Opened the existing contact (no new contact was created).`)
        onClose()
        router.push(`/app/agent-lab/contacts/${r.contact.id}`)
        return
      }
      toast.success('Contact added')
      onCreated?.(r.contact)
      onClose()
    }
  }
  return (
    <Drawer open={open} onClose={onClose} title="New contact" description="One record for texts, calls, deals and tasks." footer={<Footer onClose={onClose} busy={s.busy} label="Add contact" form="new-contact" />}>
      <form id="new-contact" onSubmit={submit} noValidate className="grid grid-cols-2 gap-x-3 gap-y-4">
        <div>
          <FieldLabel htmlFor="nc-first">First name</FieldLabel>
          <input id="nc-first" className={inputCls} value={f.first_name} onChange={set('first_name')} autoComplete="off" />
        </div>
        <div>
          <FieldLabel htmlFor="nc-last">Last name</FieldLabel>
          <input id="nc-last" className={inputCls} value={f.last_name} onChange={set('last_name')} autoComplete="off" />
        </div>
        <div className="col-span-2">
          <FieldLabel htmlFor="nc-phone" hint="Phone or email">Mobile phone</FieldLabel>
          <input id="nc-phone" className={inputCls} value={f.phone} onChange={set('phone')} inputMode="tel" placeholder="(571) 555-0142" aria-invalid={!!f.phone && !phoneOk} />
        </div>
        <div className="col-span-2">
          <FieldLabel htmlFor="nc-email" hint="Phone or email">Email</FieldLabel>
          <input id="nc-email" type="email" className={inputCls} value={f.email} onChange={set('email')} />
        </div>
        <div>
          <FieldLabel htmlFor="nc-company">Company</FieldLabel>
          <input id="nc-company" className={inputCls} value={f.company} onChange={set('company')} placeholder="Optional" />
        </div>
        <div>
          <FieldLabel htmlFor="nc-title">Job title</FieldLabel>
          <input id="nc-title" className={inputCls} value={f.title} onChange={set('title')} placeholder="Optional" />
        </div>
        <div>
          <FieldLabel htmlFor="nc-stage">Stage</FieldLabel>
          <select id="nc-stage" className={inputCls} value={f.lifecycle} onChange={set('lifecycle')}>
            <option value="lead">Lead</option>
            <option value="prospect">Prospect</option>
            <option value="customer">Customer</option>
            <option value="past">Past customer</option>
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="nc-source">Lead source</FieldLabel>
          <input id="nc-source" className={inputCls} value={f.lead_source} onChange={set('lead_source')} placeholder="Referral, Google…" />
        </div>
        <div className="col-span-2">
          <FieldLabel htmlFor="nc-tags" hint="Comma separated">Tags</FieldLabel>
          <input id="nc-tags" className={inputCls} value={f.tags} onChange={set('tags')} placeholder="vip, commercial" />
        </div>
        <div className="col-span-2">
          <Err text={s.error} />
        </div>
      </form>
    </Drawer>
  )
}

export function NewCompanyDrawer({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (c: Company) => void }) {
  const s = useSubmit()
  // CR-60: Size and Address are stored by the CRM service (and editable on the record) but the form left them out.
  const [f, setF] = useState({ name: '', domain: '', phone: '', industry: '', size: '', address: '', city: '', state: '' })
  useEffect(() => {
    if (open) setF({ name: '', domain: '', phone: '', industry: '', size: '', address: '', city: '', state: '' })
  }, [open])
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!f.name.trim()) return s.setError('Add the company name.')
    const r = await s.run(() => crm<{ company: Company }>('companies', { method: 'POST', body: f }))
    if (r) {
      toast.success('Company added')
      onCreated?.(r.company)
      onClose()
    }
  }
  return (
    <Drawer open={open} onClose={onClose} title="New company" footer={<Footer onClose={onClose} busy={s.busy} label="Add company" form="new-company" />}>
      <form id="new-company" onSubmit={submit} noValidate className="grid grid-cols-2 gap-x-3 gap-y-4">
        <div className="col-span-2">
          <FieldLabel htmlFor="co-name" hint="Required">Name</FieldLabel>
          <input id="co-name" className={inputCls} value={f.name} onChange={set('name')} />
        </div>
        <div>
          <FieldLabel htmlFor="co-domain">Website</FieldLabel>
          <input id="co-domain" className={inputCls} value={f.domain} onChange={set('domain')} placeholder="example.com" />
        </div>
        <div>
          <FieldLabel htmlFor="co-phone">Phone</FieldLabel>
          <input id="co-phone" className={inputCls} value={f.phone} onChange={set('phone')} inputMode="tel" />
        </div>
        <div>
          <FieldLabel htmlFor="co-industry">Industry</FieldLabel>
          <input id="co-industry" className={inputCls} value={f.industry} onChange={set('industry')} placeholder="Property management" />
        </div>
        <div>
          <FieldLabel htmlFor="co-size">Size</FieldLabel>
          <input id="co-size" className={inputCls} value={f.size} onChange={set('size')} placeholder="11–50 people" />
        </div>
        <div className="col-span-2">
          <FieldLabel htmlFor="co-address">Address</FieldLabel>
          <input id="co-address" className={inputCls} value={f.address} onChange={set('address')} placeholder="Street address" autoComplete="street-address" />
        </div>
        <div>
          <FieldLabel htmlFor="co-city">City</FieldLabel>
          <input id="co-city" className={inputCls} value={f.city} onChange={set('city')} />
        </div>
        <div>
          <FieldLabel htmlFor="co-state">State</FieldLabel>
          <input id="co-state" className={inputCls} value={f.state} onChange={set('state')} maxLength={2} placeholder="VA" />
        </div>
        <div className="col-span-2">
          <Err text={s.error} />
        </div>
      </form>
    </Drawer>
  )
}

export function NewDealDrawer({
  open,
  onClose,
  pipeline,
  stageId,
  contact,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  pipeline: Pipeline | null
  stageId?: string
  contact?: { id: string; name: string | null } | null
  onCreated?: (d: Deal) => void
}) {
  const s = useSubmit()
  const [f, setF] = useState({ name: '', amount: '', stage_id: '', contact_id: '', expected_close: '' })
  const [contacts, setContacts] = useState<Contact[]>([])
  // One-form create (CRM study, fix 7): a brand-new person can be added inline and the
  // contact + deal are created in a single submit — no trip to Contacts first.
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [cq, setCq] = useState('')
  const [np, setNp] = useState({ first_name: '', last_name: '', phone: '', email: '', company: '' })
  useEffect(() => {
    if (!open) return
    setF({ name: '', amount: '', stage_id: stageId ?? pipeline?.stages[0]?.id ?? '', contact_id: contact?.id ?? '', expected_close: '' })
    setMode('existing')
    setCq('')
    setNp({ first_name: '', last_name: '', phone: '', email: '', company: '' })
    if (!contact) void crm<{ items: Contact[] }>('contacts?limit=500').then((r) => setContacts(r.items)).catch(() => setContacts([]))
  }, [open, stageId, pipeline, contact])
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  const setNpField = (k: keyof typeof np) => (e: React.ChangeEvent<HTMLInputElement>) => setNp({ ...np, [k]: e.target.value })
  const cqT = cq.trim().toLowerCase()
  const filteredContacts = cqT
    ? contacts.filter((c) => [c.name, c.company_name, c.email, c.phone].some((x) => x?.toLowerCase().includes(cqT)))
    : contacts
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!f.name.trim()) return s.setError('Name the deal, for example "Water heater install".')
    if (f.amount && Number.isNaN(Number(f.amount.replace(/[$,]/g, '')))) return s.setError('Amount must be a number.')
    let contactId = f.contact_id || undefined
    if (!contact && mode === 'new') {
      if (!np.first_name.trim() && !np.last_name.trim()) return s.setError("Add the new person's first or last name.")
      const digits = np.phone.replace(/\D/g, '')
      const phoneOk = digits.length === 10 || (digits.length === 11 && digits.startsWith('1')) || (np.phone.trim().startsWith('+') && digits.length >= 8)
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(np.email.trim())
      if (!np.phone.trim() && !emailOk) return s.setError('Add a phone number or an email address for the new person.')
      if (np.phone.trim() && !phoneOk) return s.setError('That phone number is not valid. Use 10 digits, or leave it blank and add an email.')
      if (np.email.trim() && !emailOk) return s.setError('That email address is not valid.')
      const created = await s.run(() =>
        crm<{ contact: Contact; existing: boolean }>('contacts', { method: 'POST', body: { ...np, lifecycle: 'lead' } }),
      )
      if (!created) return
      contactId = created.contact.id
      if (created.existing) toast.info(`That person is already a contact — the deal was added to ${created.contact.name || 'their record'}.`)
    }
    const r = await s.run(() =>
      crm<{ deal: Deal }>('deals', {
        method: 'POST',
        body: { ...f, amount: f.amount || 0, contact_id: contactId, expected_close: f.expected_close || undefined },
      }),
    )
    if (r) {
      toast.success('Deal added')
      onCreated?.(r.deal)
      onClose()
    }
  }
  return (
    <Drawer open={open} onClose={onClose} title="New deal" description="It shows on the board right away." footer={<Footer onClose={onClose} busy={s.busy} label="Add deal" form="new-deal" />}>
      <form id="new-deal" onSubmit={submit} noValidate className="grid grid-cols-2 gap-x-3 gap-y-4">
        <div className="col-span-2">
          <FieldLabel htmlFor="nd-name" hint="Required">Deal name</FieldLabel>
          <input id="nd-name" className={inputCls} value={f.name} onChange={set('name')} placeholder="e.g. Tankless water heater install" />
        </div>
        <div>
          <FieldLabel htmlFor="nd-amount">Value (USD)</FieldLabel>
          <input id="nd-amount" className={`${inputCls} tabular-nums`} value={f.amount} onChange={set('amount')} inputMode="decimal" placeholder="e.g. 4,200" />
        </div>
        <div>
          <FieldLabel htmlFor="nd-close">Expected close</FieldLabel>
          <input id="nd-close" type="date" className={inputCls} value={f.expected_close} onChange={set('expected_close')} />
        </div>
        <div className="col-span-2">
          <FieldLabel htmlFor="nd-stage">Stage</FieldLabel>
          <select id="nd-stage" className={inputCls} value={f.stage_id} onChange={set('stage_id')}>
            {pipeline?.stages.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({st.probability}%)
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <FieldLabel htmlFor="nd-contact">Contact</FieldLabel>
          {contact ? (
            <input id="nd-contact" className={inputCls} value={contact.name ?? ''} disabled />
          ) : mode === 'existing' ? (
            <>
              <input
                id="nd-contact-search"
                className={inputCls}
                value={cq}
                onChange={(e) => setCq(e.target.value)}
                placeholder="Search contacts by name, company, email or phone"
                autoComplete="off"
                aria-label="Search contacts"
              />
              <select id="nd-contact" className={`${inputCls} mt-2`} value={f.contact_id} onChange={set('contact_id')}>
                <option value="">No contact</option>
                {filteredContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {contactLabel(c)}
                    {c.company_name ? `, ${c.company_name}` : ''}
                  </option>
                ))}
              </select>
              {cqT && filteredContacts.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-muted-foreground">No contact matches “{cq.trim()}” — add them as a new person instead:</p>
              ) : null}
              <button type="button" onClick={() => setMode('new')} className="mt-2 text-[13px] font-medium text-primary hover:underline">
                + New person instead
              </button>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-x-3 gap-y-4">
                <div>
                  <FieldLabel htmlFor="nd-np-first">First name</FieldLabel>
                  <input id="nd-np-first" className={inputCls} value={np.first_name} onChange={setNpField('first_name')} autoComplete="off" />
                </div>
                <div>
                  <FieldLabel htmlFor="nd-np-last">Last name</FieldLabel>
                  <input id="nd-np-last" className={inputCls} value={np.last_name} onChange={setNpField('last_name')} autoComplete="off" />
                </div>
                <div>
                  <FieldLabel htmlFor="nd-np-phone" hint="Phone or email">Mobile phone</FieldLabel>
                  <input id="nd-np-phone" className={inputCls} value={np.phone} onChange={setNpField('phone')} inputMode="tel" placeholder="(571) 555-0142" />
                </div>
                <div>
                  <FieldLabel htmlFor="nd-np-email" hint="Phone or email">Email</FieldLabel>
                  <input id="nd-np-email" type="email" className={inputCls} value={np.email} onChange={setNpField('email')} />
                </div>
                <div className="col-span-2">
                  <FieldLabel htmlFor="nd-np-company">Company</FieldLabel>
                  <input id="nd-np-company" className={inputCls} value={np.company} onChange={setNpField('company')} placeholder="Optional" />
                </div>
              </div>
              <button type="button" onClick={() => setMode('existing')} className="mt-2 text-[13px] font-medium text-primary hover:underline">
                Pick an existing contact instead
              </button>
            </>
          )}
        </div>
        <div className="col-span-2">
          <Err text={s.error} />
        </div>
      </form>
    </Drawer>
  )
}

export function NewTaskDrawer({
  open,
  onClose,
  contact,
  dealId,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  contact?: { id: string; name: string | null } | null
  dealId?: string
  onCreated?: (t: Task) => void
}) {
  const s = useSubmit()
  const [f, setF] = useState({ title: '', due_at: '', assignee: 'owner', priority: 'normal', notes: '', contact_id: '' })
  const [contacts, setContacts] = useState<Contact[]>([])
  useEffect(() => {
    if (!open) return
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
    setF({ title: '', due_at: today, assignee: 'owner', priority: 'normal', notes: '', contact_id: contact?.id ?? '' })
    if (!contact) void crm<{ items: Contact[] }>('contacts?limit=500').then((r) => setContacts(r.items)).catch(() => setContacts([]))
  }, [open, contact])
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!f.title.trim()) return s.setError('What needs to happen?')
    const r = await s.run(() =>
      crm<{ task: Task }>('tasks', {
        method: 'POST',
        body: { ...f, contact_id: f.contact_id || undefined, deal_id: dealId, due_at: f.due_at || undefined, notes: f.notes || undefined },
      }),
    )
    if (r) {
      toast.success(f.assignee === 'agent' ? 'Task added. Your agent will handle it when it is due.' : 'Task added')
      onCreated?.(r.task)
      onClose()
    }
  }
  return (
    <Drawer open={open} onClose={onClose} title="New task" footer={<Footer onClose={onClose} busy={s.busy} label="Add task" form="new-task" />} width={440}>
      <form id="new-task" onSubmit={submit} noValidate className="grid grid-cols-2 gap-x-3 gap-y-4">
        <div className="col-span-2">
          <FieldLabel htmlFor="nt-title" hint="Required">Task</FieldLabel>
          <input id="nt-title" className={inputCls} value={f.title} onChange={set('title')} placeholder="Call back with install window" />
        </div>
        <div>
          <FieldLabel htmlFor="nt-due">Due</FieldLabel>
          <input id="nt-due" type="date" className={inputCls} value={f.due_at} onChange={set('due_at')} />
        </div>
        <div>
          <FieldLabel htmlFor="nt-priority">Priority</FieldLabel>
          <select id="nt-priority" className={inputCls} value={f.priority} onChange={set('priority')}>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>
        </div>
        <div className="col-span-2">
          <FieldLabel>Who does it</FieldLabel>
          <div className="grid grid-cols-2 gap-2">
            {[
              { v: 'owner', t: 'Me', d: 'Shows in your task list' },
              { v: 'agent', t: 'My agent', d: 'Runs it when it is due' },
            ].map((o) => (
              <button
                key={o.v}
                type="button"
                onClick={() => setF({ ...f, assignee: o.v })}
                aria-pressed={f.assignee === o.v}
                className={`rounded-md border px-3 py-2.5 text-left transition-colors ${f.assignee === o.v ? 'border-primary bg-accent ring-3 ring-primary/10' : 'border-input hover:border-foreground/25'}`}
              >
                <span className="block text-[13.5px] font-medium">{o.t}</span>
                <span className="block text-[12px] text-muted-foreground">{o.d}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="col-span-2">
          <FieldLabel htmlFor="nt-contact">Contact</FieldLabel>
          {contact ? (
            <input id="nt-contact" className={inputCls} value={contact.name ?? ''} disabled />
          ) : (
            <select id="nt-contact" className={inputCls} value={f.contact_id} onChange={set('contact_id')}>
              <option value="">No contact</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {contactLabel(c)}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="col-span-2">
          <FieldLabel htmlFor="nt-notes">Notes</FieldLabel>
          <textarea id="nt-notes" rows={3} className={`${inputCls} h-auto py-2`} value={f.notes} onChange={set('notes')} />
        </div>
        <div className="col-span-2">
          <Err text={s.error} />
        </div>
      </form>
    </Drawer>
  )
}
