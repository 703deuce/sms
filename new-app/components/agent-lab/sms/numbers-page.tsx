'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowUpRight, Bot, ChevronDown, Hash, Headphones, LifeBuoy, Radar, CheckCircle2, Loader2, MessageSquare, Phone, Search, Server, Star, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { HeroHeader, StatStrip } from '@/components/app/hero-header'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { formatPhone, smsApi } from './api'
import { AskTelnyxSheet, type AskSubject } from './ask-telnyx-sheet'

type Row = {
  phone_number: string; type: string; status: string
  voice: { connection_name: string | null; kind: string | null }
  messaging_profile: { id: string | null; name: string | null }
  ten_dlc: { campaign: string | null; usecase: string | null; assignment: string | null } | null
  toll_free_verification: { status: string; reason: string | null } | null
  uses: string[]; can_text: boolean; why: string; caution: string | null
}

const USE_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  SMS: MessageSquare, Voice: Phone, SIP: Server, 'AI receptionist': Bot, 'Call tracking': Radar, 'Business line': Headphones,
}

/**
 * Features a number can serve. `uses` from the API is an open list of strings, so new features (call-tracking pools,
 * business phone line) only add an entry here and a server-side assignment; nothing else in this page changes.
 */
const FEATURES: { id: string; label: string; icon: React.ComponentType<{ className?: string }>; href?: string; planned?: boolean }[] = [
  { id: 'sms', label: 'SMS default sender', icon: MessageSquare },
  { id: 'receptionist', label: 'AI receptionist', icon: Bot, href: '/app/agent-lab/receptionist' },
  { id: 'call_tracking', label: 'Call tracking pool', icon: Radar, planned: true },
  { id: 'business_line', label: 'Business phone line', icon: Headphones, planned: true },
]

export function NumbersPage() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [def, setDef] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [area, setArea] = useState('')
  const [kind, setKind] = useState<'local' | 'toll_free'>('local')
  const [avail, setAvail] = useState<any[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [ask, setAsk] = useState<AskSubject | null>(null)

  const load = () =>
    smsApi<{ items: Row[]; default_from: string | null }>('numbers')
      .then((r) => { setRows(r.items); setDef(r.default_from); setErr(null) })
      .catch((e) => { setErr(e.message); setRows([]) })
  useEffect(() => { load() }, [])

  async function makeDefault(n: string) {
    setBusy(n)
    try {
      const r = await smsApi<{ default_from: string }>('settings', { method: 'PUT', body: { default_from: n } })
      setDef(r.default_from)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not set number')
    } finally {
      setBusy(null)
    }
  }
  async function search() {
    setSearching(true)
    try {
      const r = await smsApi<{ items: any[] }>(`numbers/available?kind=${kind}${area ? `&area_code=${area}` : ''}`)
      setAvail(r.items)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Search failed')
    } finally {
      setSearching(false)
    }
  }

  const canText = rows?.filter((r) => r.can_text).length ?? 0
  return (
    <div className="flex flex-col gap-6">
      <HeroHeader
        icon={Hash}
        kicker="Phone numbers"
        title="Your numbers"
        description="Every number on your account, what it’s used for, and whether it can send texts (and if not, why)."
      >
        <StatStrip
          items={[
            { label: 'Numbers', value: rows?.length ?? '–' },
            { label: 'Can text', value: rows ? canText : '–' },
            { label: 'Voice or SIP', value: rows?.filter((r) => r.uses.some((u) => u === 'Voice' || u === 'SIP')).length ?? '–' },
            { label: 'Default sender', value: <span className="text-2xl">{def ? formatPhone(def) : '–'}</span> },
          ]}
        />
      </HeroHeader>

      {err && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{err}</p>}

      <section className="overflow-hidden rounded-card border border-border bg-card" aria-label="Your numbers">
        <div className="grid grid-cols-[1.2fr_1.1fr_2fr_auto] gap-4 border-b border-border bg-muted/60 px-4 py-2 text-[11.5px] font-medium text-muted-foreground max-lg:hidden">
          <span>Number</span><span>Used for</span><span>Texting</span><span className="w-48 text-right">Actions</span>
        </div>
        {rows === null && <div className="flex items-center gap-2 px-4 py-8 text-[13px] text-muted-foreground"><Loader2 className="size-4 animate-spin" />Reading numbers from Telnyx…</div>}
        {rows?.map((r) => (
          <div key={r.phone_number} className="grid gap-x-4 gap-y-2 border-b border-border px-4 py-3.5 last:border-0 lg:grid-cols-[1.2fr_1.1fr_2fr_auto]" data-testid="number-row">
            <div>
              <p className="text-[14px] font-semibold tabular-nums">{formatPhone(r.phone_number)}</p>
              <p className="text-[12px] text-muted-foreground">
                {r.type === 'toll_free' ? 'Toll-free' : 'Local'} · {r.voice.connection_name ?? 'no voice connection'}
              </p>
            </div>
            <div className="flex flex-wrap content-start gap-1">
              {r.uses.length === 0 && <span className="text-[12px] text-muted-foreground">Unused</span>}
              {r.uses.map((u) => {
                const I = USE_ICON[u] ?? Phone
                return (
                  <span key={u} className="inline-flex h-6 items-center gap-1 rounded-md bg-muted px-2 text-[11.5px] font-medium" title={u === 'SIP' || u === 'Voice' ? r.voice.kind ?? '' : u === 'SMS' ? r.messaging_profile.name ?? '' : ''}>
                    <I className="size-3" />{u}
                  </span>
                )
              })}
            </div>
            <div className="flex gap-2 text-[12.5px]">
              {r.can_text ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
              <div>
                <p className={cn('font-medium', r.can_text ? 'text-success' : 'text-foreground')}>{r.can_text ? 'Can text' : 'Cannot text'}</p>
                <p className="text-muted-foreground">{r.why}</p>
                {r.caution && <p className="mt-0.5 flex items-start gap-1 text-warning-foreground"><AlertTriangle className="mt-0.5 size-3 shrink-0" />{r.caution}</p>}
              </div>
            </div>
            <div className="flex w-48 items-start justify-end gap-1.5">
              <Button variant="ghost" size="sm" data-testid="ask-telnyx" onClick={() => setAsk({ kind: 'number', ref: r.phone_number, label: formatPhone(r.phone_number) })}>
                <LifeBuoy className="size-3.5" />Ask Telnyx
              </Button>
              {def === r.phone_number && (
                <span className="inline-flex h-7 items-center gap-1 rounded-md bg-primary/10 px-2 text-[12px] font-medium text-primary" title="Default SMS sender"><Star className="size-3 fill-current" />Default</span>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="sm" data-testid="assign-number" />}>Assign<ChevronDown className="size-3" /></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel>Use this number for</DropdownMenuLabel>
                  {FEATURES.map((f) => {
                    if (f.id === 'sms')
                      return (
                        <DropdownMenuItem key={f.id} disabled={!r.can_text || def === r.phone_number || busy === r.phone_number} onClick={() => makeDefault(r.phone_number)}>
                          <f.icon className="size-3.5" /><span className="flex-1">{f.label}</span>
                          <span className="text-[11px] text-muted-foreground">{def === r.phone_number ? 'current' : r.can_text ? '' : 'not eligible'}</span>
                        </DropdownMenuItem>
                      )
                    if (f.href)
                      return (
                        <DropdownMenuItem key={f.id} render={<Link href={f.href} />}>
                          <f.icon className="size-3.5" /><span className="flex-1">{f.label}</span><ArrowUpRight className="size-3 text-muted-foreground" />
                        </DropdownMenuItem>
                      )
                    return (
                      <DropdownMenuItem key={f.id} disabled>
                        <f.icon className="size-3.5" /><span className="flex-1">{f.label}</span><span className="text-[11px] text-muted-foreground">planned</span>
                      </DropdownMenuItem>
                    )
                  })}
                  {!r.can_text && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem render={<Link href="/app/agent-lab/compliance" />}><ArrowUpRight className="size-3.5" />Why it cannot text</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-card border border-border bg-card p-4 shadow-xs" aria-label="Find a number">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <h2 className="text-sm font-semibold">Find a new number</h2>
            <p className="text-[12.5px] text-muted-foreground">Search Telnyx inventory. Buying a number needs your approval and is not done from here yet.</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <select value={kind} onChange={(e) => setKind(e.target.value as 'local' | 'toll_free')} className="h-8 rounded-md border border-border bg-background px-2 text-[13px]">
              <option value="local">Local</option>
              <option value="toll_free">Toll-free</option>
            </select>
            {kind === 'local' && <input value={area} onChange={(e) => setArea(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="Area code" className="h-8 w-24 rounded-md border border-border px-2 text-[13px]" />}
            <Button size="sm" variant="outline" onClick={search} disabled={searching}>{searching ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}Search</Button>
          </div>
        </div>
        {avail && (
          <div className="mt-3 divide-y divide-border border-t border-border">
            {avail.length === 0 && <p className="py-3 text-[13px] text-muted-foreground">No numbers found. Try another area code.</p>}
            {avail.map((a) => (
              <div key={a.phone_number} className="flex items-center gap-4 py-2 text-[13px]">
                <span className="w-36 font-medium tabular-nums">{formatPhone(a.phone_number)}</span>
                <span className="flex-1 text-muted-foreground">{[a.locality, a.region].filter(Boolean).join(', ')}</span>
                <span className="text-muted-foreground">{a.features?.join(' · ')}</span>
                <span className="w-24 text-right tabular-nums">{a.monthly_cost ? `$${Number(a.monthly_cost).toFixed(2)}/mo` : ''}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <AskTelnyxSheet open={Boolean(ask)} onOpenChange={(o) => { if (!o) setAsk(null) }} subject={ask} />
    </div>
  )
}
