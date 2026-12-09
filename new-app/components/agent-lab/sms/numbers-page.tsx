'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ArrowUpRight, Bot, ChevronDown, Hash, Headphones, Radar, CheckCircle2, Loader2, MessageSquare, Phone, RefreshCw, Search, Server, Star, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { HeroHeader, StatStrip } from '@/components/app/hero-header'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { formatPhone, smsApi } from './api'
import { rtApi } from '@/lib/agent-lab/receptionist-api'

type Row = {
  phone_number: string; type: string; status: string
  voice: { connection_name: string | null; kind: string | null }
  messaging_profile: { id: string | null; name: string | null }
  ten_dlc: { campaign: string | null; usecase: string | null; assignment: string | null } | null
  toll_free_verification: { status: string; reason: string | null } | null
  uses: string[]; can_text: boolean; why: string; caution: string | null
}

type Campaign = { id: string; tcr_campaign_id?: string | null; usecase?: string | null; status?: string | null; active?: boolean; numbers?: string[] }

type ProvisionStatus = {
  number: string; kind: string; order_id?: string | null
  voice: { ready: boolean; detail?: string | null }
  receptionist: { ready: boolean; detail?: string | null }
  texting: { state: string; why?: string | null; next_step?: string | null }
  campaign: { id: string; assignment_status?: string | null } | null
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
  // SM-59 (John, Dec 9): numbers are already provisioned for the receptionist line; Assign makes this number the one the
  // receptionist uses (its phone_number setting). No Telnyx change is made from here.
  { id: 'receptionist', label: 'AI receptionist number', icon: Bot },
  { id: 'call_tracking', label: 'Call tracking pool', icon: Radar, planned: true },
  { id: 'business_line', label: 'Business phone line', icon: Headphones, planned: true },
]

function sleep(ms: number) { return new Promise((r) => setTimeout(r, ms)) }

export function NumbersPage() {
  const router = useRouter()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [def, setDef] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [area, setArea] = useState('')
  const [kind, setKind] = useState<'local' | 'toll_free'>('local')
  const [avail, setAvail] = useState<any[] | null>(null)
  const [searching, setSearching] = useState(false)

  // Number provisioning (buy flow)
  const [selected, setSelected] = useState<any | null>(null)
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [campaignsLoading, setCampaignsLoading] = useState(false)
  const [attachCampaign, setAttachCampaign] = useState<string | null>(null)
  const [ordering, setOrdering] = useState(false)
  const [order, setOrder] = useState<ProvisionStatus | null>(null)
  const [orderErr, setOrderErr] = useState<string | null>(null)
  const [polling, setPolling] = useState(false)
  const pollToken = useRef(0)

  const load = () =>
    smsApi<{ items: Row[]; default_from: string | null }>('numbers')
      .then((r) => { setRows(r.items); setDef(r.default_from); setErr(null) })
      .catch((e) => { setErr(e.message); setRows([]) })
  useEffect(() => { load() }, [])

  // SM-59: the receptionist's own number, so Assign can show which number it uses and switch it.
  const [recNum, setRecNum] = useState<string | null>(null)
  const [recMsg, setRecMsg] = useState<string | null>(null)
  useEffect(() => {
    rtApi<{ config?: { phone_number?: string } }>('config').then((r) => setRecNum(r?.config?.phone_number ?? null)).catch(() => {})
  }, [])
  async function assignReceptionist(n: string) {
    setBusy(n)
    setRecMsg(null)
    try {
      const r = await rtApi<{ config?: { phone_number?: string } }>('config', { method: 'PATCH', body: { phone_number: n, note: 'receptionist number (Phone numbers page)', changed_by: 'owner' } })
      // A pending receptionist draft was copied from the old live setup; keep its number in step so publishing it later
      // does not switch the number back (same mirror the receptionist page uses for call handling).
      const d = await rtApi<{ has_draft?: boolean }>('config/draft').catch(() => null)
      if (d?.has_draft) await rtApi('config/draft', { method: 'PATCH', body: { phone_number: n, note: 'receptionist number (mirrored from live)', changed_by: 'owner' } })
      setRecNum(r?.config?.phone_number ?? n)
      setRecMsg(`The AI receptionist now uses ${formatPhone(n)}.`)
    } catch (e) {
      setErr(e instanceof Error ? `Could not assign the receptionist number: ${e.message}` : 'Could not assign the receptionist number')
    } finally {
      setBusy(null)
    }
  }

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

  /** Open the confirm step for one search result. Campaigns are only needed to offer the optional attach choice. */
  async function pickNumber(a: any) {
    pollToken.current += 1
    setSelected(a)
    setAttachCampaign(null)
    setOrder(null)
    setOrderErr(null)
    if (campaigns === null) {
      setCampaignsLoading(true)
      try {
        const c = await smsApi<{ campaigns: Campaign[] }>('compliance')
        setCampaigns(c.campaigns ?? [])
      } catch {
        setCampaigns([]) // No campaign list: the flow still works, it just offers no attach choice.
      } finally {
        setCampaignsLoading(false)
      }
    }
  }

  function cancelPick() {
    pollToken.current += 1
    setSelected(null)
    setAttachCampaign(null)
    setOrder(null)
    setOrderErr(null)
    setPolling(false)
  }

  /** Re-read live provisioning state for the ordered number. Returns null when the endpoint is not live yet. */
  async function refreshProvisioning(number: string): Promise<ProvisionStatus | null> {
    try {
      return await smsApi<ProvisionStatus>(`numbers/${encodeURIComponent(number)}/provisioning`)
    } catch (e) {
      if ((e as any)?.status === 404) return null
      throw e
    }
  }

  async function pollProvisioning(number: string) {
    const token = pollToken.current
    setPolling(true)
    try {
      for (let i = 0; i < 12; i++) {
        await sleep(5000)
        if (pollToken.current !== token) return
        const s = await refreshProvisioning(number).catch(() => null)
        if (!s) return // Endpoint not live (yet): keep the order response as the state.
        setOrder(s)
        if (s.voice?.ready && s.receptionist?.ready) break
      }
    } finally {
      if (pollToken.current === token) setPolling(false)
      load()
    }
  }

  async function confirmOrder() {
    if (!selected) return
    setOrdering(true)
    setOrderErr(null)
    try {
      const r = await smsApi<ProvisionStatus>('numbers/provision', {
        method: 'POST',
        body: { phone_number: selected.phone_number, kind, campaign_id: attachCampaign ?? null },
      })
      setOrder(r)
      load()
      void pollProvisioning(selected.phone_number)
    } catch (e: any) {
      if (e?.status === 404) {
        setOrderErr('Number provisioning is not live on the SMS service yet — the back end for this is still being built. Nothing was ordered.')
      } else if (e?.status === 409 || /taken|already|unavailable/i.test(e?.message ?? '')) {
        setOrderErr(`That number is no longer available (${e?.message ?? 'taken'}). Search again and pick another one. Nothing was ordered.`)
      } else {
        setOrderErr(e instanceof Error ? e.message : 'The order failed. Nothing was ordered.')
      }
    } finally {
      setOrdering(false)
    }
  }

  const activeCampaigns = (campaigns ?? []).filter((c) => c.active)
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
      {recMsg && <p className="rounded-md border border-success/30 bg-success/5 px-3 py-2 text-[13px] text-success" role="status">{recMsg}</p>}

      <section className="overflow-hidden rounded-card border border-border bg-card" aria-label="Your numbers">
        <div className="grid grid-cols-[1.2fr_1.1fr_2fr_auto] gap-4 border-b border-border bg-muted/60 px-4 py-2 text-[11.5px] font-medium text-muted-foreground max-lg:hidden">
          <span>Number</span><span>Used for</span><span>Texting</span><span className="w-40 text-right">Assign</span>
        </div>
        {rows === null && <div className="flex items-center gap-2 px-4 py-8 text-[13px] text-muted-foreground"><Loader2 className="size-4 animate-spin" />Reading numbers from Telnyx…</div>}
        {rows?.map((r) => {
          const voiceReady = !!r.voice.connection_name
          const receptionistReady = r.uses.includes('AI receptionist')
          return (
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
                <div className="mt-1.5 space-y-0.5 border-t border-border pt-1.5">
                  <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                    {voiceReady ? <CheckCircle2 className="size-3.5 text-success" /> : <XCircle className="size-3.5" />}
                    Voice {voiceReady ? 'ready' : 'not connected'}{voiceReady && r.voice.connection_name ? ` · ${r.voice.connection_name}` : ''}
                  </p>
                  <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                    {receptionistReady ? <CheckCircle2 className="size-3.5 text-success" /> : <XCircle className="size-3.5" />}
                    AI receptionist {receptionistReady ? (recNum === r.phone_number ? 'attached · its number' : 'attached') : 'not attached'}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex w-40 items-start justify-end gap-1.5">
              {def === r.phone_number && (
                <span className="inline-flex h-7 items-center gap-1 rounded-md bg-primary/10 px-2 text-[12px] font-medium text-primary" title="Default SMS sender"><Star className="size-3 fill-current" />Default</span>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="sm" data-testid="assign-number" />}>Assign<ChevronDown className="size-3" /></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuGroup>
                  <DropdownMenuLabel>Use this number for</DropdownMenuLabel>
                  {FEATURES.map((f) => {
                    if (f.id === 'sms')
                      return (
                        <DropdownMenuItem key={f.id} disabled={!r.can_text || def === r.phone_number || busy === r.phone_number} onClick={() => makeDefault(r.phone_number)}>
                          <f.icon className="size-3.5" /><span className="flex-1">{f.label}</span>
                          <span className="text-[11px] text-muted-foreground">{def === r.phone_number ? 'current' : r.can_text ? '' : 'not eligible'}</span>
                        </DropdownMenuItem>
                      )
                    if (f.id === 'receptionist') {
                      const isRec = recNum === r.phone_number
                      const onLine = r.uses.includes('AI receptionist')
                      return (
                        <DropdownMenuItem key={f.id} disabled={isRec || !onLine || busy === r.phone_number} onClick={() => assignReceptionist(r.phone_number)} data-testid="assign-receptionist">
                          <f.icon className="size-3.5" /><span className="flex-1">{f.label}</span>
                          <span className="text-[11px] text-muted-foreground">{isRec ? 'current' : onLine ? '' : 'not on receptionist line'}</span>
                        </DropdownMenuItem>
                      )
                    }
                    if (f.href)
                      return (
                        // SM-59: a menu item rendered as a Link did not navigate on click; navigate explicitly.
                        <DropdownMenuItem key={f.id} onClick={() => router.push(f.href!)}>
                          <f.icon className="size-3.5" /><span className="flex-1">{f.label}</span><ArrowUpRight className="size-3 text-muted-foreground" />
                        </DropdownMenuItem>
                      )
                    return (
                      <DropdownMenuItem key={f.id} disabled>
                        <f.icon className="size-3.5" /><span className="flex-1">{f.label}</span><span className="text-[11px] text-muted-foreground">planned</span>
                      </DropdownMenuItem>
                    )
                  })}
                  </DropdownMenuGroup>
                  {!r.can_text && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => router.push('/app/agent-lab/compliance')}><ArrowUpRight className="size-3.5" />Why it cannot text</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
          )
        })}
      </section>

      <section className="rounded-card border border-border bg-card p-4 shadow-xs" aria-label="Find a number">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <h2 className="text-sm font-semibold">Find a new number</h2>
            <p className="text-[12.5px] text-muted-foreground">Search Telnyx inventory. Getting a number provisions it for voice calls, the AI receptionist, and texting setup — texting stays blocked until verification is approved.</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <select value={kind} onChange={(e) => { setKind(e.target.value as 'local' | 'toll_free'); setSelected(null); setOrder(null); setOrderErr(null) }} className="h-8 rounded-md border border-border bg-background px-2 text-[13px]">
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
                <Button size="sm" variant="outline" onClick={() => pickNumber(a)} disabled={selected?.phone_number === a.phone_number && !order}>Get this number</Button>
              </div>
            ))}
          </div>
        )}

        {selected && !order && (
          <div className="mt-4 rounded-md border border-border bg-muted/40 p-4" aria-label="Confirm new number">
            <h3 className="text-sm font-semibold">Get {formatPhone(selected.phone_number)}</h3>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              {selected.monthly_cost ? `$${Number(selected.monthly_cost).toFixed(2)} per month${selected.upfront_cost ? `, plus $${Number(selected.upfront_cost).toFixed(2)} one time` : ''}` : 'Monthly cost shown by Telnyx at order time'}
              {[selected.locality, selected.region].filter(Boolean).length ? ` · ${[selected.locality, selected.region].filter(Boolean).join(', ')}` : ''}
            </p>
            <div className="mt-3 space-y-2 text-[13px]">
              <p className="font-medium">This order sets up all three on the number:</p>
              <ul className="space-y-1.5 text-muted-foreground">
                <li className="flex items-start gap-2"><Phone className="mt-0.5 size-4 shrink-0 text-primary" />Voice calls — connected to the AI receptionist line, so calls ring through instead of “number not in service”.</li>
                <li className="flex items-start gap-2"><Bot className="mt-0.5 size-4 shrink-0 text-primary" />AI receptionist — attached to the LiveKit receptionist, so it answers as your receptionist.</li>
                <li className="flex items-start gap-2"><MessageSquare className="mt-0.5 size-4 shrink-0 text-primary" />Messaging profile — attached so the number can receive texts once verification allows sending.</li>
              </ul>
              <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[12.5px] text-warning-foreground">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>
                  {kind === 'toll_free'
                    ? 'Texting is not ready with this order. Every toll-free number needs toll-free verification before it can send texts — that is the next step after the number is yours.'
                    : 'Texting is not ready with this order. A new number has no campaign yet, so its texts will be blocked until it is assigned to an approved 10DLC campaign. That verification is the next step after the number is yours.'}{' '}
                  <Link href="/app/agent-lab/compliance" className="font-medium underline underline-offset-2">See Compliance<ArrowUpRight className="inline size-3" /></Link>
                </span>
              </p>
              {kind === 'local' && (
                campaignsLoading ? (
                  <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />Checking your approved campaigns…</p>
                ) : activeCampaigns.length > 0 ? (
                  <label className="flex cursor-pointer items-start gap-2 rounded-md border border-border bg-background px-3 py-2 text-[12.5px]">
                    <input type="checkbox" className="mt-0.5 accent-primary" checked={attachCampaign !== null} onChange={(e) => setAttachCampaign(e.target.checked ? activeCampaigns[0]!.id : null)} />
                    <span>
                      <span className="font-medium text-foreground">Also attach this number to your existing approved campaign</span>
                      <span className="block text-muted-foreground">
                        {activeCampaigns[0]!.tcr_campaign_id ?? activeCampaigns[0]!.id}{activeCampaigns[0]!.usecase ? ` · ${activeCampaigns[0]!.usecase}` : ''} — this is the exception, not the rule: a new number normally goes through verification first. Attaching is only offered because this campaign is already approved and active.
                      </span>
                    </span>
                  </label>
                ) : (
                  <p className="text-[12.5px] text-muted-foreground">No active approved campaign on this account, so there is nothing to attach this number to. Texting stays pending until verification is done.</p>
                )
              )}
            </div>
            {orderErr && <p className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{orderErr}</p>}
            <div className="mt-4 flex gap-2">
              <Button size="sm" onClick={confirmOrder} disabled={ordering}>{ordering ? <Loader2 className="size-3.5 animate-spin" /> : <Phone className="size-3.5" />}Get this number{selected.monthly_cost ? ` — $${Number(selected.monthly_cost).toFixed(2)}/mo` : ''}</Button>
              <Button size="sm" variant="outline" onClick={cancelPick} disabled={ordering}>Cancel</Button>
            </div>
          </div>
        )}

        {selected && order && (
          <div className="mt-4 rounded-md border border-border bg-muted/40 p-4" aria-label="Provisioning status">
            <h3 className="text-sm font-semibold">Provisioning {formatPhone(order.number)}</h3>
            {order.order_id && <p className="mt-0.5 text-[12px] text-muted-foreground">Order {order.order_id}</p>}
            <div className="mt-3 space-y-2 text-[13px]">
              <p className="flex items-start gap-2">
                {order.voice?.ready ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : polling ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                <span><span className="font-medium">Voice</span>{order.voice?.ready ? ' — ready' : ' — not ready yet'}{order.voice?.detail ? <span className="block text-muted-foreground">{order.voice.detail}</span> : null}</span>
              </p>
              <p className="flex items-start gap-2">
                {order.receptionist?.ready ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : polling ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                <span><span className="font-medium">AI receptionist</span>{order.receptionist?.ready ? ' — attached' : ' — not attached yet'}{order.receptionist?.detail ? <span className="block text-muted-foreground">{order.receptionist.detail}</span> : null}</span>
              </p>
              <p className="flex items-start gap-2">
                {order.texting?.state === 'ready' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-foreground" />}
                <span>
                  <span className="font-medium">Texting</span>{' — '}
                  {order.texting?.state === 'ready' ? 'ready' : order.texting?.state === 'pending_verification' ? 'pending verification — cannot text yet' : 'not verified — cannot text yet'}
                  {order.texting?.why ? <span className="block text-muted-foreground">{order.texting.why}</span> : null}
                  {order.texting?.next_step ? <span className="block text-muted-foreground">Next step: {order.texting.next_step}</span> : null}
                  {order.texting?.state !== 'ready' && (
                    <Link href="/app/agent-lab/compliance" className="mt-0.5 inline-flex items-center gap-0.5 font-medium text-primary underline underline-offset-2">Open Compliance<ArrowUpRight className="size-3" /></Link>
                  )}
                </span>
              </p>
              {order.campaign && (
                <p className="text-muted-foreground">Campaign assignment: {order.campaign.assignment_status ?? '—'}</p>
              )}
            </div>
            <div className="mt-4 flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={polling}
                onClick={async () => {
                  setPolling(true)
                  try {
                    const s = await refreshProvisioning(order.number)
                    if (s) { setOrder(s); load() }
                    else setOrderErr('The provisioning status endpoint is not live on the SMS service yet, so the status above is from the order itself.')
                  } catch (e) {
                    setOrderErr(e instanceof Error ? e.message : 'Could not refresh status')
                  } finally { setPolling(false) }
                }}
              >
                {polling ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}Refresh status
              </Button>
              <Button size="sm" variant="outline" onClick={cancelPick}>Done</Button>
            </div>
            {orderErr && <p className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{orderErr}</p>}
          </div>
        )}
      </section>
    </div>
  )
}
