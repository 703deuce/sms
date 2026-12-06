'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, BatteryFull, Braces, Check, ChevronLeft, FileText, FlaskConical, Hash, ImagePlus, Link2, ListChecks, Loader2, Plus, Repeat,
  Search, Send, Signal, Smile, Sparkles, UserRound, Users, Wifi, X,
} from 'lucide-react'
import { Page } from '@/components/app/page-primitives'
import { Button, buttonVariants } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { formatPhone, people, segments, smsApi, useSmsEvents } from './api'
import { type Audience, type Audiences, type Campaign, TIMEZONES, audienceLabel, isoToZoned, renderMerge, whenLabel, zonedToIso } from './campaign-shared'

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
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone
    return TIMEZONES.some((t) => t.id === z) ? z : 'America/New_York'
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

  const [numbers, setNumbers] = useState<NumberRow[] | null>(null)
  const [numbersErr, setNumbersErr] = useState<string | null>(null)
  const [aud, setAud] = useState<Audiences | null>(null)
  const [templates, setTemplates] = useState<{ id: string; name: string; body: string }[]>([])
  const [balance, setBalance] = useState<{ balance: string; currency: string } | null>(null)
  const [config, setConfig] = useState<any>(null)
  const [preview, setPreview] = useState<{ recipients: number; excluded_opted_out: number; sample: { name: string | null } | null } | null>(null)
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
      if (c.recurrence.until) setUntil(isoToZoned(c.recurrence.until, zone).date)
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
  const hasAudience = !!(audience.all || audience.lists?.length || audience.segments?.length || audience.keywords?.length || audience.contacts?.length)
  useEffect(() => {
    if (!hasAudience) return setPreview(null)
    const t = setTimeout(() => smsApi('audience/preview', { body: { audience } }).then(setPreview).catch(() => {}), 200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audKey])

  const fullText = body.trim() + (footerOn && footer.trim() ? `\n${footer.trim()}` : '')
  const shown = track ? fullText.replace(/https?:\/\/\S+/g, 'transovo.ai/l/a1b2c3-d4e5f6') : fullText
  const seg = segments(shown)
  const isMms = media.length > 0
  const recipients = preview?.recipients ?? 0
  const needed = recipients * (isMms ? 1 : Math.max(seg.segments, 1))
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
      recurrence: mode === 'repeat' ? { freq, every, until: until ? zonedToIso(until, '23:59', tz) : null } : null,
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

          <Step n={2} title="Send to" hint="Pick lists, segments, keyword groups or people. Anyone in more than one is texted once." done={steps.to}>
            <AudiencePicker aud={aud} value={audience} onChange={setAudience} />
            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-dashed border-border pt-3 text-[13px]" data-testid="audience-count">
              {hasAudience && preview ? (
                <>
                  <span><b className="text-base font-semibold tabular-nums">{preview.recipients.toLocaleString()}</b> {preview.recipients === 1 ? 'person' : 'people'} will get this</span>
                  {preview.excluded_opted_out > 0 && <span className="text-muted-foreground">{preview.excluded_opted_out.toLocaleString()} skipped (opted out)</span>}
                </>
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
                <AgentDraft waiting={agentWaiting} onAsk={async (prompt) => {
                  const cid = id ?? (await save(true))
                  if (!cid) return
                  try { await smsApi(`campaigns/${cid}/agent_draft`, { body: { prompt } }); setAgentWaiting(true); setNote('The agent is writing a draft…'); setTimeout(() => setAgentWaiting(false), 180_000) } catch (e) { setErr((e as Error).message) }
                }} />
                <span className="ml-auto pr-2 text-xs text-muted-foreground tabular-nums" data-testid="char-counter">
                  {isMms ? `${fullText.length} / 1,600 · picture message` : `${seg.units} / ${seg.segments > 1 ? seg.segments * seg.perSegment : seg.perSegment} · ${Math.max(seg.segments, 1)} segment${seg.segments > 1 ? 's' : ''}${seg.encoding === 'UCS-2' ? ' · Unicode' : ''}`}
                </span>
              </div>
            </div>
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
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="When to send">
              {([['now', 'Send now', Send], ['later', 'Schedule', ListChecks], ['repeat', 'Repeat', Repeat]] as const).map(([m, label, Icon]) => (
                <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cn('flex items-center gap-2.5 rounded-panel border px-3.5 py-3 text-left text-sm transition-[border-color,background-color] duration-300 max-md:min-h-11', mode === m ? 'border-primary bg-accent/50 text-foreground' : 'border-border text-muted-foreground hover:border-primary/25 hover:text-foreground')}>
                  <Icon className={cn('size-4', mode === m && 'text-primary')} /> {label}
                </button>
              ))}
            </div>
            {mode !== 'now' && (
              <div className="mt-4 flex flex-wrap items-end gap-3 text-[13px]">
                <label className="flex flex-col gap-1 text-muted-foreground">{mode === 'repeat' ? 'First send' : 'Date'}<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(field, 'text-foreground')} /></label>
                <label className="flex flex-col gap-1 text-muted-foreground">Time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={cn(field, 'text-foreground')} /></label>
                <label className="flex flex-col gap-1 text-muted-foreground">Time zone
                  <select value={tz} onChange={(e) => setTz(e.target.value)} className={cn(field, 'pr-8 text-foreground')}>{TIMEZONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
                </label>
              </div>
            )}
            {mode === 'repeat' && (
              <div className="mt-3 flex flex-wrap items-end gap-3 text-[13px]">
                <label className="flex flex-col gap-1 text-muted-foreground">Every<input type="number" min={1} max={30} value={every} onChange={(e) => setEvery(Math.max(1, Math.min(30, +e.target.value || 1)))} className={cn(field, 'w-20 text-foreground')} /></label>
                <label className="flex flex-col gap-1 text-muted-foreground"><span className="sr-only">Unit</span>
                  <select value={freq} onChange={(e) => setFreq(e.target.value as any)} className={cn(field, 'pr-8 text-foreground')}>
                    <option value="daily">{every > 1 ? 'days' : 'day'}</option><option value="weekly">{every > 1 ? 'weeks' : 'week'}</option><option value="monthly">{every > 1 ? 'months' : 'month'}</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-muted-foreground">Ends (optional)<input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={cn(field, 'text-foreground')} /></label>
              </div>
            )}
            {inPast && <p className="mt-2 text-xs text-destructive">Pick a time in the future.</p>}
          </Step>

          {err && <p className="mb-3 text-sm text-destructive" role="alert">{err}</p>}
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-6">
            <TestSend body={body} from={from} media={media.map((m) => m.url)} footer={footerOn ? footer : ''} disabled={!body.trim() && !isMms} />
            <Button size="lg" disabled={!ready || saving} onClick={() => setReview(true)} className="ml-auto shadow-sm max-md:h-11" data-testid="review-send">
              {mode === 'now' ? 'Review and send' : 'Review and schedule'}
            </Button>
          </div>
        </div>

        <aside className="mt-10 lg:mt-0" aria-label="Preview">
          <div className="flex flex-col gap-6 lg:sticky lg:top-6">
            <PhonePreview from={from} text={renderMerge(shown, sampleName)} media={media.map((m) => m.preview)} when={mode === 'now' ? null : scheduledIso} tz={tz} />
            <dl className="divide-y divide-border rounded-panel border border-border bg-card text-[13px]" data-testid="messages-panel">
              <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="text-muted-foreground">Recipients</dt><dd className="font-medium tabular-nums">{recipients.toLocaleString()}</dd></div>
              <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="text-muted-foreground">{isMms ? 'Picture messages each' : 'Segments per text'}</dt><dd className="tabular-nums">{isMms ? 1 : Math.max(seg.segments, 1)}</dd></div>
              <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="font-medium">Messages needed</dt><dd className="font-semibold tabular-nums">{needed.toLocaleString()}</dd></div>
              <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="text-muted-foreground">Available (Telnyx balance)</dt><dd className="tabular-nums">{balance ? `${Number(balance.balance).toLocaleString('en-US', { style: 'currency', currency: balance.currency || 'USD' })}` : '–'}</dd></div>
            </dl>
            <p className="-mt-3 px-1 text-xs text-muted-foreground">Carriers bill per segment (or per picture message). Telnyx charges come out of this balance.</p>
          </div>
        </aside>
      </div>

      <Dialog open={review} onOpenChange={setReview}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{mode === 'now' ? 'Send this campaign?' : 'Schedule this campaign?'}</DialogTitle></DialogHeader>
          <dl className="grid grid-cols-[92px_1fr] gap-x-3 gap-y-2.5 text-[13px]">
            <dt className="text-muted-foreground">From</dt><dd className="tabular-nums">{formatPhone(from)}</dd>
            <dt className="text-muted-foreground">To</dt><dd>{audienceLabel(audience, aud)}<span className="block text-xs text-muted-foreground">{people(recipients)}{preview?.excluded_opted_out ? `, ${preview.excluded_opted_out} opted out (skipped)` : ''}</span></dd>
            <dt className="text-muted-foreground">When</dt><dd>{mode === 'now' ? 'Right away' : whenLabel(scheduledIso, tz)}{mode === 'repeat' && `, then every ${every > 1 ? `${every} ` : ''}${{ daily: 'day', weekly: 'week', monthly: 'month' }[freq]}${every > 1 ? 's' : ''}`}</dd>
            <dt className="text-muted-foreground">Messages</dt><dd className="tabular-nums">{needed.toLocaleString()}</dd>
          </dl>
          <p className="rounded-panel bg-muted/60 p-3 text-[13px] whitespace-pre-wrap">{renderMerge(shown, sampleName)}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReview(false)}>Back</Button>
            <Button onClick={send} disabled={saving} data-testid="confirm-send">{saving && <Loader2 className="size-4 animate-spin" />}{mode === 'now' ? `Send to ${recipients.toLocaleString()}` : 'Schedule'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  )
}

function AudiencePicker({ aud, value, onChange }: { aud: Audiences | null; value: Audience; onChange: (a: Audience) => void }) {
  const [tab, setTab] = useState<'lists' | 'segments' | 'keywords' | 'contacts'>('lists')
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Contact[]>([])
  const [picked, setPicked] = useState<Record<string, Contact>>({})
  useEffect(() => {
    if (tab !== 'contacts') return
    const t = setTimeout(() => smsApi<{ items: Contact[] }>(`contacts?q=${encodeURIComponent(q)}`).then((r) => setFound(r.items.slice(0, 30))).catch(() => {}), 200)
    return () => clearTimeout(t)
  }, [q, tab])
  const toggle = (k: 'lists' | 'segments' | 'keywords' | 'contacts', v: string) => {
    const cur = value[k] ?? []
    onChange({ ...value, all: undefined, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] })
  }
  const chips: { k: 'lists' | 'segments' | 'keywords' | 'contacts'; v: string; label: string }[] = [
    ...(value.lists ?? []).map((v) => ({ k: 'lists' as const, v, label: aud?.items.find((l) => l.id === v)?.name ?? 'List' })),
    ...(value.segments ?? []).map((v) => ({ k: 'segments' as const, v, label: aud?.segments.find((s) => s.id === v)?.name ?? 'Segment' })),
    ...(value.keywords ?? []).map((v) => ({ k: 'keywords' as const, v, label: `Texted ${v}` })),
    ...(value.contacts ?? []).map((v) => ({ k: 'contacts' as const, v, label: picked[v]?.name || formatPhone(picked[v]?.phone) || 'Contact' })),
  ]
  const TABS = [
    { id: 'lists', label: 'Lists', icon: Users, n: aud?.items.length },
    { id: 'segments', label: 'Segments', icon: ListChecks, n: aud?.segments.length },
    { id: 'keywords', label: 'Keywords', icon: Hash, n: aud?.keywords.length },
    { id: 'contacts', label: 'Contacts', icon: UserRound },
  ] as const
  const row = 'flex cursor-pointer items-center gap-3 px-3.5 py-2.5 text-sm transition-colors hover:bg-muted/50'
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1 border-b border-border" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn('-mb-px flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-[13px] transition-colors duration-300 max-md:min-h-11', tab === t.id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            <t.icon className="size-3.5" /> {t.label}{'n' in t && t.n !== undefined && <span className="text-xs tabular-nums opacity-60">{t.n}</span>}
          </button>
        ))}
        <label className="ml-auto flex cursor-pointer items-center gap-2 py-2 text-[13px] text-muted-foreground">
          <input type="checkbox" className="size-4 accent-primary" checked={!!value.all} onChange={(e) => onChange(e.target.checked ? { all: true } : {})} />
          All subscribers{aud ? ` (${aud.subscribed.toLocaleString()})` : ''}
        </label>
      </div>
      <div className={cn('max-h-64 overflow-y-auto rounded-panel border border-border', value.all && 'pointer-events-none opacity-50')}>
        {tab === 'lists' && (
          <ul className="divide-y divide-border">
            {aud?.items.map((l) => (
              <li key={l.id}><label className={row}><input type="checkbox" className="size-4 accent-primary" checked={!!value.lists?.includes(l.id)} onChange={() => toggle('lists', l.id)} /><span className="flex-1 truncate">{l.name}</span><span className="text-xs text-muted-foreground tabular-nums">{l.contacts.toLocaleString()}</span></label></li>
            ))}
            {aud && !aud.items.length && <li className="px-3.5 py-4 text-sm text-muted-foreground">No lists yet. <Link href="/app/agent-lab/sms?tab=audiences" className="text-primary">Create one</Link></li>}
          </ul>
        )}
        {tab === 'segments' && (
          <ul className="divide-y divide-border">
            {aud?.segments.map((g) => (
              <li key={g.id}><label className={row}><input type="checkbox" className="size-4 accent-primary" checked={!!value.segments?.includes(g.id)} onChange={() => toggle('segments', g.id)} /><span className="flex-1 truncate">{g.name}</span><span className="text-xs text-muted-foreground tabular-nums">{g.contacts.toLocaleString()}</span></label></li>
            ))}
            {aud && !aud.segments.length && <li className="px-3.5 py-4 text-sm text-muted-foreground">No segments yet.</li>}
          </ul>
        )}
        {tab === 'keywords' && (
          <ul className="divide-y divide-border">
            {aud?.keywords.map((k) => (
              <li key={k.keyword}><label className={row}><input type="checkbox" className="size-4 accent-primary" checked={!!value.keywords?.includes(k.keyword)} onChange={() => toggle('keywords', k.keyword)} /><span className="flex-1 font-mono text-[13px]">{k.keyword}</span><span className="text-xs text-muted-foreground tabular-nums">{k.contacts.toLocaleString()}</span></label></li>
            ))}
            {aud && !aud.keywords.length && <li className="px-3.5 py-4 text-sm text-muted-foreground">No keywords yet. <Link href="/app/agent-lab/sms?tab=keywords" className="text-primary">Add one</Link></li>}
          </ul>
        )}
        {tab === 'contacts' && (
          <div>
            <div className="relative border-b border-border">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, number or tag" className="h-10 w-full bg-transparent pr-3 pl-9 text-sm outline-none" aria-label="Search contacts" />
            </div>
            <ul className="divide-y divide-border">
              {found.map((c) => {
                const on = !!value.contacts?.includes(c.id)
                return (
                  <li key={c.id} className="flex items-center gap-3 px-3.5 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{c.name || formatPhone(c.phone)}{c.name && <span className="ml-2 text-xs text-muted-foreground tabular-nums">{formatPhone(c.phone)}</span>}</span>
                    {c.opted_out ? <span className="text-xs text-muted-foreground">Opted out</span> : (
                      <Button size="xs" variant={on ? 'secondary' : 'outline'} onClick={() => { setPicked((p) => ({ ...p, [c.id]: c })); toggle('contacts', c.id) }}>{on ? <><Check className="size-3" /> Added</> : <><Plus className="size-3" /> Add</>}</Button>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {chips.map((c) => (
          <span key={`${c.k}${c.v}`} className="inline-flex h-6 items-center gap-1 rounded-full bg-accent pr-1 pl-2.5 text-xs text-accent-foreground">
            {c.label}<button aria-label={`Remove ${c.label}`} onClick={() => toggle(c.k, c.v)} className="grid size-4 place-items-center rounded-full hover:bg-primary/10"><X className="size-3" /></button>
          </span>
        ))}
        <span className="ml-auto flex items-center gap-1">
          <a href="/app/agent-lab/contacts/segments" target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'ghost', size: 'sm' })}><Plus className="size-4" /> Create segment</a>
          <a href="/app/agent-lab/contacts/lists" target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Lists</a>
        </span>
      </div>
    </div>
  )
}

function AgentDraft({ waiting, onAsk }: { waiting: boolean; onAsk: (prompt: string) => void }) {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState('')
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" />}>
        {waiting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Draft with agent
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

/** Live phone preview: the product is the picture (S7); the page's one Harbor gradient sits behind it as light (S2); it floats, so it gets the long navy shadow (S5). */
function PhonePreview({ from, text, media, when, tz }: { from: string | null; text: string; media: string[]; when: string | null; tz: string }) {
  const stamp = when ? whenLabel(when, tz) : 'Today ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const linked = text.split(/(transovo\.ai\/l\/\S+)/g)
  return (
    <div className="relative mx-auto w-full max-w-[300px]" data-testid="phone-preview">
      <div aria-hidden className="pointer-events-none absolute -inset-x-10 top-10 bottom-6 rotate-[-8deg] rounded-full bg-brand-gradient opacity-[0.22] blur-3xl" />
      <div className="relative rounded-[2.8rem] bg-foreground p-[9px] shadow-lg ring-1 ring-foreground/10">
        <div className="relative flex h-[540px] flex-col overflow-hidden rounded-[2.3rem] bg-card">
          <div aria-hidden className="absolute top-2.5 left-1/2 h-[26px] w-[92px] -translate-x-1/2 rounded-full bg-foreground" />
          <div className="flex items-center justify-between px-7 pt-3.5 text-[12px] font-semibold text-foreground">
            <span>9:41</span>
            <span className="flex items-center gap-1"><Signal className="size-3.5" /><Wifi className="size-3.5" /><BatteryFull className="size-4" /></span>
          </div>
          <div className="mt-5 flex flex-col items-center border-b border-border/70 pb-2.5">
            <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><UserRound className="size-5" /></span>
            <span className="mt-1 text-[11px] text-foreground tabular-nums">{from ? formatPhone(from) : 'Your number'}</span>
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-3">
            <p className="mb-2 text-center text-[10px] text-muted-foreground">Text Message · {stamp}</p>
            {media.map((m) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={m} src={m} alt="" className="mb-1 max-h-44 w-[78%] rounded-[1.1rem] object-cover" />
            ))}
            {text.trim() ? (
              <div className="w-fit max-w-[82%] rounded-[1.15rem] rounded-bl-[0.35rem] bg-muted px-3 py-2 text-[13px] leading-snug whitespace-pre-wrap text-foreground">
                {linked.map((part, i) => (/^transovo\.ai\/l\//.test(part) ? <span key={i} className="text-primary underline underline-offset-2">{part}</span> : part))}
              </div>
            ) : (
              <div className="h-9 w-40 rounded-[1.15rem] bg-muted/70" aria-label="Empty message" />
            )}
          </div>
          <div className="flex items-center gap-2 px-3 pt-1 pb-5">
            <span className="grid size-7 place-items-center rounded-full bg-muted text-muted-foreground"><Plus className="size-3.5" /></span>
            <span className="flex h-8 flex-1 items-center rounded-full border border-border px-3 text-[12px] text-muted-foreground">Text Message</span>
          </div>
        </div>
      </div>
      <p className="relative mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><Link2 className="size-3" /> Preview for one person; names fill in per recipient.</p>
    </div>
  )
}
