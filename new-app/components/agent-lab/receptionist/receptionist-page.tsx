'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Headphones, Loader2, Pause, Play, Phone, PhoneOff, Mic } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { rtApi, rtEvents } from '@/lib/agent-lab/receptionist-api'
import { VoiceOrb, type OrbState } from './voice-orb'

type Cfg = Record<string, any>
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
const DAY_LABEL: Record<(typeof DAYS)[number], string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
}

function fmtPhone(n?: string | null) {
  if (!n) return '—'
  const d = String(n).replace(/\D/g, '')
  const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d
  if (ten.length === 10) return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`
  return String(n)
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 border-t border-border py-4 sm:grid-cols-[minmax(11rem,16rem)_1fr] sm:gap-8 sm:items-start">
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function Field({ value, onSave, multiline, placeholder }: { value?: string; onSave: (v: string) => void; multiline?: boolean; placeholder?: string }) {
  const [v, setV] = useState(value ?? '')
  useEffect(() => { setV(value ?? '') }, [value])
  const cls = 'w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary'
  if (multiline) {
    return <textarea className={cn(cls, 'min-h-24 resize-y')} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== (value ?? '')) onSave(v) }} />
  }
  return <input className={cls} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== (value ?? '')) onSave(v) }} />
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-md border border-border p-0.5">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} className={cn('rounded-[5px] px-2.5 py-1 text-[13px]', value === o.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function ReceptionistPage() {
  const [tab, setTab] = useState<'setup' | 'calls'>('setup')
  const [cfg, setCfg] = useState<Cfg | null>(null)
  const [voices, setVoices] = useState<any[]>([])
  const [integrations, setIntegrations] = useState<any[]>([])
  const [calls, setCalls] = useState<any[] | null>(null)
  const [open, setOpen] = useState<any | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState('')
  const [q, setQ] = useState('')

  const [orb, setOrb] = useState<OrbState>('idle')
  const [level, setLevel] = useState(0)
  const [captions, setCaptions] = useState<{ role: string; text: string }[]>([])
  const [latency, setLatency] = useState<number | null>(null)
  const [session, setSession] = useState<{ id: string; room: string } | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [micId, setMicId] = useState<string>('')
  const roomRef = useRef<any>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const rafRef = useRef(0)

  const loadCfg = useCallback(() => rtApi<{ config: Cfg }>('config').then((r) => { setCfg(r.config); setErr(null) }).catch((e) => setErr(e.message)), [])
  const loadCalls = useCallback(() => {
    const qs = new URLSearchParams()
    if (filter) qs.set('filter', filter)
    if (q) qs.set('q', q)
    return rtApi<{ items: any[] }>(`calls?${qs}`).then((r) => setCalls(r.items)).catch((e) => { setErr(e.message); setCalls([]) })
  }, [filter, q])

  useEffect(() => { loadCfg() }, [loadCfg])
  useEffect(() => { rtApi<{ items: any[] }>('voices').then((r) => setVoices(r.items)).catch(() => {}) }, [])
  useEffect(() => { rtApi<{ items: any[] }>('integrations').then((r) => setIntegrations(r.items)).catch(() => {}) }, [])
  useEffect(() => { if (tab === 'calls') loadCalls() }, [tab, loadCalls])
  useEffect(() => {
    return rtEvents((ev) => {
      if (ev.type === 'config.updated' && ev.data?.config) setCfg(ev.data.config)
      if (ev.type.startsWith('call.') || ev.type === 'voicemail.received') loadCalls()
    })
  }, [loadCalls])

  async function patch(partial: Cfg, note?: string) {
    setSaving(true)
    try {
      const r = await rtApi<{ config: Cfg }>('config', { method: 'PATCH', body: { ...partial, note: note || 'page save', changed_by: 'owner' } })
      setCfg(r.config)
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    const tick = () => {
      const a = analyserRef.current
      if (a) {
        const buf = new Uint8Array(a.fftSize)
        a.getByteTimeDomainData(buf)
        let sum = 0
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128
          sum += v * v
        }
        setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 3.2))
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [])

  async function startTest() {
    setErr(null)
    setOrb('connecting')
    setCaptions([])
    try {
      const s = await rtApi<{ id: string; room: string; url: string; token: string }>('test-session', { method: 'POST', body: {} })
      setSession({ id: s.id, room: s.room })
      const lk = await import('livekit-client')
      const room = new lk.Room()
      roomRef.current = room
      room.on(lk.RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === 'audio') {
          const el = track.attach()
          el.autoplay = true
          document.body.appendChild(el)
          const ctx = new AudioContext()
          const src = ctx.createMediaStreamSource((el as HTMLMediaElement).srcObject as MediaStream)
          const an = ctx.createAnalyser()
          an.fftSize = 1024
          src.connect(an)
          analyserRef.current = an
        }
      })
      room.on(lk.RoomEvent.TranscriptionReceived, (segs: any[], part: any) => {
        const text = (segs || []).map((x: any) => x.text || x).join(' ').trim()
        if (!text) return
        const role = part?.isAgent || String(part?.identity || '').includes('agent') ? 'Ava' : 'You'
        setCaptions((c) => [...c.slice(-8), { role, text }])
      })
      room.on(lk.RoomEvent.ParticipantAttributesChanged, () => {
        for (const p of room.remoteParticipants.values()) {
          const st = (p.attributes as any)?.['lk.agent.state']
          if (st === 'listening' || st === 'thinking' || st === 'speaking') setOrb(st)
        }
      })
      await room.connect(s.url, s.token)
      const track = await lk.createLocalAudioTrack({ deviceId: micId || undefined })
      await room.localParticipant.publishTrack(track)
      try {
        const list = await navigator.mediaDevices.enumerateDevices()
        setDevices(list.filter((d) => d.kind === 'audioinput'))
      } catch { /* ignore */ }
      setOrb('listening')
      const t0 = performance.now()
      const first = new Promise<void>((resolve) => {
        const done = () => { setLatency(Math.round(performance.now() - t0)); resolve() }
        room.once(lk.RoomEvent.TrackSubscribed, () => done())
        setTimeout(done, 8_000)
      })
      await first
    } catch (e) {
      setOrb('idle')
      setSession(null)
      setErr(e instanceof Error ? e.message : 'Could not start a test call')
    }
  }

  async function endTest() {
    const s = session
    try { await roomRef.current?.disconnect() } catch { /* ignore */ }
    roomRef.current = null
    analyserRef.current = null
    setLevel(0)
    setOrb('idle')
    setSession(null)
    if (s) {
      try { await rtApi(`test-session/${s.id}/end`, { method: 'POST', body: { transcript: captions, latency_ms_p50: latency } }) } catch { /* ignore */ }
    }
  }

  const modeLabel = cfg?.mode === 'always' ? 'Answers every call' : cfg?.mode === 'overflow' ? 'Answers overflow' : 'Answers after hours'
  const lastCaptions = captions.slice(-2)

  const hours = cfg?.business_hours || {}

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-medium text-primary">
            <Headphones className="size-3.5" aria-hidden />
            AI Receptionist
          </p>
          <h1 className="mt-2 text-3xl font-light tracking-[-0.02em] sm:text-[2.5rem] sm:leading-[1.1]">Talk to it first</h1>
          <p className="mt-2 max-w-2xl text-[15px] text-muted-foreground">
            The same receptionist that answers {fmtPhone(cfg?.phone_number)}. Settings here are the ones the agent already sets from chat — changes show up live both ways.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted-foreground">
          <span className={cn('inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1', cfg?.enabled ? 'text-foreground' : 'text-muted-foreground')}>
            <span className={cn('size-1.5 rounded-full', cfg?.enabled ? 'bg-primary' : 'bg-muted-foreground/40')} />
            {cfg?.enabled ? 'On' : 'Off'} · {modeLabel}
          </span>
          {saving && <span className="inline-flex items-center gap-1"><Loader2 className="size-3.5 animate-spin" /> Saving</span>}
        </div>
      </header>

      <div className="inline-flex gap-1 self-start rounded-md border border-border p-0.5">
        {([['setup', 'Setup'], ['calls', 'Calls']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={cn('rounded-[5px] px-3 py-1.5 text-sm', tab === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>{label}</button>
        ))}
      </div>

      {err && <p className="text-sm text-destructive">{err}</p>}

      {tab === 'setup' && (
        <>
          <section className="flex flex-col items-center px-2 py-6 sm:py-10">
            <VoiceOrb state={orb} level={level} />
            <p className="mt-3 text-xs font-medium tracking-wide text-primary uppercase">{orb === 'idle' ? 'Ready' : orb}</p>
            <div className="mt-3 min-h-12 w-full max-w-lg space-y-1 text-center">
              {lastCaptions.length === 0 && <p className="text-[13px] text-muted-foreground">Live captions appear here. Transfers need a real phone call — a browser test uses the same greeting, voice and knowledge, with no Telnyx minutes.</p>}
              {lastCaptions.map((c, i) => (
                <p key={i} className="text-[15px] text-foreground/90 fade-in">
                  <span className="text-muted-foreground">{c.role}: </span>{c.text}
                </p>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {!session ? (
                <Button onClick={startTest} disabled={orb === 'connecting'}>
                  {orb === 'connecting' ? <Loader2 className="size-4 animate-spin" /> : <Phone className="size-4" />}
                  Start test call
                </Button>
              ) : (
                <Button variant="outline" className="text-destructive" onClick={endTest}><PhoneOff className="size-4" /> End</Button>
              )}
              {devices.length > 0 && (
                <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
                  <Mic className="size-3.5" />
                  <select className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" value={micId} onChange={(e) => setMicId(e.target.value)}>
                    <option value="">Default microphone</option>
                    {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>)}
                  </select>
                </label>
              )}
              {latency != null && session && <span className="rounded-full border border-border px-2.5 py-1 text-[12px] tabular-nums text-muted-foreground">{latency} ms</span>}
            </div>
          </section>

          {cfg && (
            <div className="max-w-3xl">
              <h2 className="text-lg font-light tracking-[-0.02em]">Greeting</h2>
              <Row label="Assistant name" hint="How it introduces itself.">
                <Field value={cfg.assistant_name} onSave={(v) => patch({ assistant_name: v })} />
              </Row>
              <Row label="Open greeting" hint="Used when a custom greeting is set. If this is empty, the greeting is built from the business brain.">
                <Field multiline value={cfg.greeting} onSave={(v) => patch({ greeting: v })} placeholder="Leave empty to use the business-brain greeting" />
              </Row>
              <Row label="After-hours / closed" hint="Spoken outside hours, and when a closure is in effect.">
                <div className="space-y-2">
                  <Field multiline value={cfg.closed_greeting} onSave={(v) => patch({ closed_greeting: v })} placeholder="Closed greeting" />
                  <Field multiline value={cfg.overflow_greeting} onSave={(v) => patch({ overflow_greeting: v })} placeholder="Overflow greeting (optional)" />
                </div>
              </Row>
              <Row label="Extra instructions" hint="Phone-only. Company facts stay in the business brain.">
                <Field multiline value={cfg.extra_instructions} onSave={(v) => patch({ extra_instructions: v })} />
                <p className="mt-2 text-[13px]"><Link className="text-primary hover:underline" href="/app/agent-lab/brain">Open the business brain</Link></p>
              </Row>

              <h2 className="mt-12 text-lg font-light tracking-[-0.02em]">Voice</h2>
              <Row label="Voice" hint="GPT Live voices. Play a preview when one has been cached.">
                <ul className="divide-y divide-border rounded-md border border-border">
                  {voices.map((v) => {
                    const selected = cfg.voice === v.id
                    return (
                      <li key={v.id} className="flex items-center gap-3 px-3 py-2.5">
                        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => patch({ voice: v.id }, `voice ${v.id}`)}>
                          <span className="text-sm font-medium">{v.label}</span>
                          <span className="ml-2 text-[13px] text-muted-foreground">{v.gender} · {v.accent}</span>
                        </button>
                        <PreviewButton id={v.id} enabled={Boolean(v.has_preview)} />
                        {selected && <Check className="size-4 text-primary" aria-label="Selected" />}
                      </li>
                    )
                  })}
                </ul>
              </Row>

              <h2 className="mt-12 text-lg font-light tracking-[-0.02em]">Hours</h2>
              <Row label="When it answers" hint="Always, only outside business hours, or overflow (forwarded on busy / no-answer).">
                <Seg value={cfg.mode} options={[{ id: 'after_hours', label: 'After hours' }, { id: 'always', label: 'Always' }, { id: 'overflow', label: 'Overflow' }]} onChange={(mode) => patch({ mode })} />
              </Row>
              <Row label="Timezone">
                <Field value={cfg.timezone} onSave={(v) => patch({ timezone: v })} />
              </Row>
              <Row label="Business hours" hint="Closed days stay silent for the open greeting and booking windows.">
                <div className="space-y-2">
                  {DAYS.map((d) => {
                    const v = hours[d]
                    const closed = v == null
                    return (
                      <div key={d} className="flex flex-wrap items-center gap-2">
                        <span className="w-24 text-[13px] text-muted-foreground">{DAY_LABEL[d]}</span>
                        <button type="button" className="text-[13px] text-primary" onClick={() => patch({ business_hours: { ...hours, [d]: closed ? ['09:00', '17:00'] : null } })}>{closed ? 'Closed' : 'Open'}</button>
                        {!closed && (
                          <>
                            <input type="time" className="rounded-md border border-border bg-background px-2 py-1 text-sm" value={v[0]} onChange={(e) => patch({ business_hours: { ...hours, [d]: [e.target.value, v[1]] } })} />
                            <span className="text-muted-foreground">–</span>
                            <input type="time" className="rounded-md border border-border bg-background px-2 py-1 text-sm" value={v[1]} onChange={(e) => patch({ business_hours: { ...hours, [d]: [v[0], e.target.value] } })} />
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              </Row>
              <Row label="Closures" hint="Holidays and time off. Same list as phone closure.">
                <ClosureEditor list={cfg.closures || []} onChange={(closures) => patch({ closures })} />
              </Row>

              <h2 className="mt-12 text-lg font-light tracking-[-0.02em]">Knowledge</h2>
              <Row label="Phone-only facts" hint="Goes into the prompt. For catalogs, use the knowledge base from chat (phone kb).">
                <Field multiline value={cfg.business_info} onSave={(v) => patch({ business_info: v })} />
              </Row>
              <Row label="FAQ" hint="Short Q&A in the prompt.">
                <FaqEditor list={cfg.faq || []} onChange={(faq) => patch({ faq })} />
              </Row>
              <Row label="Knowledge base">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={Boolean((cfg.knowledge_base || {}).enabled !== false)} onChange={(e) => patch({ knowledge_base: { ...(cfg.knowledge_base || {}), enabled: e.target.checked } })} />
                  Search long documents during calls
                </label>
              </Row>

              <h2 className="mt-12 text-lg font-light tracking-[-0.02em]">Transfer & messages</h2>
              <Row label="Take a message">
                <Seg value={cfg.options?.take_message ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ options: { ...cfg.options, take_message: v === 'on' } })} />
              </Row>
              <Row label="Appointments" hint="Live books on the connected calendar (via cal / the business’s Composio connection). Request only collects a time. Link texts a booking URL.">
                <Seg value={cfg.options?.appointments || 'off'} options={[{ id: 'off', label: 'Off' }, { id: 'request', label: 'Request' }, { id: 'live', label: 'Live book' }, { id: 'link', label: 'Send link' }]} onChange={(appointments) => patch({ options: { ...cfg.options, appointments } })} />
                {(cfg.options?.appointments === 'live') && (() => {
                  const calendars = integrations.filter((i) => i.group === 'booking' && i.status === 'connected')
                  if (!calendars.length) {
                    return <p className="mt-2 text-[13px] text-muted-foreground">No calendar is connected yet, so there is nothing to book into. Live booking turns on as soon as a calendar is connected on the Connections page.</p>
                  }
                  return (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <span className="text-[13px] text-muted-foreground">Book into</span>
                      <Seg
                        value={cfg.booking?.calendar_toolkit || calendars[0].toolkit}
                        options={calendars.map((c) => ({ id: c.toolkit as string, label: c.name as string }))}
                        onChange={(calendar_toolkit) => patch({ booking: { ...cfg.booking, calendar_toolkit } })}
                      />
                    </div>
                  )
                })()}
                {(cfg.options?.appointments === 'link') && (
                  <div className="mt-2"><Field value={cfg.booking?.booking_link} onSave={(booking_link) => patch({ booking: { ...cfg.booking, booking_link } })} placeholder="https://" /></div>
                )}
              </Row>
              <Row label="Transfers" hint="Warm briefs the person who picks up. Cold connects immediately. Browser tests cannot transfer.">
                <div className="space-y-3">
                  <Seg value={cfg.options?.transfer ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ options: { ...cfg.options, transfer: v === 'on' } })} />
                  <div className="flex flex-wrap gap-3">
                    <Seg value={cfg.transfer?.mode || 'warm'} options={[{ id: 'warm', label: 'Warm' }, { id: 'cold', label: 'Cold' }]} onChange={(mode) => patch({ transfer: { ...cfg.transfer, mode } })} />
                    <Seg value={cfg.transfer?.when || 'disabled'} options={[{ id: 'disabled', label: 'When: off' }, { id: 'always', label: 'Always' }, { id: 'business_hours', label: 'Business hours' }, { id: 'after_hours', label: 'After hours' }]} onChange={(when) => patch({ transfer: { ...cfg.transfer, when } })} />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <span className="text-muted-foreground">Confirm</span>
                    <Seg value={cfg.transfer?.confirm || 'press1'} options={[{ id: 'press1', label: 'Press 1' }, { id: 'verbal', label: 'Verbal' }]} onChange={(confirm) => patch({ transfer: { ...cfg.transfer, confirm } })} />
                    <span className="text-muted-foreground">Ring</span>
                    <RingSeconds value={cfg.transfer?.ring_seconds ?? 28} onSave={(ring_seconds) => patch({ transfer: { ...cfg.transfer, ring_seconds } })} />
                  </div>
                  <Field value={cfg.transfer?.whisper} onSave={(whisper) => patch({ transfer: { ...cfg.transfer, whisper } })} placeholder="Whisper to the person taking the transfer" />
                  <TargetsEditor list={cfg.transfer?.targets || []} onChange={(targets) => patch({ transfer: { ...cfg.transfer, targets, number: targets[0]?.number || cfg.transfer?.number } })} />
                </div>
              </Row>
              <Row label="During business hours" hint="What the receptionist does if a call still reaches it while you are open.">
                <Field value={cfg.during_business_hours} onSave={(during_business_hours) => patch({ during_business_hours })} placeholder="answer" />
              </Row>
              <Row label="Emergencies">
                <Seg value={cfg.emergency?.policy || 'message'} options={[{ id: 'transfer', label: 'Transfer' }, { id: 'text', label: 'Text' }, { id: 'email', label: 'Email' }, { id: 'message', label: 'Take a message' }]} onChange={(policy) => patch({ emergency: { ...cfg.emergency, policy } })} />
              </Row>
              <Row label="Spam filter">
                <Seg value={cfg.spam?.enabled ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ spam: { ...cfg.spam, enabled: v === 'on' } })} />
              </Row>

              <h2 className="mt-12 text-lg font-light tracking-[-0.02em]">Number</h2>
              <Row label="Answers on" hint="Pick from numbers you already have. The agent will not change this on its own.">
                <AnsweringNumber value={cfg.phone_number} enabled={cfg.enabled} onNumber={(phone_number) => patch({ phone_number }, 'answering number')} onEnabled={(enabled) => patch({ enabled })} />
                <p className="mt-2 text-[13px]"><Link className="text-primary hover:underline" href="/app/agent-lab/phone-numbers">Open Phone numbers</Link></p>
              </Row>

              <h2 className="mt-12 text-lg font-light tracking-[-0.02em]">Intake</h2>
              <Row label="Standard fields">
                <div className="space-y-2">
                  {['name', 'callback_number', 'email', 'reason'].map((k) => {
                    const f = (cfg.intake?.standard || {})[k] || {}
                    const on = f.enabled !== false
                    return (
                      <div key={k} className="flex flex-wrap items-center gap-3 text-sm">
                        <button type="button" className="text-primary" onClick={() => patch({ intake: { ...cfg.intake, standard: { ...(cfg.intake?.standard || {}), [k]: { ...f, enabled: !on } } } })}>{on ? 'On' : 'Off'}</button>
                        <span className="w-36 capitalize">{k.replace('_', ' ')}</span>
                        <Seg value={f.required ? 'required' : 'optional'} options={[{ id: 'required', label: 'Required' }, { id: 'optional', label: 'Optional' }]} onChange={(v) => patch({ intake: { ...cfg.intake, standard: { ...(cfg.intake?.standard || {}), [k]: { ...f, required: v === 'required' } } } })} />
                      </div>
                    )
                  })}
                </div>
              </Row>
              <Row label="Custom questions" hint="Same fields as phone field / phone intent.">
                <CustomFields intake={cfg.intake || {}} onChange={(intake) => patch({ intake })} />
              </Row>

              <h2 className="mt-12 text-lg font-light tracking-[-0.02em]">Booking rules</h2>
              <Row label="Slot and notice" hint="The calendar service enforces real availability. These are the receptionist’s booking rules.">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {([
                    ['appointment_minutes', 'Minutes'],
                    ['buffer_minutes', 'Buffer'],
                    ['min_notice_hours', 'Min notice (h)'],
                    ['days_ahead', 'Days ahead'],
                  ] as const).map(([k, label]) => (
                    <label key={k} className="text-[13px] text-muted-foreground">
                      {label}
                      <input type="number" className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground" defaultValue={cfg.booking?.[k] ?? ''} onBlur={(e) => patch({ booking: { ...cfg.booking, [k]: Number(e.target.value) } })} />
                    </label>
                  ))}
                </div>
              </Row>

              <h2 className="mt-12 text-lg font-light tracking-[-0.02em]">Follow-up</h2>
              <Row label="Text follow-up" hint="Sends through the SMS service on a number you already have. Never buys a number.">
                <div className="space-y-2">
                  <Seg value={cfg.sms?.enabled ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ sms: { ...cfg.sms, enabled: v === 'on' } })} />
                  <Field value={cfg.sms?.from} onSave={(from) => patch({ sms: { ...cfg.sms, from } })} placeholder="From number (E.164)" />
                </div>
              </Row>
              <Row label="Notify you">
                <Seg value={cfg.notify?.when || 'off'} options={[{ id: 'off', label: 'Off' }, { id: 'urgent', label: 'Urgent' }, { id: 'messages', label: 'Messages' }, { id: 'every_call', label: 'Every call' }]} onChange={(when) => patch({ notify: { ...cfg.notify, when } })} />
              </Row>
              <Row label="After-call agent run" hint="The existing phone follow-up run. Web tests stay off unless you turn this on.">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={Boolean(cfg.after_call?.run_agent)} onChange={(e) => patch({ after_call: { ...cfg.after_call, run_agent: e.target.checked } })} />
                    Run the follow-up agent after live calls
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={Boolean(cfg.after_call?.run_on_web_test)} onChange={(e) => patch({ after_call: { ...cfg.after_call, run_on_web_test: e.target.checked } })} />
                    Also send browser test calls to the agent
                  </label>
                </div>
              </Row>
              <Row label="Follow-up instructions">
                <Followups list={cfg.after_call?.follow_ups || []} onChange={(follow_ups) => patch({ after_call: { ...cfg.after_call, follow_ups } })} />
              </Row>
            </div>
          )}
        </>
      )}

      {tab === 'calls' && (
        <CallsLog items={calls} q={q} filter={filter} onQ={setQ} onFilter={setFilter} onReload={loadCalls} open={open} setOpen={setOpen} onHandled={async (id, note) => { await rtApi(`calls/${id}/handled`, { method: 'POST', body: { note } }); loadCalls(); setOpen(null) }} />
      )}
    </div>
  )
}

function RingSeconds({ value, onSave }: { value: number; onSave: (n: number) => void }) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  return <input type="number" min={5} max={60} className="w-16 rounded-md border border-border bg-background px-2 py-1 text-sm" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { const n = Number(v); if (n !== value) onSave(n) }} />
}

function PreviewButton({ id, enabled }: { id: string; enabled: boolean }) {
  const ref = useRef<HTMLAudioElement | null>(null)
  const [on, setOn] = useState(false)
  if (!enabled) return <span className="text-[12px] text-muted-foreground">No preview yet</span>
  return (
    <button type="button" className="rounded-md border border-border p-1.5 text-muted-foreground hover:text-foreground" aria-label={on ? 'Pause preview' : 'Play preview'} onClick={async () => {
      if (!ref.current) ref.current = new Audio(`/api/agent-lab/receptionist/voices/${id}/preview`)
      if (on) { ref.current.pause(); setOn(false) }
      else { await ref.current.play(); setOn(true); ref.current.onended = () => setOn(false) }
    }}>
      {on ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
    </button>
  )
}

function ClosureEditor({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
  const [date, setDate] = useState('')
  const [name, setName] = useState('')
  return (
    <div>
      <ul className="mb-2 space-y-1 text-sm">
        {list.map((c, i) => (
          <li key={i} className="flex items-center justify-between gap-2">
            <span>{c.date || `${c.start}–${c.end}`} {c.name && `· ${c.name}`}</span>
            <button type="button" className="text-[13px] text-muted-foreground hover:text-foreground" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
        {list.length === 0 && <li className="text-muted-foreground">No closures</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input type="date" className="rounded-md border border-border bg-background px-2 py-1 text-sm" value={date} onChange={(e) => setDate(e.target.value)} />
        <input className="rounded-md border border-border bg-background px-2 py-1 text-sm" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="button" variant="outline" size="sm" disabled={!date} onClick={() => { onChange([...list, { date, name }]); setDate(''); setName('') }}>Add</Button>
      </div>
    </div>
  )
}

function FaqEditor({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
  const [q, setQ] = useState('')
  const [a, setA] = useState('')
  const items = Array.isArray(list) ? list : []
  return (
    <div>
      <ul className="mb-2 space-y-2">
        {items.map((item, i) => (
          <li key={i} className="rounded-md border border-border px-3 py-2">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-medium">{item.q || item.question || item[0]}</p>
              <button type="button" className="text-[13px] text-muted-foreground" onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
            </div>
            <p className="mt-1 text-[13px] text-muted-foreground">{item.a || item.answer || item[1]}</p>
          </li>
        ))}
      </ul>
      <div className="space-y-2">
        <input className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" placeholder="Question" value={q} onChange={(e) => setQ(e.target.value)} />
        <textarea className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" placeholder="Answer" value={a} onChange={(e) => setA(e.target.value)} />
        <Button type="button" variant="outline" size="sm" disabled={!q || !a} onClick={() => { onChange([...items, { q, a }]); setQ(''); setA('') }}>Add FAQ</Button>
      </div>
    </div>
  )
}

function TargetsEditor({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  return (
    <div>
      <ul className="mb-2 space-y-1 text-sm">
        {list.map((t, i) => (
          <li key={i} className="flex items-center justify-between gap-2">
            <span>{t.name || 'Target'} · {fmtPhone(t.number)}</span>
            <button type="button" className="text-[13px] text-muted-foreground" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
        {list.length === 0 && <li className="text-muted-foreground">No transfer targets</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input className="rounded-md border border-border bg-background px-2 py-1 text-sm" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="rounded-md border border-border bg-background px-2 py-1 text-sm" placeholder="+1…" value={number} onChange={(e) => setNumber(e.target.value)} />
        <Button type="button" variant="outline" size="sm" disabled={!number.startsWith('+')} onClick={() => { onChange([...list, { name: name || 'Target', number }]); setName(''); setNumber('') }}>Add target</Button>
      </div>
    </div>
  )
}

function AnsweringNumber({ value, enabled, onNumber, onEnabled }: { value?: string; enabled?: boolean; onNumber: (n: string) => void; onEnabled: (v: boolean) => void }) {
  const [items, setItems] = useState<any[]>([])
  useEffect(() => { rtApi<{ items: any[] }>('numbers').then((r) => setItems(r.items || [])).catch(() => {}) }, [])
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Seg value={enabled ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => onEnabled(v === 'on')} />
      <select className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" value={value || ''} onChange={(e) => onNumber(e.target.value)}>
        {value && !items.some((i) => i.phone_number === value) && <option value={value}>{fmtPhone(value)}</option>}
        {items.map((i) => <option key={i.phone_number} value={i.phone_number}>{fmtPhone(i.phone_number)}{i.answered_by === 'AI receptionist' ? ' · answering' : ''}</option>)}
      </select>
    </div>
  )
}

function CustomFields({ intake, onChange }: { intake: any; onChange: (v: any) => void }) {
  const [key, setKey] = useState('')
  const [ask, setAsk] = useState('')
  const custom = intake.custom || []
  return (
    <div>
      <ul className="mb-2 space-y-1 text-sm">
        {custom.map((f: any, i: number) => (
          <li key={f.key || i} className="flex items-center justify-between gap-2">
            <span><span className="font-medium">{f.key}</span> — {f.ask}</span>
            <button type="button" className="text-[13px] text-muted-foreground" onClick={() => onChange({ ...intake, custom: custom.filter((_: any, j: number) => j !== i) })}>Remove</button>
          </li>
        ))}
        {custom.length === 0 && <li className="text-muted-foreground">No custom fields</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input className="rounded-md border border-border bg-background px-2 py-1 text-sm" placeholder="key" value={key} onChange={(e) => setKey(e.target.value)} />
        <input className="flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm" placeholder="What should it ask?" value={ask} onChange={(e) => setAsk(e.target.value)} />
        <Button type="button" variant="outline" size="sm" disabled={!key || !ask} onClick={() => { onChange({ ...intake, custom: [...custom, { key, label: key, ask, required: false, intents: [] }] }); setKey(''); setAsk('') }}>Add field</Button>
      </div>
    </div>
  )
}

function Followups({ list, onChange }: { list: any[]; onChange: (v: any[]) => void }) {
  const [t, setT] = useState('')
  const items = (list || []).map((x) => typeof x === 'string' ? x : x.instruction || JSON.stringify(x))
  return (
    <div>
      <ul className="mb-2 space-y-1 text-sm">
        {items.map((s, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span>{s}</span>
            <button type="button" className="text-[13px] text-muted-foreground" onClick={() => onChange(list.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input className="flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm" placeholder="After every call, …" value={t} onChange={(e) => setT(e.target.value)} />
        <Button type="button" variant="outline" size="sm" disabled={!t} onClick={() => { onChange([...list, t]); setT('') }}>Add</Button>
      </div>
    </div>
  )
}

function CallsLog({ items, q, filter, onQ, onFilter, onReload, open, setOpen, onHandled }: any) {
  const [note, setNote] = useState('')
  useEffect(() => { const t = setTimeout(onReload, 200); return () => clearTimeout(t) }, [q, filter, onReload])
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input className="rounded-md border border-border bg-background px-3 py-1.5 text-sm" placeholder="Search callers or summaries" value={q} onChange={(e) => onQ(e.target.value)} />
          <select className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" value={filter} onChange={(e) => onFilter(e.target.value)}>
            <option value="">All</option>
            <option value="open">Needs action</option>
            <option value="message">Messages</option>
            <option value="transferred">Transferred</option>
            <option value="incomplete">Incomplete</option>
            <option value="web_test">Web tests</option>
          </select>
        </div>
        <ul className="divide-y divide-border border-y border-border">
          {(items || []).map((c: any) => (
            <li key={c.id}>
              <button type="button" className="flex w-full items-start justify-between gap-4 py-3 text-left hover:bg-muted/40" onClick={() => { setOpen(c); setNote(c.handled_note || '') }}>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{c.caller_name || fmtPhone(c.caller)}</p>
                  <p className="truncate text-[13px] text-muted-foreground">{c.summary || c.message || 'No summary yet'}</p>
                </div>
                <div className="shrink-0 text-right text-[12px] text-muted-foreground">
                  <p>{c.status}</p>
                  <p>{c.started_at}</p>
                </div>
              </button>
            </li>
          ))}
          {items && items.length === 0 && <li className="py-8 text-sm text-muted-foreground">No calls yet.</li>}
        </ul>
      </div>
      {open && (
        <aside className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-primary">Call</p>
          <h3 className="mt-1 text-xl font-light tracking-[-0.02em]">{open.caller_name || fmtPhone(open.caller)}</h3>
          <p className="mt-1 text-[13px] text-muted-foreground">{open.status} · {open.started_at} · {open.duration_s ?? '—'}s</p>
          {open.summary && <p className="mt-4 text-sm">{open.summary}</p>}
          {open.message && <p className="mt-3 text-sm"><span className="text-muted-foreground">Message: </span>{open.message}</p>}
          <div className="mt-4 max-h-64 space-y-1 overflow-auto text-[13px]">
            {(Array.isArray(open.transcript) ? open.transcript : []).map((t: any, i: number) => (
              <p key={i}><span className="text-muted-foreground">{t.role}: </span>{t.text}</p>
            ))}
          </div>
          <textarea className="mt-4 w-full rounded-md border border-border bg-background px-3 py-2 text-sm" placeholder="What you did" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="mt-2 flex gap-2">
            <Button size="sm" onClick={() => onHandled(open.id, note)}>Mark handled</Button>
            <Button size="sm" variant="outline" onClick={() => setOpen(null)}>Close</Button>
          </div>
        </aside>
      )}
    </div>
  )
}
