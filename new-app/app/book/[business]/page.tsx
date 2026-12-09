import Link from 'next/link'
import { notFound } from 'next/navigation'
import { calFetch } from '@/lib/server/calendar'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Book a time' }

type Branding = { business_slug?: string | null; business_name?: string | null; accent?: string | null }
type TypeRow = { slug: string; title: string; description?: string | null; duration_min: number }

/**
 * CA-68 / U38-02: https://transovo.ai/book/<business> lists the business's open booking types and links each to its own
 * booking page. Data comes from the calendar service's public route GET /v1/public/<business> (RS-CAL, Dec 9 2026): live
 * booking types only (active, not archived) with public fields only, plus branding. An unknown business is a 404 there,
 * so this page no longer reads the owner's settings or the owner list. Server side only; the token never reaches the browser.
 */
export default async function Page({ params }: { params: Promise<{ business: string }> }) {
  const { business } = await params
  const res = await calFetch(`/v1/public/${encodeURIComponent(business.trim().toLowerCase())}`, { timeoutMs: 10_000 })
  if (res.status === 404) notFound()
  if (!res.ok) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center text-sm text-muted-foreground">This booking page could not load just now. Please try again in a moment.</div>
    )
  }
  const body = (await res.json().catch(() => ({}))) as { items?: TypeRow[]; branding?: Branding }
  const s: Branding = body.branding ?? {}
  const types = body.items ?? []
  const name = s.business_name || 'Book a time'
  return (
    <div className="min-h-svh bg-background text-foreground">
      <div className="h-1.5 bg-brand-gradient" style={s.accent ? { background: s.accent } : undefined} />
      <div className="mx-auto max-w-2xl px-6 py-12">
        <p className="text-meta text-muted-foreground">{name}</p>
        <h1 className="mt-1 text-page-title tracking-tight">Book a time</h1>
        <p className="mt-2 text-sm text-muted-foreground">Pick what you would like to book.</p>
        {types.length === 0 ? (
          <p className="mt-8 text-sm text-muted-foreground" data-testid="book-index-empty">There is nothing open to book right now.</p>
        ) : (
          <ul className="mt-8 flex flex-col gap-3" data-testid="book-index">
            {types.map((t) => (
              <li key={t.slug}>
                <Link href={`/book/${encodeURIComponent(business)}/${encodeURIComponent(t.slug)}`} className="block rounded-[var(--radius-card)] border border-border p-4 transition-colors hover:border-primary">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-[15px] font-medium">{t.title}</span>
                    <span className="shrink-0 text-sm text-muted-foreground">{t.duration_min} min</span>
                  </span>
                  {t.description ? <span className="mt-1 block text-sm text-muted-foreground">{t.description}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
