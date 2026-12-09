'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { Archive, ArrowLeft, ChevronDown, Flag, Inbox, Languages, Link2, Plus, Reply, Search, Share2, Sparkles, Star, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { rv, useRv } from '@/lib/reviews/client'
import { cn } from '@/lib/utils'
import { contactLabel, prettyPhone } from '@/lib/customers/format'
import { Field, Loading, Segmented, inputCls, textareaCls } from '../call-tracking/ct-ui'
import { Pill, RvCard, SourceMark, Stars, ago, sourceLabel, when } from './rv-ui'
import type { Review, Site } from './types'

type Detail = { review: Review; contact: { id: string; name: string | null; phone: string; email: string | null } | null; request: { id: string; status: string; created_at: string; staff_id: string | null } | null; shares: { id: string; network: string; status: string; text: string }[]; other_reviews: { id: string; source: string; rating: number | null; posted_at: string }[] }
type Filter = 'all' | 'unreplied' | 'negative' | 'flagged' | 'archived'
type DateRange = 'all' | '30' | '90' | 'year'

const LANG_NAMES: Record<string, string> = {
  en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', pt: 'Portuguese', zh: 'Chinese', ja: 'Japanese', ko: 'Korean', ru: 'Russian',
  ar: 'Arabic', hi: 'Hindi', nl: 'Dutch', pl: 'Polish', sv: 'Swedish', no: 'Norwegian', da: 'Danish', fi: 'Finnish', tr: 'Turkish', vi: 'Vietnamese',
  th: 'Thai', id: 'Indonesian', he: 'Hebrew', el: 'Greek', cs: 'Czech', ro: 'Romanian', hu: 'Hungarian', uk: 'Ukrainian', tl: 'Filipino',
}
const langName = (code: string) => LANG_NAMES[code] ?? code.toUpperCase()
/** The review's language when the model detected one that isn't English. */
const foreignLang = (r: Review) => (r.language && r.language !== 'en' ? r.language : null)

/** "Translate" for a review written in another language: the model translates it once,
 * the service stores it, and the translation renders under the original text. */
function TranslateBlock({ review }: { review: Review }) {
  const code = foreignLang(review)
  const [open, setOpen] = useState(false)
  const [translation, setTranslation] = useState<string | null>(review.translated_body ?? null)
  const [busy, setBusy] = useState(false)
  if (!code || !review.body) return null
  const toggle = async () => {
    if (open) { setOpen(false); return }
    if (translation) { setOpen(true); return }
    setBusy(true)
    try {
      const res = await rv<{ translation: string }>(`reviews/${review.id}/translate`, { method: 'POST', body: {} })
      setTranslation(res.translation)
      setOpen(true)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not translate that') } finally { setBusy(false) }
  }
  return (
    <div>
      <button type="button" onClick={toggle} className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline max-md:min-h-8" aria-expanded={open}>
        <Languages className="size-3.5" />{busy ? 'Translating…' : open ? 'Hide translation' : `Translate from ${langName(code)}`}
      </button>
      {open && translation ? <p className="mt-1.5 border-l-2 border-primary/40 pl-2.5 text-[13px] leading-relaxed whitespace-pre-wrap text-muted-foreground">{translation}</p> : null}
    </div>
  )
}

/** The reply composer, shared by the inbox list (inline, under the card) and the detail
 * pane: the AI draft pre-filled, an "AI tools" menu (the model rewrites — Regenerate is a
 * fresh draft, Restore original goes back to the saved AI draft), an optional
 * reply-in-the-reviewer's-language toggle, and Post. Nothing posts until Post is clicked. */
function ReplyComposer({ review, onPosted, onCancel }: { review: Review; onPosted?: () => void; onCancel?: () => void }) {
  const r = review
  const [text, setText] = useState(r.reply_body ?? r.draft_reply ?? '')
  const [draftBase, setDraftBase] = useState(r.draft_reply ?? '')
  const [busy, setBusy] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const lang = foreignLang(r)
  const [inLang, setInLang] = useState(false)
  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name)
    try { await fn() } catch (e) { toast.error(e instanceof Error ? e.message : 'Something went wrong') } finally { setBusy(null); setMenuOpen(false) }
  }
  const aiTool = (action: string) => run(action, async () => {
    const res = await rv<{ text: string }>(`reviews/${r.id}/rewrite`, { method: 'POST', body: { action, text, ...(inLang && lang ? { language: lang } : {}) } })
    setText(res.text)
    if (action === 'regenerate') setDraftBase(res.text)
  })
  const tools: { action: string; label: string; disabled: boolean }[] = [
    { action: 'regenerate', label: 'Regenerate', disabled: false },
    { action: 'warmer', label: 'Warmer', disabled: !text.trim() },
    { action: 'formal', label: 'More formal', disabled: !text.trim() },
    { action: 'shorter', label: 'Shorter', disabled: !text.trim() },
    { action: 'longer', label: 'Longer', disabled: !text.trim() },
    { action: 'grammar', label: 'Fix spelling and grammar', disabled: !text.trim() },
    { action: 'restore', label: 'Restore original', disabled: !draftBase || text === draftBase },
  ]
  return (
    <div className="rounded-xl border border-border bg-surface-raised p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{r.reply_body ? 'Your reply' : 'Reply publicly'}</span>
        {r.reply_body ? <Pill tone={r.reply_state === 'posted' ? 'success' : 'warning'}>{r.reply_state === 'posted' ? `Posted ${ago(r.reply_at)}` : r.reply_state === 'dry_run' ? 'Saved — not posted' : r.reply_state === 'copied' ? 'Saved — paste it on the site' : r.reply_state}</Pill> : null}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} className={cn(textareaCls, 'bg-card')} placeholder="Thank them by name and mention something they said…" aria-label="Reply" />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Button variant="outline" size="sm" disabled={!!busy} onClick={() => setMenuOpen((o) => !o)} aria-haspopup="menu" aria-expanded={menuOpen}>
              <Sparkles className="size-4" />{busy && busy !== 'reply' ? 'Working…' : 'AI tools'}<ChevronDown className="size-3.5" />
            </Button>
            {menuOpen ? (
              <>
                <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={() => setMenuOpen(false)} />
                <div role="menu" aria-label="AI tools" className="absolute left-0 z-20 mt-1.5 w-60 overflow-hidden rounded-lg border border-border bg-card p-1 shadow-lg">
                  {tools.map((t) => (
                    <button key={t.action} type="button" role="menuitem" disabled={t.disabled || !!busy}
                      onClick={() => { if (t.action === 'restore') { setText(draftBase); setMenuOpen(false) } else void aiTool(t.action) }}
                      className="flex w-full items-center rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted disabled:opacity-45 disabled:hover:bg-transparent max-md:min-h-11">
                      {t.label}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </div>
          {lang ? (
            <Button variant={inLang ? 'default' : 'outline'} size="sm" aria-pressed={inLang} onClick={() => setInLang((v) => !v)} title={`AI drafts and rewrites in ${langName(lang)}`}>
              <Languages className="size-4" />Reply in {langName(lang)}
            </Button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">{text.length}/4000</span>
          {onCancel ? <Button variant="ghost" size="sm" disabled={!!busy} onClick={onCancel}>Cancel</Button> : null}
          <Button size="sm" disabled={!text.trim() || !!busy} onClick={() => run('reply', async () => { const res = await rv<{ note: string }>(`reviews/${r.id}/reply`, { method: 'POST', body: { text } }); toast.success(res.note); onPosted?.() })}>
            {busy === 'reply' ? 'Saving…' : r.source === 'google' ? 'Post reply to Google' : r.source === 'facebook' ? 'Post reply to Facebook' : 'Save reply'}
          </Button>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">Replies never offer anything in exchange for changing a review (FTC rule, Google policy).</p>
    </div>
  )
}

/** The posted reply printed in the list (Podium's pattern): first line + when, expanding
 * to the full text — so "did we answer this one, and what did we say?" needs no trip. */
function ListReplyLine({ review }: { review: Review }) {
  const [open, setOpen] = useState(false)
  if (!review.reply_body) return null
  const first = review.reply_body.split('\n').find((l) => l.trim()) ?? ''
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-1.5 text-left text-xs text-muted-foreground hover:text-foreground max-md:min-h-8" aria-expanded={open}>
        <span className="shrink-0 font-medium text-foreground/80">Your reply</span>
        <span className="min-w-0 truncate">{first}</span>
        <span className="shrink-0">· {ago(review.reply_at)}</span>
        {review.reply_state !== 'posted' ? <span className="shrink-0">· {review.reply_state === 'dry_run' ? 'saved, not posted' : review.reply_state === 'copied' ? 'saved — paste it on the site' : review.reply_state}</span> : null}
        <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open ? <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-wrap text-muted-foreground">{review.reply_body}</p> : null}
    </div>
  )
}

export function InboxTab() {
  const router = useRouter()
  const path = usePathname() ?? ''
  const params = useSearchParams()
  const sel = params?.get('review') ?? null
  const [filter, setFilter] = useState<Filter>('all')
  const filterTouched = useRef(false)
  const pickFilter = (f: Filter) => { filterTouched.current = true; setFilter(f) }
  const [source, setSource] = useState('')
  const [dateRange, setDateRange] = useState<DateRange>('all')
  const [stars, setStars] = useState('')
  const [q, setQ] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null)
  const postedAfter = dateRange === 'all' ? '' : dateRange === 'year' ? `${new Date().getFullYear()}-01-01` : new Date(Date.now() - Number(dateRange) * 86400000).toISOString().slice(0, 10)
  const qs = new URLSearchParams({ limit: '300', ...(filter === 'unreplied' ? { replied: 'no' } : {}), ...(filter === 'negative' ? { max_rating: '3' } : {}), ...(filter === 'flagged' ? { flagged: '1' } : {}), ...(filter === 'archived' ? { archived: '1' } : {}), ...(source ? { source } : {}), ...(stars ? { rating: stars } : {}), ...(postedAfter ? { posted_after: postedAfter } : {}), ...(q ? { q } : {}) })
  const { data, loading, reload } = useRv<{ items: Review[]; counts: { unreplied: number | null; negative: number | null; flagged: number | null; total: number } }>(`reviews?${qs}`, ['review'])
  // The unreplied queue is the inbox's main job: until the owner picks a segment
  // themselves, open on "To reply" whenever there is anything waiting.
  useEffect(() => {
    if (!filterTouched.current && data && (data.counts.unreplied ?? 0) > 0) setFilter('unreplied')
  }, [data])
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
  }, [data, sel, filter, source, q, dateRange, stars])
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
              <Segmented label="Filter" value={filter} onChange={pickFilter} options={[{ value: 'all', label: 'All' }, { value: 'unreplied', label: `To reply${data ? ` · ${data.counts.unreplied ?? 0}` : ''}` }, { value: 'negative', label: '1-3★' }, { value: 'flagged', label: 'Flagged' }, { value: 'archived', label: 'Archived' }]} />
              {sources.length > 1 || source ? (
                <select value={source} onChange={(e) => setSource(e.target.value)} className={cn(inputCls, 'h-8 w-auto py-0 text-xs')} aria-label="Site">
                  <option value="">All sites</option>{sources.concat(source && !sources.includes(source) ? [source] : []).map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
                </select>
              ) : null}
              <select value={dateRange} onChange={(e) => setDateRange(e.target.value as DateRange)} className={cn(inputCls, 'h-8 w-auto py-0 text-xs')} aria-label="Date range">
                <option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="year">This year</option><option value="all">All time</option>
              </select>
              <select value={stars} onChange={(e) => setStars(e.target.value)} className={cn(inputCls, 'h-8 w-auto py-0 text-xs')} aria-label="Rating">
                <option value="">Any rating</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}★</option>)}
              </select>
            </div>
          </div>
          {loading && !data ? <div className="p-4"><Loading rows={6} /></div> : items.length ? (
            <ul className="max-h-[720px] divide-y divide-border overflow-y-auto">
              {items.map((r) => (
                <li key={r.id} className={cn(sel === r.id && 'bg-accent/60')}>
                  <button type="button" onClick={() => select(r.id)} className="flex w-full gap-3 px-4 pt-3.5 pb-2 text-left transition-colors hover:bg-muted/50">
                    <SourceMark source={r.source} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2"><span className={cn('truncate text-sm', r.status === 'new' ? 'font-semibold' : 'font-medium')}>{r.author}</span><span className="shrink-0 text-[11px] text-muted-foreground">{ago(r.posted_at)}</span></div>
                      <div className="mt-0.5 flex items-center gap-2"><Stars value={r.rating} size="xs" />{!r.reply_body ? <Pill tone="primary">To reply</Pill> : null}{r.flagged ? <Pill tone="danger">Flagged</Pill> : null}</div>
                      <p className="mt-1 line-clamp-2 text-[13px] text-muted-foreground">{r.body || 'No written review'}</p>
                    </div>
                  </button>
                  <div className="space-y-2 px-4 pb-3.5 pl-[52px]">
                    {r.reply_body ? <ListReplyLine review={r} /> : replyOpenId === r.id ? (
                      <ReplyComposer key={r.id} review={r} onCancel={() => setReplyOpenId(null)} onPosted={() => { setReplyOpenId(null); void reload() }} />
                    ) : (
                      <Button size="sm" variant="outline" className="h-8" onClick={() => setReplyOpenId(r.id)}><Reply className="size-3.5" />Reply</Button>
                    )}
                    <TranslateBlock review={r} />
                  </div>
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
  const [busy, setBusy] = useState<string | null>(null)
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
        <div className="mt-2"><TranslateBlock review={r} /></div>
        {r.tags?.length ? <div className="mt-4 flex flex-wrap gap-1.5">{r.tags.map((t) => <Pill key={t}>{t}</Pill>)}</div> : null}

        <div className="mt-8">
          <ReplyComposer key={r.id} review={r} onPosted={reload} />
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
            <div className="flex items-center gap-2.5"><UserRound className="size-4 text-muted-foreground" /><div className="min-w-0 text-sm"><a href={`/app/agent-lab/contacts?contact=${data.contact.id}`} className="font-medium hover:underline">{contactLabel(data.contact)}</a><div className="truncate text-xs text-muted-foreground">{prettyPhone(data.contact.phone) || data.contact.email}</div></div></div>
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
