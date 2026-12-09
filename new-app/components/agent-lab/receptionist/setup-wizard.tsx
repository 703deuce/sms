'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { toast } from 'sonner'
import { Card, FieldRow } from './frame'
import { Button, Field, Seg, DAYS, DAY_LABEL, TOOLKIT_LABEL, fmtPhone, useApptChoice, type Cfg } from './shared'
import { PreviewButton } from './greeting-page'
import { useGptVoices } from './voice-preview'
import { BookIntoPicker, BookingHealthLine, useBookingHealth } from './knowledge-page'
import { StepRail } from '@/components/app/step-rail'
import { TimezoneSelect } from '@/components/app/timezone-select'
import { rtApi } from '@/lib/agent-lab/receptionist-api'

export const WIZARD_STEPS = ['Teach it', 'Voice & name', 'Greeting', 'Hours', 'What it collects', 'Booking', 'Transfers', 'Review & test call'] as const

const TEACHING = [
  'Your receptionist learns the business from your website — you review what it found and fix anything before it ever takes a call.',
  'This is the voice and name callers meet. If your business name is easy to mispronounce, spell it the way it sounds.',
  'Callers hear this greeting word for word, exactly as written here.',
  'This decides which calls the receptionist answers — after hours, every call, or only when your line is busy.',
  'These are the details the receptionist asks every caller for, so nothing you need is missing from the message.',
  'This decides whether callers can book a real appointment during the call, and which calendar it lands on.',
  'When a caller needs a person, this is who the receptionist can hand the call to.',
  'Everything a caller will experience, on one screen. Make it live, then try a test call and hear it yourself.',
]

type Patch = (p: Cfg, note?: string) => void

/**
 * First-run setup wizard (Overview, until setup.wizard_completed).
 * Every edit autosaves into the DRAFT config through the shared hook —
 * nothing here is live until "Make it live" publishes from the review step.
 */
export function SetupWizard({
  cfg,
  patch,
  publish,
  testCall,
  onComplete,
}: {
  cfg: Cfg
  patch: Patch
  publish: (note?: string) => Promise<boolean>
  testCall: React.ReactNode
  onComplete: () => void
}) {
  const [step, setStep] = useState(0)
  const [published, setPublished] = useState(false)
  const last = WIZARD_STEPS.length - 1
  return (
    <Card title="Set up your receptionist" hint="Eight short steps. Everything saves as a draft as you go — callers keep hearing the current setup until you make this live in the last step.">
      <StepRail steps={[...WIZARD_STEPS]} current={step} onJump={(i) => setStep(i)} />
      <p className="rounded-lg bg-muted/50 px-4 py-3 text-[15px]">{TEACHING[step]}</p>
      {step === 0 && <TeachStep cfg={cfg} patch={patch} />}
      {step === 1 && <VoiceStep cfg={cfg} patch={patch} />}
      {step === 2 && <GreetingStep cfg={cfg} patch={patch} />}
      {step === 3 && <HoursStep cfg={cfg} patch={patch} />}
      {step === 4 && <IntakeStep cfg={cfg} patch={patch} />}
      {step === 5 && <BookingStep cfg={cfg} patch={patch} />}
      {step === 6 && <TransfersStep cfg={cfg} patch={patch} />}
      {step === 7 && (
        <div className="space-y-5">
          <ReviewPanel cfg={cfg} onEditStep={(i) => setStep(i)} />
          {!published ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                onClick={async () => { if (await publish('published from the setup wizard')) setPublished(true) }}
              >
                Make it live
              </Button>
              <p className="text-sm text-muted-foreground">Publishing replaces what callers hear on the very next call.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <p className="flex items-center gap-2 text-[15px] font-medium"><Check className="size-4 text-primary" /> It’s live. Now hear it the way a caller would:</p>
              {testCall}
              <div>
                <Button
                  onClick={async () => {
                    try { await rtApi('setup/complete', { method: 'POST', body: {} }) } catch { /* the checklist still reflects the config */ }
                    onComplete()
                  }}
                >
                  Finish
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="flex items-center justify-between border-t border-border pt-4">
        <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Back</Button>
        <p className="text-sm text-muted-foreground">Step {step + 1} of {WIZARD_STEPS.length}</p>
        <Button disabled={step === last} onClick={() => setStep((s) => Math.min(last, s + 1))}>Continue</Button>
      </div>
    </Card>
  )
}

/* ---------------- Step 1: Teach it ---------------- */

type TeachResult = {
  title: string
  description: string
  services: string[]
  paragraphs: string[]
  faqCandidates: { q: string; a: string }[]
  hours?: string
  missing?: string
}

function TeachStep({ cfg, patch }: { cfg: Cfg; patch: Patch }) {
  const [url, setUrl] = useState(cfg.website || '')
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<TeachResult | null>(null)
  const [description, setDescription] = useState('')
  const [services, setServices] = useState('')
  const [useFaq, setUseFaq] = useState<Record<number, boolean>>({})
  const [gbp, setGbp] = useState<any | null>(null)
  // RC-10: a read that finds nothing used to look like success (green toast, empty form). It now says so, and stays.
  const [nothingFound, setNothingFound] = useState<string | null>(null)

  useEffect(() => {
    rtApi<{ items: any[] }>('integrations')
      .then((r) => setGbp((r.items || []).find((i) => i.id === 'google_business_profile') || null))
      .catch(() => {})
  }, [])

  async function pull() {
    if (!url.trim()) return
    setBusy(true)
    setNothingFound(null)
    try {
      const r = await rtApi<TeachResult & { url: string }>('teach', { method: 'POST', body: { url: url.trim() } })
      // A page title alone is not something the receptionist can use, so it never counts as found.
      const gotAnything = Boolean(r.description?.trim() || r.hours?.trim() || (r.services || []).length || (r.faqCandidates || []).length)
      if (!gotAnything) {
        setFound(null)
        setNothingFound('We opened that page but could not find anything to read on it. Some sites only show their content after scripts run, which we cannot read. Nothing was filled in. Type the basics into "Phone-only facts" below, or try a different page of your site.')
        return
      }
      setFound(r)
      setDescription([r.description?.trim(), r.hours?.trim() ? `Hours: ${r.hours.trim()}` : ''].filter(Boolean).join('\n\n'))
      setServices((r.services || []).join('\n'))
      setUseFaq(Object.fromEntries((r.faqCandidates || []).map((_, i) => [i, true])))
      patch({ website: r.url }, 'website from setup wizard')
      toast.success('Pulled in the basics — review them below before continuing.')
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not read that website'
      setNothingFound(`${msg} Nothing was filled in.`)
      toast.error(msg)
    } finally {
      setBusy(false)
    }
  }

  function saveDraft() {
    const parts = [description.trim(), services.trim() ? `Services:\n${services.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => `- ${s}`).join('\n')}` : ''].filter(Boolean)
    const picked = (found?.faqCandidates || []).filter((_, i) => useFaq[i])
    const existing: any[] = cfg.faq || []
    const merged = [...existing]
    for (const c of picked) if (!merged.some((f) => f.q === c.q)) merged.push(c)
    // Clearing the Website field clears the saved website too (it used to fall back to the old one).
    patch({ website: url.trim(), business_info: parts.join('\n\n'), faq: merged }, 'teach step from setup wizard')
    toast.success('Saved to your draft — review it any time on Knowledge & booking.')
  }

  return (
    <div className="space-y-5">
      <FieldRow label="Your website" hint="We read the public pages and draft the basics from them. Nothing is used until you save it below.">
        <div className="flex flex-wrap gap-2">
          <input className="min-w-[16rem] flex-1 rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" placeholder="https://yourbusiness.com" value={url} onChange={(e) => setUrl(e.target.value)} onBlur={() => { if (url.trim() !== (cfg.website || '').trim()) patch({ website: url.trim() }, 'website from setup wizard') }} />
          <Button disabled={busy || !url.trim()} onClick={pull}>{busy ? 'Reading…' : 'Pull in the basics'}</Button>
        </div>
      </FieldRow>
      {nothingFound && (
        <p role="status" data-testid="teach-nothing-found" className="rounded-lg border border-amber-300/60 bg-amber-50 px-4 py-3 text-[15px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{nothingFound}</p>
      )}
      {gbp && (
        <p className="rounded-lg border border-border px-4 py-3 text-[15px]">
          {gbp.status === 'connected' ? (
            <>Your Google Business Profile is connected. The Business Brain — which your agent keeps up to date from your listing — also feeds this receptionist, alongside the phone-only facts you add here.</>
          ) : (
            <>Google Business Profile isn’t connected yet. Your agent builds the Business Brain from your listing, and that Brain also feeds this receptionist — <Link className="text-primary hover:underline" href="/app/agent-lab/connections">connect it on the Connections page</Link> when you’re ready.</>
          )}
        </p>
      )}
      {found && (
        <>
          <FieldRow label="Business description" hint="Drafted from your website. Edit it freely — this is what the receptionist knows about the business.">
            <Field multiline value={description} onSave={setDescription} />
          </FieldRow>
          <FieldRow label="Services" hint="One per line, drafted from your site’s headings.">
            <Field multiline value={services} onSave={setServices} />
          </FieldRow>
          {found.faqCandidates.length > 0 && (
            <FieldRow label="Questions your site already answers" hint="Drafted from your website. Switch off anything that shouldn’t be an answer the receptionist gives.">
              <ul className="space-y-3">
                {found.faqCandidates.map((c, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium">{c.q}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{c.a}</p>
                    </div>
                    <Seg value={useFaq[i] ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => setUseFaq((s) => ({ ...s, [i]: v === 'on' }))} />
                  </li>
                ))}
              </ul>
            </FieldRow>
          )}
          <div>
            <Button onClick={saveDraft}>Save these to the draft</Button>
          </div>
        </>
      )}
      {!found && (
        <FieldRow label="Phone-only facts so far" hint="You can also type facts directly — company facts from your Business Brain are used too.">
          <Field multiline value={cfg.business_info} onSave={(business_info) => patch({ business_info })} />
        </FieldRow>
      )}
    </div>
  )
}

/* ---------------- Step 2: Voice & name ---------------- */

function VoiceStep({ cfg, patch }: { cfg: Cfg; patch: Patch }) {
  const { voices: gptVoices } = useGptVoices()
  const voices: any[] = gptVoices ?? []
  return (
    <div className="space-y-5">
      <FieldRow label="Assistant name" hint="The name callers hear: “This is …”.">
        <Field value={cfg.assistant_name} onSave={(v) => patch({ assistant_name: v })} />
      </FieldRow>
      <FieldRow label="Pronunciation" hint="How your business name sounds — e.g. “eight five five are eye lawns”.">
        <Field value={cfg.pronunciation} onSave={(v) => patch({ pronunciation: v })} placeholder="e.g. eight five five are eye lawns" />
      </FieldRow>
      <FieldRow label="Voice" hint="Play a preview where one is available, then pick the voice callers will hear.">
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {voices.map((v) => {
            const selected = cfg.voice === v.id
            return (
              <li key={v.id} className="flex items-center gap-3 px-4 py-3">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => patch({ voice: v.id }, `voice ${v.id}`)}>
                  <span className="text-[15px] font-medium">{v.label}</span>
                  <span className="ml-2 text-sm text-muted-foreground">{v.gender} · {v.accent}</span>
                </button>
                <PreviewButton id={v.id} enabled={Boolean(v.has_preview)} label={v.label} version={v.preview_version} />
                {selected && <Check className="size-4 text-primary" aria-label="Selected" />}
              </li>
            )
          })}
        </ul>
      </FieldRow>
    </div>
  )
}

/* ---------------- Step 3: Greeting ---------------- */

function GreetingStep({ cfg, patch }: { cfg: Cfg; patch: Patch }) {
  return (
    <div className="space-y-5">
      <FieldRow label="Open greeting" hint="Leave empty and the greeting is built from your Business Brain instead.">
        <Field multiline value={cfg.greeting} onSave={(v) => patch({ greeting: v })} placeholder="Thanks for calling …" />
        <p className="text-sm text-muted-foreground">Callers hear this word for word. Many businesses include an AI disclosure in the greeting itself — e.g. “You’re speaking with our AI assistant.” If your calls are recorded, add a line like “This call may be recorded.”</p>
      </FieldRow>
      <FieldRow label="Closed greeting" hint="Used on closure days (holidays and time off, set on the Greeting & hours page).">
        <Field multiline value={cfg.closed_greeting} onSave={(v) => patch({ closed_greeting: v })} placeholder="Optional" />
      </FieldRow>
    </div>
  )
}

/* ---------------- Step 4: Hours ---------------- */

function HoursStep({ cfg, patch }: { cfg: Cfg; patch: Patch }) {
  const hours = cfg.business_hours || {}
  return (
    <div className="space-y-5">
      <FieldRow label="When it answers">
        <Seg value={cfg.mode} options={[{ id: 'after_hours', label: 'After hours' }, { id: 'always', label: 'Always' }, { id: 'overflow', label: 'Overflow' }]} onChange={(mode) => patch({ mode })} />
      </FieldRow>
      <FieldRow label="Timezone">
        <TimezoneSelect value={cfg.timezone || 'America/New_York'} onChange={(timezone) => patch({ timezone })} />
      </FieldRow>
      <div className="space-y-2.5">
        {DAYS.map((d) => {
          const v = hours[d]
          const closed = v == null
          return (
            <div key={d} className="flex flex-wrap items-center gap-3">
              <span className="w-28 text-[15px] text-muted-foreground">{DAY_LABEL[d]}</span>
              <button type="button" className="text-[15px] text-primary" onClick={() => patch({ business_hours: { ...hours, [d]: closed ? ['09:00', '17:00'] : null } })}>{closed ? 'Closed' : 'Open'}</button>
              {!closed && (
                <>
                  <input type="time" className="rounded-md border border-border bg-background px-2 py-2 text-[15px]" value={v[0]} onChange={(e) => patch({ business_hours: { ...hours, [d]: [e.target.value, v[1]] } })} />
                  <span className="text-muted-foreground">–</span>
                  <input type="time" className="rounded-md border border-border bg-background px-2 py-2 text-[15px]" value={v[1]} onChange={(e) => patch({ business_hours: { ...hours, [d]: [v[0], e.target.value] } })} />
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ---------------- Step 5: What it collects ---------------- */

const STANDARD = [
  { id: 'name', label: 'Name' },
  { id: 'callback_number', label: 'Callback number' },
  { id: 'email', label: 'Email' },
  { id: 'reason', label: 'Reason' },
]

function IntakeStep({ cfg, patch }: { cfg: Cfg; patch: Patch }) {
  const intake = cfg.intake || {}
  return (
    <div className="space-y-5">
      {STANDARD.map(({ id, label }) => {
        const f = intake.standard?.[id] || { on: true, required: id !== 'email', ask: '' }
        return (
          <div key={id} className="flex flex-wrap items-center gap-3">
            <p className="w-36 text-[15px] font-medium">{label}</p>
            <Seg value={f.on !== false ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ intake: { ...intake, standard: { ...intake.standard, [id]: { ...f, on: v === 'on' } } } })} />
            <Seg value={f.required ? 'required' : 'optional'} options={[{ id: 'required', label: 'Required' }, { id: 'optional', label: 'Optional' }]} onChange={(v) => patch({ intake: { ...intake, standard: { ...intake.standard, [id]: { ...f, required: v === 'required' } } } })} />
          </div>
        )
      })}
      <FieldRow label="Take a message" hint="When this is on, the receptionist takes a message whenever it can’t help another way.">
        <Seg value={cfg.options?.take_message ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ options: { ...cfg.options, take_message: v === 'on' } })} />
      </FieldRow>
    </div>
  )
}

/* ---------------- Step 6: Booking ---------------- */

function BookingStep({ cfg, patch }: { cfg: Cfg; patch: Patch }) {
  const booking = cfg.booking || {}
  const appt = cfg.options?.appointments || 'off'
  const choice = useApptChoice(cfg, patch)
  const apptMode = choice.mode
  return (
    <div className="space-y-5">
      <FieldRow label="Booking">
        <Seg
          value={apptMode}
          options={[{ id: 'off', label: 'Off' }, { id: 'request', label: 'Request' }, { id: 'live', label: 'Live book' }, { id: 'link', label: 'Send link' }]}
          onChange={choice.choose}
        />
      </FieldRow>
      {apptMode === 'live' && (
        <FieldRow label="Book into" hint="Each target shows whether live booking can actually reach it right now.">
          <BookIntoPicker booking={booking} onChange={(calendar_toolkit) => patch({ booking: { ...booking, calendar_toolkit } })} />
        </FieldRow>
      )}
      {apptMode === 'link' && (
        <FieldRow label="Booking link" hint={choice.waitingForLink ? 'Add the link to turn on Send link. Nothing is saved until you do.' : 'This exact link is texted to callers who ask to book.'}>
          <Field value={booking.booking_link} onSave={choice.saveLink} placeholder="https://" />
        </FieldRow>
      )}
      {apptMode === 'request' && <p className="text-[15px] text-muted-foreground">The receptionist collects the caller’s preferred time and passes it to you — nothing is put on a calendar during the call.</p>}
      {apptMode === 'off' && <p className="text-[15px] text-muted-foreground">Callers can’t book or request appointments. They can still leave a message.</p>}
    </div>
  )
}

/* ---------------- Step 7: Transfers ---------------- */

function TransfersStep({ cfg, patch }: { cfg: Cfg; patch: Patch }) {
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const targets: any[] = cfg.transfer?.targets || []
  const setTargets = (next: any[]) => patch({ transfer: { ...cfg.transfer, targets: next, number: next[0]?.number ?? null } })
  return (
    <div className="space-y-5">
      <FieldRow label="Transfers" hint="Warm transfers brief the person who picks up before connecting; cold connects straight away.">
        <Seg value={cfg.options?.transfer ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ options: { ...cfg.options, transfer: v === 'on' } })} />
      </FieldRow>
      <Seg value={cfg.transfer?.mode || 'warm'} options={[{ id: 'warm', label: 'Warm' }, { id: 'cold', label: 'Cold' }]} onChange={(mode) => patch({ transfer: { ...cfg.transfer, mode } })} />
      <FieldRow label="Targets" hint="Tried in order until someone picks up.">
        <ul className="mb-2 space-y-1 text-[15px]">
          {targets.map((t, i) => (
            <li key={i} className="flex items-center justify-between gap-2">
              <span>{t.name || 'Target'} · {fmtPhone(t.number)}</span>
              <button type="button" className="text-sm text-muted-foreground" onClick={() => setTargets(targets.filter((_, j) => j !== i))}>Remove</button>
            </li>
          ))}
          {targets.length === 0 && <li className="text-muted-foreground">No transfer targets yet</li>}
        </ul>
        <div className="flex flex-wrap gap-2">
          <input className="rounded-md border border-border bg-background px-3 py-2 text-[15px]" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="rounded-md border border-border bg-background px-3 py-2 text-[15px]" placeholder="+1…" value={number} onChange={(e) => setNumber(e.target.value)} />
          <Button type="button" variant="outline" size="sm" disabled={!number.startsWith('+')} onClick={() => { setTargets([...targets, { name: name || 'Target', number }]); setName(''); setNumber('') }}>Add</Button>
        </div>
      </FieldRow>
    </div>
  )
}

/* ---------------- Step 8 / Overview: Review ---------------- */

const TAB_FOR: Record<string, string> = {
  teach: '/app/agent-lab/receptionist/knowledge',
  voice: '/app/agent-lab/receptionist/greeting',
  greeting: '/app/agent-lab/receptionist/greeting',
  hours: '/app/agent-lab/receptionist/greeting',
  intake: '/app/agent-lab/receptionist/knowledge',
  booking: '/app/agent-lab/receptionist/knowledge',
  transfers: '/app/agent-lab/receptionist/greeting',
}
const STEP_FOR: Record<string, number> = { teach: 0, voice: 1, greeting: 2, hours: 3, intake: 4, booking: 5, transfers: 6 }

export function modeWords(mode?: string) {
  return mode === 'always' ? 'answers every call' : mode === 'overflow' ? 'answers when your line is busy or unanswered' : 'answers after hours'
}

export function apptWords(appt: any, toolkit?: string) {
  const mode = typeof appt === 'string' ? appt : appt ? 'live' : 'off'
  if (mode === 'live') return `live-books during the call into ${TOOLKIT_LABEL[toolkit || 'microsoft'] || 'the connected calendar'}`
  if (mode === 'request') return 'collects a preferred time for you to confirm — nothing is booked during the call'
  if (mode === 'link') return 'texts callers your booking link'
  return 'off — callers can’t book'
}

/**
 * The whole receptionist in caller terms, from the config it is given
 * (the draft inside the wizard and on Overview before publishing).
 * Each section carries an Edit link to its tab — or, inside the wizard,
 * a jump back to its step.
 */
export function ReviewPanel({ cfg, onEditStep }: { cfg: Cfg; onEditStep?: (i: number) => void }) {
  const [numbers, setNumbers] = useState<any[]>([])
  const [kb, setKb] = useState<{ items: any[] } | null>(null)
  const { health } = useBookingHealth()
  useEffect(() => { rtApi<{ items: any[] }>('numbers').then((r) => setNumbers(r.items || [])).catch(() => {}) }, [])
  useEffect(() => { rtApi<{ items: any[] }>('kb').then(setKb).catch(() => setKb({ items: [] })) }, [])

  const booking = cfg.booking || {}
  const toolkit = (booking.calendar_toolkit as string) || 'microsoft'
  const apptMode = typeof cfg.options?.appointments === 'string' ? cfg.options.appointments : cfg.options?.appointments ? 'live' : 'off'
  const intakeOn = STANDARD.filter(({ id }) => (cfg.intake?.standard?.[id]?.on !== false))
  const targets: any[] = cfg.transfer?.targets || []

  const edit = (section: string) =>
    onEditStep ? (
      <button type="button" className="text-sm text-primary hover:underline" onClick={() => onEditStep(STEP_FOR[section])}>Edit</button>
    ) : (
      <Link className="text-sm text-primary hover:underline" href={TAB_FOR[section]}>Edit</Link>
    )
  const row = (section: string, title: string, body: React.ReactNode) => (
    <div key={section} className="flex items-start justify-between gap-4 border-b border-border py-4 last:border-0">
      <div className="min-w-0">
        <p className="text-[15px] font-medium">{title}</p>
        <div className="mt-1 text-[15px] text-muted-foreground">{body}</div>
      </div>
      <span className="shrink-0">{edit(section)}</span>
    </div>
  )

  return (
    <div>
      {row('greeting', 'What callers hear first', cfg.greeting ? <span className="text-foreground">“{cfg.greeting}”</span> : 'A greeting built from your Business Brain when the call comes in.')}
      {row('hours', 'When it answers', (
        <>
          It {modeWords(cfg.mode)}, on every number on your phone line{numbers.length > 0 ? <>: {numbers.map((n) => fmtPhone(n.phone_number)).join(', ')}</> : ''}.
        </>
      ))}
      {row('teach', 'What it knows', `${(cfg.business_info || '').trim() ? `${(cfg.business_info as string).trim().length} characters of phone facts` : 'No phone-only facts'} · ${(cfg.faq || []).length} FAQs · Knowledge base ${cfg.knowledge_base?.enabled === false ? 'off' : `on${kb ? ` with ${kb.items.length} documents` : ''}`}`)}
      {row('booking', 'How it books', (
        <>
          It {apptWords(cfg.options?.appointments, toolkit)}.
          {apptMode === 'live' && <span className="mt-1 block"><BookingHealthLine health={health} toolkit={toolkit} /></span>}
          {apptMode === 'link' && booking.booking_link ? <span className="mt-1 block">Link: {booking.booking_link}</span> : null}
        </>
      ))}
      {row('transfers', 'Where it transfers', cfg.options?.transfer ? (targets.length ? targets.map((t) => `${t.name || 'Target'} · ${fmtPhone(t.number)}`).join('; ') : 'On, but no targets are set yet — add one so transfers can reach a person.') : 'Off — callers can’t be transferred to a person.')}
      {row('intake', 'What it collects', intakeOn.length ? intakeOn.map(({ label, id }) => `${label}${cfg.intake?.standard?.[id]?.required ? ' (required)' : ''}`).join(' · ') + ((cfg.intake?.custom || []).length ? ` · ${(cfg.intake.custom as any[]).map((f) => f.label || f.key).join(' · ')}` : '') : 'Nothing — it only takes a message.')}
      {row('voice', 'Voice & name', `${cfg.assistant_name || 'Ava'} · voice ${cfg.voice || '—'}${cfg.pronunciation ? ` · name pronounced “${cfg.pronunciation}”` : ''}`)}
    </div>
  )
}
