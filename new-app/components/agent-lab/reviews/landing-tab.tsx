'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Download, ExternalLink, Globe, LayoutTemplate, Link2, Nfc, Plus, QrCode, ShieldCheck, Trash2, Users } from 'lucide-react'
import { toast } from 'sonner'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { rv, useRv } from '@/lib/reviews/client'
import { cn } from '@/lib/utils'
import { LandingView, type LandingData } from '@/components/reviews-public/landing-view'
import { CopyButton, Field, Loading, Segmented, Toggle, inputCls, textareaCls } from '../call-tracking/ct-ui'
import { Pill, RvCard, SourceMark } from './rv-ui'
import type { Settings, Site, Staff } from './types'

type SettingsResp = { settings: Settings; public_base: string }
const KINDS = ['google', 'facebook', 'yelp', 'tripadvisor', 'trustpilot', 'bbb', 'angi', 'nextdoor', 'houzz', 'thumbtack', 'custom']
const KIND_NAME: Record<string, string> = { google: 'Google', facebook: 'Facebook', yelp: 'Yelp', tripadvisor: 'Tripadvisor', trustpilot: 'Trustpilot', bbb: 'BBB', angi: 'Angi', nextdoor: 'Nextdoor', houzz: 'Houzz', thumbtack: 'Thumbtack', custom: 'Other site' }

function PageEditor({ s, sites, onSaved }: { s: SettingsResp; sites: Site[]; onSaved: () => void }) {
  const [f, setF] = useState<Settings>(s.settings)
  useEffect(() => setF(s.settings), [s.settings])
  const dirty = ['landing_headline', 'landing_thanks', 'feedback_message', 'ask_rating', 'gating', 'private_threshold'].some((k) => f[k] !== s.settings[k])
  const preview: LandingData = useMemo(() => ({
    kind: 'business', code: 'preview', first_name: 'Jordan',
    business: { name: f.business_name || 'Your business', logo_url: f.logo_url || null, slug: f.slug, public_url: null },
    sites: sites.filter((x) => x.enabled && x.show_on_landing && x.review_url).map((x) => ({ id: x.id, kind: x.kind, name: x.name, review_url: x.review_url as string })),
    prior: {}, ask_rating: f.ask_rating !== '0', gating: (f.gating as 'off' | 'private_first') || 'off', private_threshold: Number(f.private_threshold) || 3,
    headline: f.landing_headline, thanks: f.landing_thanks, feedback_message: f.feedback_message, summary: { n: 0, avg: null },
  }), [f, sites])
  const save = async () => {
    try {
      await rv('settings', { method: 'PATCH', body: { landing_headline: f.landing_headline, landing_thanks: f.landing_thanks, feedback_message: f.feedback_message, ask_rating: f.ask_rating !== '0', gating: f.gating, private_threshold: f.private_threshold } })
      toast.success('Review page saved'); onSaved()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') }
  }
  const link = f.slug ? `${s.public_base}/r/${f.slug}` : null
  return (
    <RvCard icon={LayoutTemplate} title="Review page" description="Where every request link lands. Customers rate you, then pick a site to post on."
      actions={link ? <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">Open page<ExternalLink className="size-3.5" /></a> : undefined}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_440px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Field label="Headline"><input className={inputCls} value={f.landing_headline ?? ''} onChange={(e) => setF({ ...f, landing_headline: e.target.value })} /></Field>
          <Field label="Thank-you message"><input className={inputCls} value={f.landing_thanks ?? ''} onChange={(e) => setF({ ...f, landing_thanks: e.target.value })} /></Field>
          <Field label="Message above the private feedback form"><textarea rows={2} className={textareaCls} value={f.feedback_message ?? ''} onChange={(e) => setF({ ...f, feedback_message: e.target.value })} /></Field>
          <label className="flex items-center justify-between gap-4 rounded-lg border border-border p-3.5 text-sm"><span><span className="font-medium">Ask for a star rating first</span><span className="block text-xs text-muted-foreground">One tap, then the review sites. Lets you track happiness even when they don&apos;t post.</span></span><Toggle checked={f.ask_rating !== '0'} onChange={(v) => setF({ ...f, ask_rating: v ? '1' : '0' })} label="Ask for a star rating first" /></label>
          <div className="rounded-lg border border-border p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm font-medium">Low ratings</span>
              <Segmented label="Low ratings" value={(f.gating as 'off' | 'private_first') || 'off'} onChange={(v) => setF({ ...f, gating: v })} options={[{ value: 'off', label: 'Same for everyone' }, { value: 'private_first', label: 'Offer private feedback first' }]} />
            </div>
            {f.gating === 'private_first' ? (
              <label className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">At
                <select className={cn(inputCls, 'h-8 w-auto')} value={f.private_threshold} onChange={(e) => setF({ ...f, private_threshold: e.target.value })}>{[1, 2, 3].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}</select>
                or below, show the feedback form first</label>
            ) : null}
            <p className="mt-3 flex gap-2 text-xs leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />Every customer always sees every review site. Google and the FTC ban hiding them from unhappy customers (review gating), so that option doesn&apos;t exist here.</p>
          </div>
          <div className="flex justify-end"><Button disabled={!dirty} onClick={save}>Save page</Button></div>
        </div>
        <div className="rounded-2xl bg-surface-raised p-4 sm:p-6">
          <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground"><span>Live preview · try it</span><Pill tone="primary">Preview</Pill></div>
          <LandingView key={JSON.stringify(preview)} data={preview} preview />
        </div>
      </div>
    </RvCard>
  )
}

function SitesCard({ sites, reload }: { sites: Site[]; reload: () => void }) {
  const [adding, setAdding] = useState('')
  const [removeSite, setRemoveSite] = useState<Site | null>(null)
  const patch = async (id: string, body: Record<string, unknown>) => { try { await rv(`sites/${id}`, { method: 'PATCH', body }); reload() } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') } }
  // Removal asks in the app, not with window.confirm: native dialogs are swallowed by
  // some browsers/automation, so the click looked dead (no dialog, no removal, no error).
  const remove = async (s: Site) => {
    setRemoveSite(null)
    try { await rv(`sites/${s.id}`, { method: 'PATCH', body: { archived: true } }); reload(); toast.success(`Removed ${s.name} — its reviews stay in the inbox.`) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not remove it') }
  }
  const ordered = [...sites].sort((a, b) => a.position - b.position)
  const missing = KINDS.filter((k) => k === 'custom' || !sites.some((s) => s.kind === k))
  return (
    <RvCard icon={Globe} title="Review sites" description="Sites shown on your review page, in this order. Google always goes first because it matters most." flush
      actions={
        <div className="flex items-center gap-2">
          <select aria-label="Add a site" className={cn(inputCls, 'h-9 w-auto')} value={adding} onChange={(e) => setAdding(e.target.value)}><option value="">Add a site…</option>{missing.map((k) => <option key={k} value={k}>{KIND_NAME[k]}</option>)}</select>
          <Button size="sm" disabled={!adding} onClick={async () => { await rv('sites', { method: 'POST', body: { kind: adding, name: KIND_NAME[adding] } }); setAdding(''); reload() }}><Plus className="size-4" />Add</Button>
        </div>
      }>
      <ul className="divide-y divide-border">
        {ordered.map((s, i) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:px-6">
            <SourceMark source={s.kind} className="size-8 text-xs" />
            <div className="w-32 shrink-0"><div className="text-sm font-medium">{s.name}</div><div className="text-xs text-muted-foreground">{s.reviews_here} review{s.reviews_here === 1 ? '' : 's'} here</div></div>
            <input className={cn(inputCls, 'h-9 min-w-0 flex-1 basis-60')} placeholder="Paste the “write a review” link" defaultValue={s.review_url ?? ''} aria-label={`${s.name} review link`}
              onBlur={(e) => { if (e.target.value !== (s.review_url ?? '')) void patch(s.id, { review_url: e.target.value }) }} />
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => { const p = ordered[i - 1]; void patch(s.id, { position: p.position }); void patch(p.id, { position: s.position }) }}><ArrowUp className="size-4" /></Button>
              <Button size="icon" variant="ghost" aria-label="Move down" disabled={i === ordered.length - 1} onClick={() => { const n = ordered[i + 1]; void patch(s.id, { position: n.position }); void patch(n.id, { position: s.position }) }}><ArrowDown className="size-4" /></Button>
              <Toggle checked={s.enabled && s.show_on_landing} onChange={(v) => patch(s.id, { enabled: v || s.enabled, show_on_landing: v })} label={`Show ${s.name} on the review page`} />
              <Button size="icon" variant="ghost" aria-label={`Remove ${s.name}`} onClick={() => setRemoveSite(s)}><Trash2 className="size-4" /></Button>
            </div>
            {!s.review_url && s.enabled ? <span className="w-full pl-11 text-xs text-warning">Add the link so customers can reach this site.</span> : null}
          </li>
        ))}
      </ul>
      <AlertDialog open={!!removeSite} onOpenChange={(o) => !o && setRemoveSite(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeSite?.name}?</AlertDialogTitle>
            <AlertDialogDescription>It leaves your review page. Its reviews stay in the inbox.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => removeSite && void remove(removeSite)}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </RvCard>
  )
}

function QrTile({ title, sub, url, code, onRemove }: { title: string; sub?: string; url: string; code: string; onRemove?: () => void }) {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="relative overflow-hidden rounded-lg bg-brand-gradient p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/rv/qr/${code}`} alt={`QR code for ${title}`} className="mx-auto aspect-square w-full max-w-40 rounded-md bg-white p-1.5" loading="lazy" />
      </div>
      <div className="mt-3 text-sm font-medium">{title}</div>
      {sub ? <div className="text-xs text-muted-foreground">{sub}</div> : null}
      <div className="mt-3 flex items-center gap-1.5">
        <CopyButton text={url} label="Copy link" />
        <a href={`/api/rv/qr/${code}`} download={`review-qr-${code}.svg`} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted"><Download className="size-3.5" />QR</a>
        {onRemove ? <button type="button" onClick={onRemove} aria-label={`Remove ${title}`} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 className="size-3.5" />Remove</button> : null}
      </div>
    </div>
  )
}

function CardsCard({ base, slug }: { base: string; slug: string }) {
  const { data, reload } = useRv<{ items: Staff[] }>('staff', ['staff'])
  const [name, setName] = useState('')
  const [removeStaff, setRemoveStaff] = useState<Staff | null>(null)
  const remove = async (s: Staff) => {
    setRemoveStaff(null)
    try { await rv(`staff/${s.id}`, { method: 'PATCH', body: { archived: true } }); reload(); toast.success(`Removed ${s.name}'s review card — their reviews stay in the inbox.`) }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not remove it') }
  }
  return (
    <RvCard icon={QrCode} title="QR codes and tap cards" description="Print on receipts and counter signs, or write the link to an NFC tap card. Team cards credit reviews to that person on the leaderboard.">
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Users className="size-4 text-muted-foreground" />
        <input className={cn(inputCls, 'h-9 w-56')} placeholder="Team member name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Team member name" />
        <Button size="sm" disabled={!name.trim()} onClick={async () => { await rv('staff', { method: 'POST', body: { name } }); setName(''); reload() }}><Plus className="size-4" />Add team member</Button>
        <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Nfc className="size-4" />Any blank NTAG215 card works. Write the copied link with a free NFC app.</span>
      </div>
      {!data ? <Loading rows={2} /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {slug ? <QrTile title="Business QR" sub="For signs, receipts and invoices" url={`${base}/r/${slug}`} code={slug} /> : (
            <div className="grid place-items-center rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground"><Link2 className="mb-2 size-5" />Set a page address in Settings to get your business QR.</div>
          )}
          {data.items.filter((s) => s.active).map((s) => <QrTile key={s.id} title={s.name} sub="Personal review card" url={s.card_url} code={s.code} onRemove={() => setRemoveStaff(s)} />)}
        </div>
      )}
      <AlertDialog open={!!removeStaff} onOpenChange={(o) => !o && setRemoveStaff(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeStaff?.name}&apos;s review card?</AlertDialogTitle>
            <AlertDialogDescription>Their reviews stay in the inbox.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => removeStaff && void remove(removeStaff)}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </RvCard>
  )
}

export function LandingTab() {
  const { data: s, reload } = useRv<SettingsResp>('settings', ['settings'])
  const { data: sites, reload: reloadSites } = useRv<{ items: Site[] }>('sites', ['site'])
  if (!s || !sites) return <Loading rows={8} />
  return (
    <div className="flex flex-col gap-6">
      <PageEditor s={s} sites={sites.items} onSaved={reload} />
      <SitesCard sites={sites.items} reload={reloadSites} />
      <CardsCard base={s.public_base} slug={s.settings.slug} />
    </div>
  )
}
