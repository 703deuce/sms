'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, Heart, Loader2, MessageSquareText, PenLine, Star } from 'lucide-react'
import { cn } from '@/lib/utils'
import { HeroBand } from '@/components/agent-lab/reviews/rv-ui'

export type LandingSite = { id: string; kind: string; name: string; review_url: string }
export type LandingData = {
  kind: 'request' | 'staff' | 'business'; code: string; first_name: string | null
  business: { name: string; logo_url: string | null; slug: string; public_url: string | null }
  sites: LandingSite[]; prior: { rating?: number | null; feedback_sent?: boolean; nps_score?: number | null }
  survey?: 'review' | 'nps'; nps_headline?: string; nps_thanks?: string
  ask_rating: boolean; gating: 'off' | 'private_first'; private_threshold: number
  headline: string; thanks: string; feedback_message: string; summary: { n: number; avg: number | null }
}

const SITE_TINT: Record<string, string> = { google: 'bg-[#4285F4]', facebook: 'bg-[#1877F2]', yelp: 'bg-[#D32323]', tripadvisor: 'bg-[#00AA6C]', bbb: 'bg-[#005A78]', angi: 'bg-[#FF6153]', nextdoor: 'bg-[#8ED500]', houzz: 'bg-[#4DBC15]' }

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`/api/rv/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((j as { error?: string }).error || 'Something went wrong. Please try again.')
  return j as T
}

function StarPicker({ value, onPick, disabled }: { value: number; onPick: (n: number) => void; disabled?: boolean }) {
  const [hover, setHover] = useState(0)
  const shown = hover || value
  const words = ['', 'Terrible', 'Not great', 'Okay', 'Good', 'Excellent!']
  return (
    <div className="flex flex-col items-center gap-2">
      <div role="radiogroup" aria-label="Your rating" className="flex gap-1.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} disabled={disabled}
            onMouseEnter={() => setHover(n)} onClick={() => onPick(n)}
            className="grid size-12 place-items-center rounded-xl transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-14">
            <Star className={cn('size-9 transition-colors sm:size-10', n <= shown ? 'fill-amber-400 text-amber-400' : 'text-border')} strokeWidth={1.5} />
          </button>
        ))}
      </div>
      <span className="h-5 text-sm font-medium text-muted-foreground">{words[shown]}</span>
    </div>
  )
}

function ScorePicker({ value, onPick, disabled }: { value: number | null; onPick: (n: number) => void; disabled?: boolean }) {
  const tone = (n: number) => (n <= 6 ? 'bg-destructive text-white border-destructive' : n <= 8 ? 'bg-warning text-white border-warning' : 'bg-success text-white border-success')
  return (
    <div className="flex flex-col items-center gap-3">
      <div role="radiogroup" aria-label="How likely are you to recommend us, from 0 to 10" className="flex flex-wrap justify-center gap-1.5">
        {Array.from({ length: 11 }, (_, n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} out of 10`} disabled={disabled}
            onClick={() => onPick(n)}
            className={cn('grid size-10 place-items-center rounded-xl border text-[15px] font-semibold transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-11',
              value === n ? tone(n) : 'border-border bg-card text-foreground hover:border-primary/40')}>
            {n}
          </button>
        ))}
      </div>
      <div className="flex w-full justify-between text-xs text-muted-foreground"><span>Not at all likely</span><span>Extremely likely</span></div>
    </div>
  )
}

function SiteButtons({ sites, code, preview, primary }: { sites: LandingSite[]; code: string; preview?: boolean; primary: boolean }) {
  const go = async (s: LandingSite) => {
    if (preview) return
    const w = window.open(s.review_url, '_blank', 'noopener')
    try { await post('click', { code, site_id: s.id }) } catch { /* the link still opens */ }
    if (!w) window.location.href = s.review_url
  }
  if (!sites.length) return null
  return (
    <div className="flex flex-col gap-2.5">
      {sites.map((s, i) => (
        <button key={s.id} type="button" onClick={() => go(s)}
          className={cn('group flex h-14 w-full items-center gap-3 rounded-xl border px-4 text-left text-[15px] font-medium transition-all',
            primary && i === 0 ? 'border-transparent bg-brand-gradient text-white shadow-[0_10px_24px_-12px_rgb(37_99_235/0.7)] hover:brightness-105' : 'border-border bg-card hover:border-primary/40 hover:bg-accent/40')}>
          <span className={cn('grid size-8 place-items-center rounded-lg text-sm font-bold text-white', primary && i === 0 ? 'bg-white/20' : SITE_TINT[s.kind] ?? 'bg-primary')}>{s.name.charAt(0)}</span>
          <span className="flex-1">Review us on {s.name}</span>
          <ArrowUpRight className="size-4 opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </button>
      ))}
    </div>
  )
}

/**
 * U40-02: the business logo showed as a broken image. Reproduced: the saved logo_url on the QA business is a data URL
 * whose bytes are not a real PNG, so the browser cannot draw it. Any logo that fails to load now falls back to the
 * initial badge. The check also runs after hydration, because an image that failed during server render fires its
 * error event before React is listening.
 */
export function BusinessMark({ name, src, large = false }: { name: string; src: string | null; large?: boolean }) {
  const [failed, setFailed] = useState(false)
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    setFailed(false)
    const img = ref.current
    if (img && img.complete && img.naturalWidth === 0) setFailed(true)
  }, [src])
  if (!src || failed) return <span className={cn('grid place-items-center bg-brand-gradient font-semibold text-white', large ? 'size-14 rounded-2xl text-xl' : 'size-12 rounded-xl text-lg')} data-testid="business-initial">{name.charAt(0)}</span>
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} src={src} alt="" onError={() => setFailed(true)} className={cn('border border-border bg-card object-contain', large ? 'size-14 rounded-2xl' : 'size-12 rounded-xl')} />
}

export function LandingView({ data, preview = false }: { data: LandingData; preview?: boolean }) {
  const isNps = data.survey === 'nps'
  const [rating, setRating] = useState<number>(data.prior.rating ?? 0)
  const [score, setScore] = useState<number | null>(data.prior.nps_score ?? null)
  const [stage, setStage] = useState<'nps' | 'rate' | 'sites' | 'feedback' | 'write' | 'done'>(
    isNps ? (data.prior.nps_score != null ? 'done' : 'nps') : (data.ask_rating && !data.prior.rating ? 'rate' : 'sites'))
  const [feedbackFirst, setFeedbackFirst] = useState(false)
  const [form, setForm] = useState({ name: data.first_name ?? '', email: '', phone: '', body: '' })
  const [npsComment, setNpsComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const greet = data.first_name ? `Hi ${data.first_name}! ` : ''

  const pickScore = async (n: number) => {
    setScore(n)
    setErr(null)
    if (preview) { setStage(n >= 9 ? 'sites' : n <= 6 ? 'feedback' : 'done'); return }
    setBusy(true)
    try {
      const r = await post<{ group: string }>('nps', { code: data.code, score: n, comment: npsComment.trim() || undefined })
      setStage(r.group === 'promoter' ? 'sites' : r.group === 'detractor' ? 'feedback' : 'done')
    } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.') } finally { setBusy(false) }
  }
  const pick = async (n: number) => {
    setRating(n)
    if (preview) { setFeedbackFirst(data.gating === 'private_first' && n <= data.private_threshold); setStage(data.gating === 'private_first' && n <= data.private_threshold ? 'feedback' : 'sites'); return }
    try {
      const r = await post<{ show_feedback_first: boolean }>('rate', { code: data.code, rating: n })
      setFeedbackFirst(r.show_feedback_first)
      setStage(r.show_feedback_first ? 'feedback' : 'sites')
    } catch { setStage('sites') }
  }
  const submit = async (kind: 'feedback' | 'review') => {
    setErr(null)
    if (preview) { setStage('done'); return }
    setBusy(true)
    try {
      await post(kind, { code: data.code, rating: rating || undefined, ...form })
      setStage('done')
    } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.') } finally { setBusy(false) }
  }
  const input = 'h-12 w-full rounded-xl border border-border bg-card px-4 text-[15px] outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-ring/30'

  return (
    <div className={cn('mx-auto w-full max-w-md', preview ? '' : 'px-4 py-8 sm:py-14')}>
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-[0_24px_60px_-30px_rgb(11_31_51/0.35)]">
        <div className="relative isolate px-6 pt-8 pb-7 sm:px-8">
          <HeroBand />
          <div className="relative flex items-center gap-3">
            <BusinessMark name={data.business.name} src={data.business.logo_url} />
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold">{data.business.name}</div>
              {data.summary.n > 0 && data.summary.avg ? (
                <div className="flex items-center gap-1 text-xs text-muted-foreground"><Star className="size-3.5 fill-amber-400 text-amber-400" />{data.summary.avg.toFixed(1)} · {data.summary.n} review{data.summary.n === 1 ? '' : 's'}</div>
              ) : null}
            </div>
          </div>
          {stage !== 'done' ? <h1 className="relative mt-7 max-w-[16ch] text-[28px] leading-tight font-light tracking-tight text-foreground sm:text-[32px]">{greet}{isNps && stage === 'nps' ? (data.nps_headline ?? 'How likely are you to recommend us?') : data.headline}</h1> : null}
        </div>

        <div className="px-6 pb-8 sm:px-8">
          {stage === 'nps' ? (
            <div className="flex flex-col gap-5 pt-2">
              <ScorePicker value={score} onPick={(n) => void pickScore(n)} disabled={busy} />
              <textarea rows={3} value={npsComment} onChange={(e) => setNpsComment(e.target.value)} placeholder="Anything you'd like to add? (optional)" aria-label="Anything you'd like to add" className={cn(input, 'h-auto py-3 leading-relaxed')} />
              {err ? <p role="alert" className="text-sm text-destructive">{err}</p> : null}
              <p className="text-center text-xs text-muted-foreground">Tap a number to answer — your score goes straight to the business, not to a review site.</p>
            </div>
          ) : null}

          {stage === 'rate' ? (
            <div className="pt-2"><StarPicker value={rating} onPick={pick} /></div>
          ) : null}

          {stage === 'sites' ? (
            <div className="flex flex-col gap-5">
              {rating ? <div className="flex justify-center"><StarPicker value={rating} onPick={pick} /></div> : null}
              <p className="text-center text-[15px] text-muted-foreground">{isNps || rating >= 4 ? 'Wonderful! Would you share that publicly? It really helps.' : 'Thank you. Please share your experience. Every review helps us improve.'}</p>
              <SiteButtons sites={data.sites} code={data.code} preview={preview} primary />
              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" onClick={() => setStage('write')} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-border text-sm font-medium hover:bg-muted/60"><PenLine className="size-4" />Write it here</button>
                <button type="button" onClick={() => setStage('feedback')} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-border text-sm font-medium hover:bg-muted/60"><MessageSquareText className="size-4" />Tell us privately</button>
              </div>
            </div>
          ) : null}

          {stage === 'feedback' || stage === 'write' ? (
            <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void submit(stage === 'write' ? 'review' : 'feedback') }}>
              {rating ? <div className="flex justify-center"><StarPicker value={rating} onPick={setRating} /></div> : null}
              <p className="text-[15px] text-muted-foreground">{stage === 'feedback' ? data.feedback_message || 'Tell us what happened and we will make it right.' : 'Your review will appear on our public reviews page.'}</p>
              {stage === 'write' && !rating ? <StarPicker value={rating} onPick={setRating} /> : null}
              <textarea required rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder={stage === 'feedback' ? 'What could we have done better?' : 'What did you like?'} aria-label="Your message" className={cn(input, 'h-auto py-3 leading-relaxed')} />
              <input required={stage === 'write'} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Your name" aria-label="Your name" className={input} />
              {stage === 'feedback' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone (optional)" aria-label="Phone" className={input} />
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email (optional)" aria-label="Email" className={input} />
                </div>
              ) : null}
              {err ? <p role="alert" className="text-sm text-destructive">{err}</p> : null}
              <button type="submit" disabled={busy || (stage === 'write' && !rating)} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-gradient text-[15px] font-medium text-white shadow-[0_10px_24px_-12px_rgb(37_99_235/0.7)] disabled:opacity-60">
                {busy ? <Loader2 className="size-4 animate-spin" /> : null}{stage === 'feedback' ? 'Send to the owner' : 'Post my review'}
              </button>
              {data.sites.length ? (
                <div className="mt-3 border-t border-border pt-4">
                  <p className="mb-2.5 text-xs text-muted-foreground">{feedbackFirst || stage === 'feedback' ? 'You can also leave a public review:' : 'Or review us on:'}</p>
                  <SiteButtons sites={data.sites} code={data.code} preview={preview} primary={false} />
                </div>
              ) : null}
              <button type="button" onClick={() => setStage('sites')} className="mt-1 text-sm text-muted-foreground underline-offset-4 hover:underline">Back</button>
            </form>
          ) : null}

          {stage === 'done' ? (
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <span className="grid size-16 place-items-center rounded-full bg-brand-gradient text-white shadow-[0_12px_28px_-12px_rgb(37_99_235/0.8)]"><Check className="size-8" strokeWidth={2.25} /></span>
              <h2 className="text-2xl font-light tracking-tight">{isNps ? (data.nps_thanks ?? data.thanks) : data.thanks}</h2>
              {data.sites.length ? <div className="mt-2 w-full"><p className="mb-2.5 text-xs text-muted-foreground">Want to share it publicly too?</p><SiteButtons sites={data.sites} code={data.code} preview={preview} primary={false} /></div> : null}
            </div>
          ) : null}
        </div>
      </div>
      <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        {data.business.public_url ? <a href={data.business.public_url} className="hover:underline">See all reviews</a> : null}
        {data.business.public_url ? <span aria-hidden>·</span> : null}
        <span className="inline-flex items-center gap-1">Made with <Heart className="size-3 fill-current" /> by Transovo</span>
      </p>
    </div>
  )
}
