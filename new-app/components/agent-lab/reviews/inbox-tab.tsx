'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { Archive, ArrowLeft, Flag, Inbox, Link2, Plus, Search, Share2, Sparkles, Star, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { rv, useRv } from '@/lib/reviews/client'
import { cn } from '@/lib/utils'
import { Field, Loading, Segmented, inputCls, textareaCls } from '../call-tracking/ct-ui'
import { Pill, RvCard, SourceMark, Stars, ago, sourceLabel, when } from './rv-ui'
import type { Review, Site } from './types'

type Detail = { review: Review; contact: { id: string; name: string | null; phone: string; email: string | null } | null; request: { id: string; status: string; created_at: string; staff_id: string | null } | null; shares: { id: string; network: string; status: string; text: string }[]; other_reviews: { id: string; source: string; rating: number | null; posted_at: string }[] }
type Filter = 'all' | 'unreplied' | 'negative' | 'flagged' | 'archived'

export function InboxTab() {
  const router = useRouter()
  const path = usePathname() ?? ''
  const params = useSearchParams()
  const sel = params?.get('review') ?? null
  const [filter, setFilter] = useState<Filter>('all')
  const [source, setSource] = useState('')
  const [q, setQ] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const qs = new URLSearchParams({ limit: '300', ...(filter === 'unreplied' ? { replied: 'no' } : {}), ...(filter === 'negative' ? { max_rating: '3' } : {}), ...(filter === 'flagged' ? { flagged: '1' } : {}), ...(filter === 'archived' ? { archived: '1' } : {}), ...(source ? { source } : {}), ...(q ? { q } : {}) })
  const { data, loading } = useRv<{ items: Review[]; counts: { unreplied: number | null; negative: number | null; flagged: number | null; total: number } }>(`reviews?${qs}`, ['review'])
  const select = (id: string | null) => {
    const n = new URLSearchParams(params?.toString())
    if (id) n.set('review', id); else n.delete('review')
    router.replace(`${path}?${n}`, { scroll: false })
  }
  const items = data?.items ?? []
  // The detail must follow the list: when the filter, site or search changes, a selected
  // review that is no longer listed (e.g. a Facebook review after filtering Site = Google,
  // or an archived review after switching back to All) must not stay on screen. Select
  // the first listed review on desktop instead; on mobile show the list.
  useEffect(() => {
    if (!data) return
    if (sel && items.some((r) => r.id === sel)) return
    if (items.length && typeof window !== 'undefined' && window.innerWidth >= 1024) select(items[0].id)
    else if (sel) select(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, sel, filter, source, q])
  // Site filter options come from the connected sites, not from the reviews on this page —
  // otherwise "Google" only appears once a Google review already exists.
  const { data: sitesData } = useRv<{ items: Site[] }>('sites', ['site'])
  const sources = Array.from(new Set((sitesData?.items ?? []).map((s) => s.kind))).filter((k) => k !== 'custom')
  if (!sources.length) items.forEach((r) => { if (!sources.includes(r.source)) sources.push(r.source) })
  return (
    <RvCard icon={Inbox} title="Reviews inbox" description="Every review from Google, Facebook, Yelp, your own page and more" flush
      actions={<Button size="sm" variant="outline" onClick={() => setAddOpen(true)}><Plus className="size-4" />Add a review</Button>}>
      <div className="grid min-h-[640px] lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className={cn('flex min-w-0 flex-col border-border lg:border-r', sel && 'max-lg:hidden')}>
          <div className="space-y-3 border-b border-border p-4">
            <div className="relative"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reviews" className={cn(inputCls, 'h-9 pl-9')} aria-label="Search reviews" /></div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented label="Filter" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'unreplied', label: `To reply${data?.counts.unreplied ? ` ${data.counts.unreplied}` : ''}` }, { value: 'negative', label: '1-3★' }, { value: 'flagged', label: 'Flagged' }, { value: 'archived', label: 'Archived' }]} />
              {sources.length > 1 || source ? (
                <select value={source} onChange={(e) => setSource(e.target.value)} className={cn(inputCls, 'h-8 w-auto py-0 text-xs')} aria-label="Site">
                  <option value="">All sites</option>{sources.concat(source && !sources.includes(source) ? [source] : []).map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
                </select>
              ) : null}
            </div>
          </div>
          {loading && !data ? <div className="p-4"><Loading rows={6} /></div> : items.length ? (
            <ul className="max-h-[720px] divide-y divide-border overflow-y-auto">
              {items.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => select(r.id)} className={cn('flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/50', sel === r.id && 'bg-accent/60 hover:bg-accent/60')}>
                    <SourceMark source={r.source} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2"><span className={cn('truncate text-sm', r.status === 'new' ? 'font-semibold' : 'font-medium')}>{r.author}</span><span className="shrink-0 text-[11px] text-muted-foreground">{ago(r.posted_at)}</span></div>
                      <div className="mt-0.5 flex items-center gap-2"><Stars value={r.rating} size="xs" />{!r.reply_body ? <Pill tone="primary">To reply</Pill> : null}{r.flagged ? <Pill tone="danger">Flagged</Pill> : null}</div>
                      <p className="mt-1 line-clamp-2 text-[13px] text-muted-foreground">{r.body || 'No written review'}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="p-8 text-center text-sm text-muted-foreground">No reviews match.</p>}
        </div>
        <div className={cn('min-w-0', !sel && 'max-lg:hidden')}>
          {sel ? <ReviewDetail id={sel} onBack={() => select(null)} /> : <p className="p-10 text-center text-sm text-muted-foreground">Pick a review to read and reply.</p>}
        </div>
      </div>
      <AddReview open={addOpen} onOpenChange={setAddOpen} />
    </RvCard>
  )
}

type Conn = { id: string; name: string; status: string }

function ReviewDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, reload } = useRv<Detail>(`reviews/${id}`, ['review', 'share'])
  const { data: conns } = useRv<{ items: Conn[] }>('connections', [])
  // Share destinations are chosen here, where the share happens: only the
  // destinations this business has actually connected are offered.
  const shareTargets = (conns?.items ?? []).filter((c) => (c.id === 'facebook' || c.id === 'instagram') && c.status === 'connected')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => { setText(data?.review.reply_body ?? data?.review.draft_reply ?? '') }, [data?.review.id, data?.review.reply_body, data?.review.draft_reply])
  if (!data) return <div className="p-6"><Loading rows={4} /></div>
  // While the newly selected review loads, the previous review's data is still in state —
  // show a loader instead of a detail whose heading belongs to one review and whose body
  // belongs to another.
  if (data.review.id !== id) return <div className="p-6"><Loading rows={4} /></div>
  const r = data.review
  const act = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name)
    try { await fn(); await reload() } catch (e) { toast.error(e instanceof Error ? e.message : 'Something went wrong') } finally { setBusy(null) }
  }
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="min-w-0 p-5 sm:p-6">
        <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground lg:hidden max-md:min-h-11"><ArrowLeft className="size-4" />All reviews</button>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">{(r.author ?? '?').slice(0, 1)}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h3 className="text-base font-semibold">{r.author}</h3><Stars value={r.rating} size="md" /></div>
            <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground"><SourceMark source={r.source} className="size-5 text-[10px]" />{sourceLabel(r.source)} · {when(r.posted_at)}{r.url ? <> · <a href={r.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">View on site</a></> : null}</p>
          </div>
        </div>
        <p className="mt-5 text-[15px] leading-relaxed whitespace-pre-wrap">{r.body || <span className="text-muted-foreground">The customer left a rating without a written review.</span>}</p>
        {r.tags?.length ? <div className="mt-4 flex flex-wrap gap-1.5">{r.tags.map((t) => <Pill key={t}>{t}</Pill>)}</div> : null}

        <div className="mt-8 rounded-xl border border-border bg-surface-raised p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-medium">{r.reply_body ? 'Your reply' : 'Reply publicly'}</span>
            {r.reply_body ? <Pill tone={r.reply_state === 'posted' ? 'success' : 'warning'}>{r.reply_state === 'posted' ? `Posted ${ago(r.reply_at)}` : r.reply_state === 'dry_run' ? 'Saved — not posted' : r.reply_state === 'copied' ? 'Saved — paste it on the site' : r.reply_state}</Pill> : null}
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} className={cn(textareaCls, 'bg-card')} placeholder="Thank them by name and mention something they said…" aria-label="Reply" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" size="sm" disabled={!!busy} onClick={() => act('draft', async () => { const d = await rv<{ draft: string }>(`reviews/${id}/draft`, { method: 'POST', body: {} }); setText(d.draft) })}>
              <Sparkles className="size-4" />{busy === 'draft' ? 'Writing…' : 'Draft with AI'}
            </Button>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">{text.length}/4000</span>
              <Button size="sm" disabled={!text.trim() || !!busy} onClick={() => act('reply', async () => { const res = await rv<{ note: string }>(`reviews/${id}/reply`, { method: 'POST', body: { text } }); toast.success(res.note) })}>
                {busy === 'reply' ? 'Saving…' : r.source === 'google' ? 'Post reply to Google' : r.source === 'facebook' ? 'Post reply to Facebook' : 'Save reply'}
              </Button>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">Replies never offer anything in exchange for changing a review (FTC rule, Google policy).</p>
        </div>
      </div>
      <aside className="space-y-5 border-t border-border p-5 sm:p-6 lg:border-t-0 lg:border-l" aria-label="Review context">
        <section>
          <h4 className="mb-2 text-xs font-medium text-muted-foreground">About this review</h4>
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Site</dt><dd className="font-medium">{r.site_name || sourceLabel(r.source)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Rating</dt><dd><Stars value={r.rating} size="xs" /></dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Posted</dt><dd className="font-medium">{when(r.posted_at)}</dd></div>
            {r.sentiment ? <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Tone</dt><dd className="font-medium capitalize">{r.sentiment}</dd></div> : null}
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Status</dt><dd className="font-medium capitalize">{r.status.replace(/_/g, ' ')}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Reply</dt><dd className="font-medium">{r.reply_body ? (r.reply_state === 'posted' ? 'Posted' : 'Saved, not posted') : 'Not replied yet'}</dd></div>
            {r.flagged ? <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Flagged</dt><dd className="font-medium">{r.flag_reason || 'Flagged as suspicious'}</dd></div> : null}
          </dl>
        </section>
        <section>
          <h4 className="mb-2 text-xs font-medium text-muted-foreground">Customer</h4>
          {data.contact ? (
            <div className="flex items-center gap-2.5"><UserRound className="size-4 text-muted-foreground" /><div className="min-w-0 text-sm"><a href={`/app/agent-lab/contacts?contact=${data.contact.id}`} className="font-medium hover:underline">{data.contact.name || data.contact.phone}</a><div className="truncate text-xs text-muted-foreground">{data.contact.phone}</div></div></div>
          ) : <p className="text-sm text-muted-foreground">Not matched to a contact yet.</p>}
          {data.request ? <p className="mt-2 text-xs text-muted-foreground"><Link2 className="mr-1 inline size-3.5" />From a review request sent {ago(data.request.created_at)}</p> : null}
        </section>
        <section className="space-y-2">
          <h4 className="text-xs font-medium text-muted-foreground">Actions</h4>
          {shareTargets.length ? shareTargets.map((t) => (
            <Button key={t.id} variant="outline" size="sm" className="w-full justify-start" onClick={() => act(`share-${t.id}`, async () => { await rv(`reviews/${id}/share`, { method: 'POST', body: { network: t.id } }); toast.success('Social post draft created') })}><Share2 className="size-4" />Share to {t.name}</Button>
          )) : <p className="text-xs text-muted-foreground">Sharing turns on here once Facebook or Instagram is connected on the Connections page.</p>}
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => act('feature', () => rv(`reviews/${id}`, { method: 'PATCH', body: { featured: !r.featured } }))}><Star className="size-4" />{r.featured ? 'Unfeature in widgets' : 'Feature in widgets'}</Button>
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => act('flag', () => rv(`reviews/${id}`, { method: 'PATCH', body: { flagged: !r.flagged, flag_reason: r.flagged ? null : 'Looks fake or breaks the site rules' } }))}><Flag className="size-4" />{r.flagged ? 'Unflag' : 'Flag as suspicious'}</Button>
          {r.archived_at ? (
            <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => act('restore', async () => { await rv(`reviews/${id}`, { method: 'PATCH', body: { archived: false } }); onBack() })}><Archive className="size-4" />Restore to inbox</Button>
          ) : (
            <Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground" onClick={() => act('archive', async () => { await rv(`reviews/${id}`, { method: 'PATCH', body: { archived: true } }); onBack() })}><Archive className="size-4" />Archive</Button>
          )}
        </section>
        {data.shares.length ? (
          <section><h4 className="mb-2 text-xs font-medium text-muted-foreground">Social posts</h4><ul className="space-y-1.5 text-xs">{data.shares.map((s) => <li key={s.id} className="flex justify-between"><span className="capitalize">{s.network}</span><Pill>{s.status}</Pill></li>)}</ul></section>
        ) : null}
        {data.other_reviews.length ? (
          <section><h4 className="mb-2 text-xs font-medium text-muted-foreground">Other reviews by them</h4><ul className="space-y-1.5 text-xs">{data.other_reviews.map((o) => <li key={o.id} className="flex items-center justify-between"><span>{sourceLabel(o.source)}</span><Stars value={o.rating} size="xs" /></li>)}</ul></section>
        ) : null}
      </aside>
    </div>
  )
}

function AddReview({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [f, setF] = useState({ source: 'facebook', author: '', rating: 5, body: '', url: '' })
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <div className="border-b border-border p-5"><SheetTitle>Add a review</SheetTitle><SheetDescription>For sites we can&apos;t read automatically, like Facebook recommendations.</SheetDescription></div>
        <div className="flex flex-col gap-4 overflow-y-auto p-5">
          <Field label="Site"><select className={inputCls} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{['facebook', 'google', 'yelp', 'tripadvisor', 'trustpilot', 'bbb', 'angi', 'nextdoor', 'houzz', 'thumbtack', 'custom'].map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}</select></Field>
          <Field label="Reviewer name"><input className={inputCls} value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} /></Field>
          <Field label="Rating">
            <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => setF({ ...f, rating: n })} aria-label={`${n} stars`} className="grid size-11 place-items-center rounded-md hover:bg-muted"><Star className={cn('size-6', n <= f.rating ? 'fill-warning text-warning' : 'text-muted-foreground')} /></button>)}</div>
          </Field>
          <Field label="Review"><textarea className={textareaCls} rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
          <Field label="Link (optional)"><input className={inputCls} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></Field>
          <Button disabled={!f.author.trim() || busy} onClick={async () => {
            setBusy(true)
            try { await rv('reviews', { method: 'POST', body: { ...f, url: f.url || undefined } }); toast.success('Review added'); onOpenChange(false); setF({ source: 'facebook', author: '', rating: 5, body: '', url: '' }) }
            catch (e) { toast.error(e instanceof Error ? e.message : 'Could not add it') } finally { setBusy(false) }
          }}>Add review</Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
