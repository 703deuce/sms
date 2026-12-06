import { calFetch } from '@/lib/server/calendar'

export const dynamic = 'force-dynamic'

/** Telnyx Meeting webhook: forward the raw body and signature to transovo-cal. */
export async function POST(req: Request) {
  const raw = await req.arrayBuffer()
  const headers = new Headers()
  const sig = req.headers.get('x-meeting-bot-signature') ?? req.headers.get('telnyx-signature') ?? req.headers.get('X-Meeting-Bot-Signature')
  if (sig) headers.set('X-Meeting-Bot-Signature', sig)
  headers.set('Content-Type', 'application/json')
  const r = await calFetch('/v1/webhooks/telnyx-meeting', {
    method: 'POST',
    body: Buffer.from(raw),
    headers,
    timeoutMs: 10_000,
  })
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') ?? 'application/json' } })
}
