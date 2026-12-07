'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ClipboardList, FlaskConical, Info, Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { fullTime, smsApi } from './api'

const inputCls = 'h-9 w-full rounded-md border border-border bg-background px-2.5 text-[13px] outline-none focus:border-primary'
const areaCls = 'w-full rounded-md border border-border bg-background px-2.5 py-2 text-[13px] outline-none focus:border-primary'

const A2P_FIELDS: { key: string; label: string; placeholder?: string; area?: boolean }[] = [
  { key: 'business_legal_name', label: 'Business legal name', placeholder: 'Sunrise Bakery LLC' },
  { key: 'ein', label: 'EIN (tax ID)', placeholder: '12-3456789' },
  { key: 'entity_type', label: 'Entity type', placeholder: 'LLC, corporation, sole proprietor…' },
  { key: 'business_address', label: 'Business street address' },
  { key: 'business_city', label: 'City' },
  { key: 'business_state', label: 'State', placeholder: 'VA' },
  { key: 'business_zip', label: 'ZIP' },
  { key: 'business_website', label: 'Business website', placeholder: 'https://…' },
  { key: 'contact_name', label: 'Contact name' },
  { key: 'contact_email', label: 'Contact email' },
  { key: 'contact_phone', label: 'Contact phone' },
  { key: 'use_case', label: 'Use case', placeholder: 'Marketing, customer care, appointment reminders…' },
  { key: 'message_sample_1', label: 'Sample message 1', area: true, placeholder: 'Sunrise Bakery: your order is ready for pickup. Reply STOP to opt out.' },
  { key: 'message_sample_2', label: 'Sample message 2 (optional)', area: true },
  { key: 'optin_description', label: 'How do people opt in?', area: true, placeholder: 'Customers join on our website signup form / by texting our keyword / on paper at the register…' },
]
const TF_FIELDS: { key: string; label: string; placeholder?: string; area?: boolean }[] = [
  { key: 'business_name', label: 'Business name' },
  { key: 'business_website', label: 'Business website', placeholder: 'https://…' },
  { key: 'use_case', label: 'Use case', placeholder: 'Customer care, notifications, marketing…' },
  { key: 'use_case_summary', label: 'What will you text about?', area: true },
  { key: 'optin_description', label: 'How do people opt in?', area: true },
  { key: 'contact_name', label: 'Contact name' },
  { key: 'contact_email', label: 'Contact email' },
  { key: 'contact_phone', label: 'Contact phone' },
  { key: 'monthly_volume', label: 'Expected monthly messages', placeholder: '500' },
]

type Reg = { id: string; kind: string; status: string; test_mode: boolean; payload: Record<string, string>; notes: string; updated_at: string; ready_at?: string | null; phone_number?: string | null; telnyx_status?: string | null; rejection_reason?: string | null }

export function RegistrationsSection() {
  const [regs, setRegs] = useState<Reg[] | null>(null)
  const [kind, setKind] = useState<'a2p' | 'tollfree'>('a2p')
  const [payload, setPayload] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const sectionRef = useRef<HTMLElement | null>(null)
  const regsRef = useRef<Reg[] | null>(null)
  useEffect(() => { regsRef.current = regs }, [regs])

  const load = useCallback(async () => {
    try { const d = await smsApi<{ items: Reg[] }>('registrations'); setRegs(d.items) } catch { setRegs([]) }
  }, [])
  useEffect(() => { load() }, [load])

  const fields = kind === 'a2p' ? A2P_FIELDS : TF_FIELDS
  const save = async () => {
    setBusy(true); setErr(null); setMsg(null)
    try {
      if (editing) await smsApi(`registrations/${editing}`, { method: 'PATCH', body: { payload } })
      else { const r = await smsApi<Reg>('registrations', { body: { kind, payload } }); setEditing(r.id) }
      setMsg('Draft saved. Nothing has been sent to Telnyx.')
      await load()
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save') } finally { setBusy(false) }
  }
  const submit = async (id: string) => {
    setBusy(true); setErr(null); setMsg(null)
    try {
      const r = await smsApi<any>(`registrations/${id}/submit`, { body: {} })
      setMsg(r.note ?? 'Marked ready to submit.')
      await load()
    } catch (e) { setErr(e instanceof Error ? e.message : 'Not ready yet') } finally { setBusy(false) }
  }
  const submitTelnyx = async (id: string) => {
    setBusy(true); setErr(null); setMsg(null)
    try {
      const r = await smsApi<any>(`registrations/${id}/submit-telnyx`, { body: {} })
      setMsg(r.submitted_to_telnyx ? 'Submitted to Telnyx — watch the status below; approval opens texting for the number.' : 'Dry check passed: the Telnyx payload was built and stored, and nothing was sent (test mode).')
      await load()
    } catch (e) { setErr(e instanceof Error ? e.message : 'Submission failed') } finally { setBusy(false) }
  }
  const fixResubmit = async (r: Reg) => {
    setBusy(true); setErr(null); setMsg(null)
    try {
      // A row still in 'rejected' state resets to draft first; a row already
      // reset by an earlier click (draft, reason still on it) goes straight to
      // the editor — the reset endpoint only accepts the 'rejected' state.
      if (r.status === 'rejected') { await smsApi(`registrations/${r.id}/resubmit`, { body: {} }); await load() }
      startEdit(r)
      setMsg('Fix the fields named in the rejection reason, save your changes, then check & mark ready and submit again.')
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not reset') } finally { setBusy(false) }
  }
  const startEdit = (r: Reg) => { setEditing(r.id); setKind(r.kind as 'a2p' | 'tollfree'); setPayload(r.payload ?? {}); setMsg(null); setErr(null) }

  // The "Submission status & texting gate" section lower on this page lists
  // the same registrations read-only; its Fix & resubmit button fires this
  // event so the fix always happens here, in the one editor.
  useEffect(() => {
    const onFix = (e: Event) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id
      const r = regsRef.current?.find((x) => x.id === id)
      if (!r) return
      void fixResubmit(r)
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    window.addEventListener('transovo:fix-registration', onFix)
    return () => window.removeEventListener('transovo:fix-registration', onFix)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const editingReg = editing ? regs?.find((r) => r.id === editing) ?? null : null

  return (
    <section ref={sectionRef} className="overflow-hidden rounded-card border border-border bg-card">
      <div className="flex items-start gap-3 border-b border-border px-4 py-3">
        <span className="mt-0.5 inline-flex size-7 items-center justify-center rounded-md bg-accent text-primary"><ClipboardList className="size-4" /></span>
        <div>
          <h2 className="text-sm font-semibold">Register to text</h2>
          <p className="text-[12.5px] text-muted-foreground">Fill in your business details once — for local numbers (A2P 10DLC) or a toll-free number (toll-free verification). Your agent can fill this in from chat too; it lands in the same place.</p>
        </div>
      </div>
      <p className="flex items-center gap-2 border-b border-border bg-warning/10 px-4 py-2 text-[12.5px] text-warning-foreground"><FlaskConical className="size-4 shrink-0" />Test mode: submissions are built and checked here in dry mode — the exact Telnyx payload is prepared and stored, but nothing is sent to Telnyx and no number can text until a registration is approved. Your existing registrations are never changed from here.</p>
      <div className="border-b border-border px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
        <p className="mb-1.5 flex items-center gap-2 font-medium text-foreground"><Info className="size-4 shrink-0 text-primary" />What registration is, in plain words</p>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          <li><b className="text-foreground">What it is:</b> registration tells the phone carriers who your business is and what you will text about. For a local number this is called A2P 10DLC (a brand plus a campaign, kept by The Campaign Registry); a toll-free number goes through toll-free verification instead. Telnyx carries your registration to the carriers.</li>
          <li><b className="text-foreground">Why it is needed:</b> carriers block texts from numbers that are not registered, so a number cannot text until its registration is approved. Registering here does not sign anyone up to receive texts — that is separate, and still comes from each person opting in.</li>
          <li><b className="text-foreground">What happens next:</b> save a draft (nothing leaves Transovo), then “Check &amp; mark ready to submit”, then submit. The status shows below and on the compliance page — a number shows “Can text” only after approval. If a registration is rejected, the reason names the fields to fix, and “Fix &amp; resubmit” brings you back here.</li>
        </ul>
      </div>

      <div className="px-4 py-4">
        {editingReg?.rejection_reason && (
          <p className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12.5px] text-destructive">{editingReg.rejection_reason} — fix the fields it names, save your changes, then check &amp; mark ready and submit again.</p>
        )}
        <div className="mb-3 flex gap-2">
          {([['a2p', 'Local number — A2P 10DLC'], ['tollfree', 'Toll-free verification']] as const).map(([k, label]) => (
            <button key={k} onClick={() => { setKind(k); setEditing(null); setPayload({}) }} className={cn('h-8 rounded-md border px-3 text-[12.5px] font-medium', kind === k && !editing ? 'border-primary bg-accent text-primary' : 'border-border hover:bg-muted')}>{label}</button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium">Phone number this registration is for</span>
            <input className={inputCls} value={payload.phone_number ?? ''} onChange={(e) => setPayload({ ...payload, phone_number: e.target.value })} placeholder="+1…" />
          </label>
          {fields.map((fld) => (
            <label key={fld.key} className={cn('flex flex-col gap-1', fld.area && 'sm:col-span-2')}>
              <span className="text-[12px] font-medium">{fld.label}</span>
              {fld.area
                ? <textarea className={areaCls} rows={2} value={payload[fld.key] ?? ''} onChange={(e) => setPayload({ ...payload, [fld.key]: e.target.value })} placeholder={fld.placeholder} />
                : <input className={inputCls} value={payload[fld.key] ?? ''} onChange={(e) => setPayload({ ...payload, [fld.key]: e.target.value })} placeholder={fld.placeholder} />}
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} {editing ? 'Save changes' : 'Save draft'}</Button>
          {editing && <Button variant="outline" onClick={() => submit(editing)} disabled={busy}><Send className="size-4" /> Check &amp; mark ready to submit</Button>}
          {editing && <Button variant="ghost" onClick={() => { setEditing(null); setPayload({}) }}>New registration</Button>}
        </div>
        {msg && <p className="mt-2 text-[12.5px] text-success">{msg}</p>}
        {err && <p className="mt-2 text-[12.5px] text-destructive">{err}</p>}
      </div>

      {regs && regs.length > 0 && (
        <div className="divide-y divide-border border-t border-border">
          {regs.map((r) => {
            // Rejection state is split across fields: a Telnyx rejection sets
            // status='rejected', and the resubmit reset moves status back to
            // 'draft' while deliberately keeping rejection_reason (it names
            // what to fix). Either way this row is a rejected registration.
            const rejected = r.status === 'rejected' || (!!r.rejection_reason && r.status === 'draft')
            return (
            <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
              <span className="font-medium">{r.kind === 'a2p' ? 'A2P 10DLC' : 'Toll-free verification'}</span>
              <span className="text-muted-foreground">{r.payload.business_legal_name || r.payload.business_name || 'Untitled draft'} · updated {fullTime(r.updated_at)}</span>
              <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold uppercase tracking-wide', r.status === 'approved' ? 'bg-success/10 text-success' : rejected ? 'bg-destructive/10 text-destructive' : 'bg-warning/15 text-warning-foreground')}>{r.status.replace(/_/g, ' ')}</span>
              {r.rejection_reason && <span className="w-full text-[12.5px] text-destructive">{r.rejection_reason}</span>}
              <span className="ml-auto flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => startEdit(r)}>Edit</Button>
                {!rejected && r.status !== 'ready_to_submit' && r.status !== 'approved' && <Button variant="outline" size="sm" onClick={() => submit(r.id)} disabled={busy}>Mark ready</Button>}
                {(r.status === 'ready_to_submit' || r.status === 'submitted_dry') && <Button variant="outline" size="sm" onClick={() => submitTelnyx(r.id)} disabled={busy}>Submit to Telnyx</Button>}
                {rejected && <Button variant="outline" size="sm" onClick={() => fixResubmit(r)} disabled={busy}>Fix &amp; resubmit</Button>}
              </span>
            </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
