import { clientIp, rateLimit, rateLimitedResponse } from '@/lib/server/agent-lab-rate-limit'
import { recordFunnelEvent, validateFunnelPayload } from '@/lib/server/marketing/funnel-store'

export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 2048

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

/**
 * POST /api/marketing/funnel (IMG-LP-014, LND-BLD-012, HOME-11-016)
 * Lightweight, privacy-safe, zero-PII funnel attribution beacon for public landing pages.
 * Compatible with both fetch(application/json) and navigator.sendBeacon(text/plain).
 */
export async function POST(request: Request) {
  const ip = clientIp(request)
  if (!rateLimit(`public:marketing-funnel:${ip}`, 60, 60_000)) {
    return rateLimitedResponse()
  }

  const contentLengthHeader = request.headers.get('content-length')
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader)
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      return Response.json({ error: 'Payload too large' }, { status: 413, headers: NO_STORE_HEADERS })
    }
  }

  let rawText = ''
  try {
    rawText = await request.text()
  } catch {
    return Response.json({ error: 'Unable to read request body' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  if (!rawText || rawText.length > MAX_BODY_BYTES) {
    const status = rawText.length > MAX_BODY_BYTES ? 413 : 400
    const error = status === 413 ? 'Payload too large' : 'Request body is required'
    return Response.json({ error }, { status, headers: NO_STORE_HEADERS })
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400, headers: NO_STORE_HEADERS })
  }

  const validation = validateFunnelPayload(parsed)
  if (!validation.ok) {
    return Response.json({ error: validation.error }, { status: 400, headers: NO_STORE_HEADERS })
  }

  await recordFunnelEvent(validation.data)

  return Response.json({ ok: true, recorded: true }, { status: 202, headers: NO_STORE_HEADERS })
}
