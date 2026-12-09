'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, Bot, Braces, Check, ChevronLeft, Copy, FileText, FlaskConical, ImagePlus, Loader2, Plus,
  Search, Send, Smile, Sparkles, X,
} from 'lucide-react'
import { Page } from '@/components/app/page-primitives'
import { Button, buttonVariants } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { copyText } from '@/lib/copy'
import { MessagePhonePreview } from '@/components/app/message-phone-preview'
import { TimezoneSelect } from '@/components/app/timezone-select'
import { formatPhone, segments, smsApi, useSmsEvents } from './api'
import { type Audience, type Audiences, type Campaign, audienceLabel, isoToZoned, renderMerge, whenLabel, zonedToIso } from './campaign-shared'

type NumberRow = { phone_number: string; type: string; can_text: boolean; why: string; caution: string | null }
type Contact = { id: string; phone: string; name: string | null; opted_out: boolean; tags: string[] }
type Media = { url: string; preview: string }
type Mode = 'now' | 'later' | 'repeat'

const MERGE = [
  { label: 'First name', token: '{{first_name|there}}', hint: 'falls back to “there”' },
  { label: 'Last name', token: '{{last_name}}' },
  { label: 'Phone number', token: '{{phone}}' },
]
const EMOJI = ['😊', '🎉', '👋', '🙏', '👍', '❤️', '🔥', '✨', '✅', '📅', '⏰', '📍', '🏠', '🔧', '💧', '❄️', '☀️', '🎁', '💸', '🛠️', '📞', '💬', '⭐', '🚚']
const DEFAULT_FOOTER = 'Reply STOP to opt out.'
const field = 'h-9 rounded-md border border-border bg-background px-3 text-sm outline-none transition-[border-color,box-shadow] duration-300 focus:border-primary/50 focus:ring-2 focus:ring-primary/15 max-md:h-11'

function localTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York'
  } catch {
    return 'America/New_York'
  }
}

/** One numbered step, separated by rules instead of boxes (DESIGN-RULES S6). */
function Step({ n, title, hint, done, children }: { n: number; title: string; hint?: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-4 border-t border-border py-7" aria-labelledby={`step-${n}`}>
      <span
        className={cn(
          'grid size-7 place-items-center rounded-full border text-xs font-medium tabular-nums transition-colors duration-300',
          done ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground',
        )}
        aria-hidden
      >
        {done ? <Check className="size-3.5" /> : n}
      </span>
      <div className="min-w-0">
        <h2 id={`step-${n}`} className="text-section-title leading-7 font-semibold">{title}</h2>
        {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
        <div className="mt-4">{children}</div>
      </div>
    </section>
  )
}

type AudiencePreview = { recipients: number; excluded_opted_out: number; excluded_no_phone: number; selected: number; sample: { name: string | null } | null }

/** Plain-words explanation when fewer people will get the text than were picked
 *  ("Of 27 picked — 11 have no phone number"). Empty when everyone picked will get it. */
function skipParts(p: AudiencePreview): string[] {
  const parts: string[] = []
  if (p.excluded_no_phone > 0) parts.push(`${p.excluded_no_phone.toLocaleString()} ${p.excluded_no_phone === 1 ? 'has' : 'have'} no phone number`)
  if (p.excluded_opted_out > 0) parts.push(`${p.excluded_opted_out.toLocaleString()} opted out`)
  return parts
}

function skipSummary(p: AudiencePreview): string {
  const parts = skipParts(p)
  return parts.length ? `Of ${p.selected.toLocaleString()} picked — ${parts.join(', ')}` : ''
}

/** SM-22: why an audience that was picked has nobody to text, from the server's audience preview counts. */
function noRecipientsReason(p: AudiencePreview): string {
  if (p.selected === 0) return 'This audience has no contacts in it yet.'
  if (p.excluded_no_phone >= p.selected) return `No one in this audience has a phone number to text (${p.selected === 1 ? 'the contact is' : `all ${p.selected.toLocaleString()} are`} email-only).`
  if (p.excluded_opted_out >= p.selected) return 'Everyone in this audience has opted out of texts.'
  const parts = skipParts(p)
  return parts.length ? `No one in this audience can be texted: ${parts.join(', ')}.` : 'No one in this audience can be texted.'
}

/** "New campaign": choose number, choose who, write it, choose when; live phone preview and counts on the right. */
export function CampaignCompose() {
  const router = useRouter()
  const params = useSearchParams()
  const [id, setId] = useState<string | null>(params.get('id'))
  const [loaded, setLoaded] = useState(!params.get('id'))
  const [name, setName] = useState('')
  const [from, setFrom] = useState<string | null>(null)
  const [audience, setAudience] = useState<Audience>({})
  const [body, setBody] = useState('')
  const [media, setMedia] = useState<Media[]>([])
  const [footerOn, setFooterOn] = useState(true)
  const [footer, setFooter] = useState(DEFAULT_FOOTER)
  const [track, setTrack] = useState(true)
  const [mode, setMode] = useState<Mode>('now')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('10:00')
  const [tz, setTz] = useState('America/New_York')
  const [freq, setFreq] = useState<'daily' | 'weekly' | 'monthly'>('weekly')
  const [every, setEvery] = useState(1)
  const [until, setUntil] = useState('')
  const [ending, setEnding] = useState<'never' | 'on' | 'after'>('never')
  const [times, setTimes] = useState(5)
  const [recurOpen, setRecurOpen] = useState(false)

  const [numbers, setNumbers] = useState<NumberRow[] | null>(null)
  const [numbersErr, setNumbersErr] = useState<string | null>(null)
  const [aud, setAud] = useState<Audiences | null>(null)
  const [templates, setTemplates] = useState<{ id: string; name: string; body: string }[]>([])
  const [balance, setBalance] = useState<{ balance: string; currency: string } | null>(null)
  const [config, setConfig] = useState<any>(null)
  const [preview, setPreview] = useState<AudiencePreview | null>(null)
  // SM-22 follow-up: a failed count used to be swallowed, leaving "Counting who will get this…" forever.
  const [previewFailed, setPreviewFailed] = useState(false)
  const [previewTry, setPreviewTry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [review, setReview] = useState(false)
  const [agentWaiting, setAgentWaiting] = useState(false)
  const ta = useRef<HTMLTextAreaElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  // Fields the person has typed in. Data that arrives later (a saved campaign, a template) must never overwrite them.
  const touched = useRef({ name: false, body: false })
  const changeName = (v: string) => { touched.current.name = true; setName(v) }
  const changeBody = (v: string) => { touched.current.body = true; setBody(v) }

  useEffect(() => {
    // Text typed before the page finished hydrating sits in the DOM only: keep it.
    if (nameRef.current?.value) { touched.current.name = true; setName((n) => n || nameRef.current!.value) }
    if (ta.current?.value) { touched.current.body = true; setBody((b) => b || ta.current!.value) }
    setTz(localTz())
    const d = new Date(Date.now() + 86400000)
    setDate(d.toLocaleDateString('en-CA'))
    smsApi<{ items: NumberRow[] }>('numbers').then((r) => setNumbers(r.items)).catch((e) => setNumbersErr(e.message))
    smsApi<Audiences>('lists').then(setAud).catch(() => {})
    const pre = params.get('audience')?.match(/^(list|segment):([\w-]+)$/)
    if (pre) setAudience({ [pre[1] === 'list' ? 'lists' : 'segments']: [pre[2]] })
    // Lists/segments are made in Contacts (opened in a new tab); pick up new ones when this tab gets focus back.
    const refresh = () => { smsApi<Audiences>('lists').then(setAud).catch(() => {}) }
    window.addEventListener('focus', refresh)
    smsApi<{ items: any[] }>('templates').then((r) => {
      setTemplates(r.items)
      const t = r.items.find((x) => x.id === params.get('template'))
      if (t && !touched.current.body) setBody((b) => b || t.body)
    }).catch(() => {})
    smsApi('balance').then(setBalance).catch(() => {})
    smsApi('config').then(setConfig).catch(() => {})
    return () => window.removeEventListener('focus', refresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hydrate = useCallback((c: Campaign) => {
    if (!touched.current.name) setName(c.name)
    setFrom(c.from || null)
    setAudience(c.audience?.all || c.audience?.none ? (c.audience.all ? { all: true } : {}) : c.audience)
    if (!touched.current.body) setBody(c.body)
    setMedia((c.media ?? []).map((u) => ({ url: u, preview: u })))
    setFooterOn(!!c.footer)
    if (c.footer) setFooter(c.footer)
    setTrack(c.track_links)
    const zone = c.timezone || 'America/New_York'
    setTz(zone)
    if (c.scheduled_at) {
      const z = isoToZoned(c.scheduled_at, zone)
      setDate(z.date)
      setTime(z.time)
      setMode(c.recurrence ? 'repeat' : 'later')
    }
    if (c.recurrence) {
      setFreq(c.recurrence.freq as any)
      setEvery(c.recurrence.every)
      if (c.recurrence.count) { setEnding('after'); setTimes(c.recurrence.count) }
      else if (c.recurrence.until) { setEnding('on'); setUntil(isoToZoned(c.recurrence.until, zone).date) }
    }
    setLoaded(true)
  }, [])

  useEffect(() => {
    const cid = params.get('id')
    if (cid) smsApi<Campaign>(`campaigns/${cid}`).then(hydrate).catch((e) => { setErr(e.message); setLoaded(true) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useSmsEvents((e) => {
    if (e.type === 'campaign' && e.data?.id === id && agentWaiting && typeof e.data.body === 'string') {
      setBody(e.data.body)
      setAgentWaiting(false)
      setNote('The agent wrote a draft. Edit it as you like.')
    }
  })

  const eligible = useMemo(() => (numbers ?? []).filter((n) => n.can_text), [numbers])
  useEffect(() => {
    if (!from && eligible.length) setFrom(eligible.find((n) => n.phone_number === config?.default_from)?.phone_number ?? eligible[0]!.phone_number)
  }, [eligible, from, config])

  const audKey = JSON.stringify(audience)
  const hasAudience = !!(audience.all || audience.lists?.length || audience.segments?.length || audience.keywords?.length || audience.tags?.length || audience.contacts?.length)
  useEffect(() => {
    setPreviewFailed(false)
    if (!hasAudience) return setPreview(null)
    let live = true
    const t = setTimeout(() => smsApi('audience/preview', { body: { audience } })
      .then((p) => { if (live) setPreview(p) })
      .catch(() => { if (live) { setPreview(null); setPreviewFailed(true) } }), 200)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audKey, previewTry])

  const fullText = body.trim() + (footerOn && footer.trim() ? `\n${footer.trim()}` : '')
  const shown = track ? fullText.replace(/https?:\/\/\S+/g, 'transovo.ai/l/a1b2c3-d4e5f6') : fullText
  const seg = segments(shown)
  const isMms = media.length > 0
  const recipients = preview?.recipients ?? 0
  // Cost estimate in segments: a picture message (MMS) counts as 3 segments per person.
  const needed = recipients * (isMms ? 3 : Math.max(seg.segments, 1))
  const scheduledIso = mode === 'now' ? null : zonedToIso(date, time, tz)
  const inPast = !!scheduledIso && new Date(scheduledIso).getTime() < Date.now() + 60_000
  const ready = !!from && hasAudience && recipients > 0 && (body.trim().length > 0 || isMms) && (mode === 'now' || (!!scheduledIso && !inPast))

  function insert(text: string) {
    const el = ta.current
    if (!el) return setBody((b) => b + text)
    const [s, e] = [el.selectionStart, el.selectionEnd]
    const next = body.slice(0, s) + text + body.slice(e)
    setBody(next)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + text.length, s + text.length) })
  }

  function payload() {
    return {
      name: name.trim() || `Campaign ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
      body, from: from ?? undefined, audience: hasAudience ? audience : { none: true },
      media: media.map((m) => m.url), footer: footerOn ? footer : '', track_links: track, timezone: tz,
      scheduled_at: scheduledIso ?? '',
      recurrence: mode === 'repeat' ? { freq, every, until: ending === 'on' && until ? zonedToIso(until, '23:59', tz) : null, count: ending === 'after' ? times : null } : null,
    }
  }

  async function save(quiet = false): Promise<string | null> {
    setSaving(true)
    setErr(null)
    try {
      const c = id ? await smsApi<Campaign>(`campaigns/${id}`, { method: 'PATCH', body: payload() }) : await smsApi<Campaign>('campaigns', { body: payload() })
      if (!id) {
        setId(c.id)
        router.replace(`/app/agent-lab/sms/new?id=${c.id}`, { scroll: false })
      }
      if (!quiet) setNote('Draft saved.')
      return c.id
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save')
      return null
    } finally {
      setSaving(false)
    }
  }

  async function send() {
    const cid = await save(true)
    if (!cid) return
    try {
      await smsApi(`campaigns/${cid}/send`, { body: { scheduled_at: scheduledIso ?? undefined } })
      router.push('/app/agent-lab/sms')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send')
      setReview(false)
    }
  }

  async function upload(file: File) {
    setErr(null)
    if (file.size > 1_000_000) return setErr('Images must be under 1 MB.')
    const r = await fetch('/api/agent-lab/sms/media', { method: 'POST', headers: { 'Content-Type': file.type }, body: file })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return setErr(j.error ?? 'Upload failed')
    setMedia((m) => [...m, { url: j.url, preview: URL.createObjectURL(file) }].slice(0, 3))
  }

  if (!loaded) return <Page><Skeleton className="h-10 w-64" /><Skeleton className="h-[600px]" /></Page>

  const sampleName = preview?.sample?.name ?? null
  const steps = { from: !!from, to: hasAudience && recipients > 0, msg: body.trim().length > 0 || isMms, when: mode === 'now' || (!!scheduledIso && !inPast) }
  // SM-22: say why "Review and send" is off instead of leaving a silent disabled button.
  const blockedReason = ready
    ? null
    : !steps.from
      ? eligible.length ? 'Pick a number to send from.' : 'None of your numbers can text yet. Compliance shows what is still needed.'
      : !hasAudience
        ? 'Choose who gets this text.'
        : !preview
          ? previewFailed ? 'We couldn’t count who will get this. Try again.' : 'Counting who will get this…'
          : recipients === 0
            ? noRecipientsReason(preview)
            : !steps.msg
              ? 'Write your message.'
              : inPast
                ? 'Pick a time in the future.'
                : 'Pick a date and time.'
  const fromRow = (numbers ?? []).find((n) => n.phone_number === from)
  const perMessage = isMms ? '3 · picture message' : `${Math.max(seg.segments, 1)} segment${seg.segments > 1 ? 's' : ''}`
  const unitWord = { daily: 'day', weekly: 'week', monthly: 'month' }[freq]
  const repeatWords = `every ${every > 1 ? `${every} ` : ''}${unitWord}${every > 1 ? 's' : ''}`

  /** Phone + cost panel, pinned beside the form and again beside the review step. */
  const summaryAside = (
    <>
      <MessagePhonePreview testId="phone-preview" fromLabel={from ? formatPhone(from) : null} text={renderMerge(shown, sampleName)} media={media.map((m) => m.preview)} stamp={mode === 'now' ? undefined : whenLabel(scheduledIso, tz) || undefined} />
      <dl className="divide-y divide-border rounded-panel border border-border bg-card text-[13px]" data-testid="messages-panel">
        <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="text-muted-foreground">Recipients</dt><dd className="font-medium tabular-nums">{recipients.toLocaleString()}</dd></div>
        <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="text-muted-foreground">Segments per text</dt><dd className="tabular-nums">{perMessage}</dd></div>
        <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="font-medium">Messages needed</dt><dd className="font-semibold tabular-nums">{needed.toLocaleString()}</dd></div>
        <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="text-muted-foreground">Available (Telnyx balance)</dt><dd className="tabular-nums">{balance ? `${Number(balance.balance).toLocaleString('en-US', { style: 'currency', currency: balance.currency || 'USD' })}` : '–'}</dd></div>
      </dl>
      <p className="-mt-3 px-1 text-xs text-muted-foreground">Carriers bill per segment; a picture message counts as 3 segments. Telnyx charges come out of this balance.</p>
    </>
  )

  if (review) {
    const whenWords = mode === 'now'
      ? 'Right away, as soon as you send'
      : `${whenLabel(scheduledIso, tz)}${mode === 'repeat' ? ` — then ${repeatWords}${ending === 'on' && until ? `, until ${new Date(`${until}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ending === 'after' ? ` — ${times} sends in total` : ' — repeating until you stop it'}` : ''}`
    const section = 'grid gap-2 border-t border-border py-5 sm:grid-cols-[120px_minmax(0,1fr)_auto] sm:gap-4'
    const editBtn = <Button variant="ghost" size="sm" onClick={() => setReview(false)} className="text-primary max-md:h-11">Edit</Button>
    return (
      <Page>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <button onClick={() => setReview(false)} className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground">
              <ChevronLeft className="size-3.5" /> Back to editing
            </button>
            <h1 className="mt-1.5 text-page-title tracking-tight">Review your campaign</h1>
            <p className="mt-1 text-sm text-muted-foreground">Check everything over — nothing has been sent yet.</p>
          </div>
        </header>

        {config?.dry_run && (
          <p className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[13px] text-warning-foreground">
            <FlaskConical className="size-4 shrink-0" /><span><b>Dry run.</b> This campaign will be recorded with results, but carriers won’t receive it.</span>
          </p>
        )}

        <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0">
            <section className={section} aria-label="From">
              <h2 className="text-[13px] font-medium text-muted-foreground">From</h2>
              <div className="min-w-0 text-sm">
                <p className="font-medium tabular-nums">{formatPhone(from)}{fromRow && <span className="ml-2 rounded-[4px] bg-muted px-1.5 py-px text-[11px] font-normal text-muted-foreground">{fromRow.type === 'toll_free' ? 'Toll-free' : 'Local'}</span>}</p>
                {fromRow?.caution && <p className="mt-1 flex items-start gap-1 text-xs text-warning-foreground"><AlertTriangle className="mt-0.5 size-3 shrink-0" />{fromRow.caution}</p>}
              </div>
              {editBtn}
            </section>

            <section className={section} aria-label="Audience">
              <h2 className="text-[13px] font-medium text-muted-foreground">Audience</h2>
              <div className="min-w-0 text-sm">
                <p>{audienceLabel(audience, aud)}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground"><b className="text-foreground tabular-nums">{recipients.toLocaleString()}</b> {recipients === 1 ? 'person' : 'people'} will get this</p>
                {preview && skipSummary(preview) && <p className="mt-0.5 text-[13px] text-muted-foreground">{skipSummary(preview)} — they won't be texted.</p>}
              </div>
              {editBtn}
            </section>

            <section className={section} aria-label="Message">
              <h2 className="text-[13px] font-medium text-muted-foreground">Message</h2>
              <div className="min-w-0">
                {media.length > 0 && (
                  <div className="mb-2 flex gap-2">
                    {media.map((m) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={m.url} src={m.preview} alt="" className="size-16 rounded-md border border-border object-cover" />
                    ))}
                  </div>
                )}
                <p className="rounded-panel bg-muted/60 p-3 text-[13px] whitespace-pre-wrap">{renderMerge(shown, sampleName)}</p>
                <p className="mt-1.5 text-xs text-muted-foreground">{isMms ? 'Picture message — counts as 3 segments per person.' : `${Math.max(seg.segments, 1)} segment${seg.segments > 1 ? 's' : ''} per person${seg.encoding === 'UCS-2' ? ' · Unicode (70 characters per segment)' : ''}.`}</p>
              </div>
              {editBtn}
            </section>

            <section className={section} aria-label="When">
              <h2 className="text-[13px] font-medium text-muted-foreground">When</h2>
              <p className="min-w-0 text-sm">{whenWords}</p>
              {editBtn}
            </section>

            <section className={section} aria-label="Cost">
              <h2 className="text-[13px] font-medium text-muted-foreground">Cost</h2>
              <dl className="grid max-w-sm grid-cols-2 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Recipients</dt><dd className="text-right tabular-nums">{recipients.toLocaleString()}</dd>
                <dt className="text-muted-foreground">Segments per text</dt><dd className="text-right tabular-nums">{perMessage}</dd>
                <dt className="font-medium">Messages needed</dt><dd className="text-right font-semibold tabular-nums">{needed.toLocaleString()}</dd>
                <dt className="text-muted-foreground">Telnyx balance</dt><dd className="text-right tabular-nums">{balance ? Number(balance.balance).toLocaleString('en-US', { style: 'currency', currency: balance.currency || 'USD' }) : '–'}</dd>
              </dl>
              <span />
            </section>

            <section className="border-t border-border py-5" aria-label="Good to know">
              <h2 className="text-[13px] font-medium text-muted-foreground">Good to know</h2>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px] text-muted-foreground">
                {config?.dry_run && <li>Dry run is on: this will be recorded with results, but carriers won’t receive it.</li>}
                {!!preview?.excluded_opted_out && <li>{preview.excluded_opted_out.toLocaleString()} {preview.excluded_opted_out === 1 ? 'person who opted' : 'people who opted'} out {preview.excluded_opted_out === 1 ? 'is' : 'are'} skipped — opted-out contacts are never texted.</li>}
                {!!preview?.excluded_no_phone && <li>{preview.excluded_no_phone.toLocaleString()} {preview.excluded_no_phone === 1 ? 'person is' : 'people are'} skipped — they have no phone number, so there's nothing to text.</li>}
                {fromRow?.caution && <li>{fromRow.caution}</li>}
                {!footerOn && <li>The opt-out line is off. Carriers expect marketing texts to say how to stop them.</li>}
                <li>Anyone who replies STOP later is opted out automatically, right away.</li>
              </ul>
            </section>

            {err && <p className="mb-3 text-sm text-destructive" role="alert">{err}</p>}
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-6">
              <Button variant="outline" size="lg" onClick={() => setReview(false)} className="max-md:h-11">Back</Button>
              <Button size="lg" disabled={!ready || saving} onClick={send} className="ml-auto shadow-sm max-md:h-11" data-testid="confirm-send">
                {saving && <Loader2 className="size-4 animate-spin" />}
                {mode === 'now' ? `Send to ${recipients.toLocaleString()}` : mode === 'repeat' ? 'Schedule first send' : 'Schedule'}
              </Button>
            </div>
          </div>

          <aside className="mt-10 lg:mt-0" aria-label="Preview">
            <div className="flex flex-col gap-6 lg:sticky lg:top-6">{summaryAside}</div>
          </aside>
        </div>
      </Page>
    )
  }

  return (
    <Page>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Link href="/app/agent-lab/sms" className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground">
            <ChevronLeft className="size-3.5" /> Campaigns
          </Link>
          <h1 className="mt-1.5 text-page-title tracking-tight">{id ? 'Edit campaign' : 'New campaign'}</h1>
        </div>
        <div className="flex items-center gap-2">
          {note && <span className="text-xs text-muted-foreground" role="status">{note}</span>}
          <Button variant="outline" onClick={() => save()} disabled={saving} className="max-md:h-11">
            {saving && <Loader2 className="size-4 animate-spin" />} Save draft
          </Button>
        </div>
      </header>

      {config?.dry_run && (
        <p className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[13px] text-warning-foreground">
          <FlaskConical className="size-4 shrink-0" /><span><b>Dry run.</b> This campaign will be recorded with results, but carriers won’t receive it.</span>
        </p>
      )}

      <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <label className="flex flex-col gap-1.5 pb-6 text-[13px] text-muted-foreground">
            Campaign name <span className="sr-only">(only you see it)</span>
            <input ref={nameRef} value={name} onChange={(e) => changeName(e.target.value)} placeholder="e.g. Holiday hours" className={cn(field, 'max-w-md text-foreground')} data-testid="campaign-name" />
          </label>

          <Step n={1} title="Send from" hint="Only numbers that carriers will accept texts from are shown." done={steps.from}>
            {numbersErr && <p className="text-sm text-destructive">{numbersErr}</p>}
            {!numbers && !numbersErr && <Skeleton className="h-24" />}
            <div className="flex flex-col divide-y divide-border rounded-panel border border-border" role="radiogroup" aria-label="Sending number">
              {eligible.map((n) => (
                <label key={n.phone_number} className={cn('flex cursor-pointer items-start gap-3 px-3.5 py-3 transition-colors duration-300', from === n.phone_number ? 'bg-accent/50' : 'hover:bg-muted/50')}>
                  <input type="radio" name="from" className="mt-1 size-4 accent-primary" checked={from === n.phone_number} onChange={() => setFrom(n.phone_number)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium tabular-nums">
                      {formatPhone(n.phone_number)}
                      <span className="rounded-[4px] bg-muted px-1.5 py-px text-[11px] font-normal text-muted-foreground">{n.type === 'toll_free' ? 'Toll-free' : 'Local'}</span>
                      {config?.default_from === n.phone_number && <span className="text-[11px] font-normal text-muted-foreground">Default</span>}
                    </span>
                    <span className="block text-xs text-muted-foreground">{n.why}</span>
                    {n.caution && <span className="mt-0.5 flex items-start gap-1 text-xs text-warning-foreground"><AlertTriangle className="mt-0.5 size-3 shrink-0" />{n.caution}</span>}
                  </span>
                </label>
              ))}
              {numbers && eligible.length === 0 && <p className="px-3.5 py-3 text-sm text-muted-foreground">None of your numbers can send texts yet. See <Link className="text-primary" href="/app/agent-lab/compliance">Compliance</Link>.</p>}
            </div>
            {numbers && numbers.length > eligible.length && (
              <p className="mt-2 text-xs text-muted-foreground">{numbers.length - eligible.length} other number{numbers.length - eligible.length > 1 ? 's' : ''} can’t text yet. <Link href="/app/agent-lab/phone-numbers" className="text-primary hover:underline">Why</Link></p>
            )}
          </Step>

          <Step n={2} title="Send to" hint="Pick lists, segments, tags, keyword groups or people. Anyone in more than one is texted once." done={steps.to}>
            <AudiencePicker aud={aud} value={audience} onChange={setAudience} />
            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-dashed border-border pt-3 text-[13px]" data-testid="audience-count">
              {hasAudience && preview ? (
                <>
                  <span><b className="text-base font-semibold tabular-nums">{preview.recipients.toLocaleString()}</b> {preview.recipients === 1 ? 'person' : 'people'} will get this</span>
                  {skipSummary(preview) && <span className="text-muted-foreground">{skipSummary(preview)}</span>}
                </>
              ) : hasAudience && previewFailed ? (
                <span className="text-destructive" data-testid="audience-count-failed">
                  Couldn’t count who will get this just now.{' '}
                  <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => setPreviewTry((n) => n + 1)}>Try again</button>
                </span>
              ) : hasAudience ? (
                <span className="text-muted-foreground">Counting who will get this…</span>
              ) : (
                <span className="text-muted-foreground">Choose who gets this text.</span>
              )}
            </div>
          </Step>

          <Step n={3} title="Write your message" hint="Plain and short works best. Links are shortened so you can see who tapped them." done={steps.msg}>
            <div className="rounded-panel border border-border bg-background transition-[border-color,box-shadow] duration-300 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15">
              <textarea
                ref={ta}
                value={body}
                onChange={(e) => changeBody(e.target.value.slice(0, 1600))}
                rows={5}
                placeholder="Hi {{first_name|there}}, …"
                className="block min-h-32 w-full resize-y bg-transparent px-3.5 pt-3 text-[15px] outline-none placeholder:text-muted-foreground"
                data-testid="campaign-body"
              />
              {media.length > 0 && (
                <div className="flex gap-2 px-3.5 pb-2">
                  {media.map((m, i) => (
                    <span key={m.url} className="group relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.preview} alt="" className="size-16 rounded-md border border-border object-cover" />
                      <button aria-label="Remove image" onClick={() => setMedia(media.filter((_, j) => j !== i))} className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-foreground text-background shadow-sm"><X className="size-3" /></button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-0.5 border-t border-border px-1.5 py-1.5">
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" />}><Braces className="size-4" /> Personalize</DropdownMenuTrigger>
                  <DropdownMenuContent className="w-56">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Insert a merge field</DropdownMenuLabel>
                      {MERGE.map((m) => (
                        <DropdownMenuItem key={m.token} onClick={() => insert(m.token)}>
                          <span className="flex-1">{m.label}</span>{m.hint && <span className="text-[11px] text-muted-foreground">{m.hint}</span>}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" />}><FileText className="size-4" /> Templates</DropdownMenuTrigger>
                  <DropdownMenuContent className="w-72">
                    {templates.map((t) => (
                      <DropdownMenuItem key={t.id} onClick={() => setBody(t.body)} className="flex-col items-start gap-0">
                        <span className="text-sm">{t.name}</span><span className="line-clamp-1 text-xs text-muted-foreground">{t.body}</span>
                      </DropdownMenuItem>
                    ))}
                    {templates.length === 0 && <p className="px-1.5 py-1 text-xs text-muted-foreground">No templates yet</p>}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem disabled={!body.trim()} onClick={async () => {
                      const n = window.prompt('Template name')
                      if (!n) return
                      await smsApi('templates', { body: { name: n, body } })
                      smsApi<{ items: any[] }>('templates').then((r) => setTemplates(r.items))
                      setNote('Saved as a template.')
                    }}><Plus className="size-4" /> Save this text as a template</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Popover>
                  <PopoverTrigger render={<Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Emoji" />}><Smile className="size-4" /></PopoverTrigger>
                  <PopoverContent className="w-64 p-2">
                    <div className="grid grid-cols-8 gap-0.5">
                      {EMOJI.map((e) => <button key={e} onClick={() => insert(e)} className="grid size-7 place-items-center rounded text-lg hover:bg-muted">{e}</button>)}
                    </div>
                    <p className="mt-2 px-1 text-[11px] text-muted-foreground">Emoji switch the text to Unicode: 70 characters per segment instead of 160.</p>
                  </PopoverContent>
                </Popover>
                <label className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), 'cursor-pointer text-muted-foreground', media.length >= 3 && 'pointer-events-none opacity-50')} aria-label="Add image" title="Add an image (JPG, PNG or GIF, under 1 MB)">
                  <ImagePlus className="size-4" />
                  <input type="file" accept="image/jpeg,image/png,image/gif" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = '' }} />
                </label>
                <AiCompose onUse={(t) => { changeBody(t); ta.current?.focus() }} />
                <AgentDraft waiting={agentWaiting} onAsk={async (prompt) => {
                  const cid = id ?? (await save(true))
                  if (!cid) return
                  try { await smsApi(`campaigns/${cid}/agent_draft`, { body: { prompt } }); setAgentWaiting(true); setNote('The agent is writing a draft…'); setTimeout(() => setAgentWaiting(false), 180_000) } catch (e) { setErr((e as Error).message) }
                }} />
                <span className="ml-auto pr-2 text-xs text-muted-foreground tabular-nums" data-testid="char-counter">
                  {isMms ? `${fullText.length} / 1,600 · picture message · counts as 3 segments` : `${seg.units} / ${seg.segments > 1 ? seg.segments * seg.perSegment : seg.perSegment} · ${Math.max(seg.segments, 1)} segment${seg.segments > 1 ? 's' : ''}${seg.encoding === 'UCS-2' ? ' · Unicode' : ''}`}
                </span>
              </div>
            </div>
            {seg.encoding === 'UCS-2' && body.trim() && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-warning-foreground" role="note">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span>This message uses Unicode — an emoji or a special character — so each segment holds 70 characters instead of 160{seg.segments > 1 ? ' (67 in a longer text)' : ''}. Right now it takes {Math.max(seg.segments, 1)} segment{seg.segments > 1 ? 's' : ''} per person.</span>
              </p>
            )}
            <div className="mt-4 flex flex-col divide-y divide-border text-[13px]">
              <div className="flex items-start gap-3 py-2.5">
                <Switch checked={footerOn} onCheckedChange={setFooterOn} aria-label="Add opt-out line" className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">Add opt-out line</p>
                  {footerOn ? <input value={footer} onChange={(e) => setFooter(e.target.value)} className={cn(field, 'mt-1.5 h-8 w-full max-w-sm text-[13px]')} aria-label="Opt-out line" /> : <p className="text-xs text-warning-foreground">Carriers expect marketing texts to say how to stop them.</p>}
                </div>
              </div>
              <div className="flex items-start gap-3 py-2.5">
                <Switch checked={track} onCheckedChange={setTrack} aria-label="Shorten and track links" className="mt-0.5" />
                <div><p className="font-medium">Shorten and track links</p><p className="text-xs text-muted-foreground">Each person gets their own transovo.ai link, so you can see who tapped.</p></div>
              </div>
            </div>
          </Step>

          <Step n={4} title="When to send" done={steps.when}>
            <div className="inline-flex max-w-full flex-wrap rounded-full border border-border bg-muted/50 p-1" role="radiogroup" aria-label="When to send">
              {([['now', 'Now'], ['later', 'Later'], ['repeat', 'Recurring']] as const).map(([m, label]) => (
                <button key={m} role="radio" aria-checked={mode === m} onClick={() => { setMode(m); if (m === 'repeat' && mode !== 'repeat') setRecurOpen(true) }} className={cn('h-9 rounded-full px-5 text-sm transition-[background-color,color,box-shadow] duration-300 max-md:h-11', mode === m ? 'bg-card font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                  {label}
                </button>
              ))}
            </div>
            {mode === 'later' && (
              <div className="mt-4 flex flex-wrap items-end gap-3 text-[13px]">
                <label className="flex flex-col gap-1 text-muted-foreground">Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(field, 'text-foreground')} /></label>
                <label className="flex flex-col gap-1 text-muted-foreground">Time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={cn(field, 'text-foreground')} /></label>
                <label className="flex flex-col gap-1 text-muted-foreground">Time zone<TimezoneSelect value={tz} onChange={setTz} ariaLabel="Time zone" className="h-9 max-md:h-11" /></label>
              </div>
            )}
            {mode === 'repeat' && (
              <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-muted-foreground">
                <span>
                  First send {whenLabel(scheduledIso, tz) || '—'}, then every {every > 1 ? `${every} ` : ''}{{ daily: 'day', weekly: 'week', monthly: 'month' }[freq]}{every > 1 ? 's' : ''}
                  {ending === 'never' && ' · never ends'}
                  {ending === 'on' && ` · ends ${until ? new Date(`${until}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '…'}`}
                  {ending === 'after' && ` · ends after ${times} sends`}
                </span>
                <Button variant="outline" size="sm" onClick={() => setRecurOpen(true)} className="max-md:h-11">Change repeat</Button>
              </p>
            )}
            {inPast && <p className="mt-2 text-xs text-destructive">Pick a time in the future.</p>}
          </Step>

          {err && <p className="mb-3 text-sm text-destructive" role="alert">{err}</p>}
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-6">
            <TestSend body={body} from={from} media={media.map((m) => m.url)} footer={footerOn ? footer : ''} disabled={!body.trim() && !isMms} />
            <Button size="lg" disabled={!ready || saving} onClick={() => setReview(true)} className="ml-auto shadow-sm max-md:h-11" data-testid="review-send" aria-describedby={blockedReason ? 'review-send-reason' : undefined}>
              {mode === 'now' ? 'Review and send' : 'Review and schedule'}
            </Button>
            {blockedReason && (
              <p id="review-send-reason" className="w-full text-right text-xs text-muted-foreground" data-testid="review-send-reason">
                {blockedReason}
              </p>
            )}
          </div>
        </div>

        <aside className="mt-10 lg:mt-0" aria-label="Preview">
          <div className="flex flex-col gap-6 lg:sticky lg:top-6">{summaryAside}</div>
        </aside>
      </div>

      <Dialog open={recurOpen} onOpenChange={setRecurOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Repeat this campaign</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-4 text-[13px]">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-muted-foreground">First send<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(field, 'text-foreground')} /></label>
              <label className="flex flex-col gap-1 text-muted-foreground">Time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={cn(field, 'text-foreground')} /></label>
              <label className="flex flex-col gap-1 text-muted-foreground">Time zone<TimezoneSelect value={tz} onChange={setTz} ariaLabel="Time zone" className="h-9 max-md:h-11" /></label>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-muted-foreground">Repeat every<input type="number" min={1} max={30} value={every} onChange={(e) => setEvery(Math.max(1, Math.min(30, +e.target.value || 1)))} className={cn(field, 'w-20 text-foreground')} /></label>
              <label className="flex flex-col gap-1 text-muted-foreground"><span className="sr-only">Unit</span>
                <select value={freq} onChange={(e) => setFreq(e.target.value as typeof freq)} className={cn(field, 'pr-8 text-foreground')}>
                  <option value="daily">{every > 1 ? 'days' : 'day'}</option><option value="weekly">{every > 1 ? 'weeks' : 'week'}</option><option value="monthly">{every > 1 ? 'months' : 'month'}</option>
                </select>
              </label>
            </div>
            <div>
              <p className="mb-1.5 text-muted-foreground">Ending</p>
              <div className="inline-flex rounded-full border border-border bg-muted/50 p-1" role="radiogroup" aria-label="Ending">
                {([['never', 'Never'], ['on', 'On a date'], ['after', 'After']] as const).map(([v, label]) => (
                  <button key={v} role="radio" aria-checked={ending === v} onClick={() => setEnding(v)} className={cn('h-8 rounded-full px-3.5 text-[13px] transition-[background-color,color,box-shadow] duration-300 max-md:h-11', ending === v ? 'bg-card font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                    {label}
                  </button>
                ))}
              </div>
              {ending === 'on' && <label className="mt-3 flex flex-col gap-1 text-muted-foreground">Last day<input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={cn(field, 'w-fit text-foreground')} /></label>}
              {ending === 'after' && (
                <label className="mt-3 flex items-center gap-2 text-muted-foreground">After
                  <input type="number" min={1} max={100} value={times} onChange={(e) => setTimes(Math.max(1, Math.min(100, +e.target.value || 1)))} className={cn(field, 'w-20 text-foreground')} />
                  sends in total
                </label>
              )}
            </div>
            <p className="text-xs text-muted-foreground">Each send is its own campaign, so every run keeps its own results. You can cancel the repeats any time from the campaigns list.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecurOpen(false)}>Cancel</Button>
            <Button onClick={() => setRecurOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  )
}

function AudienceRow({ on, label, count, onClick, mono }: { on: boolean; label: React.ReactNode; count?: number; onClick: () => void; mono?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-muted/50 max-md:min-h-11">
      <span className={cn('grid size-[18px] shrink-0 place-items-center rounded-[5px] border', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-transparent')}><Check className="size-3" /></span>
      <span className={cn('min-w-0 flex-1 truncate', mono && 'font-mono text-[13px]')}>{label}</span>
      {count !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{count.toLocaleString()}</span>}
    </button>
  )
}

/** Audience as a field of removable chips with a searchable, grouped dropdown (Everyone / Lists / Segments / Keyword groups / Tags / People). */
function AudiencePicker({ aud, value, onChange }: { aud: Audiences | null; value: Audience; onChange: (a: Audience) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Contact[]>([])
  const [picked, setPicked] = useState<Record<string, Contact>>({})
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open ])

  useEffect(() => {
    if (q.trim().length < 2) return setFound([])
    const t = setTimeout(() => smsApi<{ items: Contact[] }>(`contacts?q=${encodeURIComponent(q.trim())}`).then((r) => setFound(r.items.slice(0, 8))).catch(() => {}), 200)
    return () => clearTimeout(t)
  }, [q])

  const toggle = (k: 'lists' | 'segments' | 'keywords' | 'tags' | 'contacts', v: string) => {
    const cur = value[k] ?? []
    onChange({ ...value, all: undefined, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] })
  }
  const chips: { k: 'lists' | 'segments' | 'keywords' | 'tags' | 'contacts'; v: string; label: string }[] = [
    ...(value.lists ?? []).map((v) => ({ k: 'lists' as const, v, label: aud?.items.find((l) => l.id === v)?.name ?? 'List' })),
    ...(value.segments ?? []).map((v) => ({ k: 'segments' as const, v, label: aud?.segments.find((s) => s.id === v)?.name ?? 'Segment' })),
    ...(value.keywords ?? []).map((v) => ({ k: 'keywords' as const, v, label: `Texted ${v}` })),
    ...(value.tags ?? []).map((v) => ({ k: 'tags' as const, v, label: `Tag: ${v}` })),
    ...(value.contacts ?? []).map((v) => ({ k: 'contacts' as const, v, label: picked[v]?.name || formatPhone(picked[v]?.phone) || 'Contact' })),
  ]
  const ql = q.trim().toLowerCase()
  const match = (s: string) => !ql || s.toLowerCase().includes(ql)
  const lists = (aud?.items ?? []).filter((l) => match(l.name))
  const segs = (aud?.segments ?? []).filter((g) => match(g.name))
  const kws = (aud?.keywords ?? []).filter((k) => match(k.keyword))
  const tags = (aud?.tags ?? []).filter((t) => match(t.tag))
  const peopleRows = ql.length >= 2 ? found.filter((c) => !c.opted_out) : []
  const nothing = !!ql && !lists.length && !segs.length && !kws.length && !tags.length && !peopleRows.length
  const group = (title: string) => <p className="px-3.5 pt-3 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
  const chipCls = 'inline-flex h-7 items-center gap-1 rounded-full bg-accent pr-1 pl-2.5 text-xs text-accent-foreground'
  const chipX = 'grid size-[18px] place-items-center rounded-full hover:bg-primary/10'

  return (
    <div className="flex flex-col gap-3">
      <div className="relative" ref={boxRef}>
        <div
          className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1.5 transition-[border-color,box-shadow] duration-300 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15"
          onClick={() => setOpen(true)}
        >
          {value.all && (
            <span className={chipCls}>
              All subscribers
              <button aria-label="Remove All subscribers" onClick={(e) => { e.stopPropagation(); onChange({}) }} className={chipX}><X className="size-3" /></button>
            </span>
          )}
          {chips.map((c) => (
            <span key={`${c.k}${c.v}`} className={chipCls}>
              {c.label}
              <button aria-label={`Remove ${c.label}`} onClick={(e) => { e.stopPropagation(); toggle(c.k, c.v) }} className={chipX}><X className="size-3" /></button>
            </span>
          ))}
          <span className="relative min-w-36 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-1 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onFocus={() => setOpen(true)}
              onChange={(e) => { setQ(e.target.value); setOpen(true) }}
              placeholder={chips.length || value.all ? 'Add more…' : 'Search lists, segments, tags or people'}
              className="h-8 w-full bg-transparent pr-1 pl-6 text-sm outline-none placeholder:text-muted-foreground"
              aria-label="Search audiences"
            />
          </span>
        </div>
        {open && (
          <div className="absolute inset-x-0 top-full z-20 mt-2 max-h-96 overflow-y-auto rounded-panel border border-border bg-card pb-2 shadow-lg" role="listbox" aria-label="Audiences">
            {group('Everyone')}
            <AudienceRow on={!!value.all} label="All subscribers" count={aud?.subscribed} onClick={() => onChange(value.all ? {} : { all: true })} />
            <div className={cn(value.all && 'pointer-events-none opacity-50')}>
              {lists.length > 0 && <>{group('Lists')}{lists.map((l) => <AudienceRow key={l.id} on={!!value.lists?.includes(l.id)} label={l.name} count={l.contacts} onClick={() => toggle('lists', l.id)} />)}</>}
              {segs.length > 0 && <>{group('Segments')}{segs.map((g) => <AudienceRow key={g.id} on={!!value.segments?.includes(g.id)} label={g.name} count={g.contacts} onClick={() => toggle('segments', g.id)} />)}</>}
              {kws.length > 0 && <>{group('Keyword groups')}{kws.map((k) => <AudienceRow key={k.keyword} on={!!value.keywords?.includes(k.keyword)} label={k.keyword} count={k.contacts} mono onClick={() => toggle('keywords', k.keyword)} />)}</>}
              {tags.length > 0 && <>{group('Tags')}{tags.map((t) => <AudienceRow key={t.tag} on={!!value.tags?.includes(t.tag)} label={t.tag} count={t.contacts} onClick={() => toggle('tags', t.tag)} />)}</>}
              {peopleRows.length > 0 && (
                <>
                  {group('People')}
                  {peopleRows.map((c) => {
                    const on = !!value.contacts?.includes(c.id)
                    return (
                      <div key={c.id} className="flex items-center gap-3 px-3.5 py-2 text-sm">
                        <span className="min-w-0 flex-1 truncate">{c.name || formatPhone(c.phone)}{c.name && <span className="ml-2 text-xs text-muted-foreground tabular-nums">{formatPhone(c.phone)}</span>}</span>
                        <Button size="xs" variant={on ? 'secondary' : 'outline'} onClick={() => { setPicked((p) => ({ ...p, [c.id]: c })); toggle('contacts', c.id) }}>{on ? <><Check className="size-3" /> Added</> : <><Plus className="size-3" /> Add</>}</Button>
                      </div>
                    )
                  })}
                </>
              )}
            </div>
            {nothing && <p className="px-3.5 py-3 text-sm text-muted-foreground">Nothing matches “{q.trim()}”.</p>}
            {!aud && <p className="px-3.5 py-3 text-sm text-muted-foreground">Loading audiences…</p>}
            {aud?.crm_error && <p className="px-3.5 py-3 text-sm text-warning-foreground">Lists and segments could not be loaded from Contacts. Tags and people still work.</p>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="ml-auto flex items-center gap-1">
          <a href="/app/agent-lab/contacts/segments" target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'ghost', size: 'sm' })}><Plus className="size-4" /> Create segment</a>
          <a href="/app/agent-lab/contacts/lists" target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Lists</a>
        </span>
      </div>
    </div>
  )
}

/** AI Compose: describe the offer, pick length/tone, get three written variants from the platform model (POST campaigns/compose). */
function AiCompose({ onUse }: { onUse: (text: string) => void }) {
  const [open, setOpen] = useState(false)
  const [instructions, setInstructions] = useState('')
  const [length, setLength] = useState<'short' | 'medium' | 'long'>('medium')
  const [tone, setTone] = useState('friendly')
  const [emojis, setEmojis] = useState(true)
  const [language, setLanguage] = useState('English')
  const [busy, setBusy] = useState(false)
  const [variants, setVariants] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(-1)

  async function generate() {
    setBusy(true)
    setError(null)
    try {
      const r = await smsApi<{ variants: string[] }>('campaigns/compose', { body: { instructions, length, tone, emojis, language } })
      setVariants(r.variants)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const seg3 = 'inline-flex rounded-full border border-border bg-muted/50 p-0.5'
  const segBtn = (on: boolean) => cn('h-7 rounded-full px-2.5 text-xs transition-[background-color,color,box-shadow] duration-300 max-md:h-9', on ? 'bg-card font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" />}><Sparkles className="size-4" /> AI Compose</PopoverTrigger>
      <PopoverContent className="w-[26rem] max-w-[calc(100vw-2rem)] p-3.5">
        <p className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="size-4 text-primary" /> AI Compose</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Describe what the message should say and get three versions to choose from.</p>
        <label className="mt-3 block text-[13px] font-medium">
          Instructions
          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={3}
            placeholder="Write some SMS marketing campaign ideas offering 20% off on my website"
            className="mt-1.5 w-full rounded-md border border-border bg-background p-2 text-[13px] font-normal outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className={seg3} role="radiogroup" aria-label="Length">
            {([['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']] as const).map(([v, label]) => (
              <button key={v} role="radio" aria-checked={length === v} onClick={() => setLength(v)} className={segBtn(length === v)}>{label}</button>
            ))}
          </span>
          <span className={seg3} role="radiogroup" aria-label="Tone">
            {(['friendly', 'professional', 'playful', 'urgent'] as const).map((t) => (
              <button key={t} role="radio" aria-checked={tone === t} onClick={() => setTone(t)} className={cn(segBtn(tone === t), 'capitalize')}>{t}</button>
            ))}
          </span>
          <button role="switch" aria-checked={emojis} onClick={() => setEmojis(!emojis)} className={cn(seg3, 'h-8 items-center px-2.5 text-xs max-md:h-10', emojis ? 'font-medium text-foreground' : 'text-muted-foreground')}>
            Emojis {emojis ? 'on' : 'off'}
          </button>
          <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Language" className="h-8 rounded-full border border-border bg-background px-2 text-xs outline-none max-md:h-10">
            <option>English</option><option>Spanish</option><option>French</option>
          </select>
        </div>
        <Button className="mt-3 w-full" disabled={!instructions.trim() || busy} onClick={generate}>
          {busy && <Loader2 className="size-4 animate-spin" />} {variants ? 'Generate again' : 'Generate messages'}
        </Button>
        {error && <p className="mt-2 text-xs text-destructive" role="alert">{error}</p>}
        {variants && (
          <div className="mt-3 flex flex-col gap-2">
            {variants.map((v, i) => {
              const vs = segments(v)
              return (
                <div key={i} className="rounded-panel border border-border p-2.5">
                  <p className="text-[13px] leading-snug whitespace-pre-wrap">{v}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">{vs.units} characters · {Math.max(vs.segments, 1)} segment{vs.segments > 1 ? 's' : ''}{vs.encoding === 'UCS-2' ? ' · Unicode' : ''}</p>
                  <div className="mt-1.5 flex items-center gap-1">
                    <Button size="xs" onClick={() => { onUse(v); setOpen(false) }}>Use message</Button>
                    <Button size="xs" variant="ghost" onClick={async () => { if (await copyText(v)) { setCopied(i); setTimeout(() => setCopied(-1), 1500) } }}>
                      {copied === i ? <><Check className="size-3" /> Copied</> : <><Copy className="size-3" /> Copy</>}
                    </Button>
                  </div>
                </div>
              )
            })}
            <button onClick={() => { setVariants(null); setInstructions('') }} className="self-center text-xs text-muted-foreground underline-offset-2 hover:underline">Start over</button>
          </div>
        )}
        <p className="mt-3 text-[11px] text-muted-foreground">You’re responsible for the content you generate and all messages sent.</p>
      </PopoverContent>
    </Popover>
  )
}
function AgentDraft({ waiting, onAsk }: { waiting: boolean; onAsk: (prompt: string) => void }) {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState('')
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" />}>
        {waiting ? <Loader2 className="size-4 animate-spin" /> : <Bot className="size-4" />} Draft with agent
      </PopoverTrigger>
      <PopoverContent className="w-80 p-3">
        <p className="text-[13px] font-medium">What should the text say?</p>
        <textarea value={p} onChange={(e) => setP(e.target.value)} rows={3} placeholder="Tell customers we’re open until 2pm on Christmas Eve and link to booking" className="mt-2 w-full rounded-md border border-border bg-background p-2 text-[13px] outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/15" />
        <div className="mt-2 flex justify-end"><Button size="sm" disabled={!p.trim()} onClick={() => { onAsk(p); setOpen(false) }}>Ask the agent</Button></div>
      </PopoverContent>
    </Popover>
  )
}

function TestSend({ body, from, media, footer, disabled }: { body: string; from: string | null; media: string[]; footer: string; disabled: boolean }) {
  const [to, setTo] = useState('')
  const [res, setRes] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" disabled={disabled} className="max-md:h-11" />}><Send className="size-4" /> Send a test</PopoverTrigger>
      <PopoverContent className="w-72 p-3">
        <p className="text-[13px] font-medium">Send one test text</p>
        <p className="mt-0.5 text-xs text-muted-foreground">It starts with “[Test]” and uses “Test” for the first name.</p>
        <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Your mobile number" inputMode="tel" className={cn(field, 'mt-2 w-full')} aria-label="Test number" />
        {res && <p className="mt-2 text-xs text-muted-foreground">{res}</p>}
        <div className="mt-2 flex justify-end">
          <Button size="sm" disabled={!to.trim() || busy} onClick={async () => {
            setBusy(true)
            try {
              const m = await smsApi<{ status: string; error: string | null }>('campaigns/test', { body: { to, body, from, media, footer } })
              setRes(m.status === 'sent' ? 'Sent. Check your phone.' : m.error ?? `Status: ${m.status}`)
            } catch (e) { setRes((e as Error).message) } finally { setBusy(false) }
          }}>{busy && <Loader2 className="size-4 animate-spin" />} Send test</Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
