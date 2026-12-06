'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Mic, Phone, PhoneOff } from 'lucide-react'
import { ReceptionistFrame, Card } from './frame'
import { Button, Status, Seg, fmtPhone, useReceptionistConfig } from './shared'
import { VoiceOrb, type OrbState } from './voice-orb'
import { rtApi } from '@/lib/agent-lab/receptionist-api'

export function OverviewPage() {
  const { cfg, err, saving, patch } = useReceptionistConfig()
  const [calls, setCalls] = useState<any[] | null>(null)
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
    rtApi<{ items: any[] }>('calls?limit=6').then((r) => setCalls(r.items)).catch(() => setCalls([]))
  }, [])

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
        const role = part?.isAgent || String(part?.identity || '').includes('agent') ? (cfg?.assistant_name || 'Ava') : 'You'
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

  const modeLabel = cfg?.mode === 'always' ? 'Answers every call' : cfg?.mode === 'overflow' ? 'Answers overflow' : 'Answers after hours'
  const lastCaptions = captions.slice(-2)
  const openCalls = (calls || []).filter((c) => !c.handled_at && c.status !== 'spam').length

  return (
    <ReceptionistFrame
      title="AI Receptionist"
      subtitle="Talk to it first. These are the same settings the agent already sets from chat — changes show up live both ways."
      actions={
        cfg && (
          <div className="flex flex-wrap items-center gap-3">
            <Seg value={cfg.enabled ? 'on' : 'off'} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onChange={(v) => patch({ enabled: v === 'on' })} />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[13px]">
              <span className={`size-1.5 rounded-full ${cfg.enabled ? 'bg-primary' : 'bg-muted-foreground/40'}`} />
              {modeLabel}
            </span>
          </div>
        )
      }
    >
      <Status err={err || testErr} saving={saving} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
        <Card>
          <div className="flex flex-col items-center py-2">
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
        </Card>
        <div className="flex flex-col gap-6">
          <Card title="Status">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
              {[
                ['Answers on', fmtPhone(cfg?.phone_number)],
                ['Voice', cfg?.voice ? String(cfg.voice).charAt(0).toUpperCase() + String(cfg.voice).slice(1) : '—'],
                ['Assistant', cfg?.assistant_name || '—'],
                ['Needs action', calls == null ? '…' : String(openCalls)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm text-muted-foreground">{k}</dt>
                  <dd className="mt-1 text-[1.35rem] font-light tracking-[-0.02em] tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            <AnsweringNumber value={cfg?.phone_number} onNumber={(phone_number) => patch({ phone_number }, 'answering number')} />
            <p className="text-sm">
              <Link className="text-primary hover:underline" href="/app/agent-lab/phone-numbers">Phone numbers</Link>
            </p>
          </Card>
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
        </div>
      </div>
    </ReceptionistFrame>
  )
}

function AnsweringNumber({ value, onNumber }: { value?: string; onNumber: (n: string) => void }) {
  const [items, setItems] = useState<any[]>([])
  useEffect(() => { rtApi<{ items: any[] }>('numbers').then((r) => setItems(r.items || [])).catch(() => {}) }, [])
  return (
    <select className="w-full rounded-md border border-border bg-background px-3 py-2.5 text-[15px]" value={value || ''} onChange={(e) => onNumber(e.target.value)}>
      {value && !items.some((i) => i.phone_number === value) && <option value={value}>{fmtPhone(value)}</option>}
      {items.map((i) => <option key={i.phone_number} value={i.phone_number}>{fmtPhone(i.phone_number)}{i.answered_by === 'AI receptionist' ? ' · answering' : ''}</option>)}
    </select>
  )
}
