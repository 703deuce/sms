'use client'

import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Clock, Mail, MessageSquare, MessageSquareWarning, Plus, Search, Send, Trash2, Workflow, X, ListChecks, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { rv, useRv } from '@/lib/reviews/client'
import { cn } from '@/lib/utils'
import { contactLabel, prettyPhone } from '@/lib/customers/format'
import { Loading, Segmented, Toggle, inputCls, textareaCls } from '../call-tracking/ct-ui'
import { Pill, RvCard, Stars, ago, when } from './rv-ui'
import type { Campaign, Feedback, Req, Staff, Step, Template } from './types'

type Contact = { id: string; name: string | null; phone: string; email: string | null; opted_out: number; last_asked: string | null; recently_asked: number }

const TRIGGER_LABEL: Record<string, string> = { 'invoice.paid': 'When an invoice is paid', 'appointment.completed': 'When an appointment is completed', 'deal.won': 'When a deal is won', manual: 'Manual and bulk sends' }

function statusPill(r: Req) {
  if (r.reviewed_at) return <Pill tone="success">Reviewed</Pill>
  if (r.feedback_id) return <Pill tone="warning">Private feedback</Pill>
  if (r.nps_score != null) return <Pill tone={r.nps_score >= 9 ? 'success' : r.nps_score <= 6 ? 'danger' : undefined}>NPS {r.nps_score}</Pill>
  if (r.clicked_at) return <Pill tone="primary">Went to site</Pill>
  if (r.stopped_at) return <Pill>Stopped</Pill>
  if (r.opened_at) return <Pill tone="primary">Opened</Pill>
  if (r.last_send_status === 'test_hold') return <Pill tone="warning">Held (test mode)</Pill>
  if (r.last_send_status === 'dry_run') return <Pill>Dry run</Pill>
  if (r.last_send_status === 'failed') return <Pill tone="danger">Failed</Pill>
  if (r.sends > 0) return <Pill tone="primary">Sent</Pill>
  return <Pill>Scheduled</Pill>
}

function Composer() {
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Contact[]>([])
  const [survey, setSurvey] = useState<'review' | 'nps'>('review')
  const [channel, setChannel] = useState<'sms' | 'email'>('sms')
  const [staff, setStaff] = useState('')
  const [busy, setBusy] = useState(false)
  const [sendNote, setSendNote] = useState<{ tone: 'warn'; text: string } | null>(null)
  const { data } = useRv<{ items: Contact[] }>(`contacts?q=${encodeURIComponent(q)}`, [])
  const { data: team } = useRv<{ items: Staff[] }>('staff', ['staff'])
  const [preview, setPreview] = useState<{ subject: string | null; body: string } | null>(null)
  useEffect(() => {
    let live = true
    void rv<{ subject: string | null; body: string }>('requests/preview', { method: 'POST', body: { channel, name: picked[0]?.name ?? 'Jordan Smith', template_id: survey === 'nps' ? (channel === 'email' ? 'tp_nps_email' : 'tp_nps_sms') : undefined } }).then((p) => live && setPreview(p)).catch(() => null)
    return () => { live = false }
  }, [channel, picked, survey])
  const toggle = (c: Contact) => setPicked((p) => (p.some((x) => x.id === c.id) ? p.filter((x) => x.id !== c.id) : [...p, c]))
  return (
    <RvCard icon={Send} title={survey === 'nps' ? 'Ask how likely they are to recommend you' : 'Ask for reviews'} description={survey === 'nps' ? 'Pick one customer or many. They get a 0-to-10 question; promoters are asked to share a review, detractors get the private-feedback form first.' : 'Pick one customer or many. They get your review page link and gentle follow-ups until they review.'}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <div className="relative"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customers by name, phone or email" className={cn(inputCls, 'pl-9')} aria-label="Search customers" /></div>
          {picked.length ? (
            <div className="mt-3 flex flex-wrap gap-1.5">{picked.map((c) => <button key={c.id} type="button" onClick={() => toggle(c)} className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">{contactLabel(c)}<X className="size-3" /></button>)}</div>
          ) : null}
          <ul className="mt-3 max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {(data?.items ?? []).map((c) => {
              const on = picked.some((x) => x.id === c.id)
              const blocked = !!c.opted_out && !c.email
              return (
                <li key={c.id}>
                  <button type="button" disabled={blocked} onClick={() => toggle(c)} className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted/50 disabled:opacity-50 max-md:min-h-11', on && 'bg-accent/50')}>
                    <span className={cn('grid size-5 place-items-center rounded border', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>{on ? <Check className="size-3.5" /> : null}</span>
                    <span className="min-w-0 flex-1"><span className="font-medium">{c.name || 'No name'}</span><span className="ml-2 text-xs text-muted-foreground">{prettyPhone(c.phone) || c.email}</span></span>
                    {c.recently_asked ? <Pill tone="warning">Asked {ago(c.last_asked)}</Pill> : c.opted_out ? <Pill>Opted out</Pill> : null}
                  </button>
                </li>
              )
            })}
            {data && !data.items.length ? <li className="p-4 text-sm text-muted-foreground">No customers found.</li> : null}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Segmented label="What to send" value={survey} onChange={setSurvey} options={[{ value: 'review', label: 'Review request' }, { value: 'nps', label: 'NPS survey' }]} />
            <Segmented label="Channel" value={channel} onChange={setChannel} options={[{ value: 'sms', label: 'Text first' }, { value: 'email', label: 'Email first' }]} />
            {team?.items.length ? (
              <select value={staff} onChange={(e) => setStaff(e.target.value)} className={cn(inputCls, 'h-9 w-auto')} aria-label="Team member">
                <option value="">No team member</option>{team.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            ) : null}
          </div>
        </div>
        <div className="flex flex-col rounded-xl border border-border bg-surface-raised p-4">
          <span className="text-xs font-medium text-muted-foreground">Preview</span>
          <div className={cn('mt-3 rounded-2xl p-3.5 text-sm leading-relaxed shadow-xs', channel === 'sms' ? 'self-start rounded-bl-md bg-card' : 'bg-card')}>
            {channel === 'email' && preview?.subject ? <p className="mb-2 font-semibold">{preview.subject}</p> : null}
            <p className="whitespace-pre-wrap">{preview?.body ?? '…'}</p>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{survey === 'nps' ? 'Follow-up: email after 2 days. Stops as soon as they answer.' : 'Follow-ups: email after 2 days, a last text 3 days later. They stop as soon as the customer reviews, sends feedback or opts out.'} Quiet hours 9 pm – 9 am.</p>
          <div className="mt-auto pt-4">
            <Button className="w-full max-md:h-11" disabled={!picked.length || busy} onClick={async () => {
              setBusy(true)
              setSendNote(null)
              try {
                const r = await rv<{ created: unknown[]; skipped: { name: string | null; skipped: string }[] }>('requests', { method: 'POST', body: { contact_ids: picked.map((p) => p.id), channel, staff_id: staff || undefined, campaign_id: survey === 'nps' ? 'cp_nps' : undefined } })
                const noun = survey === 'nps' ? 'survey' : 'request'
                // RV-23: when nothing was created (every pick skipped, e.g. asked in the last 45 days) a green toast read as
                // success. Now a lasting amber note names who was skipped and why; a green toast only when something went out.
                if (r.created.length === 0) {
                  setSendNote({ tone: 'warn', text: `Nothing was sent. ${r.skipped.map((x) => `${x.name || 'This customer'}: ${x.skipped}`).join('; ') || 'No one could be asked right now.'}` })
                } else {
                  toast.success(`${r.created.length} ${noun}${r.created.length === 1 ? '' : 's'} on the way`)
                  setSendNote(r.skipped.length ? { tone: 'warn', text: `${r.created.length} ${noun}${r.created.length === 1 ? '' : 's'} on the way. Skipped ${r.skipped.length}: ${r.skipped.map((x) => `${x.name || 'a customer'} (${x.skipped})`).join('; ')}` } : null)
                }
                setPicked([])
              } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not send') } finally { setBusy(false) }
            }}>
              <Send className="size-4" />{survey === 'nps' ? (picked.length > 1 ? `Send to ${picked.length} customers` : 'Send NPS survey') : (picked.length > 1 ? `Ask ${picked.length} customers` : 'Ask for a review')}
            </Button>
            {sendNote && (
              <p role="status" data-testid="review-request-note" className="mt-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{sendNote.text}</p>
            )}
          </div>
        </div>
      </div>
    </RvCard>
  )
}

function StepsEditor({ steps, templates, onChange }: { steps: Step[]; templates: Template[]; onChange: (s: Step[]) => void }) {
  return (
    <ol className="relative space-y-3 pl-6 before:absolute before:top-2 before:bottom-2 before:left-[9px] before:w-px before:bg-border">
      {steps.map((s, i) => (
        <li key={i} className="relative">
          <span className="absolute top-2.5 -left-6 grid size-5 place-items-center rounded-full bg-brand-gradient text-[10px] font-semibold text-white">{i + 1}</span>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5">
            <Clock className="size-4 text-muted-foreground" />
            <span className="text-sm">{i === 0 ? 'Wait' : 'Then wait'}</span>
            <input type="number" min={0} max={720} value={s.delay_hours >= 24 && s.delay_hours % 24 === 0 ? s.delay_hours / 24 : s.delay_hours} aria-label="Wait"
              onChange={(e) => { const v = Number(e.target.value) || 0; const n = [...steps]; n[i] = { ...s, delay_hours: s.delay_hours >= 24 && s.delay_hours % 24 === 0 ? v * 24 : v }; onChange(n) }} className={cn(inputCls, 'h-8 w-16')} />
            <span className="text-sm text-muted-foreground">{s.delay_hours >= 24 && s.delay_hours % 24 === 0 ? 'days' : 'hours'}, then send</span>
            <select value={s.channel} aria-label="Channel" onChange={(e) => { const n = [...steps]; const ch = e.target.value as Step['channel']; n[i] = { ...s, channel: ch, template_id: templates.find((t) => t.channel === ch)?.id }; onChange(n) }} className={cn(inputCls, 'h-8 w-auto')}>
              <option value="sms">a text</option><option value="email">an email</option>
            </select>
            <select value={s.template_id ?? ''} aria-label="Template" onChange={(e) => { const n = [...steps]; n[i] = { ...s, template_id: e.target.value }; onChange(n) }} className={cn(inputCls, 'h-8 w-auto max-w-48')}>
              {templates.filter((t) => t.channel === s.channel).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {steps.length > 1 ? <button type="button" aria-label="Remove step" onClick={() => onChange(steps.filter((_, j) => j !== i))} className="ml-auto grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted"><Trash2 className="size-4" /></button> : null}
          </div>
        </li>
      ))}
      {steps.length < 6 ? <li><Button size="sm" variant="ghost" onClick={() => onChange([...steps, { channel: 'sms', delay_hours: 72, template_id: templates.find((t) => t.channel === 'sms')?.id }])}><Plus className="size-4" />Add a follow-up</Button></li> : null}
    </ol>
  )
}

function Campaigns() {
  const { data, reload } = useRv<{ items: Campaign[] }>('campaigns', ['campaign', 'request'])
  const { data: tpl } = useRv<{ items: Template[] }>('templates', [])
  const [open, setOpen] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<string, Step[]>>({})
  // The "hours after the event" value is a controlled draft: a failed save keeps the
  // attempted value visible with the error toast, instead of silently reverting.
  const [delayDraft, setDelayDraft] = useState<Record<string, number>>({})
  const save = async (id: string, body: Record<string, unknown>) => {
    try { await rv(`campaigns/${id}`, { method: 'PATCH', body }); await reload(); toast.success('Saved') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') }
  }
  const saveDelay = async (id: string, v: number) => {
    try { await rv(`campaigns/${id}`, { method: 'PATCH', body: { delay_hours: v } }); setDelayDraft(({ [id]: _, ...rest }) => rest); await reload(); toast.success('Saved') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') }
  }
  return (
    <RvCard icon={Workflow} title="Automatic requests" description="Ask at the moment customers are happiest. Each one runs its own follow-up sequence." flush>
      {!data ? <div className="p-6"><Loading rows={3} /></div> : (
        <ul className="divide-y divide-border">
          {data.items.map((c) => {
            const steps = draft[c.id] ?? c.steps
            const isOpen = open === c.id
            // The Hours field lives in its own draft, so editing Hours alone left the
            // Save button disabled (it only watched the steps draft) — the change could
            // only land via blur. One Save now covers both.
            const delayChanged = delayDraft[c.id] !== undefined && delayDraft[c.id] !== c.delay_hours
            return (
              <li key={c.id}>
                <div className="flex flex-wrap items-center gap-4 px-5 py-4 sm:px-6">
                  <Toggle checked={c.active} onChange={(v) => save(c.id, { active: v })} label={`Turn ${c.name} on or off`} />
                  <button type="button" onClick={() => setOpen(isOpen ? null : c.id)} className="min-w-0 flex-1 text-left">
                    <div className="text-sm font-medium">{c.kind === 'nps' ? 'NPS survey' : TRIGGER_LABEL[c.trigger] ?? c.name}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {c.trigger !== 'manual' ? <span>{c.delay_hours ? `${c.delay_hours >= 24 ? `${c.delay_hours / 24} day` : `${c.delay_hours} hour`}${c.delay_hours === 1 || c.delay_hours === 24 ? '' : 's'} later` : 'Right away'} ·</span> : null}
                      {c.steps.map((s, i) => <span key={i} className="inline-flex items-center gap-1">{s.channel === 'sms' ? <MessageSquare className="size-3" /> : <Mail className="size-3" />}{i < c.steps.length - 1 ? '→' : ''}</span>)}
                      <span>· {c.requests} asked · {c.reviewed} reviewed</span>
                    </div>
                  </button>
                  <Button size="sm" variant="ghost" onClick={() => setOpen(isOpen ? null : c.id)} aria-expanded={isOpen}>Edit<ChevronDown className={cn('size-4 transition-transform', isOpen && 'rotate-180')} /></Button>
                </div>
                {isOpen && tpl ? (
                  <div className="border-t border-border bg-surface-raised px-5 py-5 sm:px-6">
                    {c.trigger !== 'manual' ? (
                      <label className="mb-4 flex flex-wrap items-center gap-2 text-sm">Start
                        <input type="number" min={0} max={720} value={delayDraft[c.id] ?? c.delay_hours} onChange={(e) => setDelayDraft({ ...delayDraft, [c.id]: Number(e.target.value) || 0 })} onBlur={() => saveDelay(c.id, delayDraft[c.id] ?? c.delay_hours)} className={cn(inputCls, 'h-8 w-20')} aria-label="Hours after the event" />
                        hours after the event</label>
                    ) : null}
                    <StepsEditor steps={steps} templates={tpl.items} onChange={(s) => setDraft({ ...draft, [c.id]: s })} />
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-sm"><Toggle checked={c.stop_on_click} onChange={(v) => save(c.id, { stop_on_click: v })} label="Stop when they open a review site" />Stop follow-ups once they open a review site</label>
                      <Button size="sm" disabled={!draft[c.id] && !delayChanged} onClick={async () => {
                        const body: Record<string, unknown> = {}
                        if (delayChanged) body.delay_hours = delayDraft[c.id]
                        if (draft[c.id]) body.steps = draft[c.id]
                        await save(c.id, body)
                        setDraft(({ [c.id]: _, ...rest }) => rest)
                        setDelayDraft(({ [c.id]: _, ...rest }) => rest)
                      }}>Save sequence</Button>
                    </div>
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </RvCard>
  )
}

function Templates() {
  const { data, reload } = useRv<{ items: Template[]; variables: string[] }>('templates', [])
  const [edit, setEdit] = useState<Record<string, Partial<Template>>>({})
  if (!data) return null
  return (
    <RvCard icon={FileText} title="Message templates" description={<>Use {data.variables.map((v) => `{{${v}}}`).join(', ')}. Every message needs {'{{link}}'}.</>}>
      <div className="grid gap-4 md:grid-cols-3">
        {data.items.map((t) => {
          const e = edit[t.id] ?? {}
          const dirty = Object.keys(e).length > 0
          return (
            <div key={t.id} className="flex flex-col gap-2 rounded-lg border border-border p-3.5">
              <div className="flex items-center gap-2 text-sm font-medium">{t.channel === 'sms' ? <MessageSquare className="size-4 text-muted-foreground" /> : <Mail className="size-4 text-muted-foreground" />}{t.name}</div>
              {t.channel === 'email' ? <input className={cn(inputCls, 'h-9')} value={e.subject ?? t.subject ?? ''} onChange={(x) => setEdit({ ...edit, [t.id]: { ...e, subject: x.target.value } })} aria-label="Subject" /> : null}
              <textarea rows={t.channel === 'email' ? 7 : 4} className={textareaCls} value={e.body ?? t.body} onChange={(x) => setEdit({ ...edit, [t.id]: { ...e, body: x.target.value } })} aria-label="Message" />
              <div className="flex items-center justify-between"><span className="text-[11px] text-muted-foreground">{(e.body ?? t.body).length} characters</span>
                <Button size="sm" variant="outline" disabled={!dirty} onClick={async () => { try { await rv(`templates/${t.id}`, { method: 'PATCH', body: e }); setEdit(({ [t.id]: _, ...r }) => r); await reload(); toast.success('Template saved') } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not save') } }}>Save</Button></div>
            </div>
          )
        })}
      </div>
    </RvCard>
  )
}

function FeedbackCard() {
  const { data, reload } = useRv<{ items: Feedback[] }>('feedback?status=all', ['feedback'])
  const open = data?.items.filter((f) => f.status === 'open') ?? []
  return (
    <RvCard icon={MessageSquareWarning} title="Private feedback" description="What unhappy customers told you directly. Call them back and make it right." flush
      actions={open.length ? <Pill tone="warning">{open.length} open</Pill> : undefined}>
      {data?.items.length ? (
        <ul className="divide-y divide-border">
          {data.items.slice(0, 20).map((f) => (
            <li key={f.id} className="flex flex-wrap items-start gap-4 px-5 py-4 sm:px-6">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-sm font-medium">{f.name || 'A customer'}</span>{f.rating ? <Stars value={f.rating} size="xs" /> : null}<span className="text-xs text-muted-foreground">{ago(f.created_at)}</span>{f.phone ? <span className="text-xs text-muted-foreground">{f.phone}</span> : null}</div>
                <p className="mt-1 text-sm whitespace-pre-wrap text-muted-foreground">{f.body}</p>
                {f.resolution ? <p className="mt-1 text-xs text-success">Resolved: {f.resolution}</p> : null}
              </div>
              {f.status === 'open' ? <Button size="sm" variant="outline" onClick={async () => { const note = window.prompt('What did you do to make it right?') ?? ''; await rv(`feedback/${f.id}`, { method: 'PATCH', body: { status: 'resolved', resolution: note || null } }); await reload() }}>Mark resolved</Button> : <Pill tone="success">Resolved</Pill>}
            </li>
          ))}
        </ul>
      ) : <p className="p-6 text-sm text-muted-foreground">No private feedback yet. When a customer has a problem, it lands here and you get an alert.</p>}
    </RvCard>
  )
}

function RequestLog() {
  const [status, setStatus] = useState<'all' | 'scheduled' | 'reviewed' | 'feedback'>('all')
  const { data, reload } = useRv<{ items: Req[] }>(`requests${status === 'all' ? '' : `?status=${status}`}`, ['request'])
  const items = useMemo(() => data?.items ?? [], [data])
  return (
    <RvCard icon={ListChecks} title="Request history" description="Every request, its follow-ups and what the customer did" flush
      actions={<Segmented label="Status" value={status} onChange={setStatus} options={[{ value: 'all', label: 'All' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'reviewed', label: 'Reviewed' }, { value: 'feedback', label: 'Feedback' }]} />}>
      {!data ? <div className="p-6"><Loading rows={4} /></div> : items.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="sticky top-0 bg-card"><tr className="border-b border-border text-left text-xs text-muted-foreground"><th className="px-5 py-2.5 font-medium sm:px-6">Customer</th><th className="py-2.5 font-medium">Started by</th><th className="py-2.5 font-medium">Status</th><th className="py-2.5 font-medium">Sent</th><th className="py-2.5 font-medium">Next</th><th className="px-5 py-2.5 sm:px-6" /></tr></thead>
            <tbody className="divide-y divide-border">
              {items.map((r) => (
                <tr key={r.id} className="hover:bg-muted/50">
                  <td className="px-5 py-3 sm:px-6"><div className="font-medium">{r.name || r.phone || r.email}</div><div className="text-xs text-muted-foreground">{r.staff_name ? `by ${r.staff_name} · ` : ''}{ago(r.created_at)}</div></td>
                  <td className="py-3 text-muted-foreground">{TRIGGER_LABEL[r.trigger]?.replace('When ', '').replace('Manual and bulk sends', 'You') ?? r.trigger}</td>
                  <td className="py-3">{statusPill(r)}{r.rating ? <span className="ml-2 align-middle"><Stars value={r.rating} size="xs" /></span> : null}</td>
                  <td className="py-3 tabular-nums">{r.sends}</td>
                  <td className="py-3 text-xs text-muted-foreground">{r.next_at ? when(r.next_at) : '—'}</td>
                  <td className="px-5 py-3 text-right sm:px-6">{r.next_at ? <Button size="sm" variant="ghost" onClick={async () => { await rv(`requests/${r.id}/stop`, { method: 'POST', body: {} }); await reload() }}>Stop</Button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="p-6 text-sm text-muted-foreground">No requests yet.</p>}
    </RvCard>
  )
}

export function RequestsTab() {
  return (
    <div className="flex flex-col gap-6">
      <Composer />
      <Campaigns />
      <FeedbackCard />
      <RequestLog />
      <Templates />
    </div>
  )
}
