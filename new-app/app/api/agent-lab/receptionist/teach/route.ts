import { receptionistFetch } from '@/lib/server/receptionist'

export const dynamic = 'force-dynamic'
export const maxDuration = 180

/**
 * POST /api/agent-lab/receptionist/teach { url }
 *
 * Setup-wizard "Pull in the basics" (RC-10, Dec 9 2026): a thin proxy to the Rust
 * receptionist service's POST /v1/teach. The service fetches the business's own
 * site with an SSRF guard and drafts the description, services, hours and FAQs
 * with one platform-model call. Its errors are already plain sentences for the
 * owner; nothing found is a 422, never an empty success. Nothing is saved here.
 */
export async function POST(req: Request) {
  const body = await req.text()
  const r = await receptionistFetch('/v1/teach', { method: 'POST', body: body || '{}', timeoutMs: 170_000 })
  const headers = new Headers({ 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' })
  return new Response(r.body, { status: r.status, headers })
}
