'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Loader2, Mic, Phone, PhoneOff } from 'lucide-react'
import { ReceptionistFrame, Card } from './frame'
import { Button, Status, Seg, TOOLKIT_LABEL, fmtPhone, useReceptionistConfig, type Cfg } from './shared'
import { VoiceOrb, type OrbState } from './voice-orb'
import { SetupWizard, ReviewPanel, apptWords, modeWords } from './setup-wizard'
import { useBookingHealth } from './knowledge-page'
import { rtApi } from '@/lib/agent-lab/receptionist-api'

type SetupState = {
  wizard_completed: boolean
  completed_at?: string
  has_draft?: boolean
  steps: Record<string, boolean>
}

const CHECKLIST: { key: string; label: string; done: string; todo: string; href: string }[] = [
  { key: 'teach', label: 'Teach it', done: 'It knows your business facts and FAQs', todo: 'Add your website, facts and FAQs', href: '/app/agent-lab/receptionist/knowledge' },
  { key: 'voice', label: 'Voice & name', done: 'Name and voice are set', todo: 'Pick a name and a voice', href: '/app/agent-lab/receptionist/greeting' },
  { key: 'greeting', label: 'Greeting', done: 'Callers hear your greeting', todo: 'Write the greeting callers will hear', href: '/app/agent-lab/receptionist/greeting' },
  { key: 'hours', label: 'Hours & when it answers', done: 'Answering hours are set', todo: 'Set when it answers', href: '/app/agent-lab/receptionist/greeting' },
  { key: 'intake', label: 'What it collects', done: 'Caller details are collected', todo: 'Choose what it asks callers', href: '/app/agent-lab/receptionist/knowledge' },
  { key: 'booking', label: 'Booking', done: 'Booking is set up', todo: 'Decide how callers book', href: '/app/agent-lab/receptionist/knowledge' },
  { key: 'transfers', label: 'Transfers', done: 'It can hand calls to a person', todo: 'Add someone it can transfer to', href: '/app/agent-lab/receptionist/greeting' },
]

export function OverviewPage() {
  const { cfg, live, hasDraft, err, saving, patch, publish, discardDraft } = useReceptionistConfig()
  const [setup, setSetup] = useState<SetupState | null>(null)
  const [setupKnown, setSetupKnown] = useState(false)

  useEffect(() => {
    rtApi<SetupState>('setup')
      .then((r) => { setSetup(r); setSetupKnown(true) })
      .catch(() => { setSetup({ wizard_completed: true, steps: {} }); setSetupKnown(true) })
  }, [])

  const inWizard = setupKnown && setup && !setup.wizard_completed
  const modeLabel = live?.mode === 'always' ? 'Answers every call' : live?.mode === 'overflow' ? 'Answers overflow' : 'Answers after hours'

  return (
    <ReceptionistFrame
      title="AI Receptionist"
      subtitle="One receptionist answers every number on your phone line, with one shared setup. Edits save as a draft — callers keep hearing the live setup until you publish."
      actions={
        cfg && (
          <div className="flex flex-wrap items-center gap-3">
            <Seg value={cfg.enabled ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ enabled: v === 'on' })} />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[13px]">
              <span className={`size-1.5 rounded-full ${live?.enabled ? 'bg-primary' : 'bg-muted-foreground/40'}`} />
              {modeLabel}
            </span>
            {hasDraft && <span className="rounded-full border border-primary/30 bg-primary/5 px-2.5 py-1 text-[13px]">You have unpublished changes</span>}
          </div>
        )
      }
    >
      <Status err={err} saving={saving} />
      <div className="space-y-6">
        {/* The tiles and the numbers card are the settled Overview: they stay
            on the page whether or not the setup wizard is still open. The
            wizard (or the finished checklist) sits below them — it never
            replaces them. */}
        {live && <CapabilityTiles live={live} />}
        <AssignmentCard live={live} draftNumber={cfg?.phone_number} onNumber={(phone_number) => patch({ phone_number }, 'receptionist number')} />
        {inWizard && cfg ? (
          <>
            <SetupWizard
              cfg={cfg}
              patch={patch}
              publish={publish}
              onComplete={() => setSetup((s) => (s ? { ...s, wizard_completed: true } : s))}
              testCall={<TestConsole assistantName={cfg.assistant_name} />}
            />
            <TestConsoleCard assistantName={cfg.assistant_name} />
          </>
        ) : (
          <>
            {setup && <ChecklistCard setup={setup} hasDraft={hasDraft} />}
            {hasDraft && cfg && (
              <Card id="review" title="Review & make live" hint="This is your draft, in caller terms. Publishing replaces what callers hear on the very next call.">
                <ReviewPanel cfg={cfg} />
                <div className="flex flex-wrap items-center gap-3">
                  <Button onClick={() => publish()}>Make it live</Button>
                  <Button variant="outline" onClick={() => discardDraft()}>Discard draft</Button>
                </div>
              </Card>
            )}
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
              <TestConsoleCard assistantName={live?.assistant_name} />
              <RecentCallsCard />
            </div>
          </>
        )}
      </div>
    </ReceptionistFrame>
  )
}

/* ---------------- Setup checklist (after the wizard) ---------------- */

function ChecklistCard({ setup, hasDraft }: { setup: SetupState; hasDraft: boolean }) {
  return (
    <Card title="Setup checklist" hint="Your receptionist is set up. Reopen any step to change it — changes save as a draft until you make them live.">
      <ul className="divide-y divide-border">
        {CHECKLIST.map((row) => {
          const done = Boolean(setup.steps?.[row.key])
          return (
            <li key={row.key}>
              <Link href={row.href} className="flex items-center gap-3 py-3 hover:bg-muted/40">
                <span className={`flex size-6 shrink-0 items-center justify-center rounded-full ${done ? 'bg-primary/10 text-primary' : 'border border-border text-muted-foreground'}`}>
                  {done ? <Check className="size-3.5" /> : <span className="size-1.5 rounded-full bg-current" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{row.label}</span>
                  <span className="block text-sm text-muted-foreground">{done ? row.done : row.todo}</span>
                </span>
                <span className="shrink-0 text-sm text-primary">{done ? 'Open' : 'Set up'}</span>
              </Link>
            </li>
          )
        })}
      </ul>
      {hasDraft && (
        <p className="text-[15px]">
          You have changes that aren’t live yet. <a className="text-primary hover:underline" href="#review">Review &amp; make live</a>
        </p>
      )}
    </Card>
  )
}

/* ---------------- Capability tiles (live state, in words) ---------------- */

function CapabilityTiles({ live }: { live: Cfg }) {
  const { health } = useBookingHealth()
  // null = the integrations list hasn't answered (or failed): it proves
  // nothing either way, so it is only allowed to speak once it has loaded.
  const [integrations, setIntegrations] = useState<any[] | null>(null)
  useEffect(() => { rtApi<{ items: any[] }>('integrations').then((r) => setIntegrations(r.items || [])).catch(() => {}) }, [])

  const booking = live.booking || {}
  const toolkit = (booking.calendar_toolkit as string) || 'microsoft'
  const apptMode = typeof live.options?.appointments === 'string' ? live.options.appointments : live.options?.appointments ? 'live' : 'off'
  const toolkitConnected = toolkit === 'microsoft' || toolkit === 'cal' || (integrations !== null && integrations.some((i) => i.group === 'booking' && i.toolkit === toolkit && i.status === 'connected'))
  const healthItem = health?.items?.[toolkit]

  // Booking health is the authority on whether live booking can reach the
  // chosen calendar — when it has an answer for this toolkit it wins. The
  // "isn't connected" state is only claimed when the integrations list
  // actually loaded and says so.
  let appointmentsTile: { state: string; href: string; cta: string } | null = null
  if (apptMode === 'live' && healthItem) {
    appointmentsTile = {
      state: healthItem.ok ? `On — live-books into ${TOOLKIT_LABEL[toolkit]}` : `Live booking can’t reach ${TOOLKIT_LABEL[toolkit]} right now`,
      href: '/app/agent-lab/receptionist/knowledge',
      cta: 'Open',
    }
  } else if (apptMode === 'live' && integrations !== null && !toolkitConnected) {
    appointmentsTile = {
      state: `${TOOLKIT_LABEL[toolkit] || 'Your calendar'} isn’t connected, so live booking can’t happen yet`,
      href: '/app/agent-lab/connections',
      cta: 'Connect it',
    }
  } else if (apptMode === 'live') {
    appointmentsTile = {
      state: `On — ${apptWords(live.options?.appointments, toolkit)}`,
      href: '/app/agent-lab/receptionist/knowledge',
      cta: 'Open',
    }
  }

  const tiles: { name: string; state: string; teach: string; href: string; cta: string }[] = [
    {
      name: 'Greeting',
      state: live.enabled === false ? 'Off — the receptionist is switched off' : live.greeting ? 'On — callers hear your written greeting' : 'On — the greeting is built from your Business Brain',
      teach: 'The exact words callers hear first.',
      href: '/app/agent-lab/receptionist/greeting',
      cta: 'Open',
    },
    {
      name: 'Knowledge & FAQs',
      state: `${(live.faq || []).length} FAQs · ${(live.business_info || '').trim() ? 'phone facts added' : 'no phone facts yet'} · knowledge base ${live.knowledge_base?.enabled === false ? 'off' : 'on'}`,
      teach: 'The facts and answers it uses on calls.',
      href: '/app/agent-lab/receptionist/knowledge',
      cta: 'Open',
    },
    {
      name: 'Appointments',
      state: appointmentsTile?.state ?? (apptMode === 'off' ? 'Off — callers can’t book' : `On — it ${apptWords(live.options?.appointments, toolkit)}`),
      teach: 'How callers book while they’re on the phone.',
      href: appointmentsTile?.href ?? '/app/agent-lab/receptionist/knowledge',
      cta: appointmentsTile?.cta ?? 'Open',
    },
    {
      name: 'Transfers',
      state: live.options?.transfer ? `On — ${(live.transfer?.targets || []).length} target${(live.transfer?.targets || []).length === 1 ? '' : 's'} it can hand calls to` : 'Off — callers can’t be transferred to a person',
      teach: 'Hand a call to a person when the caller needs one.',
      href: '/app/agent-lab/receptionist/greeting',
      cta: 'Open',
    },
    {
      name: 'Take a message',
      state: live.options?.take_message ? 'On — messages are taken and sent to you' : 'Off — no messages are taken',
      teach: 'A message is taken whenever it can’t help another way.',
      href: '/app/agent-lab/receptionist/knowledge',
      cta: 'Open',
    },
    {
      name: 'Spam filter',
      state: live.spam?.enabled ? 'On — robocalls are ended and marked as spam' : 'Off — every call is treated as a real caller',
      teach: 'Robocalls and telemarketers are cut off early.',
      href: '/app/agent-lab/receptionist/follow-up',
      cta: 'Open',
    },
    {
      name: 'After-call follow-up',
      state: live.after_call?.run_agent ? 'On — your agent follows up after each call' : 'Off — calls end with the call record only',
      teach: 'Summaries, bookings and follow-ups handled after hang-up.',
      href: '/app/agent-lab/receptionist/follow-up',
      cta: 'Open',
    },
  ]

  return (
    <section>
      <h2 className="text-xl font-light tracking-[-0.02em] sm:text-[1.35rem]">What your receptionist can do</h2>
      <p className="mt-1 text-[15px] text-muted-foreground">Live state, in plain words — this is what callers get right now{live.mode ? `, and it ${modeWords(live.mode)}` : ''}.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((t) => (
          <Link key={t.name} href={t.href} className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
            <p className="text-[15px] font-medium">{t.name}</p>
            <p className="mt-1.5 text-sm font-medium text-primary">{t.state}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t.teach}</p>
            <p className="mt-3 text-sm text-primary group-hover:underline">{t.cta} →</p>
          </Link>
        ))}
      </div>
    </section>
  )
}

/* ---------------- Assignment (truthful) ---------------- */

function AssignmentCard({ live, draftNumber, onNumber }: { live: Cfg | null; draftNumber?: string; onNumber: (n: string) => void }) {
  // null = no answer yet. A failed load is never treated as "this line has
  // no numbers": it retries once on its own, then says so in words with a
  // Try again button. "No numbers found" is only shown when a load actually
  // succeeded and came back empty — and a list that did load is never
  // thrown away by a later failed refresh.
  const [items, setItems] = useState<any[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const load = useCallback(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await rtApi<{ items: any[] }>('numbers')
        setItems(r.items || [])
        setLoadFailed(false)
        return
      } catch {
        if (attempt === 0) await new Promise((res) => setTimeout(res, 1500))
      }
    }
    setLoadFailed(true)
  }, [])
  useEffect(() => { load() }, [load])
  const callback = draftNumber || live?.phone_number || ''
  // SM-59 (John, Dec 9): the service reports each account number with the phone service's own "uses" list; a number
  // whose uses include "AI receptionist" is on the receptionist line (answered here). Only those can be its number.
  const onLine = (i: any) => Array.isArray(i?.raw?.uses) ? i.raw.uses.includes('AI receptionist') : i?.answered_by === 'AI receptionist'
  return (
    <Card title="Your numbers" hint="Numbers on your receptionist line are answered by this receptionist, all with the same setup. Pick which one is its own number below.">
      <ul className="divide-y divide-border">
        {(items || []).map((i) => (
          <li key={i.phone_number} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
            <span className="text-[15px] font-medium tabular-nums">{fmtPhone(i.phone_number)}</span>
            <span className="text-sm text-muted-foreground">{onLine(i) ? 'Answered by this receptionist.' : 'Not on the receptionist line.'}</span>
            {live?.phone_number === i.phone_number && <span className="rounded-full border border-border px-2 py-0.5 text-[12px]">Receptionist number</span>}
          </li>
        ))}
        {items === null && !loadFailed && <li className="py-3 text-[15px] text-muted-foreground">Loading your numbers…</li>}
        {items === null && loadFailed && (
          <li className="py-3 text-[15px] text-muted-foreground">
            Couldn’t load your numbers just now — the list didn’t come back. <button type="button" className="text-primary hover:underline" onClick={() => { setLoadFailed(false); load() }}>Try again</button>
          </li>
        )}
        {items !== null && items.length === 0 && <li className="py-3 text-[15px] text-muted-foreground">No numbers found on your phone line yet.</li>}
      </ul>
      <div className="space-y-2">
        <label className="text-[15px] font-medium" htmlFor="receptionist-number">Receptionist number</label>
        <p className="text-sm text-muted-foreground">
          The number your receptionist uses as its own: it quotes it to callers (for example in booking texts), shows it as the caller ID when it transfers a call, and recognises you when you call from it. Changing it does not change which numbers are answered.
        </p>
        <select id="receptionist-number" data-testid="receptionist-number" className="w-full rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" value={callback} onChange={(e) => onNumber(e.target.value)}>
          {callback && !(items || []).some((i) => i.phone_number === callback) && <option value={callback}>{fmtPhone(callback)}</option>}
          {(items || []).map((i) => <option key={i.phone_number} value={i.phone_number} disabled={!onLine(i) && i.phone_number !== callback}>{fmtPhone(i.phone_number)}{onLine(i) ? ' — answered by this receptionist' : ' — not answered (not on the receptionist line)'}</option>)}
        </select>
        <p className="text-sm">
          <Link className="text-primary hover:underline" href="/app/agent-lab/phone-numbers">Phone numbers</Link>
        </p>
      </div>
    </Card>
  )
}

/* ---------------- Test-call console + recent calls ---------------- */

function TestConsoleCard({ assistantName }: { assistantName?: string }) {
  return (
    <Card>
      <TestConsole assistantName={assistantName} />
    </Card>
  )
}

function TestConsole({ assistantName }: { assistantName?: string }) {
  const [orb, setOrb] = useState<OrbState>('idle')
  const [level, setLevel] = useState(0)
  const [captions, setCaptions] = useState<{ role: string; text: string }[]>([])
  const [latency, setLatency] = useState<number | null>(null)
  const [session, setSession] = useState<{ id: string; room: string } | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [micId, setMicId] = useState('')
  const [testErr, setTestErr] = useState<string | null>(null)
  const roomRef = useRef<any>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const rafRef = useRef(0)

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
    setTestErr(null)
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
        const role = part?.isAgent || String(part?.identity || '').includes('agent') ? (assistantName || 'Ava') : 'You'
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
      await new Promise<void>((resolve) => {
        const done = () => { setLatency(Math.round(performance.now() - t0)); resolve() }
        room.once(lk.RoomEvent.TrackSubscribed, () => done())
        setTimeout(done, 8_000)
      })
    } catch (e) {
      setOrb('idle')
      setSession(null)
      setTestErr(e instanceof Error ? e.message : 'Could not start a test call')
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

  const lastCaptions = captions.slice(-2)
  return (
    <div className="flex flex-col items-center py-2">
      {testErr && <p className="mb-3 text-sm text-destructive">{testErr}</p>}
      <VoiceOrb state={orb} level={level} className="w-[min(100%,20rem)]" />
      <p className="mt-3 text-xs font-medium tracking-wide text-primary uppercase">{orb === 'idle' ? 'Ready' : orb}</p>
      <div className="mt-3 min-h-12 w-full max-w-lg space-y-1 text-center">
        {lastCaptions.length === 0 && (
          <p className="text-[15px] text-muted-foreground">
            Live captions appear here. Transfers need a real phone call — a browser test uses the same greeting, voice and knowledge, with no Telnyx minutes.
          </p>
        )}
        {lastCaptions.map((c, i) => (
          <p key={i} className="text-[15px]">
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
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Mic className="size-3.5" />
            <select className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" value={micId} onChange={(e) => setMicId(e.target.value)}>
              <option value="">Default microphone</option>
              {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Microphone'}</option>)}
            </select>
          </label>
        )}
        {latency != null && session && <span className="rounded-full border border-border px-2.5 py-1 text-[12px] tabular-nums text-muted-foreground">{latency} ms</span>}
      </div>
    </div>
  )
}

function RecentCallsCard() {
  const [calls, setCalls] = useState<any[] | null>(null)
  useEffect(() => {
    rtApi<{ items: any[] }>('calls?limit=6').then((r) => setCalls(r.items)).catch(() => setCalls([]))
  }, [])
  return (
    <Card title="Recent calls" hint="The latest conversations this receptionist handled.">
      <ul className="divide-y divide-border">
        {(calls || []).slice(0, 5).map((c) => (
          <li key={c.id}>
            <Link href="/app/agent-lab/receptionist/calls" className="flex items-start justify-between gap-3 py-3 hover:bg-muted/40">
              <div className="min-w-0">
                <p className="text-[15px] font-medium">{c.caller_name || fmtPhone(c.caller)}</p>
                <p className="truncate text-sm text-muted-foreground">{c.summary || c.message || 'No summary yet'}</p>
              </div>
              <p className="shrink-0 text-sm text-muted-foreground">{c.status}</p>
            </Link>
          </li>
        ))}
        {calls?.length === 0 && <li className="py-4 text-[15px] text-muted-foreground">No calls yet.</li>}
      </ul>
      <Link className="text-[15px] text-primary hover:underline" href="/app/agent-lab/receptionist/calls">Open the call log</Link>
    </Card>
  )
}
