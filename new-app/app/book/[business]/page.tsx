import Link from 'next/link'
import { notFound } from 'next/navigation'
import { calFetch } from '@/lib/server/calendar'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Book a time' }

type Settings = { business_slug?: string | null; business_name?: string | null; logo_url?: string | null; accent?: string | null }
type TypeRow = { slug: string; title: string; description?: string | null; duration_min: number; active?: boolean; archived_at?: string | null; position?: number }

/**
 * CA-68 / U38-02: the app advertised https://transovo.ai/book/<business> (Settings "Open your booking page" and Copy
 * address) but only /book/<business>/<slug> existed, so the address was a 404. This page lists the business's active
 * booking types and links each to its existing booking page.
 *
 * Data comes from the calendar service on the server side only (same bridge /api/book uses; the token never reaches
 * the browser). The service has no public "list types" route yet, so the page reads the owner list and shows only
 * what each public booking page already shows: active, not archived types, with title, length and description.
 * The business must match the calendar's own business slug, the same check the public booking routes make.
 */
export default async function Page({ params }: { params: Promise<{ business: string }> }) {
  const { business } = await params
  const [sRes, tRes] = await Promise.all([calFetch('/v1/settings', { timeoutMs: 10_000 }), calFetch('/v1/booking-types', { timeoutMs: 10_000 })])
  if (!sRes.ok || !tRes.ok) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center text-sm text-muted-foreground">This booking page could not load just now. Please try again in a moment.</div>
    )
  }
  const sBody = (await sRes.json().catch(() => ({}))) as { settings?: Settings } & Settings
  const s: Settings = sBody.settings ?? sBody
  const own = (s.business_slug ?? '').trim().toLowerCase()
  if (!own || own !== business.trim().toLowerCase()) notFound()
  const tBody = (await tRes.json().catch(() => ({}))) as { items?: TypeRow[] }
  const types = (tBody.items ?? []).filter((t) => t.active && !t.archived_at).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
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
