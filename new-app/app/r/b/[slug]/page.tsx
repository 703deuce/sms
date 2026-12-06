import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { MessageSquareReply, PenLine, Star } from 'lucide-react'
import { rvPublic } from '@/lib/server/reviews'

export const dynamic = 'force-dynamic'

type Biz = {
  business: { name: string; logo_url: string | null; slug: string; public_url: string | null }
  summary: { n: number; avg: number | null }
  distribution: { stars: number; n: number }[]
  by_site: { source: string; n: number; avg: number | null }[]
  sites: { id: string; kind: string; name: string; review_url: string }[]
  reviews: { id: string; source: string; author: string; rating: number | null; body: string | null; posted_at: string; reply_body: string | null }[]
}

const LABEL: Record<string, string> = { google: 'Google', facebook: 'Facebook', yelp: 'Yelp', tripadvisor: 'Tripadvisor', trustpilot: 'Trustpilot', first_party: 'Verified customer' }

async function load(slug: string) {
  if (!/^[a-z0-9-]{3,64}$/.test(slug)) return null
  return rvPublic<Biz>(`business/${slug}`)
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = await load((await params).slug)
  if (!d) return { title: 'Reviews' }
  const avg = d.summary.avg ? `${d.summary.avg.toFixed(1)} stars from ${d.summary.n} reviews` : 'Customer reviews'
  return { title: `${d.business.name} reviews`, description: `${d.business.name}: ${avg}. Read what customers say.` }
}

function Stars({ value, size = 'size-4' }: { value: number | null; size?: string }) {
  const v = Math.round(value ?? 0)
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value ?? 0} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`${size} ${i <= v ? 'fill-amber-400 text-amber-400' : 'text-border'}`} strokeWidth={1.5} aria-hidden />)}
    </span>
  )
}

function fmt(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const d = await load(slug)
  if (!d) notFound()
  const total = d.distribution.reduce((a, x) => a + x.n, 0) || 1
  const ld = {
    '@context': 'https://schema.org', '@type': 'LocalBusiness', name: d.business.name, ...(d.business.logo_url ? { image: d.business.logo_url } : {}),
    ...(d.summary.n && d.summary.avg ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: d.summary.avg, reviewCount: d.summary.n, bestRating: 5, worstRating: 1 } } : {}),
    review: d.reviews.slice(0, 20).filter((r) => r.rating).map((r) => ({ '@type': 'Review', author: { '@type': 'Person', name: r.author }, datePublished: r.posted_at.slice(0, 10), reviewBody: r.body ?? '', reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5 } })),
  }
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      <section className="relative isolate overflow-hidden rounded-3xl border border-border bg-card px-6 py-8 shadow-[0_24px_60px_-34px_rgb(11_31_51/0.35)] sm:px-10 sm:py-10">
        <div aria-hidden className="absolute inset-0 -z-10 bg-brand-gradient opacity-90 [clip-path:polygon(64%_0,100%_0,100%_70%,80%_100%,72%_100%)] max-md:[clip-path:polygon(58%_0,100%_0,100%_30%)]" />
        <div className="flex flex-wrap items-center gap-4">
          {d.business.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.business.logo_url} alt="" className="size-14 rounded-2xl border border-border bg-card object-contain" />
          ) : <span className="grid size-14 place-items-center rounded-2xl bg-brand-gradient text-xl font-semibold text-white">{d.business.name.charAt(0)}</span>}
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Customer reviews</p>
            <h1 className="text-3xl font-light tracking-tight sm:text-4xl">{d.business.name}</h1>
          </div>
        </div>
        <div className="mt-8 grid gap-8 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center">
          <div className="flex items-center gap-4">
            <span className="text-6xl font-light tracking-tight tabular-nums">{d.summary.avg ? d.summary.avg.toFixed(1) : '–'}</span>
            <div><Stars value={d.summary.avg} size="size-5" /><p className="mt-1 text-sm text-muted-foreground">{d.summary.n} review{d.summary.n === 1 ? '' : 's'}</p></div>
          </div>
          <div className="flex max-w-sm flex-col gap-1.5">
            {[5, 4, 3, 2, 1].map((s) => {
              const n = d.distribution.find((x) => x.stars === s)?.n ?? 0
              return (
                <div key={s} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="w-3 tabular-nums">{s}</span><Star className="size-3 fill-amber-400 text-amber-400" aria-hidden />
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-brand-gradient" style={{ width: `${(n / total) * 100}%` }} /></span>
                  <span className="w-6 text-right tabular-nums">{n}</span>
                </div>
              )
            })}
          </div>
          <a href={`/r/${d.business.slug}`} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-gradient px-6 text-[15px] font-medium text-white shadow-[0_10px_24px_-12px_rgb(37_99_235/0.7)]"><PenLine className="size-4" />Write a review</a>
        </div>
        {d.by_site.length > 1 ? (
          <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3 border-t border-border pt-5">
            {d.by_site.map((s) => <div key={s.source} className="text-sm"><span className="font-medium">{LABEL[s.source] ?? s.source}</span><span className="ml-2 text-muted-foreground">{s.avg ? `${s.avg.toFixed(1)} ★` : ''} · {s.n}</span></div>)}
          </div>
        ) : null}
      </section>

      <section className="mt-8 columns-1 gap-4 md:columns-2 lg:columns-3">
        {d.reviews.map((r) => (
          <article key={r.id} id={r.id} className="mb-4 break-inside-avoid rounded-2xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-full bg-brand-gradient text-sm font-semibold text-white">{r.author.charAt(0)}</span>
              <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{r.author}</div><div className="text-xs text-muted-foreground">{fmt(r.posted_at)} · {LABEL[r.source] ?? r.source}</div></div>
            </div>
            <div className="mt-3"><Stars value={r.rating} /></div>
            {r.body ? <p className="mt-2 text-[15px] leading-relaxed whitespace-pre-wrap">{r.body}</p> : null}
            {r.reply_body ? (
              <div className="mt-3 rounded-xl bg-muted/60 p-3 text-sm"><div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><MessageSquareReply className="size-3.5" />Reply from {d.business.name}</div><p className="leading-relaxed whitespace-pre-wrap">{r.reply_body}</p></div>
            ) : null}
          </article>
        ))}
      </section>
      {!d.reviews.length ? <p className="mt-10 text-center text-muted-foreground">No reviews yet. Be the first!</p> : null}
      <p className="mt-10 text-center text-xs text-muted-foreground">Every genuine review is shown, good or bad. Reviews flagged as suspicious are held for review. Reviews from Google, Facebook and others are copied from those sites. Powered by Transovo.</p>
    </main>
  )
}
