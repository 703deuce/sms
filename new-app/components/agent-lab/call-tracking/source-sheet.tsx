'use client'

import { useEffect, useState } from 'react'
import { Check, Link2, Minus, Plus, Undo2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/app/confirm-dialog'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { ct, useCt } from '@/lib/calltrack/client'
import type { AccountNumber, Flow, Property, Source } from '@/lib/calltrack/types'
import { SOURCE_CHANNELS, channelLabel, phoneFmt, whenFull } from '@/lib/calltrack/format'
import { cn } from '@/lib/utils'
import { FlowEditor } from './flow-editor'
import { Chip, ErrorLine, Field, Segmented, Toggle, inputCls } from './ct-ui'

type Tab = 'details' | 'numbers' | 'flow'

function NewSource({ properties, onCreated }: { properties: Property[]; onCreated: (id: string) => void }) {
  const [kind, setKind] = useState<'pool' | 'static'>('static')
  const [name, setName] = useState('')
  const [channel, setChannel] = useState('gbp')
  const [property, setProperty] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!property && properties[0]) setProperty(properties[0].id)
  }, [properties, property])
  async function create() {
    setBusy(true)
    try {
      const s = await ct<Source>('sources', { method: 'POST', body: { name, kind, channel: kind === 'pool' ? 'organic' : channel, property_id: kind === 'pool' ? property : undefined } })
      toast.success('Source created. Now add a number.')
      onCreated(s.id)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create the source')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col gap-5 px-5 pb-5">
      <Segmented<'pool' | 'static'> label="Source type" value={kind} onChange={setKind} options={[{ value: 'static', label: 'One number' }, { value: 'pool', label: 'Website pool' }]} />
      <p className="text-xs leading-relaxed text-muted-foreground">
        {kind === 'static' ? 'A fixed number for one place, like a Google Business Profile, a yard sign or an ad call extension.' : 'Several numbers shared by your website visitors. Each visitor holds one while they browse, so a call can be tied to their visit.'}
      </p>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'pool' ? 'Website visitors' : 'Google Business Profile'} className={inputCls} /></Field>
      {kind === 'static' ? (
        <Field label="Channel">
          <select value={channel} onChange={(e) => setChannel(e.target.value)} className={inputCls}>{SOURCE_CHANNELS.map((c) => <option key={c} value={c}>{channelLabel(c)}</option>)}</select>
        </Field>
      ) : (
        <Field label="Website" hint={properties.length ? undefined : 'Add your website on the Install tab first.'}>
          <select value={property} onChange={(e) => setProperty(e.target.value)} className={inputCls}>{properties.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.domain}</option>)}</select>
        </Field>
      )}
      <Button onClick={() => void create()} disabled={!name.trim() || busy || (kind === 'pool' && !property)}>Create source</Button>
    </div>
  )
}

function NumbersTab({ s, onChanged }: { s: Source; onChanged: () => void }) {
  const [picking, setPicking] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)
  const acct = useCt<{ items: AccountNumber[]; app_id: string | null }>(picking ? 'numbers' : null, ['number'])
  async function act(path: string, method: string, ok: string, body?: unknown) {
    try {
      await ct(path, { method, body })
      toast.success(ok)
      setConfirm(null)
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'That did not work')
    }
  }
  return (
    <div className="flex flex-col gap-4 px-5 pb-5">
      <ul className="divide-y divide-border/70 rounded-lg border border-border">
        {s.numbers.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No numbers attached yet.</li>}
        {s.numbers.map((n) => (
          <li key={n.id} className="flex flex-col gap-2 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex-1 text-sm font-medium tabular">{phoneFmt(n.phone)}</span>
              {n.routed_at ? <Chip tone="success">Tracking calls</Chip> : <Chip tone="warning">Not routed</Chip>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {n.routed_at ? (
                <Button size="sm" variant="outline" onClick={() => void act(`numbers/${encodeURIComponent(n.phone)}/restore`, 'POST', 'Number restored to its previous routing')}><Undo2 className="size-3.5" />Restore routing</Button>
              ) : confirm === n.phone ? (
                <div className="w-full rounded-lg bg-muted/50 p-3">
                  <p className="text-xs leading-relaxed">This points the number&apos;s voice calls at call tracking. Its previous routing is saved so you can restore it. Texting and registrations are not touched.</p>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" onClick={() => void act(`numbers/${encodeURIComponent(n.phone)}/route`, 'POST', 'Number routed to call tracking')}>Route this number</Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                  </div>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setConfirm(n.phone)}>Route to call tracking</Button>
              )}
              {!n.routed_at && confirm !== n.phone && (
                <Button size="sm" variant="ghost" onClick={() => void act(`sources/${s.id}/numbers/${encodeURIComponent(n.phone)}`, 'DELETE', 'Number removed from this source')}><Minus className="size-3.5" />Remove</Button>
              )}
              {n.routed_at && <span className="text-xs text-muted-foreground">Since {whenFull(n.routed_at)}</span>}
            </div>
          </li>
        ))}
      </ul>
      {!picking ? (
        <Button variant="outline" onClick={() => setPicking(true)}><Plus className="size-4" />Add a number from your account</Button>
      ) : (
        <div className="rounded-lg border border-border">
          <div className="flex items-center justify-between border-b border-border/70 px-4 py-2.5">
            <p className="text-sm font-medium">Numbers in your Telnyx account</p>
            <button type="button" className="text-xs text-muted-foreground hover:text-foreground max-md:min-h-11" onClick={() => setPicking(false)}>Done</button>
          </div>
          <ErrorLine error={acct.error} />
          {!acct.data && !acct.error && <div className="skeleton-shimmer m-4 h-24 rounded-lg" />}
          <ul className="divide-y divide-border/70">
            {(acct.data?.items ?? []).map((n) => {
              const ok = n.class === 'available'
              return (
                <li key={n.phone} className={cn('flex items-center gap-3 px-4 py-2.5', !ok && 'opacity-60')}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm tabular">{phoneFmt(n.phone)}</p>
                    <p className="truncate text-xs text-muted-foreground">{n.reason}</p>
                  </div>
                  {n.class === 'tracking' ? <Check className="size-4 text-success" /> : ok ? (
                    <Button size="sm" onClick={() => void act(`sources/${s.id}/numbers`, 'POST', 'Number attached', { phone: n.phone })}>Attach</Button>
                  ) : <Chip>Not available</Chip>}
                </li>
              )
            })}
          </ul>
          <p className="border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">Only numbers already in your account are listed. Call tracking never buys numbers or changes texting.</p>
        </div>
      )}
    </div>
  )
}

function DetailsTab({ s, onChanged, onClose }: { s: Source; onChanged: () => void; onClose: () => void }) {
  const [name, setName] = useState(s.name)
  useEffect(() => setName(s.name), [s.name])
  async function patch(body: Record<string, unknown>, ok = 'Saved') {
    try {
      await ct(`sources/${s.id}`, { method: 'PATCH', body })
      toast.success(ok)
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  return (
    <div className="flex flex-col gap-5 px-5 pb-5">
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== s.name && void patch({ name })} className={inputCls} /></Field>
      {s.kind === 'static' ? (
        <Field label="Channel" hint="Calls to this number are counted under this channel in reports.">
          <select value={s.channel} onChange={(e) => void patch({ channel: e.target.value })} className={inputCls}>{SOURCE_CHANNELS.map((c) => <option key={c} value={c}>{channelLabel(c)}</option>)}</select>
        </Field>
      ) : (
        <>
          <Field label="Who gets a pool number" hint="Visitors from ads only keeps the pool free for paid traffic. Everyone uses more numbers.">
            <select value={s.pool_scope} onChange={(e) => void patch({ pool_scope: e.target.value })} className={inputCls}>
              <option value="all">Every website visitor</option><option value="paid">Visitors from paid ads only</option>
            </select>
          </Field>
          <p className="text-xs text-muted-foreground">Website: {s.property?.name} · {s.property?.domain}</p>
        </>
      )}
      {s.kind === 'static' && (
        <div className="flex items-center justify-between gap-4">
          <div><p className="text-sm font-medium">Google Ads call asset</p><p className="text-xs text-muted-foreground">Mark this number as the one in your ad call extension.</p></div>
          <Toggle checked={s.call_asset} onChange={(v) => void patch({ call_asset: v })} label="Call asset" />
        </div>
      )}
      <div className="flex items-center justify-between gap-4">
        <div><p className="text-sm font-medium">Tracking is on</p><p className="text-xs text-muted-foreground">Pause to stop counting calls to this source.</p></div>
        <Toggle checked={s.active} onChange={(v) => void patch({ active: v }, v ? 'Tracking resumed' : 'Tracking paused')} label="Tracking on" />
      </div>
      <div className="border-t border-border/70 pt-4">
        <Button variant="outline" onClick={() => void patch({ archived: true }, 'Source archived').then(onClose)}>Archive source</Button>
        <p className="mt-2 text-xs text-muted-foreground">Archiving hides the source and keeps its calls. Restore routing on its numbers first.</p>
      </div>
    </div>
  )
}

/** The quiet way back out of an attached flow: sits under the editor, not beside
 * it. Detaching never deletes the flow — calls fall back to the built-in default. */
function DetachFlow({ s, flow }: { s: Source; flow: Flow }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  async function detach() {
    setBusy(true)
    try {
      await ct(`sources/${s.id}`, { method: 'PATCH', body: { flow_id: null } })
      toast.success('Flow removed. Calls now land on the built-in default.')
      setConfirming(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not remove the flow')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="px-5 pb-5">
      <div className="flex items-center justify-between gap-4 border-t border-border/70 pt-4">
        <p className="text-xs leading-relaxed text-muted-foreground">Done with this flow here? Removing it sends calls back to the built-in default.</p>
        <Button size="sm" variant="ghost" className="shrink-0 text-muted-foreground hover:text-foreground" onClick={() => setConfirming(true)}><Unlink className="size-3.5" />Remove flow</Button>
      </div>
      <ConfirmDialog
        open={confirming}
        title={`Remove “${flow.name}” from this ${s.kind === 'pool' ? 'pool' : 'source'}?`}
        description="Calls will fall back to the built-in default — recorded, transcribed and sent straight to voicemail. They won't ring anyone. The flow itself is kept, and you can attach it again any time."
        confirmLabel="Remove flow"
        busy={busy}
        onConfirm={() => void detach()}
        onClose={() => setConfirming(false)}
      />
    </div>
  )
}

/** CT-32 (John, Dec 9: wanted): a source that already has a flow only showed that flow's editor, so an existing
 *  shared flow could not be picked without removing the current one first. This switches straight to another one. */
function SwitchFlow({ s, current }: { s: Source; current: Flow }) {
  const flows = useCt<{ items: Flow[] }>('flows', ['flow', 'source'])
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const others = (flows.data?.items ?? []).filter((f) => f.id !== current.id)
  async function attach() {
    if (!pick) return
    setBusy(true)
    try {
      await ct(`sources/${s.id}`, { method: 'PATCH', body: { flow_id: pick } })
      toast.success('Flow switched')
      setPick('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not switch the flow')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mx-5 flex flex-col gap-2 border-t border-border/70 pt-4" data-testid="switch-flow">
      <p className="text-sm font-medium">Use a different flow you already have</p>
      <ErrorLine error={flows.error} />
      {!flows.data && !flows.error && <div className="skeleton-shimmer h-10 rounded-lg" />}
      {flows.data && others.length === 0 && <p className="text-xs text-muted-foreground">You have no other flows yet.</p>}
      {others.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <select aria-label="Existing flows" value={pick} onChange={(e) => setPick(e.target.value)} className={cn(inputCls, 'min-w-52 flex-1')}>
            <option value="">Choose a flow…</option>
            {others.map((f) => (
              <option key={f.id} value={f.id}>{f.name}{typeof f.sources === 'number' ? ` · used by ${f.sources} source${f.sources === 1 ? '' : 's'}` : ''}</option>
            ))}
          </select>
          <Button variant="outline" onClick={() => void attach()} disabled={!pick || busy}><Link2 className="size-4" />Attach this flow</Button>
        </div>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">“{current.name}” is kept; you can switch back any time.</p>
    </div>
  )
}

function FlowTab({ s, receptionistNumber }: { s: Source; receptionistNumber?: string }) {
  const flows = useCt<{ items: Flow[] }>(s.flow ? null : 'flows', ['flow', 'source'])
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  if (s.flow) return (
    <>
      <FlowEditor flow={s.flow} receptionistNumber={receptionistNumber} onSaved={() => undefined} />
      <SwitchFlow s={s} current={s.flow} />
      <DetachFlow s={s} flow={s.flow} />
    </>
  )
  async function attach(flowId: string, ok: string) {
    setBusy(true)
    try {
      await ct(`sources/${s.id}`, { method: 'PATCH', body: { flow_id: flowId } })
      toast.success(ok)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not attach the flow')
    } finally {
      setBusy(false)
    }
  }
  async function create() {
    setBusy(true)
    try {
      const f = await ct<Flow>('flows', { method: 'POST', body: { name: `${s.name} flow` } })
      await attach(f.id, 'New flow created and attached. Now set where calls ring.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create the flow')
      setBusy(false)
    }
  }
  const items = flows.data?.items ?? []
  return (
    <div className="flex flex-col gap-5 px-5 pb-5">
      <p className="text-sm leading-relaxed text-muted-foreground">
        This source has no call flow of its own yet. Until you attach one, calls land on the built-in default — recorded, transcribed and sent straight to voicemail. They don&apos;t ring anyone.
      </p>
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium">Use a flow you already have</p>
        <ErrorLine error={flows.error} />
        {!flows.data && !flows.error && <div className="skeleton-shimmer h-16 rounded-lg" />}
        {flows.data && items.length === 0 && <p className="text-xs text-muted-foreground">No flows yet — create the first one below.</p>}
        {items.length > 0 && (
          <>
            <Field label="Existing flows">
              <select value={pick} onChange={(e) => setPick(e.target.value)} className={inputCls}>
                <option value="">Choose a flow…</option>
                {items.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}{typeof f.sources === 'number' ? ` · used by ${f.sources} source${f.sources === 1 ? '' : 's'}` : ''}</option>
                ))}
              </select>
            </Field>
            <p className="-mt-1.5 text-xs leading-relaxed text-muted-foreground">A shared flow is one set of steps — editing it later changes every source that uses it.</p>
            <Button variant="outline" onClick={() => pick && void attach(pick, 'Flow attached')} disabled={!pick || busy}><Link2 className="size-4" />Attach this flow</Button>
          </>
        )}
      </div>
      <div className="flex flex-col gap-3 border-t border-border/70 pt-4">
        <p className="text-sm font-medium">Or start a new flow for this source</p>
        <p className="-mt-1.5 text-xs leading-relaxed text-muted-foreground">A fresh flow with recording, transcription and voicemail on. You set where calls ring right after, in the same step-by-step editor.</p>
        <Button onClick={() => void create()} disabled={busy}><Plus className="size-4" />Create a new flow</Button>
      </div>
    </div>
  )
}

export function SourceSheet({ open, source, properties, onClose, onCreated }: { open: boolean; source: Source | null; properties: Property[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [tab, setTab] = useState<Tab>('numbers')
  const settings = useCt<{ receptionist_number?: string }>(open ? 'settings' : null, ['settings'])
  // the page refreshes itself from the live event the service sends after every change
  const changed = () => undefined
  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-[560px]">
        <div className="px-5 pt-5 pb-4">
          <SheetTitle className="pr-8 text-lg font-semibold">{source ? source.name : 'New source'}</SheetTitle>
          <SheetDescription className="mt-1 text-sm text-muted-foreground">
            {source ? `${source.kind === 'pool' ? 'Website pool' : 'Source number'} · ${channelLabel(source.channel)}` : 'Where calls come from.'}
          </SheetDescription>
        </div>
        {!source ? (
          <NewSource properties={properties} onCreated={onCreated} />
        ) : (
          <>
            <div className="px-5 pb-4">
              <Segmented<Tab> label="Source sections" value={tab} onChange={setTab} options={[{ value: 'numbers', label: 'Numbers' }, { value: 'flow', label: 'Call flow' }, { value: 'details', label: 'Details' }]} />
            </div>
            {tab === 'numbers' && <NumbersTab s={source} onChanged={changed} />}
            {tab === 'flow' && <FlowTab s={source} receptionistNumber={settings.data?.receptionist_number ? phoneFmt(settings.data.receptionist_number) : undefined} />}
            {tab === 'details' && <DetailsTab s={source} onChanged={changed} onClose={onClose} />}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
