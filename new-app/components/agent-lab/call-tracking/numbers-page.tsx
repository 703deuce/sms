'use client'

import { useState } from 'react'
import { Globe, Hash, Plus, Store } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/app/page-primitives'
import { useCt } from '@/lib/calltrack/client'
import type { Property, Setup, Source } from '@/lib/calltrack/types'
import { channelLabel, phoneFmt } from '@/lib/calltrack/format'
import { cn } from '@/lib/utils'
import { CtFrame } from './ct-frame'
import { ChannelChip, Chip, ErrorLine, Loading } from './ct-ui'
import { SourceSheet } from './source-sheet'

function PoolMeter({ used, size }: { used: number; size: number }) {
  return (
    <span className="flex items-center gap-1" aria-label={`${used} of ${size} numbers in use`}>
      {Array.from({ length: Math.max(size, 1) }, (_, i) => (
        <span key={i} className={cn('h-2 w-4 rounded-sm', i < used ? 'bg-primary' : 'bg-muted')} />
      ))}
    </span>
  )
}

/** Where this source's calls go, in words: the destination, then what changes after hours. */
function destinationWords(s: Source): { main: string; sub: string } {
  const f = s.flow
  if (!f) {
    // No flow of its own: the service answers with its built-in default flow
    // (ct-svc voice.rs flow_for) — recorded and transcribed, no ring target,
    // so calls land on voicemail. Say that, with the pool's size, instead of
    // implying the calls go nowhere.
    return {
      main: s.kind === 'pool' ? `Pool of ${s.numbers.length} · no flow set — calls go to voicemail` : 'No flow set — calls go to voicemail',
      sub: 'Default flow · Recorded · Voicemail',
    }
  }
  const mode = f.routing_mode ?? 'single'
  const targets = f.forward_targets?.length ? f.forward_targets : f.forward_to ? [{ kind: 'e164' as const, to: f.forward_to }] : []
  const dest = mode !== 'single'
    ? `${targets.length} number${targets.length === 1 ? '' : 's'} ${mode === 'simulcall' ? 'at once' : 'in turn'}`
    : f.forward_kind === 'receptionist'
      ? 'the AI receptionist'
      : f.forward_kind === 'softphone'
        ? 'the browser phone'
        : f.forward_to
          ? phoneFmt(f.forward_to)
          : 'no destination yet'
  const weekly = typeof f.schedule === 'object' && f.schedule ? f.schedule.weekly : undefined
  const afterHours = weekly && Object.keys(weekly).length
    ? `After hours: ${f.after_hours_kind === 'receptionist' ? 'AI receptionist' : f.after_hours_kind === 'forward' ? (f.after_hours_to ? phoneFmt(f.after_hours_to) : 'another number') : 'voicemail'}`
    : null
  const extras = [f.record ? 'Recorded' : null, f.voicemail ? 'Voicemail' : null, f.whisper ? 'Whisper' : null].filter(Boolean).join(' · ')
  return {
    main: s.kind === 'pool' ? `Pool of ${s.numbers.length} · rings ${dest}` : `Rings ${dest}`,
    sub: [afterHours, extras || null].filter(Boolean).join(' · '),
  }
}

function SourceRow({ s, min, onOpen }: { s: Source; min: number; onOpen: () => void }) {
  const f = s.flow
  const dest = destinationWords(s)
  const small = s.kind === 'pool' && s.numbers.length < min
  return (
    <button type="button" onClick={onOpen} className="grid w-full items-center gap-x-6 gap-y-2 px-5 py-4 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,1fr)_7rem]">
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{s.name}</span>
          {!s.active && <Chip>Paused</Chip>}
          {s.call_asset && <Chip tone="primary">Call asset</Chip>}
        </span>
        <span className="mt-1 block"><ChannelChip channel={s.channel} label={channelLabel(s.channel)} /></span>
      </span>
      <span className="min-w-0">
        {s.numbers.length === 0 ? (
          <span className="text-sm text-muted-foreground">No numbers yet</span>
        ) : (
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            {s.numbers.slice(0, 4).map((n) => (
              <span key={n.id} className="inline-flex items-center gap-1.5 text-sm tabular">
                {phoneFmt(n.phone)}
                {n.routed_at && <span className="size-1.5 rounded-full bg-success" title="Routed to call tracking" />}
              </span>
            ))}
            {s.numbers.length > 4 && <span className="text-sm text-muted-foreground">+{s.numbers.length - 4} more</span>}
          </span>
        )}
        {s.kind === 'pool' && (
          <span className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            <PoolMeter used={s.active_leases} size={s.numbers.length} />
            {s.active_leases} of {s.numbers.length} in use
            {small && <Chip tone="warning">Add numbers: pools need {min}+</Chip>}
          </span>
        )}
      </span>
      <span className="min-w-0 text-sm">
        <span className="block truncate">{dest.main}</span>
        <span className="block truncate text-xs text-muted-foreground">{dest.sub || (f ? 'No extras' : 'Set up a flow to route calls')}</span>
      </span>
      <span className="text-sm md:text-right">
        <span className="font-medium tabular">{s.calls_30d}</span>
        <span className="text-xs text-muted-foreground"> calls, 30 days</span>
      </span>
    </button>
  )
}

export function NumbersPage() {
  const sources = useCt<{ items: Source[] }>('sources', ['source', 'number', 'call', 'flow'])
  const props = useCt<{ items: Property[] }>('properties', ['property'])
  const setup = useCt<Setup>('setup', ['number', 'source'])
  const settings = useCt<{ min_pool_size?: string }>('settings', ['settings'])
  const [open, setOpen] = useState<string | 'new' | null>(null)
  const items = (sources.data?.items ?? []).filter((s) => !(s as Source & { archived_at?: string | null }).archived_at)
  const pools = items.filter((s) => s.kind === 'pool')
  const fixed = items.filter((s) => s.kind === 'static')
  const min = Number(settings.data?.min_pool_size ?? 4)
  const current = open && open !== 'new' ? items.find((s) => s.id === open) ?? null : null
  return (
    <CtFrame
      title="Numbers"
      subtitle="Each source has its own number, or a pool that gives every website visitor one. Use numbers already in your account."
      actions={<Button onClick={() => setOpen('new')}><Plus className="size-4" />New source</Button>}
    >
      <div className="flex flex-col gap-8">
        <ErrorLine error={sources.error} />
        {sources.loading && !sources.data ? (
          <Loading rows={4} />
        ) : items.length === 0 ? (
          <div className="rounded-card border border-border bg-card">
            <EmptyState icon={Hash} title="No sources yet" description="A source is where calls come from, like your Google Business Profile or a website. Add one and attach a number from your account." action={<Button onClick={() => setOpen('new')}><Plus className="size-4" />New source</Button>} />
          </div>
        ) : (
          <>
            {pools.length > 0 && (
              <section aria-labelledby="pools">
                <div className="mb-3 flex items-center gap-2">
                  <Globe className="size-4 text-muted-foreground" aria-hidden />
                  <h2 id="pools" className="text-section-title font-semibold">Website pools</h2>
                </div>
                <p className="mb-3 max-w-2xl text-sm text-muted-foreground">Visitors on your website each get one number from the pool while they browse, so a call can be tied to their visit.</p>
                <div className="divide-y divide-border/70 overflow-hidden rounded-card border border-border bg-card">
                  {pools.map((s) => <SourceRow key={s.id} s={s} min={min} onOpen={() => setOpen(s.id)} />)}
                </div>
              </section>
            )}
            {fixed.length > 0 && (
              <section aria-labelledby="fixed">
                <div className="mb-3 flex items-center gap-2">
                  <Store className="size-4 text-muted-foreground" aria-hidden />
                  <h2 id="fixed" className="text-section-title font-semibold">Source numbers</h2>
                </div>
                <p className="mb-3 max-w-2xl text-sm text-muted-foreground">One number per place it is printed or listed: a Google Business Profile, a yard sign, an ad call extension.</p>
                <div className="divide-y divide-border/70 overflow-hidden rounded-card border border-border bg-card">
                  {fixed.map((s) => <SourceRow key={s.id} s={s} min={min} onOpen={() => setOpen(s.id)} />)}
                </div>
              </section>
            )}
            {setup.data && setup.data.routed === 0 && (
              <p className="text-sm text-muted-foreground">No number is routed to call tracking yet. Open a source, then use Route next to a number to start tracking its calls.</p>
            )}
          </>
        )}
      </div>
      <SourceSheet open={open !== null} source={current} properties={props.data?.items ?? []} onClose={() => setOpen(null)} onCreated={(id) => setOpen(id)} />
    </CtFrame>
  )
}
